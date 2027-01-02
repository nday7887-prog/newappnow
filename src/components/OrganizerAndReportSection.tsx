import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  Calendar,
  Camera,
  Copy,
  Eye,
  Facebook,
  FileImage,
  FileText,
  Hash,
  ImagePlus,
  Languages,
  LayoutTemplate,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  Sparkles,
  Stamp,
  Trash2,
} from 'lucide-react';
import type {
  AppLanguage,
  AppendixPhoto,
  AttendanceEntry,
  RoleSortConfig,
  SessionMeta,
} from '../types/attendance';
import type {
  ReportTemplateSchema,
  SessionReportTemplatesState,
} from '../types/reportTemplates';
import {
  BLUEPRINT_LIMITS,
  calculateAttendanceStats,
  calculateRoleSummaries,
  createOfficialReportTemplateDefaults,
  DEFAULT_ROLE_SORT_CONFIG,
  generateRecordId,
  getReportEnglishRolesMap,
  toKhmerDigits,
} from '../utils/attendanceLogic';
import { getLocalizedRoleLabel, UI_COPY } from '../utils/i18n';
import {
  computeLunarDateFromSolarText,
  extractSolarIsoDate,
  formatKhmerLunarDate,
  formatOfficialSolarDate,
} from '../utils/khmerLunarDate';
import { compressImageFileToDataUrl } from '../utils/photoCompress';
import {
  formatReportRefNumber,
  hasConcreteReportReference,
  issueNextReportNumber,
  loadReportNumberingConfig,
  saveReportNumberingConfig,
  type ReportNumberingConfig,
} from '../utils/reportNumbering';
import {
  BUILT_IN_REPORT_TEMPLATE_OPTIONS,
  formatCompositionSummaryText,
} from '../utils/reportTemplates';
import { countTranslatedFields } from '../utils/reportTranslation';
import {
  clearSignaturePreset,
  loadSavedSignatures,
  saveSignaturePreset,
  type SavedSignatureSlot,
  type SavedSignaturesStore,
} from '../utils/savedSignatures';
import { CameraCaptureModal } from './CameraCaptureModal';
import { ReportTranslationModal } from './ReportTranslationModal';
import { SignaturePad, type SignaturePadHandle } from './SignaturePad';
import { SmoothInput, SmoothTextarea } from './SmoothField';
import { TemplateReportFormEditor } from './TemplateReportFormEditor';

interface OrganizerAndReportSectionProps {
  meta: SessionMeta;
  entries: readonly AttendanceEntry[];
  photos: readonly AppendixPhoto[];
  language: AppLanguage;
  roleSortConfig?: RoleSortConfig;
  storageScopeUid?: string | null;
  templateState?: SessionReportTemplatesState;
  customTemplates?: readonly ReportTemplateSchema[];
  onTemplateStateChange?: (next: SessionReportTemplatesState) => void;
  onOpenTemplateBuilder?: (editTemplateId?: string | null) => void;
  onOpenSocialPost?: () => void;
  onLanguageChange: (language: AppLanguage) => void;
  onMetaChange: (patch: Partial<SessionMeta>, commitCloud?: boolean) => void;
  onAddPhoto: (photo: AppendixPhoto) => Promise<void>;
  onUpdatePhotoCaption: (photoId: string, caption: string) => void;
  onRemovePhoto: (photoId: string) => Promise<void>;
  onOpenReportPreview: () => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
}

type ReportTab = 'header_process' | 'results_next' | 'footer_appendix';

