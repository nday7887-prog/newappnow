import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  Phone,
  User,
  UserPlus,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AppLanguage, Gender } from '../types/attendance';
import {
  BLUEPRINT_LIMITS,
  getAttendanceFieldErrors,
  type AttendanceFieldKey,
} from '../utils/attendanceLogic';
import { getGenderDisplayLabel, UI_COPY } from '../utils/i18n';
import {
  announceRegisteredCount,
  announceRegistrationSuccess,
  getStoredVoiceEnabled,
  prepareAudioFeedback,
  primeSpeechVoices,
  resolveEffectiveVoiceEnabled,
  saveStoredVoiceEnabled,
} from '../utils/speechFeedback';
import { RoleSelectorInput } from './RoleSelectorInput';
import { SignaturePad, type SignaturePadHandle } from './SignaturePad';

interface AttendanceFormProps {
  isParticipantMode: boolean;
  isCloudConnected: boolean;
  allowVoiceFeedback?: boolean;
  lockVoiceOn?: boolean;
  voiceAnnouncementMode?: 'success' | 'count';
  currentCount?: number;
  voiceEnabledExternal?: boolean;
  onToggleVoiceExternal?: (next: boolean) => void;
  language?: AppLanguage;
  availableRoles?: readonly string[];
  customRoleMap?: Record<string, string>;
  onCreateRole?: (role: string) => boolean | void;
  onSubmitEntry: (data: {
    fullName: string;
    gender: Gender;
    role: string;
    phone: string;
    signature: string;
  }) => Promise<boolean>;
  onCheckName?: (submittedFullName: string) => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
}

