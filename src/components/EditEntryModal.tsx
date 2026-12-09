import React, { useEffect, useRef, useState } from 'react';
import { Edit3, X } from 'lucide-react';
import type { AppLanguage, AttendanceEntry, Gender } from '../types/attendance';
import { BLUEPRINT_LIMITS, validateAttendanceInput } from '../utils/attendanceLogic';
import { getGenderDisplayLabel, UI_COPY } from '../utils/i18n';
import { RoleSelectorInput } from './RoleSelectorInput';
import { SignaturePad, type SignaturePadHandle } from './SignaturePad';

interface EditEntryModalProps {
  entry: AttendanceEntry | null;
  language?: AppLanguage;
  availableRoles?: readonly string[];
  customRoleMap?: Record<string, string>;
  onCreateRole?: (role: string) => boolean | void;
  onClose: () => void;
  onSave: (updated: AttendanceEntry) => Promise<void>;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
}

export function EditEntryModal({
  entry,
  language = 'km',
  availableRoles,
  customRoleMap,
  onCreateRole,
  onClose,
  onSave,
  onNotify,
}: EditEntryModalProps) {
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<Gender>('ប្រុស');
  const [role, setRole] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const sigPadRef = useRef<SignaturePadHandle>(null);

  useEffect(() => {
    if (!entry) return;
    setFullName(entry.fullName);
    setGender(entry.gender);
    setRole(entry.role);
    setPhone(entry.phone);
  }, [entry]);

  if (!entry) return null;

  const t = UI_COPY[language];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const sig = sigPadRef.current?.getDataUrl() || entry.signature;
    const check = validateAttendanceInput(
      {
        fullName,
        gender,
        role,
        phone,
        signature: sig,
      },
      language
    );
    if (!check.valid) {
      onNotify(check.error || t.checkFormError, 'error');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        ...entry,
        fullName: fullName.trim(),
        gender,
        role: role.trim(),
        phone: phone.trim(),
        signature: sig,
        updatedAtMs: Date.now(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 my-auto">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <Edit3 className="w-5 h-5" />
            </div>
            <h2 id="edit-modal-title" className="text-base font-semibold text-slate-900">
              {t.editModalTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.editCloseAria}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
          <div>
            <label htmlFor="editFullName" className="block text-xs font-semibold text-slate-700 mb-1">
              {t.fullNameLabel} <span className="text-rose-600">*</span>
            </label>
            <input
              id="editFullName"
              type="text"
              required
              maxLength={BLUEPRINT_LIMITS.NAME_MAX}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1">
              {t.genderLabel} <span className="text-rose-600">*</span>
            </span>
            <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label={t.genderLabel}>
              {(['ប្រុស', 'ស្រី'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={gender === option}
                  onClick={() => setGender(option)}
                  className={`py-2 px-3 rounded-lg border text-xs font-medium transition-colors ${
                    gender === option
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {getGenderDisplayLabel(option, language)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="editRole" className="block text-xs font-semibold text-slate-700 mb-1">
              {t.roleLabel} <span className="text-rose-600">*</span>
            </label>
            {availableRoles ? (
              <RoleSelectorInput
                id="editRole"
                value={role}
                onChange={setRole}
                availableRoles={availableRoles}
                customRoleMap={customRoleMap}
                language={language}
                required
                placeholder={t.rolePlaceholder}
                onCreateRole={onCreateRole}
                testIdPrefix="edit-modal-role"
              />
            ) : (
              <input
                id="editRole"
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.ROLE_MAX}
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            )}
          </div>

          <div>
            <label htmlFor="editPhone" className="block text-xs font-semibold text-slate-700 mb-1">
              {t.phoneLabel} <span className="text-rose-600">*</span>
            </label>
            <input
              id="editPhone"
              type="tel"
              required
              maxLength={BLUEPRINT_LIMITS.PHONE_MAX}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <SignaturePad
            ref={sigPadRef}
            label={t.signatureLabel}
            language={language}
            heightClass="h-32"
            initialValue={entry.signature}
            testId="edit-signature-canvas"
            onNotify={onNotify}
          />

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              {t.cancelBtn}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              {saving ? t.savingBtn : t.saveChangesBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
