import { BLUEPRINT_LIMITS } from './attendanceLogic';

export type SavedSignatureSlot = 'approver' | 'reporter';

export interface SavedSignatureItem {
  id: string;
  ownerId: string;
  slot: SavedSignatureSlot;
  name: string;
  role: string;
  signature: string;
  createdAtMs: number;
  updatedAtMs: number;
}

/** @deprecated Kept as alias for backwards compatibility with legacy callers/tests */
export type SavedSignaturePreset = SavedSignatureItem;

export interface SavedSignaturesStore {
  approver: SavedSignatureItem[];
  reporter: SavedSignatureItem[];
}

export const MAX_SAVED_SIGNATURES_PER_SLOT = 50;

const LEGACY_STORAGE_PREFIX = 'khmer_attendance_saved_sigs_v1_';
const LIBRARY_STORAGE_PREFIX = 'khmer_attendance_saved_sigs_v2_';
const MIGRATED_FLAG_PREFIX = 'khmer_attendance_saved_sigs_migrated_v2_';

function normalizeScope(scopeUid?: string | null): string {
  const clean = (scopeUid || 'guest').trim();
  return clean.replace(/[^a-zA-Z0-9_-]/g, '_') || 'guest';
}

function getLegacyStorageKey(scopeUid?: string | null): string {
  return `${LEGACY_STORAGE_PREFIX}${normalizeScope(scopeUid)}`;
}

function getLibraryStorageKey(scopeUid?: string | null): string {
  return `${LIBRARY_STORAGE_PREFIX}${normalizeScope(scopeUid)}`;
}

function getMigratedFlagKey(scopeUid?: string | null): string {
  return `${MIGRATED_FLAG_PREFIX}${normalizeScope(scopeUid)}`;
}

export function generateSavedSignatureId(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `sig_${ts}_${rand}`;
}

export function sanitizeSavedSignatureItem(
  raw: unknown,
  fallbackSlot?: SavedSignatureSlot,
  fallbackOwnerId?: string
): SavedSignatureItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const signature =
    typeof obj.signature === 'string'
      ? obj.signature.trim().slice(0, BLUEPRINT_LIMITS.SIGNATURE_MAX)
      : '';
  if (!signature) return null;

  const slot: SavedSignatureSlot | null =
    obj.slot === 'approver' || obj.slot === 'reporter'
      ? obj.slot
      : fallbackSlot || null;
  if (!slot) return null;

  const rawId = typeof obj.id === 'string' ? obj.id.trim().replace(/[^a-zA-Z0-9_-]/g, '') : '';
  const id = rawId.slice(0, 128) || generateSavedSignatureId();
  const rawOwner =
    typeof obj.ownerId === 'string'
      ? obj.ownerId.trim().replace(/[^a-zA-Z0-9_-]/g, '')
      : normalizeScope(fallbackOwnerId);
  const ownerId = rawOwner.slice(0, 128) || 'guest';
  const now = Date.now();
  const createdAtMs =
    typeof obj.createdAtMs === 'number' && Number.isFinite(obj.createdAtMs)
      ? obj.createdAtMs
      : typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
        ? obj.updatedAtMs
        : now;
  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
      ? obj.updatedAtMs
      : createdAtMs;

  return {
    id,
    ownerId,
    slot,
    name: typeof obj.name === 'string' ? obj.name.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX) : '',
    role: typeof obj.role === 'string' ? obj.role.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX) : '',
    signature,
    createdAtMs,
    updatedAtMs,
  };
}

export function sortSavedSignaturesByRecent(
  items: readonly SavedSignatureItem[]
): SavedSignatureItem[] {
  return [...items].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export function groupSavedSignaturesBySlot(
  items: readonly SavedSignatureItem[]
): SavedSignaturesStore {
  const approver: SavedSignatureItem[] = [];
  const reporter: SavedSignatureItem[] = [];
  for (const item of items) {
    if (item.slot === 'approver') approver.push(item);
    else reporter.push(item);
  }
  return {
    approver: sortSavedSignaturesByRecent(approver).slice(0, MAX_SAVED_SIGNATURES_PER_SLOT),
    reporter: sortSavedSignaturesByRecent(reporter).slice(0, MAX_SAVED_SIGNATURES_PER_SLOT),
  };
}

export function emptySavedSignaturesStore(): SavedSignaturesStore {
  return { approver: [], reporter: [] };
}

function readLegacySingleSlotPresets(scopeUid?: string | null): SavedSignatureItem[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(getLegacyStorageKey(scopeUid));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const owner = normalizeScope(scopeUid);
    const items: SavedSignatureItem[] = [];
    const app = sanitizeSavedSignatureItem(parsed.approver, 'approver', owner);
    if (app) items.push(app);
    const rep = sanitizeSavedSignatureItem(parsed.reporter, 'reporter', owner);
    if (rep) items.push(rep);
    return items;
  } catch {
    return [];
  }
}

