import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { BLUEPRINT_LIMITS } from '../utils/attendanceLogic';
import {
  generateSavedSignatureId,
  groupSavedSignaturesBySlot,
  type SavedSignatureItem,
  type SavedSignatureSlot,
  type SavedSignaturesStore,
} from '../utils/savedSignatures';

const COLLECTION_NAME = 'savedSignatures';

function toMillis(value: unknown, fallback: number): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return fallback;
}

function mapDocToSavedSignature(id: string, data: Record<string, unknown>): SavedSignatureItem | null {
  const slot = data.slot === 'approver' || data.slot === 'reporter' ? data.slot : null;
  const signature = typeof data.signature === 'string' ? data.signature.trim() : '';
  const ownerId = typeof data.ownerId === 'string' ? data.ownerId.trim() : '';
  if (!slot || !signature || !ownerId) return null;

  const now = Date.now();
  const createdAtMs = toMillis(data.createdAt, now);
  const updatedAtMs = toMillis(data.updatedAt, createdAtMs);

  return {
    id,
    ownerId,
    slot,
    name: typeof data.name === 'string' ? data.name.slice(0, BLUEPRINT_LIMITS.NAME_MAX) : '',
    role: typeof data.role === 'string' ? data.role.slice(0, BLUEPRINT_LIMITS.ROLE_MAX) : '',
    signature: signature.slice(0, BLUEPRINT_LIMITS.SIGNATURE_MAX),
    createdAtMs,
    updatedAtMs,
  };
}

export async function listCloudSavedSignatures(ownerUid: string): Promise<SavedSignaturesStore> {
  const path = COLLECTION_NAME;
  try {
    const q = query(
      collection(db, COLLECTION_NAME),
      where('ownerId', '==', ownerUid),
      limit(100)
    );
    const snap = await getDocs(q);
    const items: SavedSignatureItem[] = [];
    for (const d of snap.docs) {
      const mapped = mapDocToSavedSignature(d.id, d.data() as Record<string, unknown>);
      if (mapped) items.push(mapped);
    }
    return groupSavedSignaturesBySlot(items);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCloudSavedSignature(
  ownerUid: string,
  slot: SavedSignatureSlot,
  draft: { name: string; role: string; signature: string; id?: string }
): Promise<SavedSignatureItem> {
  const id = (draft.id || generateSavedSignatureId()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `${COLLECTION_NAME}/${id}`;
  const cleanName = draft.name.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX);
  const cleanRole = draft.role.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX);
  const cleanSignature = draft.signature.trim().slice(0, BLUEPRINT_LIMITS.SIGNATURE_MAX);
  if (!cleanSignature) {
    throw new Error('Signature image is required.');
  }
  const effectiveOwner = auth.currentUser?.uid || ownerUid;
  try {
    await setDoc(doc(db, COLLECTION_NAME, id), {
      ownerId: effectiveOwner,
      slot,
      name: cleanName,
      role: cleanRole,
      signature: cleanSignature,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = Date.now();
    return {
      id,
      ownerId: effectiveOwner,
      slot,
      name: cleanName,
      role: cleanRole,
      signature: cleanSignature,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudSavedSignature(
  id: string,
  patch: Partial<Pick<SavedSignatureItem, 'name' | 'role' | 'signature'>>
): Promise<void> {
  const path = `${COLLECTION_NAME}/${id}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.name !== undefined) {
    payload.name = patch.name.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX);
  }
  if (patch.role !== undefined) {
    payload.role = patch.role.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX);
  }
  if (patch.signature !== undefined) {
    payload.signature = patch.signature.trim().slice(0, BLUEPRINT_LIMITS.SIGNATURE_MAX);
  }
  try {
    await updateDoc(doc(db, COLLECTION_NAME, id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudSavedSignature(id: string): Promise<void> {
  const path = `${COLLECTION_NAME}/${id}`;
  try {
    await deleteDoc(doc(db, COLLECTION_NAME, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