export function AttendanceForm({
  isParticipantMode,
  isCloudConnected,
  allowVoiceFeedback = false,
  lockVoiceOn = false,
  voiceAnnouncementMode = 'success',
  currentCount = 0,
  voiceEnabledExternal,
  onToggleVoiceExternal,
  language = 'km',
  availableRoles,
  customRoleMap,
  onCreateRole,
  onSubmitEntry,
  onCheckName,
  onNotify,
}: AttendanceFormProps) {
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<Gender>('ប្រុស');
  const [role, setRole] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [internalVoiceEnabled, setInternalVoiceEnabled] = useState<boolean>(() =>
    getStoredVoiceEnabled()
  );
  const voiceEnabled = resolveEffectiveVoiceEnabled({
    allowVoiceFeedback,
    lockVoiceOn,
    preferredEnabled:
      typeof voiceEnabledExternal === 'boolean' ? voiceEnabledExternal : internalVoiceEnabled,
  });
  const [submittedRecord, setSubmittedRecord] = useState<{
    fullName: string;
    gender: Gender;
    role: string;
  } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<AttendanceFieldKey, string>>>({});
  const [missingSummary, setMissingSummary] = useState<string>('');
  const sigPadRef = useRef<SignaturePadHandle>(null);
  const fullNameInputRef = useRef<HTMLInputElement>(null);
  const roleWrapperRef = useRef<HTMLDivElement>(null);
  const roleInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const errorBannerRef = useRef<HTMLDivElement>(null);

  const t = UI_COPY[language];

  useEffect(() => {
    if (!allowVoiceFeedback || !voiceEnabled) return;
    primeSpeechVoices(language);
    const unlockOnce = () => {
      prepareAudioFeedback(language);
      window.removeEventListener('pointerdown', unlockOnce, true);
    };
    window.addEventListener('pointerdown', unlockOnce, true);
    return () => {
      window.removeEventListener('pointerdown', unlockOnce, true);
    };
  }, [allowVoiceFeedback, voiceEnabled, language]);

  const handleToggleVoice = () => {
    if (!allowVoiceFeedback || lockVoiceOn) return;
    const next = !voiceEnabled;
    setInternalVoiceEnabled(next);
    if (onToggleVoiceExternal) {
      onToggleVoiceExternal(next);
      return;
    }
    saveStoredVoiceEnabled(next);
    if (next) {
      prepareAudioFeedback(language);
      if (voiceAnnouncementMode === 'count') {
        announceRegisteredCount(currentCount, language);
      } else {
        announceRegistrationSuccess(language);
      }
    }
  };

  const clearFieldError = (key: AttendanceFieldKey) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      if (Object.keys(next).length === 0) {
        setMissingSummary('');
      }
      return next;
    });
  };

  const focusMissingField = (key?: AttendanceFieldKey) => {
    window.setTimeout(() => {
      if (key === 'fullName' && fullNameInputRef.current) {
        fullNameInputRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        fullNameInputRef.current.focus({ preventScroll: true });
        return;
      }
      if (key === 'role') {
        if (roleInputRef.current) {
          roleInputRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
          roleInputRef.current.focus({ preventScroll: true });
          return;
        }
        if (roleWrapperRef.current) {
          roleWrapperRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
          const innerInput = roleWrapperRef.current.querySelector('input');
          innerInput?.focus({ preventScroll: true });
          return;
        }
      }
      if (key === 'phone' && phoneInputRef.current) {
        phoneInputRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        phoneInputRef.current.focus({ preventScroll: true });
        return;
      }
      if (key === 'signature') {
        sigPadRef.current?.focusPad();
        return;
      }
      errorBannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
  };

  const submitAttendanceWithSignature = async (signatureOverride?: string): Promise<boolean> => {
    if (submitting) return false;
    if (allowVoiceFeedback && voiceEnabled) {
      prepareAudioFeedback(language);
    }
    const signature =
      typeof signatureOverride === 'string'
        ? signatureOverride
        : sigPadRef.current?.getDataUrl() || '';

    const check = getAttendanceFieldErrors(
      {
        fullName,
        gender,
        role,
        phone,
        signature,
      },
      language
    );

    if (!check.valid) {
      setFieldErrors(check.fieldErrors);
      setMissingSummary(check.summaryError || t.checkFormError);
      onNotify(check.summaryError || t.checkFormError, 'error');
      focusMissingField(check.firstErrorKey);
      return false;
    }

    setFieldErrors({});
    setMissingSummary('');
    setSubmitting(true);
    try {
      const cleanName = fullName.trim();
      const cleanRole = role.trim();
      const ok = await onSubmitEntry({
        fullName: cleanName,
        gender,
        role: cleanRole,
        phone: phone.trim(),
        signature,
      });

      if (ok) {
        const recordSnapshot = {
          fullName: cleanName,
          gender,
          role: cleanRole,
        };
        setFullName('');
        setGender('ប្រុស');
        setRole('');
        setPhone('');
        setFieldErrors({});
        setMissingSummary('');
        sigPadRef.current?.clear();
        onNotify(t.entrySavedSuccess, 'success');
        if (allowVoiceFeedback && voiceEnabled) {
          if (voiceAnnouncementMode === 'count') {
            announceRegisteredCount(currentCount + 1, language);
          } else {
            announceRegistrationSuccess(language);
          }
        }

        if (isParticipantMode) {
          setSubmittedRecord(recordSnapshot);
        }
        return true;
      }
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitAttendanceWithSignature();
  };

  if (isParticipantMode && submittedRecord) {
    const summaryText =
      language === 'en'
        ? `Name: ${submittedRecord.fullName} (${getGenderDisplayLabel(submittedRecord.gender, language)}) — ${submittedRecord.role}`
        : `ឈ្មោះ៖ ${submittedRecord.fullName} (${submittedRecord.gender}) — ${submittedRecord.role}`;
    return (
      <section className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
        <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200">
          <CheckCircle2 className="w-8 h-8" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-lg font-semibold text-slate-900">{t.participantSuccessTitle}</h3>
          <p className="text-sm font-medium text-indigo-700">{summaryText}</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">{t.participantSuccessDesc}</p>
        </div>
        <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
          {allowVoiceFeedback && voiceEnabled && (
            <button
              type="button"
              data-testid="replay-voice-btn"
              onClick={() => {
                prepareAudioFeedback(language);
                announceRegistrationSuccess(language);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              <Volume2 className="w-4 h-4" />
              <span>{t.replayVoiceBtn}</span>
            </button>
          )}
          {onCheckName && (
            <button
              type="button"
              data-testid="check-name-btn"
              onClick={() => onCheckName(submittedRecord.fullName)}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>{t.checkNameBtn}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSubmittedRecord(null)}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            <span>{t.submitAnotherBtn}</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <UserPlus className="w-5 h-5 text-indigo-600 shrink-0" />
          <h2 className="text-base font-semibold text-slate-900">{t.formHeading}</h2>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {allowVoiceFeedback &&
            (lockVoiceOn ? (
              <span
                data-testid="participant-voice-locked-indicator"
                title={t.voiceAutoLockedTitle}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-medium whitespace-nowrap"
              >
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
                <span>{t.voiceAutoLocked}</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={handleToggleVoice}
                data-testid="voice-feedback-toggle"
                aria-pressed={voiceEnabled}
                title={
                  voiceEnabled
                    ? voiceAnnouncementMode === 'count'
                      ? t.voiceAdminCountLabel(currentCount)
                      : t.voiceOn
                    : t.voiceOff
                }
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                  voiceEnabled
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                    : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-100'
                }`}
              >
                {voiceEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{voiceEnabled ? t.voiceOn : t.voiceOff}</span>
              </button>
            ))}
          <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
            {isParticipantMode
              ? isCloudConnected
                ? t.formCloudParticipantBadge
                : t.formLocalParticipantBadge
              : isCloudConnected
                ? t.formCloudSyncBadge
                : t.formLocalSyncBadge}
          </span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-3" noValidate>
        {missingSummary && (
          <div
            ref={errorBannerRef}
            role="alert"
            data-testid="form-missing-fields-banner"
            className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <span>{missingSummary}</span>
          </div>
        )}

        <div>
          <label htmlFor="fullName" className="block text-sm font-medium text-slate-700 mb-1">
            {t.fullNameLabel} <span className="text-rose-600">*</span>
          </label>
          <div className="relative">
            <span
              className={`absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none ${
                fieldErrors.fullName ? 'text-rose-500' : 'text-slate-400'
              }`}
            >
              <User className="w-4 h-4" />
            </span>
            <input
              ref={fullNameInputRef}
              id="fullName"
              type="text"
              required
              aria-invalid={Boolean(fieldErrors.fullName)}
              maxLength={BLUEPRINT_LIMITS.NAME_MAX}
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                if (e.target.value.trim()) clearFieldError('fullName');
              }}
              placeholder={t.fullNamePlaceholder}
              className={`w-full pl-9 pr-3.5 py-2 bg-white border rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 ${
                fieldErrors.fullName
                  ? 'border-rose-500 ring-1 ring-rose-200 focus:ring-rose-500 focus:border-rose-500'
                  : 'border-slate-300 focus:ring-indigo-600 focus:border-indigo-600'
              }`}
            />
          </div>
          {fieldErrors.fullName && (
            <p className="mt-1 text-xs font-medium text-rose-600" role="alert">
              {fieldErrors.fullName}
            </p>
          )}
        </div>

        <div>
          <span className="block text-sm font-medium text-slate-700 mb-1">
            {t.genderLabel} <span className="text-rose-600">*</span>
          </span>
          <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label={t.genderLabel}>
            <button
              type="button"
              role="radio"
              aria-checked={gender === 'ប្រុស'}
              onClick={() => {
                setGender('ប្រុស');
                clearFieldError('gender');
              }}
              className={`py-2 px-3 rounded-lg border text-sm font-medium transition-colors ${
                gender === 'ប្រុស'
                  ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {t.maleLabel}
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={gender === 'ស្រី'}
              onClick={() => {
                setGender('ស្រី');
                clearFieldError('gender');
              }}
              className={`py-2 px-3 rounded-lg border text-sm font-medium transition-colors ${
                gender === 'ស្រី'
                  ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {t.femaleLabel}
            </button>
          </div>
          {fieldErrors.gender && (
            <p className="mt-1 text-xs font-medium text-rose-600" role="alert">
              {fieldErrors.gender}
            </p>
          )}
        </div>

        <div ref={roleWrapperRef}>
          <label htmlFor="participantRole" className="block text-sm font-medium text-slate-700 mb-1">
            {t.roleLabel} <span className="text-rose-600">*</span>
          </label>
          {!isParticipantMode && availableRoles ? (
            <div
              className={
                fieldErrors.role ? 'rounded-lg ring-2 ring-rose-300 border border-rose-500' : ''
              }
            >
              <RoleSelectorInput
                id="participantRole"
                value={role}
                onChange={(val) => {
                  setRole(val);
                  if (val.trim()) clearFieldError('role');
                }}
                availableRoles={availableRoles}
                customRoleMap={customRoleMap}
                language={language}
                required
                placeholder={t.rolePlaceholder}
                onCreateRole={onCreateRole}
                testIdPrefix="admin-form-role"
              />
            </div>
          ) : (
            <div className="relative">
              <span
                className={`absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none ${
                  fieldErrors.role ? 'text-rose-500' : 'text-slate-400'
                }`}
              >
                <Briefcase className="w-4 h-4" />
              </span>
              <input
                ref={roleInputRef}
                id="participantRole"
                type="text"
                required
                aria-invalid={Boolean(fieldErrors.role)}
                maxLength={BLUEPRINT_LIMITS.ROLE_MAX}
                value={role}
                onChange={(e) => {
                  setRole(e.target.value);
                  if (e.target.value.trim()) clearFieldError('role');
                }}
                placeholder={t.rolePlaceholder}
                className={`w-full pl-9 pr-3.5 py-2 bg-white border rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 ${
                  fieldErrors.role
                    ? 'border-rose-500 ring-1 ring-rose-200 focus:ring-rose-500 focus:border-rose-500'
                    : 'border-slate-300 focus:ring-indigo-600 focus:border-indigo-600'
                }`}
              />
            </div>
          )}
          {fieldErrors.role && (
            <p className="mt-1 text-xs font-medium text-rose-600" role="alert">
              {fieldErrors.role}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="participantPhone" className="block text-sm font-medium text-slate-700 mb-1">
            {t.phoneLabel} <span className="text-rose-600">*</span>
          </label>
          <div className="relative">
            <span
              className={`absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none ${
                fieldErrors.phone ? 'text-rose-500' : 'text-slate-400'
              }`}
            >
              <Phone className="w-4 h-4" />
            </span>
            <input
              ref={phoneInputRef}
              id="participantPhone"
              type="tel"
              required
              aria-invalid={Boolean(fieldErrors.phone)}
              maxLength={BLUEPRINT_LIMITS.PHONE_MAX}
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                if (e.target.value.trim()) clearFieldError('phone');
              }}
              placeholder={t.phonePlaceholder}
              className={`w-full pl-9 pr-3.5 py-2 bg-white border rounded-lg text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 ${
                fieldErrors.phone
                  ? 'border-rose-500 ring-1 ring-rose-200 focus:ring-rose-500 focus:border-rose-500'
                  : 'border-slate-300 focus:ring-indigo-600 focus:border-indigo-600'
              }`}
            />
          </div>
          {fieldErrors.phone && (
            <p className="mt-1 text-xs font-medium text-rose-600" role="alert">
              {fieldErrors.phone}
            </p>
          )}
        </div>

        <SignaturePad
          ref={sigPadRef}
          label={t.signatureLabel}
          language={language}
          required
          heightClass="h-32"
          testId="participant-signature-canvas"
          hasError={Boolean(fieldErrors.signature)}
          errorText={fieldErrors.signature}
          onChange={(dataUrl) => {
            if (dataUrl) clearFieldError('signature');
          }}
          primaryActionLabel={
            isParticipantMode ? (submitting ? t.savingBtn : t.saveAttendanceBtn) : undefined
          }
          primaryActionBusy={isParticipantMode ? submitting : false}
          onPrimaryAction={
            isParticipantMode ? (dataUrl) => submitAttendanceWithSignature(dataUrl) : undefined
          }
          onNotify={onNotify}
        />

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-medium text-sm rounded-lg flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>{submitting ? t.savingBtn : t.saveAttendanceBtn}</span>
        </button>
      </form>
    </section>
  );
}