export function loadSavedSignaturesCache(scopeUid?: string | null): SavedSignaturesStore {
  if (typeof window === 'undefined' || !window.localStorage) {
    return emptySavedSignaturesStore();
  }
  try {
    const raw = window.localStorage.getItem(getLibraryStorageKey(scopeUid));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedSignaturesStore>;
      const owner = normalizeScope(scopeUid);
      const approver = Array.isArray(parsed.approver)
        ? parsed.approver
            .map((entry) => sanitizeSavedSignatureItem(entry, 'approver', owner))
            .filter((x): x is SavedSignatureItem => x !== null)
        : [];
      const reporter = Array.isArray(parsed.reporter)
        ? parsed.reporter
            .map((entry) => sanitizeSavedSignatureItem(entry, 'reporter', owner))
            .filter((x): x is SavedSignatureItem => x !== null)
        : [];
      return {
        approver: sortSavedSignaturesByRecent(approver).slice(0, MAX_SAVED_SIGNATURES_PER_SLOT),
        reporter: sortSavedSignaturesByRecent(reporter).slice(0, MAX_SAVED_SIGNATURES_PER_SLOT),
      };
    }
    // Fallback to legacy v1 single-slot presets before Cloud sync completes
    const legacyItems = readLegacySingleSlotPresets(scopeUid);
    return groupSavedSignaturesBySlot(legacyItems);
  } catch {
    return emptySavedSignaturesStore();
  }
}

export function saveSavedSignaturesCache(
  scopeUid: string | null | undefined,
  store: SavedSignaturesStore
): SavedSignaturesStore {
  const normalized: SavedSignaturesStore = {
    approver: sortSavedSignaturesByRecent(store.approver).slice(0, MAX_SAVED_SIGNATURES_PER_SLOT),
    reporter: sortSavedSignaturesByRecent(store.reporter).slice(0, MAX_SAVED_SIGNATURES_PER_SLOT),
  };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(getLibraryStorageKey(scopeUid), JSON.stringify(normalized));
    } catch {
      // Ignore quota errors gracefully
    }
  }
  return normalized;
}

export function getPendingLegacySignaturesForMigration(
  scopeUid?: string | null
): SavedSignatureItem[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    if (window.localStorage.getItem(getMigratedFlagKey(scopeUid)) === '1') return [];
    return readLegacySingleSlotPresets(scopeUid);
  } catch {
    return [];
  }
}

export function markLegacySignaturesMigrated(scopeUid?: string | null): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(getMigratedFlagKey(scopeUid), '1');
  } catch {
    // Ignore storage errors gracefully
  }
}

export function addSavedSignatureToStore(
  store: SavedSignaturesStore,
  item: SavedSignatureItem
): SavedSignaturesStore {
  const existing = store[item.slot].filter((s) => s.id !== item.id);
  return {
    ...store,
    [item.slot]: sortSavedSignaturesByRecent([item, ...existing]).slice(
      0,
      MAX_SAVED_SIGNATURES_PER_SLOT
    ),
  };
}

export function updateSavedSignatureInStore(
  store: SavedSignaturesStore,
  id: string,
  slot: SavedSignatureSlot,
  patch: Partial<Pick<SavedSignatureItem, 'name' | 'role' | 'signature' | 'updatedAtMs'>>
): SavedSignaturesStore {
  return {
    ...store,
    [slot]: sortSavedSignaturesByRecent(
      store[slot].map((item) =>
        item.id === id
          ? {
              ...item,
              ...patch,
              name:
                patch.name !== undefined
                  ? patch.name.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX)
                  : item.name,
              role:
                patch.role !== undefined
                  ? patch.role.trim().slice(0, BLUEPRINT_LIMITS.ROLE_MAX)
                  : item.role,
              updatedAtMs: patch.updatedAtMs ?? Date.now(),
            }
          : item
      )
    ),
  };
}

export function removeSavedSignatureFromStore(
  store: SavedSignaturesStore,
  id: string,
  slot: SavedSignatureSlot
): SavedSignaturesStore {
  return {
    ...store,
    [slot]: store[slot].filter((item) => item.id !== id),
  };
}

export function saveLocalSavedSignatureEntry(
  scopeUid: string | null | undefined,
  slot: SavedSignatureSlot,
  draft: { name: string; role: string; signature: string; id?: string }
): { store: SavedSignaturesStore; item: SavedSignatureItem | null } {
  const current = loadSavedSignaturesCache(scopeUid);
  const now = Date.now();
  const item = sanitizeSavedSignatureItem(
    {
      id: draft.id || generateSavedSignatureId(),
      ownerId: normalizeScope(scopeUid),
      slot,
      name: draft.name,
      role: draft.role,
      signature: draft.signature,
      createdAtMs: now,
      updatedAtMs: now,
    },
    slot,
    scopeUid || 'guest'
  );
  if (!item) return { store: current, item: null };
  const next = saveSavedSignaturesCache(scopeUid, addSavedSignatureToStore(current, item));
  return { store: next, item };
}

export function findSignatureDuplicate(
  items: readonly SavedSignatureItem[],
  candidate: { name: string; role: string; signature: string }
): SavedSignatureItem | undefined {
  const cleanName = candidate.name.trim().toLowerCase();
  const cleanSig = candidate.signature.trim();
  return items.find(
    (entry) =>
      entry.signature.trim() === cleanSig && entry.name.trim().toLowerCase() === cleanName
  );
}