export function OrganizerAndReportSection({
  meta,
  entries,
  photos,
  language,
  roleSortConfig = DEFAULT_ROLE_SORT_CONFIG,
  storageScopeUid = 'guest',
  templateState,
  customTemplates = [],
  onTemplateStateChange,
  onOpenTemplateBuilder,
  onOpenSocialPost,
  onLanguageChange,
  onMetaChange,
  onAddPhoto,
  onUpdatePhotoCaption,
  onRemovePhoto,
  onOpenReportPreview,
  onNotify,
}: OrganizerAndReportSectionProps) {
  const orgSigRef = useRef<SignaturePadHandle>(null);
  const [activeTab, setActiveTab] = useState<ReportTab>('header_process');
  const [translationModalOpen, setTranslationModalOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [savedSigs, setSavedSigs] = useState<SavedSignaturesStore>(() =>
    loadSavedSignatures(storageScopeUid)
  );
  const [numConfig, setNumConfig] = useState<ReportNumberingConfig>(() =>
    loadReportNumberingConfig(storageScopeUid)
  );
  const [numSettingsOpen, setNumSettingsOpen] = useState(false);
  const autoIssuedSessionRef = useRef<string>('');

  useEffect(() => {
    setSavedSigs(loadSavedSignatures(storageScopeUid));
    setNumConfig(loadReportNumberingConfig(storageScopeUid));
  }, [storageScopeUid]);

  const t = UI_COPY[language];
  const isEn = language === 'en';
  const formatNum = (val: number) => (isEn ? String(val) : toKhmerDigits(val));
  const stats = useMemo(() => calculateAttendanceStats(entries), [entries]);
  const roleSummaries = useMemo(
    () => calculateRoleSummaries(entries, roleSortConfig),
    [entries, roleSortConfig]
  );
  const enRolesMap = useMemo(
    () => (isEn ? getReportEnglishRolesMap(meta) : undefined),
    [isEn, meta]
  );
  const translatedFieldCount = useMemo(
    () => countTranslatedFields(meta.reportEnglishJson),
    [meta.reportEnglishJson]
  );

  const handleApplyOfficialTemplate = () => {
    const patch = createOfficialReportTemplateDefaults(meta, language);
    if (numConfig.autoEnabled && !hasConcreteReportReference(meta.reportReference)) {
      const { referenceText, nextConfig } = issueNextReportNumber(storageScopeUid, numConfig);
      setNumConfig(nextConfig);
      patch.reportReference = referenceText;
    }
    onMetaChange(patch, true);
    onNotify(t.templateInsertedToast, 'success');
  };

  // Auto-issue next report reference number once per session when Auto mode is turned ON and ref is blank
  useEffect(() => {
    if (!numConfig.autoEnabled) return;
    if (!meta.ownerId || meta.ownerId === 'local' || meta.ownerId === 'guest') return;
    if (hasConcreteReportReference(meta.reportReference)) return;
    if (autoIssuedSessionRef.current === meta.id) return;
    autoIssuedSessionRef.current = meta.id;
    const { referenceText, nextConfig } = issueNextReportNumber(storageScopeUid, numConfig);
    setNumConfig(nextConfig);
    onMetaChange({ reportReference: referenceText }, true);
  }, [meta.id, meta.ownerId, meta.reportReference, numConfig, storageScopeUid, onMetaChange]);

  const handleSaveSigPreset = (slot: SavedSignatureSlot) => {
    const isApprover = slot === 'approver';
    const sig = isApprover ? meta.reportApprovalSignature : meta.organizerSignature;
    if (!sig) {
      onNotify(
        isEn ? 'Please draw or upload a signature first.' : 'សូមគូស ឬបញ្ចូលរូបភាពហត្ថលេខាជាមុនសិន។',
        'info'
      );
      return;
    }
    const next = saveSignaturePreset(storageScopeUid, slot, {
      name: isApprover ? meta.reportApprovalName : meta.organizerName,
      role: isApprover ? meta.reportApprovalTitle : meta.organizerRole,
      signature: sig,
    });
    setSavedSigs(next);
    onNotify(
      isEn
        ? isApprover
          ? 'Head of Organization signature saved!'
          : 'Report Maker signature saved!'
        : isApprover
          ? 'បានរក្សាទុកហត្ថលេខាប្រធានអង្គភាពរួចរាល់!'
          : 'បានរក្សាទុកហត្ថលេខាអ្នកធ្វើរបាយការណ៍រួចរាល់!',
      'success'
    );
  };

  const handleApplySigPreset = (slot: SavedSignatureSlot) => {
    const preset = savedSigs[slot];
    if (!preset) return;
    if (slot === 'approver') {
      const patch: Partial<SessionMeta> = { reportApprovalSignature: preset.signature };
      if (!meta.reportApprovalName.trim() && preset.name) patch.reportApprovalName = preset.name;
      if (!meta.reportApprovalTitle.trim() && preset.role) patch.reportApprovalTitle = preset.role;
      onMetaChange(patch, true);
    } else {
      const patch: Partial<SessionMeta> = { organizerSignature: preset.signature };
      if (!meta.organizerName.trim() && preset.name) patch.organizerName = preset.name;
      if (!meta.organizerRole.trim() && preset.role) patch.organizerRole = preset.role;
      onMetaChange(patch, true);
    }
    onNotify(
      isEn ? 'Saved signature applied!' : 'បានបញ្ចូលហត្ថលេខាដែលបានរក្សាទុករួចរាល់!',
      'success'
    );
  };

  const handleClearSigPreset = (slot: SavedSignatureSlot) => {
    setSavedSigs(clearSignaturePreset(storageScopeUid, slot));
    onNotify(
      isEn ? 'Saved signature removed.' : 'បានលុបហត្ថលេខាដែលបានរក្សាទុក។',
      'info'
    );
  };

  const handleUpdateNumConfig = (patch: Partial<ReportNumberingConfig>) => {
    const next = saveReportNumberingConfig(storageScopeUid, { ...numConfig, ...patch });
    setNumConfig(next);
    if (patch.autoEnabled === true) {
      autoIssuedSessionRef.current = '';
    }
  };

  const handleIssueNextRef = () => {
    const { referenceText, nextConfig } = issueNextReportNumber(storageScopeUid, numConfig);
    setNumConfig(nextConfig);
    autoIssuedSessionRef.current = meta.id;
    onMetaChange({ reportReference: referenceText }, true);
    onNotify(
      isEn ? `Assigned number: ${referenceText}` : `បានចេញលេខរៀង៖ ${referenceText}`,
      'success'
    );
  };

  const handleCopyComposition = async () => {
    const summaryText = formatCompositionSummaryText(entries, roleSortConfig, language, enRolesMap);
    if (!summaryText) {
      onNotify(t.autoFillNoEntriesToast, 'info');
      return;
    }
    try {
      await navigator.clipboard.writeText(summaryText);
      onNotify(
        isEn ? 'Composition summary copied!' : 'បានចម្លងសេចក្តីសង្ខេបសមាសភាពចូលរួមរួចរាល់!',
        'success'
      );
    } catch {
      onNotify(isEn ? 'Could not copy automatically.' : 'មិនអាចចម្លងស្វ័យប្រវត្តិបានទេ។', 'info');
    }
  };

  const solarDateIsoValue = useMemo(
    () => extractSolarIsoDate(meta.reportSolarDate) || extractSolarIsoDate(meta.date),
    [meta.reportSolarDate, meta.date]
  );

  const handleSolarDatePickerChange = (isoValue: string) => {
    const match = isoValue.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const nextSolar = formatOfficialSolarDate(year, month, day, {
      language,
      existingSolarText: meta.reportSolarDate,
    });
    const nextLunar = formatKhmerLunarDate(year, month, day);
    if (!nextSolar || !nextLunar) return;
    onMetaChange({ reportSolarDate: nextSolar, reportLunarDate: nextLunar }, true);
    onNotify(t.lunarAutoUpdatedToast, 'success');
  };

  const handleSolarDateTextChange = (val: string) => {
    const computedLunar = computeLunarDateFromSolarText(val);
    if (computedLunar && computedLunar !== meta.reportLunarDate) {
      onMetaChange({ reportSolarDate: val, reportLunarDate: computedLunar }, false);
    } else {
      onMetaChange({ reportSolarDate: val }, false);
    }
  };

  const handleRecalcLunarDate = () => {
    const nextLunar =
      computeLunarDateFromSolarText(meta.reportSolarDate) ||
      computeLunarDateFromSolarText(meta.date);
    if (!nextLunar) {
      onNotify(t.lunarParseErrorToast, 'info');
      return;
    }
    onMetaChange({ reportLunarDate: nextLunar }, true);
    onNotify(t.lunarAutoUpdatedToast, 'success');
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    let addedCount = 0;
    let failedCount = 0;

    for (let fileIdx = 0; fileIdx < files.length; fileIdx += 1) {
      const file = files[fileIdx];
      if (!file.type.startsWith('image/')) continue;
      const compressed = await compressImageFileToDataUrl(file);
      if (!compressed) {
        failedCount += 1;
        continue;
      }

      await onAddPhoto({
        id: generateRecordId('photo'),
        sessionId: meta.id,
        ownerId: meta.ownerId,
        dataUrl: compressed,
        caption: `${t.photoPrefix} ${photos.length + addedCount + 1}`,
        createdAtMs: Date.now() + fileIdx,
      });
      addedCount += 1;
    }

    if (failedCount > 0) {
      onNotify(t.photoTooLargeError, 'error');
    }
    if (addedCount > 0) {
      onNotify(t.photoAddedToast, 'success');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6 items-start">
      {/* Organizer Signature Card */}
      <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Stamp className="w-5 h-5 text-indigo-600 shrink-0" />
            <h2 className="text-base font-semibold text-slate-900">{t.organizerTitle}</h2>
          </div>
          <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
            {t.officialSigBadge}
          </span>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label htmlFor="organizerName" className="block text-sm font-medium text-slate-700 mb-1.5">
              {t.organizerNameLabel}
            </label>
            <SmoothInput
              id="organizerName"
              type="text"
              maxLength={BLUEPRINT_LIMITS.NAME_MAX}
              value={meta.organizerName}
              onValueChange={(val) => onMetaChange({ organizerName: val }, false)}
              onCommit={() => onMetaChange({}, true)}
              placeholder={t.organizerNamePlaceholder}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div>
            <label htmlFor="organizerRole" className="block text-sm font-medium text-slate-700 mb-1.5">
              {t.organizerRoleLabel}
            </label>
            <SmoothInput
              id="organizerRole"
              type="text"
              maxLength={BLUEPRINT_LIMITS.ROLE_MAX}
              value={meta.organizerRole}
              onValueChange={(val) => onMetaChange({ organizerRole: val }, false)}
              onCommit={() => onMetaChange({}, true)}
              placeholder={t.organizerRolePlaceholder}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <SignaturePad
            key={`org-sig-${meta.id}`}
            ref={orgSigRef}
            label={t.organizerSigLabel}
            placeholder={t.organizerSigPlaceholder}
            language={language}
            heightClass="h-36"
            initialValue={meta.organizerSignature}
            testId="organizer-signature-canvas"
            onCommit={(dataUrl) => onMetaChange({ organizerSignature: dataUrl }, true)}
            onNotify={onNotify}
          />

          {/* Saved Report Maker / Organizer Signature Bar */}
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-700">
                {isEn ? 'Saved Reporter Signature' : 'រក្សាទុកហត្ថលេខាអ្នកធ្វើរបាយការណ៍'}
              </span>
              <button
                type="button"
                data-testid="save-reporter-sig-preset-btn"
                onClick={() => handleSaveSigPreset('reporter')}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-md text-[11px] font-semibold transition-colors"
              >
                <Save className="w-3 h-3" />
                <span>{isEn ? 'Save' : 'រក្សាទុក'}</span>
              </button>
            </div>
            {savedSigs.reporter ? (
              <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-md px-2 py-1.5">
                <img
                  src={savedSigs.reporter.signature}
                  alt={savedSigs.reporter.name || 'Saved reporter signature'}
                  className="h-8 w-16 object-contain bg-slate-50 rounded border border-slate-100 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold text-slate-800 truncate">
                    {savedSigs.reporter.name || (isEn ? 'Saved Signature' : 'ហត្ថលេខាដែលបានរក្សាទុក')}
                  </p>
                  {savedSigs.reporter.role && (
                    <p className="text-[10px] text-slate-500 truncate">{savedSigs.reporter.role}</p>
                  )}
                </div>
                <button
                  type="button"
                  data-testid="apply-reporter-sig-preset-btn"
                  onClick={() => handleApplySigPreset('reporter')}
                  className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-[11px] font-semibold shrink-0 transition-colors"
                >
                  <BookmarkCheck className="w-3 h-3" />
                  <span>{isEn ? 'Use' : 'ប្រើ'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleClearSigPreset('reporter')}
                  aria-label={isEn ? 'Remove saved signature' : 'លុបហត្ថលេខាដែលបានរក្សាទុក'}
                  className="p-1 text-rose-600 hover:bg-rose-50 rounded-md shrink-0 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <p className="text-[11px] text-slate-500 leading-snug">
                {isEn
                  ? 'Save once to reuse your signature and name across future reports.'
                  : 'ចុច «រក្សាទុក» ដើម្បីប្រើឡើងវិញលើរបាយការណ៍ក្រោយៗដោយមិនបាច់គូសថ្មី។'}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Official Report Template & Appendix Card */}
      <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-3.5 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-5 h-5 text-indigo-600 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[15px] sm:text-base font-semibold text-slate-900 truncate">{t.reportSectionTitle}</h2>
              <p className="text-xs text-slate-500">
                {t.reportSectionMeta(photos.length, stats.total)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleApplyOfficialTemplate}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t.insertTemplateBtn}</span>
            </button>

            <button
              type="button"
              data-testid="open-translation-prompt-btn"
              onClick={() => setTranslationModalOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              <Languages className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t.translationBtnLabel}</span>
              {translatedFieldCount > 0 && (
                <span className="font-semibold text-emerald-700 hidden sm:inline">· {t.translationReadyBadge}</span>
              )}
            </button>

            {/* Khmer / English Language Switcher */}
            <div
              role="group"
              aria-label={t.languageSwitcherLabel}
              className="grid grid-cols-2 sm:inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5"
            >
              <button
                type="button"
                aria-pressed={language === 'km'}
                onClick={() => onLanguageChange('km')}
                className={`px-2 sm:px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
                  language === 'km'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.khmerReportLabel}
              </button>
              <button
                type="button"
                aria-pressed={language === 'en'}
                onClick={() => onLanguageChange('en')}
                className={`px-2 sm:px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
                  language === 'en'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.englishReportLabel}
              </button>
            </div>

            {onOpenSocialPost && (
              <button
                type="button"
                data-testid="report-open-facebook-btn"
                onClick={onOpenSocialPost}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 bg-[#1877F2]/10 hover:bg-[#1877F2]/20 text-[#1877F2] border border-[#1877F2]/30 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
              >
                <Facebook className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isEn ? 'Post FB' : 'បង្ហោះ FB'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenReportPreview}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t.previewA4Btn}</span>
            </button>
          </div>
        </div>

        {/* Report Format / Template Selector Bar */}
        {templateState && onTemplateStateChange && (
          <div className="px-3.5 sm:px-5 py-3 border-b border-slate-200 bg-indigo-50/40 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <LayoutTemplate className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>{t.reportTemplatePickerLabel}</span>
              </div>
              <div className="flex items-center gap-1.5">
                {templateState.activeTemplateId !== 'standard_workshop' &&
                  customTemplates.some((tpl) => tpl.id === templateState.activeTemplateId) &&
                  onOpenTemplateBuilder && (
                    <button
                      type="button"
                      onClick={() => onOpenTemplateBuilder(templateState.activeTemplateId)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 sm:py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-[11px] font-semibold rounded-lg transition-colors"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>{t.editTemplateBtn}</span>
                    </button>
                  )}
                {onOpenTemplateBuilder && (
                  <button
                    type="button"
                    data-testid="open-template-builder-btn"
                    onClick={() => onOpenTemplateBuilder(null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 sm:py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.createTemplateBtn}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5">
              {BUILT_IN_REPORT_TEMPLATE_OPTIONS.map((opt) => {
                const active = templateState.activeTemplateId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`report-tpl-${opt.id}`}
                    onClick={() =>
                      onTemplateStateChange({ ...templateState, activeTemplateId: opt.id })
                    }
                    title={isEn ? opt.descEn : opt.descKm}
                    className={`px-2.5 py-2 sm:py-1 rounded-lg text-[11px] font-semibold border transition-colors text-center sm:text-left leading-snug sm:whitespace-nowrap ${
                      active
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 hover:border-indigo-300'
                    }`}
                  >
                    {isEn ? opt.nameEn : opt.nameKm}
                  </button>
                );
              })}
              {customTemplates.map((tpl) => {
                const active = templateState.activeTemplateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() =>
                      onTemplateStateChange({ ...templateState, activeTemplateId: tpl.id })
                    }
                    className={`px-2.5 py-2 sm:py-1 rounded-lg text-[11px] font-semibold border transition-colors text-center sm:text-left leading-snug sm:whitespace-nowrap ${
                      active
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                    }`}
                  >
                    ★ {tpl.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Sub-navigation Tabs */}
        <div className="px-3 sm:px-5 pt-2.5 sm:pt-3 border-b border-slate-200 flex flex-nowrap overflow-x-auto gap-1 sm:gap-1.5 bg-slate-50/40">
          {templateState && templateState.activeTemplateId !== 'standard_workshop' ? (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('header_process')}
                className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab !== 'footer_appendix'
                    ? 'border-indigo-600 text-indigo-700 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {language === 'en' ? '1. Form Details' : '១. បំពេញព័ត៌មានទម្រង់'}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('footer_appendix')}
                className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  activeTab === 'footer_appendix'
                    ? 'border-indigo-600 text-indigo-700 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileImage className="w-3.5 h-3.5 shrink-0" />
                <span>{t.tab3(photos.length)}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('header_process')}
                className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'header_process'
                    ? 'border-indigo-600 text-indigo-700 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.tab1}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('results_next')}
                className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'results_next'
                    ? 'border-indigo-600 text-indigo-700 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.tab2}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('footer_appendix')}
                className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  activeTab === 'footer_appendix'
                    ? 'border-indigo-600 text-indigo-700 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileImage className="w-3.5 h-3.5 shrink-0" />
                <span>{t.tab3(photos.length)}</span>
              </button>
            </>
          )}
        </div>

        <div className="p-3.5 sm:p-5 space-y-4">
          {templateState &&
            templateState.activeTemplateId !== 'standard_workshop' &&
            activeTab !== 'footer_appendix' &&
            onTemplateStateChange && (
              <TemplateReportFormEditor
                language={language}
                entries={entries}
                roleSortConfig={roleSortConfig}
                templateState={templateState}
                customTemplates={customTemplates}
                onChangeState={onTemplateStateChange}
                onNotify={onNotify}
              />
            )}

          {(!templateState || templateState.activeTemplateId === 'standard_workshop') &&
            activeTab === 'header_process' && (
            <>
              <div>
                <label htmlFor="reportTitle" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.reportProgramTitleLabel}
                </label>
                <SmoothInput
                  id="reportTitle"
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.TITLE_MAX}
                  value={meta.reportTitle}
                  onValueChange={(val) => onMetaChange({ reportTitle: val }, false)}
                  onCommit={() => onMetaChange({}, true)}
                  placeholder={t.reportProgramTitlePlaceholder}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="institutionHeader" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.institutionHeaderLabel}
                  </label>
                  <SmoothTextarea
                    id="institutionHeader"
                    rows={3}
                    maxLength={BLUEPRINT_LIMITS.INSTITUTION_MAX}
                    value={meta.institutionHeader}
                    onValueChange={(val) => onMetaChange({ institutionHeader: val }, false)}
                    onCommit={() => onMetaChange({}, true)}
                    placeholder={
                      isEn
                        ? 'Ministry of Education, Youth and Sport\nGeneral Department of Education\nPrimary Education Department'
                        : 'ក្រសួងអប់រំ យុវជន និងកីឡា\nអគ្គនាយកដ្ឋានអប់រំ\nនាយកដ្ឋានបឋមសិក្សា'
                    }
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div className="space-y-3">
                  <div>
                    <label htmlFor="reportLocation" className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.reportLocationLabel}
                    </label>
                    <SmoothInput
                      id="reportLocation"
                      type="text"
                      maxLength={BLUEPRINT_LIMITS.LOCATION_MAX}
                      value={meta.reportLocation}
                      onValueChange={(val) => onMetaChange({ reportLocation: val }, false)}
                      onCommit={() => onMetaChange({}, true)}
                      placeholder={t.reportLocationPlaceholder}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                      <label htmlFor="reportReference" className="text-xs font-semibold text-slate-700">
                        {t.reportReferenceLabel}
                      </label>
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          data-testid="report-num-auto-toggle"
                          onClick={() => handleUpdateNumConfig({ autoEnabled: !numConfig.autoEnabled })}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-colors ${
                            numConfig.autoEnabled
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                              : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <Hash className="w-3 h-3" />
                          <span>
                            {isEn
                              ? numConfig.autoEnabled
                                ? 'Auto: ON'
                                : 'Auto: OFF'
                              : numConfig.autoEnabled
                                ? 'ស្វ័យប្រវត្តិ៖ បើក'
                                : 'ស្វ័យប្រវត្តិ៖ បិទ'}
                          </span>
                        </button>
                        <button
                          type="button"
                          data-testid="report-num-issue-btn"
                          onClick={handleIssueNextRef}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition-colors"
                        >
                          <span>{isEn ? 'Next #' : 'ចេញលេខ'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setNumSettingsOpen((v) => !v)}
                          aria-label={isEn ? 'Numbering format settings' : 'កំណត់ទម្រង់លេខរៀង'}
                          className={`p-1 rounded-md border transition-colors ${
                            numSettingsOpen
                              ? 'bg-slate-200 text-slate-900 border-slate-400'
                              : 'bg-white text-slate-500 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <Settings2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <SmoothInput
                      id="reportReference"
                      type="text"
                      maxLength={BLUEPRINT_LIMITS.REFERENCE_MAX}
                      value={meta.reportReference}
                      onValueChange={(val) => onMetaChange({ reportReference: val }, false)}
                      onCommit={() => onMetaChange({}, true)}
                      placeholder={t.reportReferencePlaceholder}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                    {numSettingsOpen && (
                      <div className="mt-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-[11px]">
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              {isEn ? 'Prefix' : 'បុព្វបទ'}
                            </label>
                            <input
                              type="text"
                              value={numConfig.prefix}
                              onChange={(e) => handleUpdateNumConfig({ prefix: e.target.value })}
                              className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              {isEn ? 'Next #' : 'លេខបន្ទាប់'}
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={numConfig.nextNumber}
                              onChange={(e) =>
                                handleUpdateNumConfig({ nextNumber: Math.max(1, Number(e.target.value) || 1) })
                              }
                              className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-xs tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              {isEn ? 'Suffix' : 'បច្ច័យបទ'}
                            </label>
                            <input
                              type="text"
                              value={numConfig.suffix}
                              onChange={(e) => handleUpdateNumConfig({ suffix: e.target.value })}
                              className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-xs"
                            />
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-3">
                            <label className="inline-flex items-center gap-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={numConfig.includeYear}
                                onChange={(e) => handleUpdateNumConfig({ includeYear: e.target.checked })}
                              />
                              <span>{isEn ? 'Include year' : 'ដាក់ឆ្នាំ'}</span>
                            </label>
                            <label className="inline-flex items-center gap-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={numConfig.useKhmerDigits}
                                onChange={(e) => handleUpdateNumConfig({ useKhmerDigits: e.target.checked })}
                              />
                              <span>{isEn ? 'Khmer digits' : 'លេខខ្មែរ'}</span>
                            </label>
                          </div>
                          <span className="font-semibold text-indigo-700">
                            {isEn ? 'Preview:' : 'គំរូ៖'} {formatReportRefNumber(numConfig)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="reportIntro" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.reportIntroLabel}
                </label>
                <SmoothTextarea
                  id="reportIntro"
                  rows={2}
                  maxLength={BLUEPRINT_LIMITS.SECTION_MAX}
                  value={meta.reportIntro}
                  onValueChange={(val) => onMetaChange({ reportIntro: val }, false)}
                  onCommit={() => onMetaChange({}, true)}
                  placeholder={t.reportIntroPlaceholder}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>

              <div>
                <label htmlFor="reportObjectives" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.reportObjectivesLabel}
                </label>
                <SmoothTextarea
                  id="reportObjectives"
                  rows={3}
                  maxLength={BLUEPRINT_LIMITS.SECTION_MAX}
                  value={meta.reportObjectives}
                  onValueChange={(val) => onMetaChange({ reportObjectives: val }, false)}
                  onCommit={() => onMetaChange({}, true)}
                  placeholder={t.reportObjectivesPlaceholder}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>

              {/* Live II. Composition Preview (Auto-synced from Attendance) */}
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      {t.liveCompositionTitle}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                      {isEn ? 'Auto' : 'ស្វ័យប្រវត្តិ'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-indigo-700 tabular-nums">
                      {isEn
                        ? `Total ${formatNum(stats.total)} · F ${formatNum(stats.female)} · M ${formatNum(stats.male)}`
                        : `សរុប ${formatNum(stats.total)} · ស្រី ${formatNum(stats.female)} · ប្រុស ${formatNum(stats.male)}`}
                    </span>
                    {entries.length > 0 && (
                      <button
                        type="button"
                        data-testid="copy-composition-btn"
                        onClick={() => void handleCopyComposition()}
                        className="inline-flex items-center gap-1 px-2 py-0.5 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-md text-[10px] font-semibold transition-colors"
                      >
                        <Copy className="w-3 h-3" />
                        <span>{isEn ? 'Copy' : 'ចម្លង'}</span>
                      </button>
                    )}
                  </div>
                </div>
                {roleSummaries.length > 0 ? (
                  <div className="text-xs text-slate-700 space-y-0.5 pl-2">
                    {roleSummaries.map((r) => (
                      <div key={r.role} className="flex items-center justify-between gap-3">
                        <span className="truncate">
                          − {getLocalizedRoleLabel(r.role, language, enRolesMap)}
                        </span>
                        <span className="shrink-0 tabular-nums font-mono text-[11px]">
                          {isEn
                            ? `Total ${formatNum(r.total)} · Female ${formatNum(r.female)}`
                            : `សរុប ${formatNum(r.total)}នាក់ · ស្រី ${formatNum(r.female)}នាក់`}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">{t.liveCompositionEmpty}</p>
                )}
              </div>

              <div>
                <label htmlFor="reportProcess" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.reportProcessLabel}
                </label>
                <SmoothTextarea
                  id="reportProcess"
                  rows={4}
                  maxLength={BLUEPRINT_LIMITS.PROCESS_MAX}
                  value={meta.reportProcess}
                  onValueChange={(val) => onMetaChange({ reportProcess: val }, false)}
                  onCommit={() => onMetaChange({}, true)}
                  placeholder={t.reportProcessPlaceholder}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
            </>
          )}

          {(!templateState || templateState.activeTemplateId === 'standard_workshop') &&
            activeTab === 'results_next' && (
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="reportStrengths" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportStrengthsLabel}
                  </label>
                  <SmoothTextarea
                    id="reportStrengths"
                    rows={3}
                    maxLength={BLUEPRINT_LIMITS.SECTION_MAX}
                    value={meta.reportStrengths}
                    onValueChange={(val) => onMetaChange({ reportStrengths: val }, false)}
                    onCommit={() => onMetaChange({}, true)}
                    placeholder={t.reportStrengthsPlaceholder}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div>
                  <label htmlFor="reportImprovements" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportImprovementsLabel}
                  </label>
                  <SmoothTextarea
                    id="reportImprovements"
                    rows={3}
                    maxLength={BLUEPRINT_LIMITS.SECTION_MAX}
                    value={meta.reportImprovements}
                    onValueChange={(val) => onMetaChange({ reportImprovements: val }, false)}
                    onCommit={() => onMetaChange({}, true)}
                    placeholder={t.reportImprovementsPlaceholder}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="reportChallenges" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportChallengesLabel}
                  </label>
                  <SmoothTextarea
                    id="reportChallenges"
                    rows={2}
                    maxLength={BLUEPRINT_LIMITS.SECTION_MAX}
                    value={meta.reportChallenges}
                    onValueChange={(val) => onMetaChange({ reportChallenges: val }, false)}
                    onCommit={() => onMetaChange({}, true)}
                    placeholder={t.reportChallengesPlaceholder}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div>
                  <label htmlFor="reportSolutions" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportSolutionsLabel}
                  </label>
                  <SmoothTextarea
                    id="reportSolutions"
                    rows={2}
                    maxLength={BLUEPRINT_LIMITS.SECTION_MAX}
                    value={meta.reportSolutions}
                    onValueChange={(val) => onMetaChange({ reportSolutions: val }, false)}
                    onCommit={() => onMetaChange({}, true)}
                    placeholder={t.reportSolutionsPlaceholder}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="reportSuggestions" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportSuggestionsLabel}
                  </label>
                  <SmoothTextarea
                    id="reportSuggestions"
                    rows={2}
                    maxLength={BLUEPRINT_LIMITS.SECTION_MAX}
                    value={meta.reportSuggestions}
                    onValueChange={(val) => onMetaChange({ reportSuggestions: val }, false)}
                    onCommit={() => onMetaChange({}, true)}
                    placeholder={t.reportSuggestionsPlaceholder}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div>
                  <label htmlFor="reportNextSteps" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportNextStepsLabel}
                  </label>
                  <SmoothTextarea
                    id="reportNextSteps"
                    rows={2}
                    maxLength={BLUEPRINT_LIMITS.SECTION_MAX}
                    value={meta.reportNextSteps}
                    onValueChange={(val) => onMetaChange({ reportNextSteps: val }, false)}
                    onCommit={() => onMetaChange({}, true)}
                    placeholder={t.reportNextStepsPlaceholder}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="reportConclusion" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.reportConclusionLabel}
                </label>
                <SmoothTextarea
                  id="reportConclusion"
                  rows={3}
                  maxLength={BLUEPRINT_LIMITS.SECTION_MAX}
                  value={meta.reportConclusion}
                  onValueChange={(val) => onMetaChange({ reportConclusion: val }, false)}
                  onCommit={() => onMetaChange({}, true)}
                  placeholder={t.reportConclusionPlaceholder}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
            </div>
          )}

          {activeTab === 'footer_appendix' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label htmlFor="reportLunarDate" className="block text-xs font-semibold text-slate-700">
                      {t.reportLunarDateLabel}
                    </label>
                    <button
                      type="button"
                      onClick={handleRecalcLunarDate}
                      data-testid="recalc-lunar-date-btn"
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-md transition-colors whitespace-nowrap"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>{t.recalcLunarBtn}</span>
                    </button>
                  </div>
                  <SmoothInput
                    id="reportLunarDate"
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.SHORT_LABEL_MAX}
                    value={meta.reportLunarDate}
                    onValueChange={(val) => onMetaChange({ reportLunarDate: val }, false)}
                    onCommit={() => onMetaChange({}, true)}
                    placeholder="ថ្ងៃ............... ខែ......... ឆ្នាំមមី អដ្ឋស័ក ព.ស.២៥៧០"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                  <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                    {t.lunarAutoHint}
                  </p>
                </div>
                <div>
                  <label htmlFor="reportSolarDate" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportSolarDateLabel}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <SmoothInput
                      id="reportSolarDate"
                      type="text"
                      maxLength={BLUEPRINT_LIMITS.SHORT_LABEL_MAX}
                      value={meta.reportSolarDate}
                      onValueChange={handleSolarDateTextChange}
                      onCommit={() => onMetaChange({}, true)}
                      placeholder={
                        isEn
                          ? 'Date: ..........................'
                          : '..............., ត្រូវនឹងថ្ងៃទី....... ខែ...... ឆ្នាំ២០២៦'
                      }
                      className="flex-1 min-w-0 px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                    <label
                      title={t.solarDatePickerTitle}
                      aria-label={t.solarDatePickerTitle}
                      className="relative shrink-0 inline-flex items-center justify-center w-10 h-[38px] bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg cursor-pointer transition-colors overflow-hidden"
                    >
                      <Calendar className="w-4 h-4 pointer-events-none" />
                      <input
                        type="date"
                        data-testid="solar-date-picker-input"
                        value={solarDateIsoValue}
                        onChange={(ev) => handleSolarDatePickerChange(ev.target.value)}
                        aria-label={t.solarDatePickerTitle}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
                <div>
                  <label htmlFor="reportApprovalTitle" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportApprovalTitleLabel}
                  </label>
                  <SmoothInput
                    id="reportApprovalTitle"
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.SHORT_LABEL_MAX}
                    value={meta.reportApprovalTitle}
                    onValueChange={(val) => onMetaChange({ reportApprovalTitle: val }, false)}
                    onCommit={() => onMetaChange({}, true)}
                    placeholder={isEn ? 'Management Committee' : 'គណៈគ្រប់គ្រងវគ្គ'}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div>
                  <label htmlFor="reportReporterLabel" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportReporterLabelField}
                  </label>
                  <SmoothInput
                    id="reportReporterLabel"
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.SHORT_LABEL_MAX}
                    value={meta.reportReporterLabel}
                    onValueChange={(val) => onMetaChange({ reportReporterLabel: val }, false)}
                    onCommit={() => onMetaChange({}, true)}
                    placeholder={isEn ? 'Prepared by' : 'អ្នកធ្វើរបាយការណ៍'}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div>
                  <label htmlFor="reportApprovalName" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportApprovalNameLabel}
                  </label>
                  <SmoothInput
                    id="reportApprovalName"
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.NAME_MAX}
                    value={meta.reportApprovalName}
                    onValueChange={(val) => onMetaChange({ reportApprovalName: val }, false)}
                    onCommit={() => onMetaChange({}, true)}
                    placeholder={t.reportApprovalNamePlaceholder}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              </div>

              <SignaturePad
                key={`app-sig-${meta.id}`}
                label={t.reportApprovalSigLabel}
                placeholder={t.reportApprovalSigPlaceholder}
                language={language}
                heightClass="h-32"
                initialValue={meta.reportApprovalSignature}
                testId="approver-signature-canvas"
                onCommit={(dataUrl) => onMetaChange({ reportApprovalSignature: dataUrl }, true)}
                onNotify={onNotify}
              />

              {/* Saved Head of Organization / Approver Signature Bar */}
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-700">
                    {isEn
                      ? 'Saved Head of Organization Signature'
                      : 'រក្សាទុកហត្ថលេខាប្រធានអង្គភាព'}
                  </span>
                  <button
                    type="button"
                    data-testid="save-approver-sig-preset-btn"
                    onClick={() => handleSaveSigPreset('approver')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-md text-[11px] font-semibold transition-colors"
                  >
                    <Save className="w-3 h-3" />
                    <span>{isEn ? 'Save' : 'រក្សាទុក'}</span>
                  </button>
                </div>
                {savedSigs.approver ? (
                  <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-md px-2 py-1.5">
                    <img
                      src={savedSigs.approver.signature}
                      alt={savedSigs.approver.name || 'Saved approver signature'}
                      className="h-8 w-16 object-contain bg-slate-50 rounded border border-slate-100 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold text-slate-800 truncate">
                        {savedSigs.approver.name ||
                          (isEn ? 'Saved Signature' : 'ហត្ថលេខាដែលបានរក្សាទុក')}
                      </p>
                      {savedSigs.approver.role && (
                        <p className="text-[10px] text-slate-500 truncate">
                          {savedSigs.approver.role}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      data-testid="apply-approver-sig-preset-btn"
                      onClick={() => handleApplySigPreset('approver')}
                      className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-[11px] font-semibold shrink-0 transition-colors"
                    >
                      <BookmarkCheck className="w-3 h-3" />
                      <span>{isEn ? 'Use' : 'ប្រើ'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleClearSigPreset('approver')}
                      aria-label={isEn ? 'Remove saved signature' : 'លុបហត្ថលេខាដែលបានរក្សាទុក'}
                      className="p-1 text-rose-600 hover:bg-rose-50 rounded-md shrink-0 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 leading-snug">
                    {isEn
                      ? 'Save once to reuse the Head of Organization signature and title on future reports.'
                      : 'ចុច «រក្សាទុក» ដើម្បីប្រើហត្ថលេខា និងឈ្មោះប្រធានអង្គភាពឡើងវិញលើរបាយការណ៍ក្រោយៗ។'}
                  </p>
                )}
              </div>

              <div className="pt-2 border-t border-slate-200">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-2.5">
                  <span className="text-sm font-medium text-slate-700">{t.appendixTitle}</span>
                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                    <button
                      type="button"
                      data-testid="open-live-camera-btn"
                      onClick={() => setCameraOpen(true)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Camera className="w-4 h-4 shrink-0" />
                      <span className="truncate">{t.takeLivePhotoBtn}</span>
                    </button>
                    <label
                      htmlFor="appendixPhotoInput"
                      className="cursor-pointer inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                    >
                      <ImagePlus className="w-4 h-4 shrink-0" />
                      <span className="truncate">{t.addPhotosBtn}</span>
                    </label>
                  </div>
                  <input
                    id="appendixPhotoInput"
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(ev) => void handlePhotoUpload(ev)}
                  />
                </div>

                {photos.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-6 px-4 border border-dashed border-slate-300 rounded-lg bg-slate-50/60 text-center gap-3">
                    <label
                      htmlFor="appendixPhotoInput"
                      className="cursor-pointer flex flex-col items-center justify-center group"
                    >
                      <ImagePlus className="w-7 h-7 text-slate-400 group-hover:text-indigo-600 transition-colors mb-1.5" />
                      <span className="text-xs font-medium text-slate-700">{t.photoDropPrompt}</span>
                      <span className="text-xs text-slate-400 mt-0.5">{t.photoDropSub}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setCameraOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg transition-colors"
                    >
                      <Camera className="w-4 h-4" />
                      <span>{t.takeLivePhotoBtn}</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {photos.map((photo, idx) => (
                      <div
                        key={photo.id}
                        className="bg-slate-50 border border-slate-200 rounded-lg overflow-hidden flex flex-col"
                      >
                        <div className="relative h-36 bg-slate-200 overflow-hidden">
                          <img
                            src={photo.dataUrl}
                            alt={photo.caption || `${t.photoShortPrefix} ${idx + 1}`}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                          <button
                            type="button"
                            onClick={() => void onRemovePhoto(photo.id)}
                            aria-label={`${t.deleteAriaPrefix} ${t.photoShortPrefix} ${idx + 1}`}
                            className="absolute top-2 right-2 p-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="p-2.5">
                          <label htmlFor={`caption_${photo.id}`} className="sr-only">
                            {`${t.photoShortPrefix} ${idx + 1}`}
                          </label>
                          <SmoothInput
                            id={`caption_${photo.id}`}
                            type="text"
                            maxLength={BLUEPRINT_LIMITS.CAPTION_MAX}
                            value={photo.caption}
                            onValueChange={(val) => onUpdatePhotoCaption(photo.id, val)}
                            placeholder={`${t.photoShortPrefix} ${idx + 1}`}
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md text-sm font-battambang leading-relaxed text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      <ReportTranslationModal
        open={translationModalOpen}
        meta={meta}
        entries={entries}
        language={language}
        onApplyEnglishJson={(serializedJson, switchToEn) => {
          onMetaChange({ reportEnglishJson: serializedJson }, true);
          if (switchToEn) {
            onLanguageChange('en');
          }
        }}
        onClearEnglishJson={() => onMetaChange({ reportEnglishJson: '' }, true)}
        onClose={() => setTranslationModalOpen(false)}
        onNotify={onNotify}
      />

      <CameraCaptureModal
        open={cameraOpen}
        language={language}
        existingPhotoCount={photos.length}
        sessionId={meta.id}
        ownerId={meta.ownerId}
        onSavePhotos={async (newPhotos) => {
          for (const photo of newPhotos) {
            await onAddPhoto(photo);
          }
        }}
        onClose={() => setCameraOpen(false)}
        onNotify={onNotify}
      />
    </div>
  );
}
