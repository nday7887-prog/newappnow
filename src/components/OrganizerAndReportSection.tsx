import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Eye,
  FileImage,
  FileText,
  ImagePlus,
  Languages,
  Sparkles,
  Stamp,
  Trash2,
} from 'lucide-react';
import type {
  AppLanguage,
  AppendixPhoto,
  AttendanceEntry,
  SessionMeta,
} from '../types/attendance';
import {
  BLUEPRINT_LIMITS,
  calculateAttendanceStats,
  calculateRoleSummaries,
  createOfficialReportTemplateDefaults,
  generateRecordId,
  getReportEnglishRolesMap,
  toKhmerDigits,
} from '../utils/attendanceLogic';
import { getLocalizedRoleLabel, UI_COPY } from '../utils/i18n';
import { countTranslatedFields } from '../utils/reportTranslation';
import { ReportTranslationModal } from './ReportTranslationModal';
import { SignaturePad, type SignaturePadHandle } from './SignaturePad';

interface OrganizerAndReportSectionProps {
  meta: SessionMeta;
  entries: readonly AttendanceEntry[];
  photos: readonly AppendixPhoto[];
  language: AppLanguage;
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

  const t = UI_COPY[language];
  const isEn = language === 'en';
  const formatNum = (val: number) => (isEn ? String(val) : toKhmerDigits(val));
  const stats = useMemo(() => calculateAttendanceStats(entries), [entries]);
  const roleSummaries = useMemo(() => calculateRoleSummaries(entries), [entries]);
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
    onMetaChange(patch, true);
    onNotify(t.templateInsertedToast, 'success');
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    files.forEach((file, fileIdx) => {
      if (!file.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const result = ev.target?.result;
        if (typeof result !== 'string') return;
        const img = new Image();
        img.onload = () => {
          const maxWidth = 760;
          let width = img.width;
          let height = img.height;
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
          const tempCanvas = document.createElement('canvas');
          tempCanvas.width = width;
          tempCanvas.height = height;
          const tCtx = tempCanvas.getContext('2d');
          if (!tCtx) return;
          tCtx.drawImage(img, 0, 0, width, height);
          const compressed = tempCanvas.toDataURL('image/jpeg', 0.82);

          if (compressed.length > BLUEPRINT_LIMITS.PHOTO_DATA_MAX) {
            onNotify(t.photoTooLargeError, 'error');
            return;
          }

          void onAddPhoto({
            id: generateRecordId('photo'),
            sessionId: meta.id,
            ownerId: meta.ownerId,
            dataUrl: compressed,
            caption: `${t.photoPrefix} ${photos.length + fileIdx + 1}`,
            createdAtMs: Date.now(),
          });
        };
        img.src = result;
      };
      reader.readAsDataURL(file);
    });

    e.target.value = '';
    onNotify(t.photoAddedToast, 'success');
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
            <input
              id="organizerName"
              type="text"
              maxLength={BLUEPRINT_LIMITS.NAME_MAX}
              value={meta.organizerName}
              onChange={(e) => onMetaChange({ organizerName: e.target.value }, false)}
              onBlur={() => onMetaChange({}, true)}
              placeholder={t.organizerNamePlaceholder}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div>
            <label htmlFor="organizerRole" className="block text-sm font-medium text-slate-700 mb-1.5">
              {t.organizerRoleLabel}
            </label>
            <input
              id="organizerRole"
              type="text"
              maxLength={BLUEPRINT_LIMITS.ROLE_MAX}
              value={meta.organizerRole}
              onChange={(e) => onMetaChange({ organizerRole: e.target.value }, false)}
              onBlur={() => onMetaChange({}, true)}
              placeholder={t.organizerRolePlaceholder}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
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
        </div>
      </section>

      {/* Official Report Template & Appendix Card */}
      <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <FileText className="w-5 h-5 text-indigo-600 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">{t.reportSectionTitle}</h2>
              <p className="text-xs text-slate-500">
                {t.reportSectionMeta(photos.length, stats.total)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleApplyOfficialTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t.insertTemplateBtn}</span>
            </button>

