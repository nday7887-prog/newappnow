import { useState } from 'react';
import {
  BookmarkCheck,
  Check,
  Cloud,
  HardDrive,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { AppLanguage } from '../types/attendance';
import { BLUEPRINT_LIMITS } from '../utils/attendanceLogic';
import type { SavedSignatureItem, SavedSignatureSlot } from '../utils/savedSignatures';

interface SavedSignatureLibraryProps {
  slot: SavedSignatureSlot;
  items: readonly SavedSignatureItem[];
  language: AppLanguage;
  isCloudMode: boolean;
  isLoading: boolean;
  isSaving: boolean;
  currentName: string;
  currentRole: string;
  currentSignature: string;
  onSaveNew: (labelName: string, labelRole: string) => Promise<void>;
  onApply: (item: SavedSignatureItem) => void;
  onUpdateLabel: (item: SavedSignatureItem, name: string, role: string) => Promise<void>;
  onDelete: (item: SavedSignatureItem) => Promise<void>;
  onRefresh?: () => void;
}

export function SavedSignatureLibrary({
  slot,
  items,
  language,
  isCloudMode,
  isLoading,
  isSaving,
  currentName,
  currentRole,
  currentSignature,
  onSaveNew,
  onApply,
  onUpdateLabel,
  onDelete,
  onRefresh,
}: SavedSignatureLibraryProps) {
  const isEn = language === 'en';
  const isApprover = slot === 'approver';

  const [addingOpen, setAddingOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const sectionTitle = isEn
    ? isApprover
      ? 'Saved Chair / Approver Signatures'
      : 'Saved Report Maker Signatures'
    : isApprover
      ? 'បញ្ជីហត្ថលេខាប្រធានអង្គប្រជុំ'
      : 'បញ្ជីហត្ថលេខាអ្នកធ្វើរបាយការណ៍';

  const handleOpenSaveNew = () => {
    if (!currentSignature) {
      void onSaveNew(currentName, currentRole);
      return;
    }
    if (currentName.trim()) {
      void onSaveNew(currentName.trim(), currentRole.trim());
      return;
    }
    setNewName('');
    setNewRole(currentRole.trim());
    setAddingOpen(true);
  };

  const handleConfirmSaveNew = async () => {
    await onSaveNew(newName.trim(), newRole.trim());
    setAddingOpen(false);
    setNewName('');
    setNewRole('');
  };

  const handleStartEdit = (item: SavedSignatureItem) => {
    setConfirmDeleteId(null);
    setEditingId(item.id);
    setEditName(item.name);
    setEditRole(item.role);
  };

  const handleCommitEdit = async (item: SavedSignatureItem) => {
    setBusyId(item.id);
    try {
      await onUpdateLabel(item, editName.trim(), editRole.trim());
      setEditingId(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async (item: SavedSignatureItem) => {
    setBusyId(item.id);
    try {
      await onDelete(item);
      setConfirmDeleteId(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 space-y-2">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-semibold text-slate-700 truncate">
            {sectionTitle}
            {items.length > 0 && (
              <span className="ml-1 text-slate-500 font-normal">({items.length})</span>
            )}
          </span>
          <span
            className="inline-flex items-center gap-0.5 text-[10px] text-slate-500 shrink-0"
            title={isCloudMode ? 'Cloud Firestore' : 'Local storage'}
          >
            {isCloudMode ? (
              <Cloud className="w-3 h-3 text-indigo-500" />
            ) : (
              <HardDrive className="w-3 h-3 text-slate-400" />
            )}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isCloudMode && onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              aria-label={isEn ? 'Refresh saved signatures' : 'ផ្ទុកបញ្ជីឡើងវិញ'}
              className="p-1 text-slate-500 hover:text-indigo-700 hover:bg-white rounded-md border border-transparent hover:border-slate-200 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          )}
          <button
            type="button"
            data-testid={`save-${slot}-sig-preset-btn`}
            onClick={handleOpenSaveNew}
            disabled={isSaving}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-md text-[11px] font-semibold transition-colors disabled:opacity-60"
          >
            {isSaving ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Plus className="w-3 h-3" />
            )}
            <span>{isEn ? 'Save New' : 'រក្សាទុកថ្មី'}</span>
          </button>
        </div>
      </div>

      {/* Inline Name Prompt when saving a signature without a filled name */}
      {addingOpen && (
        <div className="bg-white border border-indigo-200 rounded-md p-2 space-y-2">
          <p className="text-[11px] font-medium text-indigo-800">
            {isEn
              ? 'Add signer name (optional) to identify this signature easily:'
              : 'បញ្ចូលឈ្មោះម្ចាស់ហត្ថលេខា (ស្រេចចិត្ត) ដើម្បីងាយស្រួលជ្រើសប្រើ៖'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            <input
              type="text"
              value={newName}
              maxLength={BLUEPRINT_LIMITS.NAME_MAX}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={isEn ? 'Full name...' : 'ឈ្មោះពេញ...'}
              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded text-xs font-battambang text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <input
              type="text"
              value={newRole}
              maxLength={BLUEPRINT_LIMITS.ROLE_MAX}
              onChange={(e) => setNewRole(e.target.value)}
              placeholder={isEn ? 'Title / Role...' : 'តួនាទី...'}
              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded text-xs font-battambang text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setAddingOpen(false)}
              className="px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 rounded transition-colors"
            >
              {isEn ? 'Cancel' : 'បោះបង់'}
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleConfirmSaveNew()}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[11px] font-semibold transition-colors disabled:opacity-60"
            >
              {isSaving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
              <span>{isEn ? 'Save' : 'រក្សាទុក'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Loading State */}
      {isLoading && items.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-3 text-[11px] text-slate-500">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />
          <span>{isEn ? 'Loading saved signatures...' : 'កំពុងទាញយកបញ្ជីហត្ថលេខា...'}</span>
        </div>
      ) : items.length === 0 ? (
        <p className="text-[11px] text-slate-500 leading-snug">
          {isEn
            ? 'Draw or upload a signature, then tap "Save New" to store multiple people for reuse across any room.'
            : 'គូស ឬបញ្ចូលហត្ថលេខា រួចចុច «រក្សាទុកថ្មី» ដើម្បីរក្សាទុកបានច្រើននាក់ និងប្រើក្នុងបន្ទប់ផ្សេងៗ។'}
        </p>
      ) : (
        <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
          {items.map((item, idx) => {
            const isEditing = editingId === item.id;
            const isConfirmDelete = confirmDeleteId === item.id;
            const isBusy = busyId === item.id;
            const displayLabel =
              item.name.trim() ||
              (isEn ? `Saved Signature #${idx + 1}` : `ហត្ថលេខាទី ${idx + 1}`);

            return (
              <div
                key={item.id}
                data-testid={`saved-${slot}-sig-item`}
                className="bg-white border border-slate-200 rounded-md px-2 py-1.5 space-y-1.5"
              >
                {isEditing ? (
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={editName}
                        maxLength={BLUEPRINT_LIMITS.NAME_MAX}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder={isEn ? 'Full name...' : 'ឈ្មោះពេញ...'}
                        className="w-full px-2 py-1 bg-slate-50 border border-slate-300 rounded text-xs font-battambang text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      <input
                        type="text"
                        value={editRole}
                        maxLength={BLUEPRINT_LIMITS.ROLE_MAX}
                        onChange={(e) => setEditRole(e.target.value)}
                        placeholder={isEn ? 'Title / Role...' : 'តួនាទី...'}
                        className="w-full px-2 py-1 bg-slate-50 border border-slate-300 rounded text-xs font-battambang text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="inline-flex items-center gap-0.5 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 rounded transition-colors"
                      >
                        <X className="w-3 h-3" />
                        <span>{isEn ? 'Cancel' : 'បោះបង់'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleCommitEdit(item)}
                        className="inline-flex items-center gap-0.5 px-2 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[11px] font-semibold transition-colors disabled:opacity-60"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Check className="w-3 h-3" />
                        )}
                        <span>{isEn ? 'Update' : 'រក្សាទុក'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <img
                      src={item.signature}
                      alt={displayLabel}
                      className="h-9 w-16 object-contain bg-slate-50 rounded border border-slate-100 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold text-slate-800 truncate font-battambang">
                        {displayLabel}
                      </p>
                      {item.role && (
                        <p className="text-[10px] text-slate-500 truncate font-battambang">
                          {item.role}
                        </p>
                      )}
                    </div>
                    {isConfirmDelete ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleConfirmDelete(item)}
                          className="px-2 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded text-[10px] font-semibold transition-colors disabled:opacity-60"
                        >
                          {isBusy ? '...' : isEn ? 'Delete' : 'លុប'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-1.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[10px] font-medium transition-colors"
                        >
                          {isEn ? 'No' : 'ទេ'}
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          data-testid={
                            idx === 0 ? `apply-${slot}-sig-preset-btn` : `apply-${slot}-sig-item-${item.id}`
                          }
                          onClick={() => onApply(item)}
                          className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-[11px] font-semibold transition-colors"
                        >
                          <BookmarkCheck className="w-3 h-3" />
                          <span>{isEn ? 'Use' : 'ប្រើ'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(item)}
                          aria-label={isEn ? 'Edit signer label' : 'កែឈ្មោះ/តួនាទី'}
                          className="p-1 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-md transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setConfirmDeleteId(item.id);
                          }}
                          aria-label={isEn ? 'Remove saved signature' : 'លុបហត្ថលេខាដែលបានរក្សាទុក'}
                          className="p-1 text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
