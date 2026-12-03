import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { AppendixPhoto, AttendanceEntry, SessionMeta } from '../types/attendance';
import {
  BLUEPRINT_LIMITS,
  getDefaultKhmerDate,
  sanitizeSessionMetaForSave,
} from '../utils/attendanceLogic';

const LOCAL_ENTRIES_PREFIX = 'khmer_attendance_entries_v2_';
const LOCAL_META_PREFIX = 'khmer_attendance_meta_v2_';
const LOCAL_PHOTOS_PREFIX = 'khmer_attendance_photos_v2_';
const LOCAL_SESSION_INDEX_KEY = 'khmer_attendance_sessions_index_v2';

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
    date: getDefaultKhmerDate(),
    organizerName: '',
    organizerRole: '',
    organizerSignature: '',
    meetingReport: '',
    isPublicCheckIn: true,
    createdAtMs: now,
    updatedAtMs: now,
  };
}

// Local storage helpers (for unauthenticated preview / offline resilience)
export function loadLocalMeta(sessionId: string): SessionMeta | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_META_PREFIX}${sessionId}`);
    return raw ? (JSON.parse(raw) as SessionMeta) : null;
  } catch {
    return null;
  }
}

export function saveLocalMeta(meta: SessionMeta): void {
  try {
    localStorage.setItem(`${LOCAL_META_PREFIX}${meta.id}`, JSON.stringify(meta));
    const list = loadLocalSessionIndex();
    const filtered = list.filter((s) => s.id !== meta.id);
    filtered.unshift({ id: meta.id, title: meta.title, date: meta.date, updatedAtMs: meta.updatedAtMs });
    localStorage.setItem(LOCAL_SESSION_INDEX_KEY, JSON.stringify(filtered.slice(0, 30)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalSessionIndex(): { id: string; title: string; date: string; updatedAtMs: number }[] {
  try {
    const raw = localStorage.getItem(LOCAL_SESSION_INDEX_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function loadLocalEntries(sessionId: string): AttendanceEntry[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_ENTRIES_PREFIX}${sessionId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as AttendanceEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalEntries(sessionId: string, entries: AttendanceEntry[]): void {
  try {
    localStorage.setItem(`${LOCAL_ENTRIES_PREFIX}${sessionId}`, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalPhotos(sessionId: string): AppendixPhoto[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_PHOTOS_PREFIX}${sessionId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as AppendixPhoto[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalPhotos(sessionId: string, photos: AppendixPhoto[]): void {
  try {
    localStorage.setItem(`${LOCAL_PHOTOS_PREFIX}${sessionId}`, JSON.stringify(photos));
  } catch {
    // Ignore storage quota errors
  }
}

// Firestore Cloud Helpers (strictly respecting firebase-blueprint.json & firestore.rules)
export async function fetchPublicCloudSession(sessionId: string): Promise<SessionMeta | null> {
  try {
    const snap = await getDoc(doc(db, 'sessions', sessionId));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (!data.isPublicCheckIn) return null;
    return {
      id: snap.id,
      ownerId: String(data.ownerId || ''),
      title: String(data.title || 'បញ្ជីវត្តមានអ្នកចូលរួមកិច្ចប្រជុំ'),
      date: String(data.date || ''),
      organizerName: '',
      organizerRole: '',
      organizerSignature: '',
      meetingReport: '',
      isPublicCheckIn: true,
      createdAtMs: timestampToMs(data.createdAt),
      updatedAtMs: timestampToMs(data.updatedAt),
    };
  } catch {
    return null;
  }
}

export async function ensureCloudSession(
  sessionId: string,
  user: User,
  seedMeta: SessionMeta
): Promise<SessionMeta> {
  const path = `sessions/${sessionId}`;
  const docRef = doc(db, 'sessions', sessionId);
  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data();
      return {
        id: snap.id,
        ownerId: String(data.ownerId || user.uid),
        title: String(data.title || seedMeta.title),
        date: String(data.date || ''),
        organizerName: String(data.organizerName || ''),
        organizerRole: String(data.organizerRole || ''),
        organizerSignature: String(data.organizerSignature || ''),
        meetingReport: String(data.meetingReport || ''),
        isPublicCheckIn: Boolean(data.isPublicCheckIn ?? true),
        createdAtMs: timestampToMs(data.createdAt),
        updatedAtMs: timestampToMs(data.updatedAt),
      };
    }

    const sanitized = sanitizeSessionMetaForSave(seedMeta);
    await setDoc(docRef, {
      ownerId: user.uid,
      title: sanitized.title,
      date: sanitized.date,
      organizerName: sanitized.organizerName,
      organizerRole: sanitized.organizerRole,
      organizerSignature: sanitized.organizerSignature,
      meetingReport: sanitized.meetingReport,
      isPublicCheckIn: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { ...sanitized, ownerId: user.uid };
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
      date: sanitized.date,
      organizerName: sanitized.organizerName,
      organizerRole: sanitized.organizerRole,
      organizerSignature: sanitized.organizerSignature,
      meetingReport: sanitized.meetingReport,
      isPublicCheckIn: sanitized.isPublicCheckIn,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createCloudEntry(
  sessionId: string,
  entry: AttendanceEntry
): Promise<void> {
  const path = `sessions/${sessionId}/entries/${entry.id}`;
  try {
    await setDoc(doc(db, 'sessions', sessionId, 'entries', entry.id), {
      sessionId,
      sessionOwnerId: entry.sessionOwnerId,
      submittedBy: entry.submittedBy,
      fullName: entry.fullName.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX),
      gender: entry.gender,
      role: entry.role.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX),
      phone: entry.phone.trim().slice(0, BLUEPRINT_LIMITS.PHONE_MAX),
      signature: entry.signature.slice(0, BLUEPRINT_LIMITS.SIGNATURE_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudEntry(
  sessionId: string,
  entry: AttendanceEntry
): Promise<void> {
  const path = `sessions/${sessionId}/entries/${entry.id}`;
  try {
    await updateDoc(doc(db, 'sessions', sessionId, 'entries', entry.id), {
      fullName: entry.fullName.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX),
      gender: entry.gender,
      role: entry.role.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX),
      phone: entry.phone.trim().slice(0, BLUEPRINT_LIMITS.PHONE_MAX),
      signature: entry.signature.slice(0, BLUEPRINT_LIMITS.SIGNATURE_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudEntry(sessionId: string, entryId: string): Promise<void> {
  const path = `sessions/${sessionId}/entries/${entryId}`;
  try {
    await deleteDoc(doc(db, 'sessions', sessionId, 'entries', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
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
  callbacks: {
    onMeta: (meta: SessionMeta) => void;
    onEntries: (entries: AttendanceEntry[]) => void;
    onPhotos: (photos: AppendixPhoto[]) => void;
    onError: (err: unknown) => void;
  }
): Unsubscribe {
  const isOwner = user.uid === sessionOwnerId || user.email === 'nday7887@gmail.com';
  const metaPath = `sessions/${sessionId}`;
  const unsubMeta = onSnapshot(
    doc(db, 'sessions', sessionId),
    (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      callbacks.onMeta({
        id: snap.id,
        ownerId: String(d.ownerId || sessionOwnerId),
        title: String(d.title || ''),
        date: String(d.date || ''),
        organizerName: String(d.organizerName || ''),
        organizerRole: String(d.organizerRole || ''),
        organizerSignature: String(d.organizerSignature || ''),
        meetingReport: String(d.meetingReport || ''),
        isPublicCheckIn: Boolean(d.isPublicCheckIn ?? true),
        createdAtMs: timestampToMs(d.createdAt),
        updatedAtMs: timestampToMs(d.updatedAt),
      });
    },
    (err) => {
      callbacks.onError(err);
      handleFirestoreError(err, OperationType.GET, metaPath);
    }
  );

  // Query entries filtered to satisfy firestore.rules allow list check
  const entriesPath = `sessions/${sessionId}/entries`;
  const entriesQuery = isOwner
    ? query(
        collection(db, 'sessions', sessionId, 'entries'),
        where('sessionOwnerId', '==', sessionOwnerId)
      )
    : query(
        collection(db, 'sessions', sessionId, 'entries'),
        where('submittedBy', '==', user.uid)
      );

  const unsubEntries = onSnapshot(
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
    },
    (err) => {
      callbacks.onError(err);
      handleFirestoreError(err, OperationType.LIST, entriesPath);
    }
  );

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
  onSessions: (sessions: { id: string; title: string; date: string; updatedAtMs: number }[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const sessionsQuery = query(
    collection(db, 'sessions'),
    where('ownerId', '==', user.uid)
  );
  return onSnapshot(
    sessionsQuery,
    (snap) => {
      const list: { id: string; title: string; date: string; updatedAtMs: number }[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        list.push({
          id: docSnap.id,
          title: String(d.title || 'បញ្ជីវត្តមាន'),
          date: String(d.date || ''),
          updatedAtMs: timestampToMs(d.updatedAt),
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