            <button
              type="button"
              data-testid="open-translation-prompt-btn"
              onClick={() => setTranslationModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              <Languages className="w-3.5 h-3.5" />
              <span>{t.translationBtnLabel}</span>
              {translatedFieldCount > 0 && (
                <span className="font-semibold text-emerald-700">· {t.translationReadyBadge}</span>
              )}
            </button>

            {/* Khmer / English Language Switcher */}
            <div
              role="group"
              aria-label={t.languageSwitcherLabel}
              className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5"
            >
              <button
                type="button"
                aria-pressed={language === 'km'}
                onClick={() => onLanguageChange('km')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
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
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  language === 'en'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.englishReportLabel}
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenReportPreview}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{t.previewA4Btn}</span>
            </button>
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 flex flex-wrap gap-1.5 bg-slate-50/40">
          <button
            type="button"
            onClick={() => setActiveTab('header_process')}
            className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors ${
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
            className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors ${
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
            className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'footer_appendix'
                ? 'border-indigo-600 text-indigo-700 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileImage className="w-3.5 h-3.5" />
            <span>{t.tab3(photos.length)}</span>
          </button>
        </div>

        <div className="p-5 space-y-4">
          {activeTab === 'header_process' && (
            <>
              <div>
                <label htmlFor="reportTitle" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.reportProgramTitleLabel}
                </label>
                <input
                  id="reportTitle"
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.TITLE_MAX}
                  value={meta.reportTitle}
                  onChange={(e) => onMetaChange({ reportTitle: e.target.value }, false)}
                  onBlur={() => onMetaChange({}, true)}
                  placeholder={t.reportProgramTitlePlaceholder}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="institutionHeader" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.institutionHeaderLabel}
                  </label>
                  <textarea
                    id="institutionHeader"
                    rows={3}
                    maxLength={BLUEPRINT_LIMITS.INSTITUTION_MAX}
                    value={meta.institutionHeader}
                    onChange={(e) => onMetaChange({ institutionHeader: e.target.value }, false)}
                    onBlur={() => onMetaChange({}, true)}
                    placeholder={
                      isEn
                        ? 'Ministry of Education, Youth and Sport\nGeneral Department of Education\nPrimary Education Department'
                        : 'ក្រសួងអប់រំ យុវជន និងកីឡា\nអគ្គនាយកដ្ឋានអប់រំ\nនាយកដ្ឋានបឋមសិក្សា'
                    }
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div className="space-y-3">
                  <div>
                    <label htmlFor="reportLocation" className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.reportLocationLabel}
                    </label>
                    <input
                      id="reportLocation"
                      type="text"
                      maxLength={BLUEPRINT_LIMITS.LOCATION_MAX}
                      value={meta.reportLocation}
                      onChange={(e) => onMetaChange({ reportLocation: e.target.value }, false)}
                      onBlur={() => onMetaChange({}, true)}
                      placeholder={t.reportLocationPlaceholder}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="reportReference" className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.reportReferenceLabel}
                    </label>
                    <input
                      id="reportReference"
                      type="text"
                      maxLength={BLUEPRINT_LIMITS.REFERENCE_MAX}
                      value={meta.reportReference}
                      onChange={(e) => onMetaChange({ reportReference: e.target.value }, false)}
                      onBlur={() => onMetaChange({}, true)}
                      placeholder={t.reportReferencePlaceholder}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="reportIntro" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.reportIntroLabel}
                </label>
                <textarea
                  id="reportIntro"
                  rows={2}
                  maxLength={BLUEPRINT_LIMITS.SECTION_MAX}
                  value={meta.reportIntro}
                  onChange={(e) => onMetaChange({ reportIntro: e.target.value }, false)}
                  onBlur={() => onMetaChange({}, true)}
                  placeholder={t.reportIntroPlaceholder}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>

              <div>
                <label htmlFor="reportObjectives" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.reportObjectivesLabel}
                </label>
                <textarea
                  id="reportObjectives"
                  rows={3}
                  maxLength={BLUEPRINT_LIMITS.SECTION_MAX}
                  value={meta.reportObjectives}
                  onChange={(e) => onMetaChange({ reportObjectives: e.target.value }, false)}
                  onBlur={() => onMetaChange({}, true)}
                  placeholder={t.reportObjectivesPlaceholder}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>

              {/* Live II. Composition Preview */}
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    {t.liveCompositionTitle}
                  </span>
                  <span className="text-xs font-semibold text-indigo-700 tabular-nums">
                    {isEn
                      ? `Grand Total ${formatNum(stats.total)} · Female ${formatNum(stats.female)}`
                      : `សរុបរួម ${formatNum(stats.total)} នាក់ · ស្រី ${formatNum(stats.female)} នាក់`}
                  </span>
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
                <textarea
                  id="reportProcess"
                  rows={4}
                  maxLength={BLUEPRINT_LIMITS.PROCESS_MAX}
                  value={meta.reportProcess}
                  onChange={(e) => onMetaChange({ reportProcess: e.target.value }, false)}
                  onBlur={() => onMetaChange({}, true)}
                  placeholder={t.reportProcessPlaceholder}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
            </>
          )}

          {activeTab === 'results_next' && (
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="reportStrengths" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportStrengthsLabel}
                  </label>
                  <textarea
                    id="reportStrengths"
                    rows={3}
                    maxLength={BLUEPRINT_LIMITS.SECTION_MAX}
                    value={meta.reportStrengths}
                    onChange={(e) => onMetaChange({ reportStrengths: e.target.value }, false)}
                    onBlur={() => onMetaChange({}, true)}
                    placeholder={t.reportStrengthsPlaceholder}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div>
                  <label htmlFor="reportImprovements" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportImprovementsLabel}
                  </label>
                  <textarea
                    id="reportImprovements"
                    rows={3}
                    maxLength={BLUEPRINT_LIMITS.SECTION_MAX}
                    value={meta.reportImprovements}
                    onChange={(e) => onMetaChange({ reportImprovements: e.target.value }, false)}
                    onBlur={() => onMetaChange({}, true)}
                    placeholder={t.reportImprovementsPlaceholder}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="reportChallenges" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportChallengesLabel}
                  </label>
                  <textarea
                    id="reportChallenges"
                    rows={2}
                    maxLength={BLUEPRINT_LIMITS.SECTION_MAX}
                    value={meta.reportChallenges}
                    onChange={(e) => onMetaChange({ reportChallenges: e.target.value }, false)}
                    onBlur={() => onMetaChange({}, true)}
                    placeholder={t.reportChallengesPlaceholder}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div>
                  <label htmlFor="reportSolutions" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportSolutionsLabel}
                  </label>
                  <textarea
                    id="reportSolutions"
                    rows={2}
                    maxLength={BLUEPRINT_LIMITS.SECTION_MAX}
                    value={meta.reportSolutions}
                    onChange={(e) => onMetaChange({ reportSolutions: e.target.value }, false)}
                    onBlur={() => onMetaChange({}, true)}
                    placeholder={t.reportSolutionsPlaceholder}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="reportSuggestions" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportSuggestionsLabel}
                  </label>
                  <textarea
                    id="reportSuggestions"
                    rows={2}
                    maxLength={BLUEPRINT_LIMITS.SECTION_MAX}
                    value={meta.reportSuggestions}
                    onChange={(e) => onMetaChange({ reportSuggestions: e.target.value }, false)}
                    onBlur={() => onMetaChange({}, true)}
                    placeholder={t.reportSuggestionsPlaceholder}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div>
                  <label htmlFor="reportNextSteps" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportNextStepsLabel}
                  </label>
                  <textarea
                    id="reportNextSteps"
                    rows={2}
                    maxLength={BLUEPRINT_LIMITS.SECTION_MAX}
                    value={meta.reportNextSteps}
                    onChange={(e) => onMetaChange({ reportNextSteps: e.target.value }, false)}
                    onBlur={() => onMetaChange({}, true)}
                    placeholder={t.reportNextStepsPlaceholder}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="reportConclusion" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.reportConclusionLabel}
                </label>
                <textarea
                  id="reportConclusion"
                  rows={3}
                  maxLength={BLUEPRINT_LIMITS.SECTION_MAX}
                  value={meta.reportConclusion}
                  onChange={(e) => onMetaChange({ reportConclusion: e.target.value }, false)}
                  onBlur={() => onMetaChange({}, true)}
                  placeholder={t.reportConclusionPlaceholder}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
            </div>
          )}

          {activeTab === 'footer_appendix' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="reportLunarDate" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportLunarDateLabel}
                  </label>
                  <input
                    id="reportLunarDate"
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.SHORT_LABEL_MAX}
                    value={meta.reportLunarDate}
                    onChange={(e) => onMetaChange({ reportLunarDate: e.target.value }, false)}
                    onBlur={() => onMetaChange({}, true)}
                    placeholder="ថ្ងៃ............... ខែ......... ឆ្នាំមមី អដ្ឋស័ក ព.ស.២៥៧០"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div>
                  <label htmlFor="reportSolarDate" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportSolarDateLabel}
                  </label>
                  <input
                    id="reportSolarDate"
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.SHORT_LABEL_MAX}
                    value={meta.reportSolarDate}
                    onChange={(e) => onMetaChange({ reportSolarDate: e.target.value }, false)}
                    onBlur={() => onMetaChange({}, true)}
                    placeholder={
                      isEn
                        ? 'Date: ..........................'
                        : '..............., ត្រូវនឹងថ្ងៃទី....... ខែ...... ឆ្នាំ២០២៦'
                    }
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div>
                  <label htmlFor="reportApprovalTitle" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportApprovalTitleLabel}
                  </label>
                  <input
                    id="reportApprovalTitle"
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.SHORT_LABEL_MAX}
                    value={meta.reportApprovalTitle}
                    onChange={(e) => onMetaChange({ reportApprovalTitle: e.target.value }, false)}
                    onBlur={() => onMetaChange({}, true)}
                    placeholder={isEn ? 'Management Committee' : 'គណៈគ្រប់គ្រងវគ្គ'}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div>
                  <label htmlFor="reportReporterLabel" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportReporterLabelField}
                  </label>
                  <input
                    id="reportReporterLabel"
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.SHORT_LABEL_MAX}
                    value={meta.reportReporterLabel}
                    onChange={(e) => onMetaChange({ reportReporterLabel: e.target.value }, false)}
                    onBlur={() => onMetaChange({}, true)}
                    placeholder={isEn ? 'Prepared by' : 'អ្នកធ្វើរបាយការណ៍'}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div>
                  <label htmlFor="reportApprovalName" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.reportApprovalNameLabel}
                  </label>
                  <input
                    id="reportApprovalName"
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.NAME_MAX}
                    value={meta.reportApprovalName}
                    onChange={(e) => onMetaChange({ reportApprovalName: e.target.value }, false)}
                    onBlur={() => onMetaChange({}, true)}
                    placeholder={t.reportApprovalNamePlaceholder}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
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

              <div className="pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-sm font-medium text-slate-700">{t.appendixTitle}</span>
                  <label
                    htmlFor="appendixPhotoInput"
                    className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                  >
                    <ImagePlus className="w-4 h-4" />
                    <span>{t.addPhotosBtn}</span>
                  </label>
                  <input
                    id="appendixPhotoInput"
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={handlePhotoUpload}
                  />
                </div>

                {photos.length === 0 ? (
                  <label
                    htmlFor="appendixPhotoInput"
                    className="cursor-pointer flex flex-col items-center justify-center py-6 px-4 border border-dashed border-slate-300 hover:border-indigo-500 rounded-lg bg-slate-50/60 hover:bg-indigo-50/30 transition-colors text-center"
                  >
                    <Camera className="w-7 h-7 text-slate-400 mb-1.5" />
                    <span className="text-xs font-medium text-slate-700">{t.photoDropPrompt}</span>
                    <span className="text-xs text-slate-400 mt-0.5">{t.photoDropSub}</span>
                  </label>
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
                          <input
                            id={`caption_${photo.id}`}
                            type="text"
                            maxLength={BLUEPRINT_LIMITS.CAPTION_MAX}
                            value={photo.caption}
                            onChange={(e) => onUpdatePhotoCaption(photo.id, e.target.value)}
                            placeholder={`${t.photoShortPrefix} ${idx + 1}`}
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-600"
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
    </div>
  );
}
