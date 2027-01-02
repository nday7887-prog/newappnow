import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AdminAccessRequest,
  AdminAccount,
  AdminRequestStatus,
  AppendixPhoto,
  AttendanceEntry,
  SessionListItem,
  SessionMeta,
} from '../types/attendance';
import {
  ADMIN_EMAIL,
  BLUEPRINT_LIMITS,
  buildDuplicatedEntries,
  buildDuplicatedPhotos,
  buildDuplicatedSessionMeta,
  dedupeEntriesById,
  getDefaultKhmerDate,
  sanitizeSessionMetaForSave,
} from '../utils/attendanceLogic';

const LOCAL_STORAGE_PREFIX = 'khmer_attendance_v3_';
const LAST_SESSION_PREFIX = 'khmer_attendance_last_session_v3_';

function normalizeScope(scopeUid?: string | null): string {
  const cleaned = (scopeUid || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned || 'guest';
}

export function getLastActiveSessionForUser(uid: string): string | null {
  try {
    const val = localStorage.getItem(`${LAST_SESSION_PREFIX}${normalizeScope(uid)}`);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function saveLastActiveSessionForUser(uid: string, sessionId: string): void {
  try {
    localStorage.setItem(`${LAST_SESSION_PREFIX}${normalizeScope(uid)}`, sessionId);
  } catch {
    // Ignore storage errors
  }
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function parseOptionalEpochMs(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) return 0;
  return Math.min(Math.floor(val), 4102444800000);
}

export function createDefaultSessionMeta(sessionId: string, ownerId = 'local'): SessionMeta {
  const now = Date.now();
  return {
    id: sessionId,
    ownerId,
    title: 'បញ្ជីវត្តមានអ្នកចូលរួមកិច្ចប្រជុំ',
    reportTitle: '',
    date: getDefaultKhmerDate(),
    organizerName: '',
    organizerRole: '',
    organizerSignature: '',
    meetingReport: '',
    institutionHeader: '',
    reportLocation: '',
    reportReference: '',
    reportIntro: '',
    reportObjectives: '',
    reportProcess: '',
    reportStrengths: '',
    reportImprovements: '',
    reportChallenges: '',
    reportSolutions: '',
    reportSuggestions: '',
    reportNextSteps: '',
    reportConclusion: '',
    reportLunarDate: '',
    reportSolarDate: '',
    reportApprovalTitle: '',
    reportApprovalName: '',
    reportApprovalSignature: '',
    reportReporterLabel: '',
    reportEnglishJson: '',
    isPublicCheckIn: true,
    allowParticipantViewList: true,
    checkInOpenAtMs: 0,
    checkInCloseAtMs: 0,
    viewListOpenAtMs: 0,
    viewListCloseAtMs: 0,
    isDeleted: false,
    createdAtMs: now,
    updatedAtMs: now,
  };
}

function hydrateSessionMeta(sessionId: string, raw: Partial<SessionMeta>, ownerIdFallback = 'local'): SessionMeta {
  const base = createDefaultSessionMeta(sessionId, ownerIdFallback);
  return {
    ...base,
    ...raw,
    id: sessionId,
    ownerId: raw.ownerId || ownerIdFallback,
    title: raw.title || base.title,
    reportTitle: raw.reportTitle || '',
    date: raw.date ?? base.date,
    organizerName: raw.organizerName || '',
    organizerRole: raw.organizerRole || '',
    organizerSignature: raw.organizerSignature || '',
    meetingReport: raw.meetingReport || '',
    institutionHeader: raw.institutionHeader || '',
    reportLocation: raw.reportLocation || '',
    reportReference: raw.reportReference || '',
    reportIntro: raw.reportIntro || '',
    reportObjectives: raw.reportObjectives || '',
    reportProcess: raw.reportProcess || '',
    reportStrengths: raw.reportStrengths || '',
    reportImprovements: raw.reportImprovements || '',
    reportChallenges: raw.reportChallenges || '',
    reportSolutions: raw.reportSolutions || '',
    reportSuggestions: raw.reportSuggestions || '',
    reportNextSteps: raw.reportNextSteps || '',
    reportConclusion: raw.reportConclusion || '',
    reportLunarDate: raw.reportLunarDate || '',
    reportSolarDate: raw.reportSolarDate || '',
    reportApprovalTitle: raw.reportApprovalTitle || '',
    reportApprovalName: raw.reportApprovalName || '',
    reportApprovalSignature: raw.reportApprovalSignature || '',
    reportReporterLabel: raw.reportReporterLabel || '',
    reportEnglishJson: raw.reportEnglishJson || '',
    isPublicCheckIn: raw.isPublicCheckIn === undefined ? true : Boolean(raw.isPublicCheckIn),
    allowParticipantViewList:
      raw.allowParticipantViewList === undefined ? true : Boolean(raw.allowParticipantViewList),
    checkInOpenAtMs: parseOptionalEpochMs(raw.checkInOpenAtMs),
    checkInCloseAtMs: parseOptionalEpochMs(raw.checkInCloseAtMs),
    viewListOpenAtMs: parseOptionalEpochMs(raw.viewListOpenAtMs),
    viewListCloseAtMs: parseOptionalEpochMs(raw.viewListCloseAtMs),
    isDeleted: Boolean(raw.isDeleted ?? false),
  };
}

// Account-scoped local storage helpers (prevents cross-admin cache leakage on shared devices)
export function loadLocalMeta(sessionId: string, scopeUid?: string | null): SessionMeta | null {
  try {
    const scope = normalizeScope(scopeUid);
    const raw = localStorage.getItem(`${LOCAL_STORAGE_PREFIX}${scope}_meta_${sessionId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SessionMeta>;
    return hydrateSessionMeta(sessionId, parsed, scope);
  } catch {
    return null;
  }
}

export function saveLocalMeta(meta: SessionMeta, scopeUid?: string | null): void {
  try {
    const scope = normalizeScope(scopeUid ?? meta.ownerId);
    const scopedMeta: SessionMeta = { ...meta, ownerId: meta.ownerId || scope };
    localStorage.setItem(`${LOCAL_STORAGE_PREFIX}${scope}_meta_${meta.id}`, JSON.stringify(scopedMeta));
    const indexKey = `${LOCAL_STORAGE_PREFIX}${scope}_sessions_index`;
    const list = loadLocalSessionIndex(scope);
    const existingItem = list.find((s) => s.id === meta.id);
    const filtered = list.filter((s) => s.id !== meta.id);
    const isDeleted = Boolean(meta.isDeleted);
    filtered.unshift({
      id: meta.id,
      title: meta.title,
      date: meta.date,
      updatedAtMs: meta.updatedAtMs,
      isDeleted,
      deletedAtMs: isDeleted ? existingItem?.deletedAtMs || Date.now() : undefined,
    });
    localStorage.setItem(indexKey, JSON.stringify(filtered.slice(0, 50)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalSessionIndex(scopeUid?: string | null): SessionListItem[] {
  try {
    const scope = normalizeScope(scopeUid);
    const raw = localStorage.getItem(`${LOCAL_STORAGE_PREFIX}${scope}_sessions_index`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as SessionListItem[]) : [];
  } catch {
    return [];
  }
}

export function softDeleteLocalSession(sessionId: string, scopeUid?: string | null): SessionListItem[] {
  const scope = normalizeScope(scopeUid);
  const existingMeta = loadLocalMeta(sessionId, scope);
  const now = Date.now();
  if (existingMeta) {
    try {
      localStorage.setItem(
        `${LOCAL_STORAGE_PREFIX}${scope}_meta_${sessionId}`,
        JSON.stringify({ ...existingMeta, isDeleted: true, updatedAtMs: now })
      );
    } catch {
      // Ignore storage errors
    }
  }
  const list = loadLocalSessionIndex(scope);
  const hasItem = list.some((item) => item.id === sessionId);
  const next: SessionListItem[] = hasItem
    ? list.map((item) =>
        item.id === sessionId ? { ...item, isDeleted: true, deletedAtMs: now } : item
      )
    : [
        {
          id: sessionId,
          title: existingMeta?.title || 'បញ្ជីវត្តមានអ្នកចូលរួមកិច្ចប្រជុំ',
          date: existingMeta?.date || '',
          updatedAtMs: now,
          isDeleted: true,
          deletedAtMs: now,
        },
        ...list,
      ];
  try {
    localStorage.setItem(`${LOCAL_STORAGE_PREFIX}${scope}_sessions_index`, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function restoreLocalSession(sessionId: string, scopeUid?: string | null): SessionListItem[] {
  const scope = normalizeScope(scopeUid);
  const existingMeta = loadLocalMeta(sessionId, scope);
  const now = Date.now();
  if (existingMeta) {
    try {
      localStorage.setItem(
        `${LOCAL_STORAGE_PREFIX}${scope}_meta_${sessionId}`,
        JSON.stringify({ ...existingMeta, isDeleted: false, updatedAtMs: now })
      );
    } catch {
      // Ignore storage errors
    }
  }
  const list = loadLocalSessionIndex(scope);
  const next = list.map((item) =>
    item.id === sessionId ? { ...item, isDeleted: false, deletedAtMs: undefined } : item
  );
  try {
    localStorage.setItem(`${LOCAL_STORAGE_PREFIX}${scope}_sessions_index`, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function permanentlyDeleteLocalSession(
  sessionId: string,
  scopeUid?: string | null
): SessionListItem[] {
  const scope = normalizeScope(scopeUid);
  try {
    localStorage.removeItem(`${LOCAL_STORAGE_PREFIX}${scope}_meta_${sessionId}`);
    localStorage.removeItem(`${LOCAL_STORAGE_PREFIX}${scope}_entries_${sessionId}`);
    localStorage.removeItem(`${LOCAL_STORAGE_PREFIX}${scope}_photos_${sessionId}`);
  } catch {
    // Ignore storage errors
  }
  const next = loadLocalSessionIndex(scope).filter((item) => item.id !== sessionId);
  try {
    localStorage.setItem(`${LOCAL_STORAGE_PREFIX}${scope}_sessions_index`, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function loadLocalEntries(sessionId: string, scopeUid?: string | null): AttendanceEntry[] {
  try {
    const scope = normalizeScope(scopeUid);
    const raw = localStorage.getItem(`${LOCAL_STORAGE_PREFIX}${scope}_entries_${sessionId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? dedupeEntriesById(parsed as AttendanceEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalEntries(
  sessionId: string,
  entries: AttendanceEntry[],
  scopeUid?: string | null
): void {
  try {
    const scope = normalizeScope(scopeUid);
    localStorage.setItem(
      `${LOCAL_STORAGE_PREFIX}${scope}_entries_${sessionId}`,
      JSON.stringify(dedupeEntriesById(entries))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalPhotos(sessionId: string, scopeUid?: string | null): AppendixPhoto[] {
  try {
    const scope = normalizeScope(scopeUid);
    const raw = localStorage.getItem(`${LOCAL_STORAGE_PREFIX}${scope}_photos_${sessionId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as AppendixPhoto[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalPhotos(
  sessionId: string,
  photos: AppendixPhoto[],
  scopeUid?: string | null
): void {
  try {
    const scope = normalizeScope(scopeUid);
    localStorage.setItem(
      `${LOCAL_STORAGE_PREFIX}${scope}_photos_${sessionId}`,
      JSON.stringify(photos)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalCustomRoles(scopeUid?: string | null): string[] {
  try {
    const scope = normalizeScope(scopeUid);
    const raw = localStorage.getItem(`${LOCAL_STORAGE_PREFIX}${scope}_custom_roles`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

export function saveLocalCustomRoles(roles: readonly string[], scopeUid?: string | null): void {
  try {
    const scope = normalizeScope(scopeUid);
    const deduped: string[] = [];
    const seen = new Set<string>();
    for (const r of roles) {
      const clean = r.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX);
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        deduped.push(clean);
      }
    }
    localStorage.setItem(
      `${LOCAL_STORAGE_PREFIX}${scope}_custom_roles`,
      JSON.stringify(deduped.slice(0, 100))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalRoleSortConfig(scopeUid?: string | null): {
  mode: 'count_desc' | 'alpha_asc' | 'hierarchy' | 'custom';
  customOrder: string[];
} {
  try {
    const scope = normalizeScope(scopeUid);
    const raw = localStorage.getItem(`${LOCAL_STORAGE_PREFIX}${scope}_role_sort_config`);
    if (!raw) return { mode: 'count_desc', customOrder: [] };
    const parsed = JSON.parse(raw) as { mode?: unknown; customOrder?: unknown };
    const validModes = new Set(['count_desc', 'alpha_asc', 'hierarchy', 'custom']);
    const mode =
      typeof parsed?.mode === 'string' && validModes.has(parsed.mode)
        ? (parsed.mode as 'count_desc' | 'alpha_asc' | 'hierarchy' | 'custom')
        : 'count_desc';
    const customOrder = Array.isArray(parsed?.customOrder)
      ? parsed.customOrder.filter(
          (item): item is string => typeof item === 'string' && item.trim().length > 0
        )
      : [];
    return { mode, customOrder };
  } catch {
    return { mode: 'count_desc', customOrder: [] };
  }
}

export function saveLocalRoleSortConfig(
  config: { mode: 'count_desc' | 'alpha_asc' | 'hierarchy' | 'custom'; customOrder: readonly string[] },
  scopeUid?: string | null
): void {
  try {
    const scope = normalizeScope(scopeUid);
    const deduped: string[] = [];
    const seen = new Set<string>();
    for (const role of config.customOrder) {
      const clean = role.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX);
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        deduped.push(clean);
      }
    }
    localStorage.setItem(
      `${LOCAL_STORAGE_PREFIX}${scope}_role_sort_config`,
      JSON.stringify({
        mode: config.mode,
        customOrder: deduped.slice(0, 150),
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function isSuperAdminEmail(email?: string | null): boolean {
  return Boolean(email && email.toLowerCase() === ADMIN_EMAIL.toLowerCase());
}

export async function checkIsAdminAccount(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (isSuperAdminEmail(user.email)) return true;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists() && snap.data()?.approved === true;
  } catch {
    return false;
  }
}

function mapAdminRequestDoc(uid: string, data: Record<string, unknown>): AdminAccessRequest {
  const rawStatus = String(data.status || 'pending');
  const status: AdminRequestStatus =
    rawStatus === 'approved' || rawStatus === 'rejected' ? rawStatus : 'pending';
  return {
    uid: String(data.uid || uid),
    email: String(data.email || ''),
    displayName: String(data.displayName || ''),
    organization: String(data.organization || ''),
    note: String(data.note || ''),
    status,
    reviewedBy: data.reviewedBy ? String(data.reviewedBy) : undefined,
    createdAtMs: timestampToMs(data.createdAt),
    updatedAtMs: timestampToMs(data.updatedAt),
  };
}

export function subscribeMyAdminStatus(
  user: User,
  callbacks: {
    onStatus: (info: {
      isApproved: boolean;
      isSuperAdmin: boolean;
      request: AdminAccessRequest | null;
    }) => void;
    onError?: (err: unknown) => void;
  }
): Unsubscribe {
  const superAdmin = isSuperAdminEmail(user.email);
  let adminDocApproved = superAdmin;
  let adminDocLoaded = superAdmin;
  let currentRequest: AdminAccessRequest | null = null;
  let reqDocLoaded = superAdmin;

  const emitIfReady = () => {
    if (!adminDocLoaded || !reqDocLoaded) return;
    const isApproved = superAdmin || adminDocApproved;
    callbacks.onStatus({
      isApproved,
      isSuperAdmin: superAdmin,
      request: currentRequest,
    });
  };

  if (superAdmin) {
    callbacks.onStatus({ isApproved: true, isSuperAdmin: true, request: null });
    return () => {};
  }

  const unsubAdmin = onSnapshot(
    doc(db, 'admins', user.uid),
    (snap) => {
      adminDocLoaded = true;
      adminDocApproved = snap.exists() && snap.data()?.approved === true;
      emitIfReady();
    },
    (err) => {
      adminDocLoaded = true;
      adminDocApproved = false;
      emitIfReady();
      callbacks.onError?.(err);
    }
  );

  const unsubReq = onSnapshot(
    doc(db, 'adminRequests', user.uid),
    (snap) => {
      reqDocLoaded = true;
      currentRequest = snap.exists()
        ? mapAdminRequestDoc(snap.id, snap.data() as Record<string, unknown>)
        : null;
      emitIfReady();
    },
    (err) => {
      reqDocLoaded = true;
      currentRequest = null;
      emitIfReady();
      callbacks.onError?.(err);
    }
  );

  return () => {
    unsubAdmin();
    unsubReq();
  };
}

export async function submitAdminAccessRequest(
  user: User,
  organization: string,
  note: string
): Promise<void> {
  const path = `adminRequests/${user.uid}`;
  const ref = doc(db, 'adminRequests', user.uid);
  const displayName = (user.displayName || user.email || 'Admin User').trim().slice(0, 120);
  const cleanOrg = organization.trim().slice(0, 200);
  const cleanNote = note.trim().slice(0, 500);
  try {
    const existing = await getDoc(ref).catch(() => null);
    if (existing && existing.exists()) {
      await updateDoc(ref, {
        displayName,
        organization: cleanOrg,
        note: cleanNote,
        status: 'pending',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: user.uid,
        email: (user.email || '').trim().slice(0, 200),
        displayName,
        organization: cleanOrg,
        note: cleanNote,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeAllAdminRequests(
  onRequests: (requests: AdminAccessRequest[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'adminRequests'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list: AdminAccessRequest[] = [];
      snap.forEach((docSnap) => {
        list.push(mapAdminRequestDoc(docSnap.id, docSnap.data() as Record<string, unknown>));
      });
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onRequests(list);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export function subscribeAllApprovedAdmins(
  onAdmins: (admins: AdminAccount[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'admins'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list: AdminAccount[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        if (d.approved === true) {
          list.push({
            uid: String(d.uid || docSnap.id),
            email: String(d.email || ''),
            displayName: String(d.displayName || ''),
            organization: String(d.organization || ''),
            approved: true,
            approvedBy: String(d.approvedBy || ''),
            createdAtMs: timestampToMs(d.createdAt),
            updatedAtMs: timestampToMs(d.updatedAt),
          });
        }
      });
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onAdmins(list);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function approveAdminRequest(
  superAdmin: User,
  req: AdminAccessRequest
): Promise<void> {
  const adminRef = doc(db, 'admins', req.uid);
  const reqRef = doc(db, 'adminRequests', req.uid);
  const existingAdmin = await getDoc(adminRef).catch(() => null);
  const batch = writeBatch(db);

  if (existingAdmin && existingAdmin.exists()) {
    batch.update(adminRef, {
      email: req.email.trim().slice(0, 200),
      displayName: req.displayName.trim().slice(0, 120),
      organization: req.organization.trim().slice(0, 200),
      approved: true,
      approvedBy: superAdmin.uid,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(adminRef, {
      uid: req.uid,
      email: req.email.trim().slice(0, 200),
      displayName: req.displayName.trim().slice(0, 120),
      organization: req.organization.trim().slice(0, 200),
      approved: true,
      approvedBy: superAdmin.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(reqRef, {
    status: 'approved',
    reviewedBy: (superAdmin.email || superAdmin.uid).slice(0, 200),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `admins/${req.uid}`);
  }
}

export async function rejectAdminRequest(
  superAdmin: User,
  req: AdminAccessRequest
): Promise<void> {
  const adminRef = doc(db, 'admins', req.uid);
  const reqRef = doc(db, 'adminRequests', req.uid);
  const existingAdmin = await getDoc(adminRef).catch(() => null);
  const batch = writeBatch(db);

  batch.update(reqRef, {
    status: 'rejected',
    reviewedBy: (superAdmin.email || superAdmin.uid).slice(0, 200),
    updatedAt: serverTimestamp(),
  });
  if (existingAdmin && existingAdmin.exists()) {
    batch.delete(adminRef);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `adminRequests/${req.uid}`);
  }
}

export async function revokeAdminAccount(
  superAdmin: User,
  admin: AdminAccount
): Promise<void> {
  const adminRef = doc(db, 'admins', admin.uid);
  const reqRef = doc(db, 'adminRequests', admin.uid);
  const existingReq = await getDoc(reqRef).catch(() => null);
  const batch = writeBatch(db);

  batch.delete(adminRef);
  if (existingReq && existingReq.exists()) {
    batch.update(reqRef, {
      status: 'rejected',
      reviewedBy: (superAdmin.email || superAdmin.uid).slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `admins/${admin.uid}`);
  }
}

function mapCloudSessionData(sessionId: string, data: Record<string, unknown>, ownerFallback: string): SessionMeta {
  return hydrateSessionMeta(
    sessionId,
    {
      ownerId: String(data.ownerId || ownerFallback),
      title: String(data.title || 'បញ្ជីវត្តមានអ្នកចូលរួមកិច្ចប្រជុំ'),
      reportTitle: String(data.reportTitle || ''),
      date: String(data.date || ''),
      organizerName: String(data.organizerName || ''),
      organizerRole: String(data.organizerRole || ''),
      organizerSignature: String(data.organizerSignature || ''),
      meetingReport: String(data.meetingReport || ''),
      institutionHeader: String(data.institutionHeader || ''),
      reportLocation: String(data.reportLocation || ''),
      reportReference: String(data.reportReference || ''),
      reportIntro: String(data.reportIntro || ''),
      reportObjectives: String(data.reportObjectives || ''),
      reportProcess: String(data.reportProcess || ''),
      reportStrengths: String(data.reportStrengths || ''),
      reportImprovements: String(data.reportImprovements || ''),
      reportChallenges: String(data.reportChallenges || ''),
      reportSolutions: String(data.reportSolutions || ''),
      reportSuggestions: String(data.reportSuggestions || ''),
      reportNextSteps: String(data.reportNextSteps || ''),
      reportConclusion: String(data.reportConclusion || ''),
      reportLunarDate: String(data.reportLunarDate || ''),
      reportSolarDate: String(data.reportSolarDate || ''),
      reportApprovalTitle: String(data.reportApprovalTitle || ''),
      reportApprovalName: String(data.reportApprovalName || ''),
      reportApprovalSignature: String(data.reportApprovalSignature || ''),
      reportReporterLabel: String(data.reportReporterLabel || ''),
      reportEnglishJson: String(data.reportEnglishJson || ''),
      isPublicCheckIn: data.isPublicCheckIn === undefined ? true : Boolean(data.isPublicCheckIn),
      allowParticipantViewList:
        data.allowParticipantViewList === undefined ? true : Boolean(data.allowParticipantViewList),
      checkInOpenAtMs: parseOptionalEpochMs(data.checkInOpenAtMs),
      checkInCloseAtMs: parseOptionalEpochMs(data.checkInCloseAtMs),
      viewListOpenAtMs: parseOptionalEpochMs(data.viewListOpenAtMs),
      viewListCloseAtMs: parseOptionalEpochMs(data.viewListCloseAtMs),
      isDeleted: Boolean(data.isDeleted ?? false),
      createdAtMs: timestampToMs(data.createdAt),
      updatedAtMs: timestampToMs(data.updatedAt),
    },
    ownerFallback
  );
}

export type PublicSessionFetchResult =
  | { status: 'ok'; meta: SessionMeta }
  | { status: 'closed' }
  | { status: 'not_found' };

function mapPublicSessionSnapshot(
  sessionId: string,
  data: Record<string, unknown>
): PublicSessionFetchResult {
  const isPublicCheckIn = Boolean(data.isPublicCheckIn);
  const allowParticipantViewList =
    data.allowParticipantViewList === undefined ? true : Boolean(data.allowParticipantViewList);
  if (!isPublicCheckIn && !allowParticipantViewList) {
    return { status: 'closed' };
  }
  return {
    status: 'ok',
    meta: hydrateSessionMeta(
      sessionId,
      {
        ownerId: String(data.ownerId || ''),
        title: String(data.title || 'បញ្ជីវត្តមានអ្នកចូលរួមកិច្ចប្រជុំ'),
        reportTitle: String(data.reportTitle || ''),
        reportLocation: String(data.reportLocation || ''),
        date: String(data.date || ''),
        isPublicCheckIn,
        allowParticipantViewList,
        checkInOpenAtMs: parseOptionalEpochMs(data.checkInOpenAtMs),
        checkInCloseAtMs: parseOptionalEpochMs(data.checkInCloseAtMs),
        viewListOpenAtMs: parseOptionalEpochMs(data.viewListOpenAtMs),
        viewListCloseAtMs: parseOptionalEpochMs(data.viewListCloseAtMs),
        createdAtMs: timestampToMs(data.createdAt),
        updatedAtMs: timestampToMs(data.updatedAt),
      },
      String(data.ownerId || '')
    ),
  };
}

// Firestore Cloud Helpers (strictly respecting firebase-blueprint.json & firestore.rules)
export async function fetchPublicCloudSession(
  sessionId: string
): Promise<PublicSessionFetchResult> {
  try {
    const snap = await getDoc(doc(db, 'sessions', sessionId));
    if (!snap.exists()) return { status: 'not_found' };
    return mapPublicSessionSnapshot(snap.id, snap.data() as Record<string, unknown>);
  } catch (err) {
    const code = (err as { code?: string } | null)?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    if (code === 'permission-denied' || msg.includes('Missing or insufficient permissions')) {
      return { status: 'closed' };
    }
    return { status: 'not_found' };
  }
}

export function subscribePublicCloudSession(
  sessionId: string,
  onResult: (result: PublicSessionFetchResult) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'sessions', sessionId),
    (snap) => {
      if (!snap.exists()) {
        onResult({ status: 'not_found' });
        return;
      }
      onResult(mapPublicSessionSnapshot(snap.id, snap.data() as Record<string, unknown>));
    },
    (err) => {
      const code = (err as { code?: string } | null)?.code || '';
      const msg = err instanceof Error ? err.message : String(err);
      if (code === 'permission-denied' || msg.includes('Missing or insufficient permissions')) {
        onResult({ status: 'closed' });
        return;
      }
      onResult({ status: 'not_found' });
    }
  );
}

export type EnsureCloudSessionResult =
  | { status: 'ok'; meta: SessionMeta }
  | { status: 'foreign_owner'; ownerId: string };

export async function ensureCloudSession(
  sessionId: string,
  user: User,
  seedMeta: SessionMeta
): Promise<EnsureCloudSessionResult> {
  const path = `sessions/${sessionId}`;
  const docRef = doc(db, 'sessions', sessionId);
  const isTransientCloudError = (err: unknown): boolean => {
    const code = (err as { code?: string } | null)?.code || '';
    const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    return (
      code === 'unavailable' ||
      code === 'deadline-exceeded' ||
      msg.includes('client is offline') ||
      msg.includes('could not reach cloud firestore')
    );
  };
  try {
    let snap;
    try {
      snap = await getDoc(docRef);
    } catch (readErr) {
      if (isTransientCloudError(readErr)) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        try {
          snap = await getDoc(docRef);
        } catch (retryErr) {
          const retryCode = (retryErr as { code?: string } | null)?.code || '';
          const retryMsg = retryErr instanceof Error ? retryErr.message : String(retryErr);
          if (retryCode === 'permission-denied' || retryMsg.includes('Missing or insufficient permissions')) {
            return { status: 'foreign_owner', ownerId: 'other' };
          }
          throw retryErr;
        }
      } else {
        const code = (readErr as { code?: string } | null)?.code || '';
        const msg = readErr instanceof Error ? readErr.message : String(readErr);
        if (code === 'permission-denied' || msg.includes('Missing or insufficient permissions')) {
          return { status: 'foreign_owner', ownerId: 'other' };
        }
        throw readErr;
      }
    }

    if (snap.exists()) {
      const data = snap.data() as Record<string, unknown>;
      const existingOwner = String(data.ownerId || '');
      if (existingOwner && existingOwner !== user.uid) {
        return { status: 'foreign_owner', ownerId: existingOwner };
      }
      return {
        status: 'ok',
        meta: mapCloudSessionData(snap.id, data, user.uid),
      };
    }

    const sanitized = sanitizeSessionMetaForSave(seedMeta);
    await setDoc(docRef, {
      ownerId: user.uid,
      title: sanitized.title,
      reportTitle: sanitized.reportTitle,
      date: sanitized.date,
      organizerName: sanitized.organizerName,
      organizerRole: sanitized.organizerRole,
      organizerSignature: sanitized.organizerSignature,
      meetingReport: sanitized.meetingReport,
      institutionHeader: sanitized.institutionHeader,
      reportLocation: sanitized.reportLocation,
      reportReference: sanitized.reportReference,
      reportIntro: sanitized.reportIntro,
      reportObjectives: sanitized.reportObjectives,
      reportProcess: sanitized.reportProcess,
      reportStrengths: sanitized.reportStrengths,
      reportImprovements: sanitized.reportImprovements,
      reportChallenges: sanitized.reportChallenges,
      reportSolutions: sanitized.reportSolutions,
      reportSuggestions: sanitized.reportSuggestions,
      reportNextSteps: sanitized.reportNextSteps,
      reportConclusion: sanitized.reportConclusion,
      reportLunarDate: sanitized.reportLunarDate,
      reportSolarDate: sanitized.reportSolarDate,
      reportApprovalTitle: sanitized.reportApprovalTitle,
      reportApprovalName: sanitized.reportApprovalName,
      reportApprovalSignature: sanitized.reportApprovalSignature,
      reportReporterLabel: sanitized.reportReporterLabel,
      reportEnglishJson: sanitized.reportEnglishJson,
      isPublicCheckIn: Boolean(sanitized.isPublicCheckIn),
      allowParticipantViewList: sanitized.allowParticipantViewList ?? true,
      checkInOpenAtMs: parseOptionalEpochMs(sanitized.checkInOpenAtMs),
      checkInCloseAtMs: parseOptionalEpochMs(sanitized.checkInCloseAtMs),
      viewListOpenAtMs: parseOptionalEpochMs(sanitized.viewListOpenAtMs),
      viewListCloseAtMs: parseOptionalEpochMs(sanitized.viewListCloseAtMs),
      isDeleted: Boolean(sanitized.isDeleted),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { status: 'ok', meta: { ...sanitized, ownerId: user.uid } };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

const UPDATABLE_SESSION_KEYS = new Set<keyof SessionMeta>([
  'title',
  'reportTitle',
  'date',
  'organizerName',
  'organizerRole',
  'organizerSignature',
  'meetingReport',
  'institutionHeader',
  'reportLocation',
  'reportReference',
  'reportIntro',
  'reportObjectives',
  'reportProcess',
  'reportStrengths',
  'reportImprovements',
  'reportChallenges',
  'reportSolutions',
  'reportSuggestions',
  'reportNextSteps',
  'reportConclusion',
  'reportLunarDate',
  'reportSolarDate',
  'reportApprovalTitle',
  'reportApprovalName',
  'reportApprovalSignature',
  'reportReporterLabel',
  'reportEnglishJson',
  'isPublicCheckIn',
  'allowParticipantViewList',
  'checkInOpenAtMs',
  'checkInCloseAtMs',
  'viewListOpenAtMs',
  'viewListCloseAtMs',
  'isDeleted',
]);

function getFirestoreErrorCodeAndMessage(error: unknown): { code: string; message: string } {
  const code = String((error as { code?: unknown } | null)?.code || '').toLowerCase();
  const message = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return { code, message };
}

function isNotFoundFirestoreError(error: unknown): boolean {
  const { code, message } = getFirestoreErrorCodeAndMessage(error);
  return code === 'not-found' || message.includes('no document to update') || message.includes('not-found');
}

function isTransientFirestoreError(error: unknown): boolean {
  const { code, message } = getFirestoreErrorCodeAndMessage(error);
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'aborted' ||
    code === 'internal' ||
    message.includes('unavailable') ||
    message.includes('offline') ||
    message.includes('network') ||
    message.includes('failed to fetch') ||
    message.includes('timed out')
  );
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function buildSessionUpdatePayload(
  meta: SessionMeta,
  patch?: Partial<SessionMeta>,
  existingData?: Record<string, unknown>
): Record<string, unknown> {
  const sanitized = sanitizeSessionMetaForSave(meta);

  const fullPayload: Record<string, unknown> = {
    title: sanitized.title,
    reportTitle: sanitized.reportTitle,
    date: sanitized.date,
    organizerName: sanitized.organizerName,
    organizerRole: sanitized.organizerRole,
    organizerSignature: sanitized.organizerSignature,
    meetingReport: sanitized.meetingReport,
    institutionHeader: sanitized.institutionHeader,
    reportLocation: sanitized.reportLocation,
    reportReference: sanitized.reportReference,
    reportIntro: sanitized.reportIntro,
    reportObjectives: sanitized.reportObjectives,
    reportProcess: sanitized.reportProcess,
    reportStrengths: sanitized.reportStrengths,
    reportImprovements: sanitized.reportImprovements,
    reportChallenges: sanitized.reportChallenges,
    reportSolutions: sanitized.reportSolutions,
    reportSuggestions: sanitized.reportSuggestions,
    reportNextSteps: sanitized.reportNextSteps,
    reportConclusion: sanitized.reportConclusion,
    reportLunarDate: sanitized.reportLunarDate,
    reportSolarDate: sanitized.reportSolarDate,
    reportApprovalTitle: sanitized.reportApprovalTitle,
    reportApprovalName: sanitized.reportApprovalName,
    reportApprovalSignature: sanitized.reportApprovalSignature,
    reportReporterLabel: sanitized.reportReporterLabel,
    reportEnglishJson: sanitized.reportEnglishJson,
    isPublicCheckIn: Boolean(sanitized.isPublicCheckIn),
    allowParticipantViewList: sanitized.allowParticipantViewList ?? true,
    checkInOpenAtMs: parseOptionalEpochMs(sanitized.checkInOpenAtMs),
    checkInCloseAtMs: parseOptionalEpochMs(sanitized.checkInCloseAtMs),
    viewListOpenAtMs: parseOptionalEpochMs(sanitized.viewListOpenAtMs),
    viewListCloseAtMs: parseOptionalEpochMs(sanitized.viewListCloseAtMs),
    isDeleted: Boolean(sanitized.isDeleted),
  };

  let payload: Record<string, unknown>;
  if (patch && Object.keys(patch).length > 0) {
    payload = {};
    for (const key of Object.keys(patch) as Array<keyof SessionMeta>) {
      if (UPDATABLE_SESSION_KEYS.has(key) && key in fullPayload) {
        const nextVal = fullPayload[key];
        if (!existingData || !(key in existingData) || existingData[key] !== nextVal) {
          payload[key] = nextVal;
        }
      }
    }
  } else if (existingData) {
    payload = {};
    for (const key of Object.keys(fullPayload)) {
      if (!(key in existingData) || existingData[key] !== fullPayload[key]) {
        payload[key] = fullPayload[key];
      }
    }
  } else {
    payload = { ...fullPayload };
  }
  return payload;
}

function summarizePayloadForDiagnostic(payload: Record<string, unknown>): Record<string, string> {
  const summary: Record<string, string> = {};
  for (const [key, val] of Object.entries(payload)) {
    if (key === 'updatedAt') {
      summary[key] = 'serverTimestamp';
    } else if (typeof val === 'string') {
      summary[key] = `string(len=${val.length})`;
    } else if (typeof val === 'number') {
      summary[key] = `number(${Number.isFinite(val) ? val : 'non-finite'})`;
    } else if (typeof val === 'boolean') {
      summary[key] = `boolean(${val})`;
    } else {
      summary[key] = typeof val;
    }
  }
  return summary;
}

function buildFullSessionCreatePayload(
  meta: SessionMeta,
  ownerId: string
): Record<string, unknown> {
  return {
    ...buildSessionUpdatePayload(meta),
    ownerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export async function updateCloudSessionMeta(
  sessionId: string,
  meta: SessionMeta,
  patch?: Partial<SessionMeta>
): Promise<void> {
  const path = `sessions/${sessionId}`;
  const docRef = doc(db, 'sessions', sessionId);
  const dataPayload = buildSessionUpdatePayload(meta, patch);
  if (Object.keys(dataPayload).length === 0) return;

  const payload: Record<string, unknown> = {
    ...dataPayload,
    updatedAt: serverTimestamp(),
  };

  const tryCreateIfMissingOwner = async (): Promise<boolean> => {
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified) return false;
    const owner = meta.ownerId;
    if (owner && owner !== 'local' && owner !== 'guest' && owner !== currentUser.uid) {
      return false;
    }
    await setDoc(docRef, buildFullSessionCreatePayload(meta, currentUser.uid));
    return true;
  };

  const isPermissionDeniedFirestoreError = (error: unknown): boolean => {
    const { code, message } = getFirestoreErrorCodeAndMessage(error);
    return (
      code === 'permission-denied' ||
      message.includes('missing or insufficient permissions') ||
      message.includes('permission-denied')
    );
  };

  const writeAttempt = async (): Promise<void> => {
    try {
      await updateDoc(docRef, payload);
    } catch (err) {
      if (isNotFoundFirestoreError(err)) {
        const created = await tryCreateIfMissingOwner();
        if (created) return;
      } else if (isPermissionDeniedFirestoreError(err)) {
        const snap = await getDoc(docRef).catch(() => null);
        if (snap && !snap.exists()) {
          const created = await tryCreateIfMissingOwner();
          if (created) return;
        } else if (snap && snap.exists()) {
          const data = snap.data() as Record<string, unknown>;
          const currentUser = auth.currentUser;
          const ownerMatches = Boolean(currentUser && data.ownerId === currentUser.uid);
          const minimalPayload = buildSessionUpdatePayload(meta, patch, data);
          const retryPayload: Record<string, unknown> =
            Object.keys(minimalPayload).length > 0
              ? { ...minimalPayload, updatedAt: serverTimestamp() }
              : payload;
          const unexpectedKeys = Object.keys(data).filter(
            (k) =>
              k !== 'ownerId' &&
              k !== 'createdAt' &&
              k !== 'updatedAt' &&
              !UPDATABLE_SESSION_KEYS.has(k as keyof SessionMeta)
          );
          if (ownerMatches && currentUser) {
            try {
              await currentUser.getIdToken(true);
              await updateDoc(docRef, retryPayload);
              return;
            } catch (retryErr) {
              const { code } = getFirestoreErrorCodeAndMessage(retryErr);
              console.error(
                'Session update permission diagnostic:',
                JSON.stringify({
                  sessionId,
                  retryErrorCode: code,
                  ownerMatches,
                  existingKeyCount: Object.keys(data).length,
                  unexpectedKeys,
                  hasCreatedAtTimestamp: data.createdAt instanceof Timestamp,
                  hasUpdatedAtTimestamp: data.updatedAt instanceof Timestamp,
                  emailVerified: currentUser.emailVerified,
                  payloadSummary: summarizePayloadForDiagnostic(retryPayload),
                })
              );
              throw retryErr;
            }
          }
          console.error(
            'Session update permission mismatch:',
            JSON.stringify({
              sessionId,
              ownerMatches,
              existingKeyCount: Object.keys(data).length,
              unexpectedKeys,
              hasCreatedAtTimestamp: data.createdAt instanceof Timestamp,
              hasUpdatedAtTimestamp: data.updatedAt instanceof Timestamp,
              payloadSummary: summarizePayloadForDiagnostic(payload),
            })
          );
        }
      }
      throw err;
    }
  };

  try {
    await writeAttempt();
  } catch (error) {
    if (isTransientFirestoreError(error)) {
      await sleepMs(1000);
      try {
        await writeAttempt();
        return;
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.UPDATE, path);
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setCloudSessionDeleted(
  sessionId: string,
  isDeleted: boolean
): Promise<void> {
  const path = `sessions/${sessionId}`;
  try {
    await updateDoc(doc(db, 'sessions', sessionId), {
      isDeleted: Boolean(isDeleted),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isNotFoundFirestoreError(error)) return;
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudSessionPermanently(sessionId: string): Promise<void> {
  const path = `sessions/${sessionId}`;
  try {
    await deleteDoc(doc(db, 'sessions', sessionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function duplicateCloudSession(params: {
  sourceSessionId: string;
  newSessionId: string;
  user: User;
  fallbackMeta: SessionMeta;
  fallbackEntries: readonly AttendanceEntry[];
  fallbackPhotos: readonly AppendixPhoto[];
  title?: string;
  copySuffix?: string;
  includeEntries: boolean;
  includePhotos: boolean;
}): Promise<{ meta: SessionMeta; entries: AttendanceEntry[]; photos: AppendixPhoto[] }> {
  const {
    sourceSessionId,
    newSessionId,
    user,
    fallbackMeta,
    fallbackEntries,
    fallbackPhotos,
    title,
    copySuffix,
    includeEntries,
    includePhotos,
  } = params;
  const newSessionPath = `sessions/${newSessionId}`;
  let currentStep: 'read_source' | 'create_session' | 'copy_entries' | 'copy_photos' = 'read_source';
  let currentPath = newSessionPath;
  let createFieldCount = 0;
  let entryCount = 0;
  let photoCount = 0;

  try {
    // 1. Read authoritative source session metadata when available
    const sourceMeta = (await fetchCloudSessionMeta(sourceSessionId)) || fallbackMeta;

    // 2. Read authoritative source entries if requested
    let sourceEntries: AttendanceEntry[] = [];
    if (includeEntries) {
      try {
        const entriesSnap = await getDocs(
          query(
            collection(db, 'sessions', sourceSessionId, 'entries'),
            where('sessionOwnerId', '==', user.uid),
            limit(500)
          )
        );
        entriesSnap.forEach((docSnap) => {
          const d = docSnap.data();
          sourceEntries.push({
            id: docSnap.id,
            sessionId: sourceSessionId,
            sessionOwnerId: String(d.sessionOwnerId || user.uid),
            submittedBy: String(d.submittedBy || user.uid),
            fullName: String(d.fullName || ''),
            gender: d.gender === 'ស្រី' ? 'ស្រី' : 'ប្រុស',
            role: String(d.role || ''),
            phone: String(d.phone || ''),
            signature: String(d.signature || ''),
            createdAtMs: timestampToMs(d.createdAt),
            updatedAtMs: timestampToMs(d.updatedAt),
          });
        });
      } catch {
        // Fallback to local entries when cloud read fails
      }
      if (sourceEntries.length === 0 && fallbackEntries.length > 0) {
        sourceEntries = [...fallbackEntries];
      }
    }

    // 3. Read authoritative source photos if requested
    let sourcePhotos: AppendixPhoto[] = [];
    if (includePhotos) {
      try {
        const photosSnap = await getDocs(
          query(
            collection(db, 'sessions', sourceSessionId, 'photos'),
            where('ownerId', '==', user.uid),
            limit(100)
          )
        );
        photosSnap.forEach((docSnap) => {
          const d = docSnap.data();
          sourcePhotos.push({
            id: docSnap.id,
            sessionId: sourceSessionId,
            ownerId: String(d.ownerId || user.uid),
            dataUrl: String(d.dataUrl || ''),
            caption: String(d.caption || ''),
            createdAtMs: timestampToMs(d.createdAt),
          });
        });
      } catch {
        // Fallback to local photos when cloud read fails
      }
      if (sourcePhotos.length === 0 && fallbackPhotos.length > 0) {
        sourcePhotos = [...fallbackPhotos];
      }
    }

    const nowMs = Date.now();
    const newMeta = buildDuplicatedSessionMeta(sourceMeta, newSessionId, user.uid, {
      title,
      copySuffix,
      nowMs,
    });
    const newEntries = includeEntries
      ? buildDuplicatedEntries(sourceEntries, newSessionId, user.uid, user.uid, { nowMs })
      : [];
    const newPhotos = includePhotos
      ? buildDuplicatedPhotos(sourcePhotos, newSessionId, user.uid, { nowMs })
      : [];
    entryCount = newEntries.length;
    photoCount = newPhotos.length;

    // 4. Commit compact parent session doc FIRST so firestore.rules exists()/get() checks pass for subcollections
    currentStep = 'create_session';
    currentPath = newSessionPath;
    const sessionCreatePayload: Record<string, unknown> = {
      ownerId: user.uid,
      title: newMeta.title,
      date: newMeta.date,
      isPublicCheckIn: false,
      allowParticipantViewList: false,
      isDeleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const optionalStringKeys: readonly (keyof SessionMeta)[] = [
      'reportTitle',
      'organizerName',
      'organizerRole',
      'organizerSignature',
      'meetingReport',
      'institutionHeader',
      'reportLocation',
      'reportReference',
      'reportIntro',
      'reportObjectives',
      'reportProcess',
      'reportStrengths',
      'reportImprovements',
      'reportChallenges',
      'reportSolutions',
      'reportSuggestions',
      'reportNextSteps',
      'reportConclusion',
      'reportLunarDate',
      'reportSolarDate',
      'reportApprovalTitle',
      'reportApprovalName',
      'reportApprovalSignature',
      'reportReporterLabel',
      'reportEnglishJson',
    ];
    for (const key of optionalStringKeys) {
      const value = newMeta[key];
      if (typeof value === 'string' && value.length > 0) {
        sessionCreatePayload[key] = value;
      }
    }
    createFieldCount = Object.keys(sessionCreatePayload).length;
    await setDoc(doc(db, 'sessions', newSessionId), sessionCreatePayload);

    // 5. Write each cloned entry + matching private publicEntry in a 2-op atomic batch
    // (avoids hitting Firestore security-rules per-batch get()/exists() evaluation limits)
    currentStep = 'copy_entries';
    const ENTRY_PARALLEL_CHUNK = 4;
    for (let i = 0; i < newEntries.length; i += ENTRY_PARALLEL_CHUNK) {
      const chunk = newEntries.slice(i, i + ENTRY_PARALLEL_CHUNK);
      await Promise.all(
        chunk.map((entry) => {
          currentPath = `sessions/${newSessionId}/entries/${entry.id}`;
          const batch = writeBatch(db);
          batch.set(doc(db, 'sessions', newSessionId, 'entries', entry.id), {
            sessionId: newSessionId,
            sessionOwnerId: user.uid,
            submittedBy: user.uid,
            fullName: entry.fullName,
            gender: entry.gender,
            role: entry.role,
            phone: entry.phone,
            signature: entry.signature,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'sessions', newSessionId, 'publicEntries', entry.id), {
            sessionId: newSessionId,
            sessionOwnerId: user.uid,
            isPublicCheckIn: false,
            allowParticipantViewList: false,
            fullName: entry.fullName,
            gender: entry.gender,
            role: entry.role,
            signature: entry.signature,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return batch.commit();
        })
      );
    }

    // 6. Write cloned photos in small parallel chunks (base64 payloads can be up to 450KB each)
    currentStep = 'copy_photos';
    const PHOTO_CHUNK = 3;
    for (let i = 0; i < newPhotos.length; i += PHOTO_CHUNK) {
      const chunk = newPhotos.slice(i, i + PHOTO_CHUNK);
      await Promise.all(
        chunk.map((photo) => {
          currentPath = `sessions/${newSessionId}/photos/${photo.id}`;
          return setDoc(doc(db, 'sessions', newSessionId, 'photos', photo.id), {
            sessionId: newSessionId,
            ownerId: user.uid,
            dataUrl: photo.dataUrl,
            caption: photo.caption,
            createdAt: serverTimestamp(),
          });
        })
      );
    }

    return { meta: newMeta, entries: newEntries, photos: newPhotos };
  } catch (error) {
    const code = (error as { code?: string } | null)?.code || '';
    console.error(
      'Duplicate session diagnostic:',
      JSON.stringify({
        step: currentStep,
        path: currentPath,
        code,
        createFieldCount,
        entryCount,
        photoCount,
        emailVerified: user.emailVerified,
      })
    );
    handleFirestoreError(error, OperationType.WRITE, currentPath);
  }
}

export async function createCloudEntry(
  sessionId: string,
  entry: AttendanceEntry,
  isPublicCheckIn = true,
  allowParticipantViewList = true
): Promise<void> {
  const path = `sessions/${sessionId}/entries/${entry.id}`;
  try {
    const batch = writeBatch(db);
    const fullName = entry.fullName.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX);
    const role = entry.role.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX);

    const signature = entry.signature.slice(0, BLUEPRINT_LIMITS.SIGNATURE_MAX);

    batch.set(doc(db, 'sessions', sessionId, 'entries', entry.id), {
      sessionId,
      sessionOwnerId: entry.sessionOwnerId,
      submittedBy: entry.submittedBy,
      fullName,
      gender: entry.gender,
      role,
      phone: entry.phone.trim().slice(0, BLUEPRINT_LIMITS.PHONE_MAX),
      signature,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'sessions', sessionId, 'publicEntries', entry.id), {
      sessionId,
      sessionOwnerId: entry.sessionOwnerId,
      isPublicCheckIn: Boolean(isPublicCheckIn),
      allowParticipantViewList: Boolean(allowParticipantViewList),
      fullName,
      gender: entry.gender,
      role,
      signature,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudEntry(
  sessionId: string,
  entry: AttendanceEntry,
  isPublicCheckIn = true,
  allowParticipantViewList = true
): Promise<void> {
  const path = `sessions/${sessionId}/entries/${entry.id}`;
  try {
    const fullName = entry.fullName.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX);
    const role = entry.role.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX);
    const pubRef = doc(db, 'sessions', sessionId, 'publicEntries', entry.id);
    const pubSnap = await getDoc(pubRef).catch(() => null);

    const signature = entry.signature.slice(0, BLUEPRINT_LIMITS.SIGNATURE_MAX);
    const batch = writeBatch(db);
    batch.update(doc(db, 'sessions', sessionId, 'entries', entry.id), {
      fullName,
      gender: entry.gender,
      role,
      phone: entry.phone.trim().slice(0, BLUEPRINT_LIMITS.PHONE_MAX),
      signature,
      updatedAt: serverTimestamp(),
    });

    if (pubSnap && pubSnap.exists()) {
      batch.update(pubRef, {
        fullName,
        gender: entry.gender,
        role,
        signature,
        isPublicCheckIn: Boolean(isPublicCheckIn),
        allowParticipantViewList: Boolean(allowParticipantViewList),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(pubRef, {
        sessionId,
        sessionOwnerId: entry.sessionOwnerId,
        isPublicCheckIn: Boolean(isPublicCheckIn),
        allowParticipantViewList: Boolean(allowParticipantViewList),
        fullName,
        gender: entry.gender,
        role,
        signature,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function batchUpdateCloudEntriesRole(
  sessionId: string,
  updatedEntries: readonly AttendanceEntry[],
  isPublicCheckIn = true,
  allowParticipantViewList = true
): Promise<void> {
  if (updatedEntries.length === 0) return;
  const path = `sessions/${sessionId}/entries`;
  try {
    const CHUNK_SIZE = 150; // 2 writes per entry = 300 ops (< 500 batch limit)
    for (let i = 0; i < updatedEntries.length; i += CHUNK_SIZE) {
      const chunk = updatedEntries.slice(i, i + CHUNK_SIZE);
      const pubSnaps = await Promise.all(
        chunk.map((entry) =>
          getDoc(doc(db, 'sessions', sessionId, 'publicEntries', entry.id)).catch(() => null)
        )
      );
      const batch = writeBatch(db);
      chunk.forEach((entry, idx) => {
        const cleanRole = entry.role.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX);
        const fullName = entry.fullName.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX);
        batch.update(doc(db, 'sessions', sessionId, 'entries', entry.id), {
          role: cleanRole,
          updatedAt: serverTimestamp(),
        });
        const pubRef = doc(db, 'sessions', sessionId, 'publicEntries', entry.id);
        const pubSnap = pubSnaps[idx];
        if (pubSnap && pubSnap.exists()) {
          batch.update(pubRef, {
            role: cleanRole,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(pubRef, {
            sessionId,
            sessionOwnerId: entry.sessionOwnerId,
            isPublicCheckIn: Boolean(isPublicCheckIn),
            allowParticipantViewList: Boolean(allowParticipantViewList),
            fullName,
            gender: entry.gender,
            role: cleanRole,
            signature: entry.signature.slice(0, BLUEPRINT_LIMITS.SIGNATURE_MAX),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudEntry(sessionId: string, entryId: string): Promise<void> {
  const path = `sessions/${sessionId}/entries/${entryId}`;
  try {
    const pubRef = doc(db, 'sessions', sessionId, 'publicEntries', entryId);
    let pubReadFailed = false;
    let pubExists = false;
    try {
      // Read from server first so stale offline cache never causes us to skip deleting publicEntries
      const pubSnap = await getDocFromServer(pubRef);
      pubExists = pubSnap.exists();
    } catch {
      try {
        const cacheSnap = await getDoc(pubRef);
        pubExists = cacheSnap.exists();
        if (!pubExists) pubReadFailed = true;
      } catch {
        pubReadFailed = true;
      }
    }
    const batch = writeBatch(db);
    batch.delete(doc(db, 'sessions', sessionId, 'entries', entryId));
    if (pubExists) {
      batch.delete(pubRef);
    }
    await batch.commit();
    if (pubReadFailed) {
      // Best-effort cleanup so a transient read failure never leaves a deleted guest row behind
      await deleteDoc(pubRef).catch(() => undefined);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function pruneOrphanPublicEntries(
  sessionId: string,
  sessionOwnerId: string,
  activeEntryIds: readonly string[]
): Promise<number> {
  if (!sessionId || !sessionOwnerId) return 0;
  try {
    const validIds = new Set(activeEntryIds);
    const pubQuery = query(
      collection(db, 'sessions', sessionId, 'publicEntries'),
      where('sessionOwnerId', '==', sessionOwnerId)
    );
    const pubSnap = await getDocs(pubQuery);
    if (pubSnap.empty) return 0;

    const candidateDocs = pubSnap.docs.filter((docSnap) => !validIds.has(docSnap.id));
    if (candidateDocs.length === 0) return 0;

    // Confirm on server that each candidate truly does not exist in `entries`
    // so a concurrent guest submission can never be pruned accidentally.
    const verifiedChecks = await Promise.all(
      candidateDocs.map(async (docSnap) => {
        try {
          const entrySnap = await getDocFromServer(
            doc(db, 'sessions', sessionId, 'entries', docSnap.id)
          );
          return entrySnap.exists() ? null : docSnap.ref;
        } catch {
          return null;
        }
      })
    );
    const orphanRefs = verifiedChecks.filter((ref): ref is NonNullable<typeof ref> => ref !== null);

    if (orphanRefs.length === 0) return 0;

    const CHUNK_SIZE = 400;
    for (let i = 0; i < orphanRefs.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const ref of orphanRefs.slice(i, i + CHUNK_SIZE)) {
        batch.delete(ref);
      }
      await batch.commit();
    }
    return orphanRefs.length;
  } catch {
    // Non-fatal orphan cleanup
    return 0;
  }
}

export async function syncPublicEntriesAccessFlags(
  sessionId: string,
  sessionOwnerId: string,
  isPublicCheckIn: boolean,
  allowParticipantViewList: boolean
): Promise<void> {
  try {
    const pubQuery = query(
      collection(db, 'sessions', sessionId, 'publicEntries'),
      where('sessionOwnerId', '==', sessionOwnerId)
    );
    const snap = await getDocs(pubQuery);
    if (snap.empty) return;
    const batch = writeBatch(db);
    let pending = 0;
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (
        Boolean(d.isPublicCheckIn) !== Boolean(isPublicCheckIn) ||
        Boolean(d.allowParticipantViewList) !== Boolean(allowParticipantViewList)
      ) {
        batch.update(docSnap.ref, {
          isPublicCheckIn: Boolean(isPublicCheckIn),
          allowParticipantViewList: Boolean(allowParticipantViewList),
          updatedAt: serverTimestamp(),
        });
        pending += 1;
      }
    });
    if (pending > 0) {
      await batch.commit();
    }
  } catch {
    // Non-fatal access flag sync
  }
}

export async function syncPublicEntriesBackfill(
  sessionId: string,
  isPublicCheckIn: boolean,
  allowParticipantViewList: boolean,
  entries: readonly AttendanceEntry[],
  options?: {
    sessionOwnerId?: string;
    pruneOrphans?: boolean;
  }
): Promise<void> {
  try {
    if (options?.pruneOrphans && options?.sessionOwnerId) {
      await pruneOrphanPublicEntries(
        sessionId,
        options.sessionOwnerId,
        entries.map((entry) => entry.id)
      );
    }
    if (entries.length === 0) return;

    const CHUNK_SIZE = 200;
    for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
      const chunk = entries.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      let pending = 0;
      const pubSnaps = await Promise.all(
        chunk.map((entry) =>
          getDoc(doc(db, 'sessions', sessionId, 'publicEntries', entry.id)).catch(() => null)
        )
      );
      chunk.forEach((entry, idx) => {
        const pubRef = doc(db, 'sessions', sessionId, 'publicEntries', entry.id);
        const pubSnap = pubSnaps[idx];
        const fullName = entry.fullName.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX);
        const role = entry.role.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX);
        const entrySig = entry.signature.slice(0, BLUEPRINT_LIMITS.SIGNATURE_MAX);
        if (!pubSnap || !pubSnap.exists()) {
          batch.set(pubRef, {
            sessionId,
            sessionOwnerId: entry.sessionOwnerId,
            isPublicCheckIn: Boolean(isPublicCheckIn),
            allowParticipantViewList: Boolean(allowParticipantViewList),
            fullName,
            gender: entry.gender,
            role,
            signature: entrySig,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          pending += 1;
        } else {
          const d = pubSnap.data();
          const needsFlags =
            d.allowParticipantViewList === undefined ||
            Boolean(d.isPublicCheckIn) !== Boolean(isPublicCheckIn) ||
            Boolean(d.allowParticipantViewList) !== Boolean(allowParticipantViewList);
          const needsName = String(d.fullName || '') !== fullName;
          const needsGender = (d.gender === 'ស្រី' ? 'ស្រី' : 'ប្រុស') !== entry.gender;
          const needsRole = String(d.role || '') !== role;
          const needsSig = String(d.signature || '') !== entrySig;
          if (needsFlags || needsName || needsGender || needsRole || needsSig) {
            const patch: Record<string, unknown> = {
              isPublicCheckIn: Boolean(isPublicCheckIn),
              allowParticipantViewList: Boolean(allowParticipantViewList),
              updatedAt: serverTimestamp(),
            };
            if (needsName) patch.fullName = fullName;
            if (needsGender) patch.gender = entry.gender;
            if (needsRole) patch.role = role;
            if (needsSig) patch.signature = entrySig;
            batch.update(pubRef, patch);
            pending += 1;
          }
        }
      });
      if (pending > 0) {
        await batch.commit();
      }
    }
  } catch {
    // Non-fatal background backfill
  }
}

export function subscribePublicCloudEntries(
  sessionId: string,
  onEntries: (entries: AttendanceEntry[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const pubQuery = query(
    collection(db, 'sessions', sessionId, 'publicEntries'),
    where('allowParticipantViewList', '==', true)
  );
  return onSnapshot(
    pubQuery,
    (snap) => {
      const items: AttendanceEntry[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        items.push({
          id: docSnap.id,
          sessionId: String(d.sessionId || sessionId),
          sessionOwnerId: String(d.sessionOwnerId || ''),
          submittedBy: 'public_qr',
          fullName: String(d.fullName || ''),
          gender: d.gender === 'ស្រី' ? 'ស្រី' : 'ប្រុស',
          role: String(d.role || ''),
          phone: '',
          signature: String(d.signature || ''),
          createdAtMs: timestampToMs(d.createdAt),
          updatedAtMs: timestampToMs(d.updatedAt),
        });
      });
      items.sort((a, b) => a.createdAtMs - b.createdAtMs);
      onEntries(items);
    },
    (err) => {
      onError(err);
    }
  );
}

export async function createCloudPhoto(
  sessionId: string,
  photo: AppendixPhoto
): Promise<void> {
  const path = `sessions/${sessionId}/photos/${photo.id}`;
  try {
    await setDoc(doc(db, 'sessions', sessionId, 'photos', photo.id), {
      sessionId,
      ownerId: photo.ownerId,
      dataUrl: photo.dataUrl.slice(0, BLUEPRINT_LIMITS.PHOTO_DATA_MAX),
      caption: photo.caption.slice(0, BLUEPRINT_LIMITS.CAPTION_MAX),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudPhotoCaption(
  sessionId: string,
  photoId: string,
  caption: string
): Promise<void> {
  const path = `sessions/${sessionId}/photos/${photoId}`;
  try {
    await updateDoc(doc(db, 'sessions', sessionId, 'photos', photoId), {
      caption: caption.slice(0, BLUEPRINT_LIMITS.CAPTION_MAX),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudPhoto(sessionId: string, photoId: string): Promise<void> {
  const path = `sessions/${sessionId}/photos/${photoId}`;
  try {
    await deleteDoc(doc(db, 'sessions', sessionId, 'photos', photoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCloudSessionMeta(
  sessionId: string
): Promise<SessionMeta | null> {
  try {
    const snap = await getDoc(doc(db, 'sessions', sessionId));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    return mapCloudSessionData(snap.id, data, String(data.ownerId || ''));
  } catch {
    return null;
  }
}

export function subscribeCloudSession(
  sessionId: string,
  user: User,
  sessionOwnerId: string,
  _isAdminUser: boolean,
  callbacks: {
    onMeta: (meta: SessionMeta, isLocalEcho?: boolean) => void;
    onEntries: (entries: AttendanceEntry[]) => void;
    onPhotos: (photos: AppendixPhoto[]) => void;
    onError: (err: unknown) => void;
  },
  options?: {
    readOnlyOversight?: boolean;
  }
): Unsubscribe {
  const isOwner = user.uid === sessionOwnerId;
  const canReadFullRecords = isOwner || Boolean(options?.readOnlyOversight);
  const metaPath = `sessions/${sessionId}`;
  let currentPublicCheckIn = true;
  let currentAllowParticipantViewList = true;

  const unsubMeta = onSnapshot(
    doc(db, 'sessions', sessionId),
    (snap) => {
      if (!snap.exists()) return;
      const mapped = mapCloudSessionData(snap.id, snap.data() as Record<string, unknown>, sessionOwnerId);
      currentPublicCheckIn = mapped.isPublicCheckIn;
      currentAllowParticipantViewList = mapped.allowParticipantViewList ?? true;
      callbacks.onMeta(mapped, snap.metadata.hasPendingWrites);
    },
    (err) => {
      callbacks.onError(err);
      handleFirestoreError(err, OperationType.GET, metaPath);
    }
  );

  // Query entries filtered to satisfy firestore.rules allow list check
  const entriesPath = `sessions/${sessionId}/entries`;
  let unsubEntries: Unsubscribe;
  let didPruneOrphans = false;
  let lastServerEntryCount = -1;

  if (canReadFullRecords) {
    const entriesQuery = query(
      collection(db, 'sessions', sessionId, 'entries'),
      where('sessionOwnerId', '==', sessionOwnerId)
    );
    unsubEntries = onSnapshot(
      entriesQuery,
      (snap) => {
        const items: AttendanceEntry[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          items.push({
            id: docSnap.id,
            sessionId: String(d.sessionId || sessionId),
            sessionOwnerId: String(d.sessionOwnerId || sessionOwnerId),
            submittedBy: String(d.submittedBy || user.uid),
            fullName: String(d.fullName || ''),
            gender: d.gender === 'ស្រី' ? 'ស្រី' : 'ប្រុស',
            role: String(d.role || ''),
            phone: String(d.phone || ''),
            signature: String(d.signature || ''),
            createdAtMs: timestampToMs(d.createdAt),
            updatedAtMs: timestampToMs(d.updatedAt),
          });
        });
        items.sort((a, b) => a.createdAtMs - b.createdAtMs);
        callbacks.onEntries(items);
        if (isOwner) {
          // Only prune orphaned publicEntries using authoritative server snapshots (never stale cache)
          const isAuthoritativeServerSnap = !snap.metadata.fromCache && !snap.metadata.hasPendingWrites;
          const shouldPrune =
            isAuthoritativeServerSnap &&
            (!didPruneOrphans || (lastServerEntryCount >= 0 && items.length < lastServerEntryCount));
          if (isAuthoritativeServerSnap) {
            didPruneOrphans = true;
            lastServerEntryCount = items.length;
          }
          void syncPublicEntriesBackfill(
            sessionId,
            currentPublicCheckIn,
            currentAllowParticipantViewList,
            items,
            {
              sessionOwnerId,
              pruneOrphans: shouldPrune,
            }
          );
        }
      },
      (err) => {
        callbacks.onError(err);
        handleFirestoreError(err, OperationType.LIST, entriesPath);
      }
    );
  } else {
    // Non-owner verified participant: load public non-PII roster projection
    unsubEntries = subscribePublicCloudEntries(
      sessionId,
      callbacks.onEntries,
      callbacks.onError
    );
  }

  let unsubPhotos: Unsubscribe = () => {};
  if (canReadFullRecords) {
    const photosPath = `sessions/${sessionId}/photos`;
    const photosQuery = query(
      collection(db, 'sessions', sessionId, 'photos'),
      where('ownerId', '==', sessionOwnerId)
    );
    unsubPhotos = onSnapshot(
      photosQuery,
      (snap) => {
        const items: AppendixPhoto[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          items.push({
            id: docSnap.id,
            sessionId: String(d.sessionId || sessionId),
            ownerId: String(d.ownerId || sessionOwnerId),
            dataUrl: String(d.dataUrl || ''),
            caption: String(d.caption || ''),
            createdAtMs: timestampToMs(d.createdAt),
          });
        });
        items.sort((a, b) => a.createdAtMs - b.createdAtMs);
        callbacks.onPhotos(items);
      },
      (err) => {
        callbacks.onError(err);
        handleFirestoreError(err, OperationType.LIST, photosPath);
      }
    );
  }

  return () => {
    unsubMeta();
    unsubEntries();
    unsubPhotos();
  };
}

export function subscribeUserSessionsList(
  user: User,
  onSessions: (sessions: SessionListItem[]) => void,
  onError: (err: unknown) => void,
  targetOwnerUid?: string
): Unsubscribe {
  const ownerUid = targetOwnerUid || user.uid;
  const sessionsQuery = query(
    collection(db, 'sessions'),
    where('ownerId', '==', ownerUid)
  );
  return onSnapshot(
    sessionsQuery,
    (snap) => {
      const list: SessionListItem[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const isDeleted = Boolean(d.isDeleted);
        const updatedAtMs = timestampToMs(d.updatedAt);
        list.push({
          id: docSnap.id,
          title: String(d.title || 'បញ្ជីវត្តមាន'),
          date: String(d.date || ''),
          updatedAtMs,
          isDeleted,
          deletedAtMs: isDeleted ? updatedAtMs : undefined,
        });
      });
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onSessions(list);
    },
    (err) => {
      onError(err);
      handleFirestoreError(err, OperationType.LIST, 'sessions');
    }
  );
}
