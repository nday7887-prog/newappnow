import React, { useEffect, useRef, useState } from 'react';
import { Briefcase, CheckCircle2, Phone, User, UserPlus, Volume2, VolumeX } from 'lucide-react';
import type { AppLanguage, Gender } from '../types/attendance';
import { BLUEPRINT_LIMITS, validateAttendanceInput } from '../utils/attendanceLogic';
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
  const sigPadRef = useRef<SignaturePadHandle>(null);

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

  const submitAttendanceWithSignature = async (signatureOverride?: string): Promise<boolean> => {
    if (submitting) return false;
    if (allowVoiceFeedback && voiceEnabled) {
      prepareAudioFeedback(language);
    }
    const signature =
      typeof signatureOverride === 'string'
        ? signatureOverride
        : sigPadRef.current?.getDataUrl() || '';

    const check = validateAttendanceInput(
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
      onNotify(check.error || t.checkFormError, 'error');
      return false;
    }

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
        <div>
          <label htmlFor="fullName" className="block text-sm font-medium text-slate-700 mb-1">
            {t.fullNameLabel} <span className="text-rose-600">*</span>
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
              <User className="w-4 h-4" />
            </span>
            <input
              id="fullName"
              type="text"
              required
              maxLength={BLUEPRINT_LIMITS.NAME_MAX}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={t.fullNamePlaceholder}
              className="w-full pl-9 pr-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
            />
          </div>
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
              onClick={() => setGender('ប្រុស')}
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
              onClick={() => setGender('ស្រី')}
              className={`py-2 px-3 rounded-lg border text-sm font-medium transition-colors ${
                gender === 'ស្រី'
                  ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {t.femaleLabel}
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="participantRole" className="block text-sm font-medium text-slate-700 mb-1">
            {t.roleLabel} <span className="text-rose-600">*</span>
          </label>
          {!isParticipantMode && availableRoles ? (
            <RoleSelectorInput
              id="participantRole"
              value={role}
              onChange={setRole}
              availableRoles={availableRoles}
              customRoleMap={customRoleMap}
              language={language}
              required
              placeholder={t.rolePlaceholder}
              onCreateRole={onCreateRole}
              testIdPrefix="admin-form-role"
            />
          ) : (
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
                <Briefcase className="w-4 h-4" />
              </span>
              <input
                id="participantRole"
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.ROLE_MAX}
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder={t.rolePlaceholder}
                className="w-full pl-9 pr-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
              />
            </div>
          )}
        </div>

        <div>
          <label htmlFor="participantPhone" className="block text-sm font-medium text-slate-700 mb-1">
            {t.phoneLabel} <span className="text-rose-600">*</span>
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
              <Phone className="w-4 h-4" />
            </span>
            <input
              id="participantPhone"
              type="tel"
              required
              maxLength={BLUEPRINT_LIMITS.PHONE_MAX}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={t.phonePlaceholder}
              className="w-full pl-9 pr-3.5 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
            />
          </div>
        </div>

        <SignaturePad
          ref={sigPadRef}
          label={t.signatureLabel}
          language={language}
          required
          heightClass="h-32"
          testId="participant-signature-canvas"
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
