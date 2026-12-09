import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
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
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { AppendixPhoto, AttendanceEntry, SessionListItem, SessionMeta } from '../types/attendance';
import {
  ADMIN_EMAIL,
  BLUEPRINT_LIMITS,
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
    isPublicCheckIn: true,
    allowParticipantViewList: true,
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
    isPublicCheckIn: raw.isPublicCheckIn === undefined ? true : Boolean(raw.isPublicCheckIn),
    allowParticipantViewList:
      raw.allowParticipantViewList === undefined ? true : Boolean(raw.allowParticipantViewList),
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
    return Array.isArray(parsed) ? (parsed as AttendanceEntry[]) : [];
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
      JSON.stringify(entries)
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

export async function checkIsAdminAccount(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email === ADMIN_EMAIL) return true;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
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
      isPublicCheckIn: data.isPublicCheckIn === undefined ? true : Boolean(data.isPublicCheckIn),
      allowParticipantViewList:
        data.allowParticipantViewList === undefined ? true : Boolean(data.allowParticipantViewList),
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

// Firestore Cloud Helpers (strictly respecting firebase-blueprint.json & firestore.rules)
export async function fetchPublicCloudSession(
  sessionId: string
): Promise<PublicSessionFetchResult> {
  try {
    const snap = await getDoc(doc(db, 'sessions', sessionId));
    if (!snap.exists()) return { status: 'not_found' };
    const data = snap.data();
    const isPublicCheckIn = Boolean(data.isPublicCheckIn);
    const allowParticipantViewList =
      data.allowParticipantViewList === undefined ? true : Boolean(data.allowParticipantViewList);
    if (!isPublicCheckIn && !allowParticipantViewList) {
      return { status: 'closed' };
    }
    return {
      status: 'ok',
      meta: hydrateSessionMeta(
        snap.id,
        {
          ownerId: String(data.ownerId || ''),
          title: String(data.title || 'បញ្ជីវត្តមានអ្នកចូលរួមកិច្ចប្រជុំ'),
          date: String(data.date || ''),
          isPublicCheckIn,
          allowParticipantViewList,
          createdAtMs: timestampToMs(data.createdAt),
          updatedAtMs: timestampToMs(data.updatedAt),
        },
        String(data.ownerId || '')
      ),
    };
  } catch (err) {
    const code = (err as { code?: string } | null)?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    if (code === 'permission-denied' || msg.includes('Missing or insufficient permissions')) {
      return { status: 'closed' };
    }
    return { status: 'not_found' };
  }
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
  try {
    let snap;
    try {
      snap = await getDoc(docRef);
    } catch (readErr) {
      const code = (readErr as { code?: string } | null)?.code || '';
      const msg = readErr instanceof Error ? readErr.message : String(readErr);
      if (code === 'permission-denied' || msg.includes('Missing or insufficient permissions')) {
        return { status: 'foreign_owner', ownerId: 'other' };
      }
      throw readErr;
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
      isPublicCheckIn: Boolean(sanitized.isPublicCheckIn),
      allowParticipantViewList: sanitized.allowParticipantViewList ?? true,
      isDeleted: Boolean(sanitized.isDeleted),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { status: 'ok', meta: { ...sanitized, ownerId: user.uid } };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCloudSessionMeta(
  sessionId: string,
  meta: SessionMeta
): Promise<void> {
  const path = `sessions/${sessionId}`;
  const sanitized = sanitizeSessionMetaForSave(meta);
  try {
    await updateDoc(doc(db, 'sessions', sessionId), {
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
      isPublicCheckIn: Boolean(sanitized.isPublicCheckIn),
      allowParticipantViewList: sanitized.allowParticipantViewList ?? true,
      isDeleted: Boolean(sanitized.isDeleted),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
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

    batch.set(doc(db, 'sessions', sessionId, 'entries', entry.id), {
      sessionId,
      sessionOwnerId: entry.sessionOwnerId,
      submittedBy: entry.submittedBy,
      fullName,
      gender: entry.gender,
      role,
      phone: entry.phone.trim().slice(0, BLUEPRINT_LIMITS.PHONE_MAX),
      signature: entry.signature.slice(0, BLUEPRINT_LIMITS.SIGNATURE_MAX),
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

    const batch = writeBatch(db);
    batch.update(doc(db, 'sessions', sessionId, 'entries', entry.id), {
      fullName,
      gender: entry.gender,
      role,
      phone: entry.phone.trim().slice(0, BLUEPRINT_LIMITS.PHONE_MAX),
      signature: entry.signature.slice(0, BLUEPRINT_LIMITS.SIGNATURE_MAX),
      updatedAt: serverTimestamp(),
    });

    if (pubSnap && pubSnap.exists()) {
      batch.update(pubRef, {
        fullName,
        gender: entry.gender,
        role,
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
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudEntry(sessionId: string, entryId: string): Promise<void> {
  const path = `sessions/${sessionId}/entries/${entryId}`;
  try {
    const pubRef = doc(db, 'sessions', sessionId, 'publicEntries', entryId);
    const pubSnap = await getDoc(pubRef).catch(() => null);
    const batch = writeBatch(db);
    batch.delete(doc(db, 'sessions', sessionId, 'entries', entryId));
    if (pubSnap && pubSnap.exists()) {
      batch.delete(pubRef);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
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
  entries: readonly AttendanceEntry[]
): Promise<void> {
  if (entries.length === 0) return;
  try {
    const batch = writeBatch(db);
    let pending = 0;
    for (const entry of entries) {
      const pubRef = doc(db, 'sessions', sessionId, 'publicEntries', entry.id);
      const pubSnap = await getDoc(pubRef).catch(() => null);
      if (!pubSnap || !pubSnap.exists()) {
        batch.set(pubRef, {
          sessionId,
          sessionOwnerId: entry.sessionOwnerId,
          isPublicCheckIn: Boolean(isPublicCheckIn),
          allowParticipantViewList: Boolean(allowParticipantViewList),
          fullName: entry.fullName.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX),
          gender: entry.gender,
          role: entry.role.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        pending += 1;
      } else {
        const d = pubSnap.data();
        if (
          d.allowParticipantViewList === undefined ||
          Boolean(d.isPublicCheckIn) !== Boolean(isPublicCheckIn) ||
          Boolean(d.allowParticipantViewList) !== Boolean(allowParticipantViewList)
        ) {
          batch.update(pubRef, {
            isPublicCheckIn: Boolean(isPublicCheckIn),
            allowParticipantViewList: Boolean(allowParticipantViewList),
            updatedAt: serverTimestamp(),
          });
          pending += 1;
        }
      }
    }
    if (pending > 0) {
      await batch.commit();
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
          signature: '',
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

export function subscribeCloudSession(
  sessionId: string,
  user: User,
  sessionOwnerId: string,
  _isAdminUser: boolean,
  callbacks: {
    onMeta: (meta: SessionMeta) => void;
    onEntries: (entries: AttendanceEntry[]) => void;
    onPhotos: (photos: AppendixPhoto[]) => void;
    onError: (err: unknown) => void;
  }
): Unsubscribe {
  const isOwner = user.uid === sessionOwnerId;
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
      callbacks.onMeta(mapped);
    },
    (err) => {
      callbacks.onError(err);
      handleFirestoreError(err, OperationType.GET, metaPath);
    }
  );

  // Query entries filtered to satisfy firestore.rules allow list check
  const entriesPath = `sessions/${sessionId}/entries`;
  let unsubEntries: Unsubscribe;

  if (isOwner) {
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
        void syncPublicEntriesBackfill(
          sessionId,
          currentPublicCheckIn,
          currentAllowParticipantViewList,
          items
        );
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
  if (isOwner) {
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
  onError: (err: unknown) => void
): Unsubscribe {
  const sessionsQuery = query(
    collection(db, 'sessions'),
    where('ownerId', '==', user.uid)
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
