import { BLUEPRINT_LIMITS } from './attendanceLogic';

export type SavedSignatureSlot = 'approver' | 'reporter';

export interface SavedSignaturePreset {
  name: string;
  role: string;
  signature: string;
  updatedAtMs: number;
}

export interface SavedSignaturesStore {
  approver: SavedSignaturePreset | null;
  reporter: SavedSignaturePreset | null;
}

const STORAGE_PREFIX = 'khmer_attendance_saved_sigs_v1_';

function normalizeScope(scopeUid?: string | null): string {
  const clean = (scopeUid || 'guest').trim();
  return clean.replace(/[^a-zA-Z0-9_-]/g, '_') || 'guest';
}

function getStorageKey(scopeUid?: string | null): string {
  return `${STORAGE_PREFIX}${normalizeScope(scopeUid)}`;
}

function sanitizePreset(raw: unknown): SavedSignaturePreset | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const signature =
    typeof obj.signature === 'string'
      ? obj.signature.trim().slice(0, BLUEPRINT_LIMITS.SIGNATURE_MAX)
      : '';
  if (!signature) return null;
  return {
    name: typeof obj.name === 'string' ? obj.name.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX) : '',
    role: typeof obj.role === 'string' ? obj.role.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX) : '',
    signature,
    updatedAtMs: typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
      ? obj.updatedAtMs
      : Date.now(),
  };
}

export function loadSavedSignatures(scopeUid?: string | null): SavedSignaturesStore {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { approver: null, reporter: null };
  }
  try {
    const raw = window.localStorage.getItem(getStorageKey(scopeUid));
    if (!raw) return { approver: null, reporter: null };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      approver: sanitizePreset(parsed.approver),
      reporter: sanitizePreset(parsed.reporter),
    };
  } catch {
    return { approver: null, reporter: null };
  }
}

export function saveSignaturePreset(
  scopeUid: string | null | undefined,
  slot: SavedSignatureSlot,
  preset: Omit<SavedSignaturePreset, 'updatedAtMs'>
): SavedSignaturesStore {
  const current = loadSavedSignatures(scopeUid);
  const clean = sanitizePreset({
    ...preset,
    updatedAtMs: Date.now(),
  });
  const next: SavedSignaturesStore = {
    ...current,
    [slot]: clean,
  };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(getStorageKey(scopeUid), JSON.stringify(next));
    } catch {
      // Ignore quota errors gracefully
    }
  }
  return next;
}

export function clearSignaturePreset(
  scopeUid: string | null | undefined,
  slot: SavedSignatureSlot
): SavedSignaturesStore {
  const current = loadSavedSignatures(scopeUid);
  const next: SavedSignaturesStore = {
    ...current,
    [slot]: null,
  };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(getStorageKey(scopeUid), JSON.stringify(next));
    } catch {
      // Ignore storage errors gracefully
    }
  }
  return next;
}
