import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileDown, FileSpreadsheet, FileText, Loader2, Printer, RotateCcw, X } from 'lucide-react';
import type {
  AppLanguage,
  AppendixPhoto,
  AttendanceEntry,
  ExportScope,
  SessionMeta,
} from '../types/attendance';
import {
  buildDefaultExportFileName,
  calculateAttendanceStats,
  calculateRoleSummaries,
  computeReportSectionNumbers,
  getReportEnglishRolesMap,
  resolveReportViewData,
  sanitizeExportFileName,
  toKhmerDigits,
} from '../utils/attendanceLogic';
import { getGenderDisplayLabel, getLocalizedRoleLabel, UI_COPY } from '../utils/i18n';

interface ReportPreviewModalProps {
  open: boolean;
  meta: SessionMeta;
  entries: readonly AttendanceEntry[];
  photos: readonly AppendixPhoto[];
  language: AppLanguage;
  initialScope?: ExportScope;
  intendedFormat?: 'word' | 'excel' | 'pdf' | null;
  onLanguageChange: (language: AppLanguage) => void;
  onClose: () => void;
  onExportWord: (language: AppLanguage, scope: ExportScope, customFileName?: string) => void;
  onExportExcel: (language: AppLanguage, scope: ExportScope, customFileName?: string) => void;
  onExportPdf?: (
    element: HTMLElement | null,
    language: AppLanguage,
    scope: ExportScope,
    customFileName?: string
  ) => Promise<void> | void;
}

function renderFormattedLines(text: string) {
  const lines = text
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return null;
  return (
    <div className="space-y-1">
      {lines.map((line, i) => {
        if (line.startsWith('❖')) {
          return (
            <p key={i} className="font-semibold pl-4 pt-1">
              {line}
            </p>
          );
        }
        if (line.startsWith('-') || line.startsWith('−')) {
          return (
            <p key={i} className="pl-6">
              {line}
            </p>
          );
        }
        if (/^[0-9០-៩]+\./.test(line)) {
          return (
            <p key={i} className="pl-8">
              {line}
            </p>
          );
        }
        return (
          <p key={i} className="indent-6">
            {line}
          </p>
        );
      })}
    </div>
  );
}

export function ReportPreviewModal({
  open,
  meta,
  entries,
  photos,
  language,
  initialScope = 'both',
  intendedFormat = null,
  onLanguageChange,
  onClose,
  onExportWord,
  onExportExcel,
  onExportPdf,
}: ReportPreviewModalProps) {
  const [activeScope, setActiveScope] = useState<ExportScope>(initialScope);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const printableAreaRef = useRef<HTMLDivElement>(null);

  const stats = useMemo(() => calculateAttendanceStats(entries), [entries]);
  const roleSummaries = useMemo(() => calculateRoleSummaries(entries), [entries]);
  const resolved = useMemo(() => resolveReportViewData(meta, language), [meta, language]);
  const secNums = useMemo(
    () => computeReportSectionNumbers(resolved, language),
    [resolved, language]
  );
  const enRolesMap = useMemo(
    () => (language === 'en' ? getReportEnglishRolesMap(meta) : undefined),
    [language, meta]
  );
  const defaultFileName = useMemo(
    () => buildDefaultExportFileName(meta, language, activeScope),
    [meta, language, activeScope]
  );

  const [fileName, setFileName] = useState(defaultFileName);
  const [hasCustomEditedName, setHasCustomEditedName] = useState(false);

  useEffect(() => {
    if (open) {
      setActiveScope(initialScope);
      setHasCustomEditedName(false);
    }
  }, [open, initialScope]);

  useEffect(() => {
    if (open && !hasCustomEditedName) {
      setFileName(defaultFileName);
    }
  }, [open, defaultFileName, hasCustomEditedName]);

  if (!open) return null;

  const isEnglishView = language === 'en';
  const t = UI_COPY[language];
  const formatNum = (val: number) => (isEnglishView ? String(val) : toKhmerDigits(val));
  const effectiveFileName = sanitizeExportFileName(
    fileName || defaultFileName,
    defaultFileName
  );
  const fileExtHint =
    intendedFormat === 'excel'
      ? '.xlsx'
      : intendedFormat === 'word'
        ? '.doc'
        : intendedFormat === 'pdf'
          ? '.pdf'
          : '.pdf / .doc / .xlsx';

  const includeReport = activeScope === 'report' || activeScope === 'both';
  const includeAttendance = activeScope === 'attendance' || activeScope === 'both';

  const handlePrintPdf = () => {
    const previousTitle = document.title;
    document.title = effectiveFileName;
    const restoreTitle = () => {
      document.title = previousTitle;
      window.removeEventListener('afterprint', restoreTitle);
    };
    window.addEventListener('afterprint', restoreTitle);
    window.print();
    window.setTimeout(restoreTitle, 1500);
  };

  const handleDownloadPdf = async () => {
    if (!onExportPdf || isGeneratingPdf) return;
    setIsGeneratingPdf(true);
    try {
      await onExportPdf(printableAreaRef.current, language, activeScope, effectiveFileName);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const scopeOptions: { id: ExportScope; label: string; desc: string }[] = [
    { id: 'attendance', label: t.scopeAttendance, desc: t.scopeAttendanceDesc },
    { id: 'report', label: t.scopeReport, desc: t.scopeReportDesc },
    { id: 'both', label: t.scopeBoth, desc: t.scopeBothDesc },
  ];

  const activeScopeMeta = scopeOptions.find((s) => s.id === activeScope) || scopeOptions[2];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-preview-title"
      className="print-modal-root fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-5"
    >
      <div className="print-modal-card bg-slate-100 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-xl overflow-hidden">
        {/* Toolbar */}
        <div className="no-print px-4 sm:px-6 py-3.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 id="report-preview-title" className="text-base font-semibold text-slate-900">
              {isEnglishView ? t.previewTitleEn : t.previewTitleKm}
            </h3>
            <p className="text-xs text-slate-500">
              {activeScopeMeta.desc}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Khmer / English Language Toggle */}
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
              data-testid="preview-download-excel-btn"
              onClick={() => onExportExcel(language, activeScope, effectiveFileName)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded-lg transition-colors ${
                intendedFormat === 'excel' ? 'ring-2 ring-emerald-300 ring-offset-1' : ''
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              data-testid="preview-download-word-btn"
              onClick={() => onExportWord(language, activeScope, effectiveFileName)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg transition-colors ${
                intendedFormat === 'word' ? 'ring-2 ring-blue-300 ring-offset-1' : ''
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{isEnglishView ? 'Word (EN)' : 'Word (.doc)'}</span>
            </button>
            {onExportPdf && (
              <button
                type="button"
                data-testid="preview-download-pdf-btn"
                disabled={isGeneratingPdf}
                onClick={() => void handleDownloadPdf()}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  intendedFormat === 'pdf' ? 'ring-2 ring-rose-300 ring-offset-1' : ''
                }`}
              >
                {isGeneratingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileDown className="w-3.5 h-3.5" />
                )}
                <span>{isGeneratingPdf ? t.generatingPdfBtn : t.downloadPdfBtn}</span>
              </button>
            )}
            <button
              type="button"
              data-testid="preview-print-pdf-btn"
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t.printPdfBtn}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.closePreviewAria}
              className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 3-Section Download Scope Tabs + Editable Export Filename Bar */}
        <div className="no-print px-4 sm:px-6 py-2.5 bg-slate-50 border-b border-slate-200 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label={t.downloadsSectionLabel}
              className="inline-flex flex-wrap rounded-lg border border-slate-300 bg-white p-0.5 gap-0.5"
            >
              {scopeOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={activeScope === opt.id}
                  data-testid={`preview-scope-${opt.id}`}
                  onClick={() => setActiveScope(opt.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    activeScope === opt.id
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {intendedFormat && (
              <p className="text-xs font-medium text-indigo-700">
                {intendedFormat === 'excel'
                  ? t.previewBeforeDownloadBannerExcel
                  : intendedFormat === 'pdf'
                    ? t.previewBeforeDownloadBannerPdf
                    : t.previewBeforeDownloadBannerWord}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="exportFileNameInput"
              className="text-xs font-semibold text-slate-700 whitespace-nowrap"
            >
              {t.exportFileNameLabel}
            </label>
            <div className="flex-1 min-w-[220px] flex items-center bg-white border border-slate-300 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-indigo-500">
              <input
                id="exportFileNameInput"
                data-testid="export-filename-input"
                type="text"
                maxLength={120}
                value={fileName}
                onChange={(e) => {
                  setFileName(e.target.value);
                  setHasCustomEditedName(true);
                }}
                placeholder={t.exportFileNamePlaceholder}
                className="flex-1 min-w-0 px-3 py-1.5 text-xs sm:text-sm text-slate-900 focus:outline-none"
              />
              <span className="px-2.5 py-1.5 bg-slate-100 border-l border-slate-200 text-xs font-mono text-slate-600 whitespace-nowrap">
                {fileExtHint}
              </span>
            </div>
            {hasCustomEditedName && fileName !== defaultFileName && (
              <button
                type="button"
                onClick={() => {
                  setFileName(defaultFileName);
                  setHasCustomEditedName(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t.resetFileNameBtn}</span>
              </button>
            )}
            <span className="text-[11px] text-slate-500 hidden md:inline">
              {t.exportFileNameHint}
            </span>
          </div>
        </div>

        {/* Scrollable A4 Document Canvas */}
        <div className="print-modal-scroll flex-1 overflow-y-auto p-4 sm:p-6">
          <div
            ref={printableAreaRef}
            id="official-report-printable-area"
            data-testid="official-report-preview-sheet"
            data-report-language={isEnglishView ? 'en' : 'km'}
            data-preview-scope={activeScope}
            className={`max-w-[794px] mx-auto bg-white border border-slate-300 shadow-xs p-6 sm:p-10 text-slate-900 space-y-6 ${
              isEnglishView ? 'font-serif' : ''
            }`}
          >
            {/* SECTION A: OFFICIAL REPORT & PHOTO APPENDIX */}
            {includeReport && (
              <div data-testid="preview-report-section" className="space-y-5">
                {/* Nation & Kingdom Header (Khmer OS Muol Light: 12pt / 11pt motto) */}
                <div
                  data-testid="report-nation-header"
                  data-pdf-block="keep-together"
                  data-pdf-keep-next="true"
                  className={`text-center space-y-0.5 leading-[1.6] ${
                    isEnglishView ? 'font-serif font-bold' : 'font-muol-light'
                  }`}
                >
                  <p className="text-[12pt]">
                    {isEnglishView ? 'KINGDOM OF CAMBODIA' : 'ព្រះរាជាណាចក្រកម្ពុជា'}
                  </p>
                  <p
                    data-testid="report-nation-motto"
                    className={isEnglishView ? 'text-[12pt]' : 'text-[11pt]'}
                  >
                    {isEnglishView ? 'NATION RELIGION KING' : 'ជាតិ សាសនា ព្រះមហាក្សត្រ'}
                  </p>
                </div>

                {/* Institutional Header (Top-Left, Khmer OS Muol Light 11pt) */}
                <div
                  data-testid="report-institution-header"
                  data-pdf-block="keep-together"
                  className={`leading-[1.6] space-y-0.5 ${
                    isEnglishView
                      ? 'font-serif font-semibold text-[11pt]'
                      : 'font-muol-light text-[11pt]'
                  }`}
                >
                  {resolved.institutionLines.map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </div>

                {/* Report Title, Date, Location (Khmer OS Muol Light 12pt) */}
                <div
                  data-testid="report-title-block"
                  data-pdf-block="keep-together"
                  data-pdf-keep-next="true"
                  className={`text-center space-y-1 pt-1 leading-[1.6] ${
                    isEnglishView
                      ? 'font-serif font-bold text-[12pt]'
                      : 'font-muol-light text-[12pt]'
                  }`}
                >
                  <p>{isEnglishView ? 'REPORT' : 'របាយការណ៍'}</p>
                  <p>{resolved.title}</p>
                  {resolved.date && <p>{resolved.date}</p>}
                  {resolved.reportLocation && <p>{resolved.reportLocation}</p>}
                </div>

                {/* Report Body Content Below (Khmer OS Battambang 10pt) */}
                <div
                  data-testid="report-body-content"
                  className={`space-y-4 leading-[1.7] ${
                    isEnglishView ? 'font-serif text-[10pt]' : 'font-battambang text-[10pt]'
                  }`}
                >
                  {resolved.reportReference && (
                    <p>
                      <span className="font-bold">
                        {isEnglishView ? 'Reference: ' : 'យោង៖ '}
                      </span>
                      {resolved.reportReference}
                    </p>
                  )}

                  {resolved.reportIntro
                    ? renderFormattedLines(resolved.reportIntro)
                    : resolved.meetingReport
                      ? renderFormattedLines(resolved.meetingReport)
                      : null}

                  {resolved.reportObjectives && secNums.objectives && (
                    <div className="space-y-1">
                      <p className="font-bold" data-pdf-block="heading" data-pdf-keep-next="true">
                        {secNums.objectives}. {isEnglishView ? 'Objectives:' : 'គោលបំណង៖'}
                      </p>
                      {renderFormattedLines(resolved.reportObjectives)}
                    </div>
                  )}

                  <div className="space-y-1">
                    <p className="font-bold" data-pdf-block="heading" data-pdf-keep-next="true">
                      {secNums.composition}.{' '}
                      {isEnglishView ? 'Participant Composition' : 'សមាសភាពចូលរួម'}
                    </p>
                    {roleSummaries.length > 0 ? (
                      <div className="pl-5 space-y-0.5">
                        {roleSummaries.map((r) => {
                          const roleLabel = getLocalizedRoleLabel(r.role, language, enRolesMap);
                          return (
                            <div
                              key={r.role}
                              data-pdf-block="keep-together"
                              className="grid grid-cols-12 gap-2 items-baseline"
                            >
                              <span className="col-span-6 sm:col-span-7">− {roleLabel}</span>
                              <span className="col-span-3 sm:col-span-2 tabular-nums">
                                {isEnglishView
                                  ? `Total ${formatNum(r.total)}`
                                  : `សរុប ${formatNum(r.total)}នាក់`}
                              </span>
                              <span className="col-span-3 text-right sm:text-left tabular-nums">
                                {isEnglishView
                                  ? `Female ${formatNum(r.female)}`
                                  : `ស្រី ${formatNum(r.female)}នាក់`}
                              </span>
                            </div>
                          );
                        })}
                        <div
                          data-pdf-block="keep-together"
                          className="grid grid-cols-12 gap-2 items-baseline font-bold pt-1 border-t border-slate-200 mt-1"
                        >
                          <span className="col-span-6 sm:col-span-7 text-right pr-3">
                            {isEnglishView ? 'Grand Total' : 'សរុបរួម'}
                          </span>
                          <span className="col-span-3 sm:col-span-2 tabular-nums">
                            {isEnglishView
                              ? `${formatNum(stats.total)} participants`
                              : `${formatNum(stats.total)}នាក់`}
                          </span>
                          <span className="col-span-3 text-right sm:text-left tabular-nums">
                            {isEnglishView
                              ? `Female ${formatNum(stats.female)}`
                              : `ស្រី ${formatNum(stats.female)}នាក់`}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <p className="pl-6 text-slate-500 italic">
                        {isEnglishView
                          ? 'No participant composition data recorded yet'
                          : 'មិនទាន់មានទិន្នន័យសមាសភាពចូលរួមនៅឡើយទេ'}
                      </p>
                    )}
                  </div>

                  {resolved.reportProcess && secNums.process && (
                    <div className="space-y-1">
                      <p className="font-bold" data-pdf-block="heading" data-pdf-keep-next="true">
                        {secNums.process}.{' '}
                        {isEnglishView
                          ? 'Workshop / Meeting Process'
                          : 'ដំណើរការនៃសិក្ខាសាលា / កិច្ចប្រជុំ'}
                      </p>
                      {renderFormattedLines(resolved.reportProcess)}
                    </div>
                  )}

                  {secNums.achievements && (
                    <div className="space-y-1.5">
                      <p className="font-bold" data-pdf-block="heading" data-pdf-keep-next="true">
                        {secNums.achievements}.{' '}
                        {isEnglishView ? 'Achievements' : 'លទ្ធផលសម្រេចបាន'}
                      </p>
                      {resolved.reportStrengths && secNums.strengthsSub && (
                        <div className="space-y-1">
                          <p className="font-bold pl-4" data-pdf-block="heading" data-pdf-keep-next="true">
                            {secNums.strengthsSub}. {isEnglishView ? 'Strengths' : 'ចំណុចល្អ'}
                          </p>
                          {renderFormattedLines(resolved.reportStrengths)}
                        </div>
                      )}
                      {resolved.reportImprovements && secNums.improvementsSub && (
                        <div className="space-y-1">
                          <p className="font-bold pl-4" data-pdf-block="heading" data-pdf-keep-next="true">
                            {secNums.improvementsSub}.{' '}
                            {isEnglishView ? 'Areas for Improvement' : 'ចំណុចកែលម្អ'}
                          </p>
                          {renderFormattedLines(resolved.reportImprovements)}
                        </div>
                      )}
                    </div>
                  )}

                  {resolved.reportChallenges && secNums.challenges && (
                    <div className="space-y-1">
                      <p className="font-bold" data-pdf-block="heading" data-pdf-keep-next="true">
                        {secNums.challenges}.{' '}
                        {isEnglishView
                          ? 'Challenges / Remaining Issues'
                          : 'បញ្ហាប្រឈម/ចំណុចសេសសល់'}
                      </p>
                      {renderFormattedLines(resolved.reportChallenges)}
                    </div>
                  )}
                  {resolved.reportSolutions && secNums.solutions && (
                    <div className="space-y-1">
                      <p className="font-bold" data-pdf-block="heading" data-pdf-keep-next="true">
                        {secNums.solutions}. {isEnglishView ? 'Solutions' : 'ដំណោះស្រាយ'}
                      </p>
                      {renderFormattedLines(resolved.reportSolutions)}
                    </div>
                  )}
                  {resolved.reportSuggestions && secNums.suggestions && (
                    <div className="space-y-1">
                      <p className="font-bold" data-pdf-block="heading" data-pdf-keep-next="true">
                        {secNums.suggestions}. {isEnglishView ? 'Suggestions' : 'សំណូមពរ'}
                      </p>
                      {renderFormattedLines(resolved.reportSuggestions)}
                    </div>
                  )}
                  {resolved.reportNextSteps && secNums.nextSteps && (
                    <div className="space-y-1">
                      <p className="font-bold" data-pdf-block="heading" data-pdf-keep-next="true">
                        {secNums.nextSteps}. {isEnglishView ? 'Next Steps' : 'ជំហានបន្ទាប់'}
                      </p>
                      {renderFormattedLines(resolved.reportNextSteps)}
                    </div>
                  )}
                  {resolved.reportConclusion && secNums.conclusion && (
                    <div className="space-y-1">
                      <p className="font-bold" data-pdf-block="heading" data-pdf-keep-next="true">
                        {secNums.conclusion}. {isEnglishView ? 'Conclusion' : 'សេចក្តីសន្និដ្ឋាន'}
                      </p>
                      {renderFormattedLines(resolved.reportConclusion)}
                    </div>
                  )}

                  {/* Dual Signature Footer */}
                  <div
                    data-pdf-block="keep-together"
                    className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 items-start"
                  >
                    <div className="text-center space-y-1">
                      <p className="font-bold">
                        {isEnglishView ? 'Seen and Approved' : 'បានឃើញ និងឯកភាព'}
                      </p>
                      <p className="font-bold">{resolved.reportApprovalTitle}</p>
                      {meta.reportApprovalSignature ? (
                        <img
                          src={meta.reportApprovalSignature}
                          alt={isEnglishView ? 'Approver Signature' : 'ហត្ថលេខាអ្នកឯកភាព'}
                          data-testid="preview-approver-signature-img"
                          className="h-14 mx-auto object-contain"
                        />
                      ) : (
                        <div className="h-14" />
                      )}
                      <p className={resolved.reportApprovalName ? 'font-bold' : ''}>
                        {resolved.reportApprovalName || '..........................................'}
                      </p>
                    </div>
                    <div className="text-center space-y-1">
                      {resolved.reportLunarDate && <p>{resolved.reportLunarDate}</p>}
                      <p>{resolved.reportSolarDate}</p>
                      <p className="font-bold">{resolved.reportReporterLabel}</p>
                      {meta.organizerSignature ? (
                        <img
                          src={meta.organizerSignature}
                          alt={
                            isEnglishView ? 'Reporter Signature' : 'ហត្ថលេខាអ្នកធ្វើរបាយការណ៍'
                          }
                          className="h-14 mx-auto object-contain"
                        />
                      ) : (
                        <div className="h-14" />
                      )}
                      <p className="font-bold">
                        {resolved.organizerName || '..........................................'}
                      </p>
                    </div>
                  </div>

                  {/* Photo Appendix */}
                  {photos.length > 0 && (
                    <div className="print-page-break pt-6 border-t-2 border-dashed border-slate-200 space-y-4">
                      <div
                        data-pdf-block="keep-together"
                        data-pdf-keep-next="true"
                        className="text-center space-y-0.5"
                      >
                        <p
                          className={
                            isEnglishView
                              ? 'font-serif font-bold text-[12pt]'
                              : 'font-muol-light text-[12pt]'
                          }
                        >
                          {isEnglishView ? 'APPENDIX' : 'ឧបសម្ព័ន្ធ'}
                        </p>
                        <p
                          data-testid="report-appendix-program-title"
                          className={
                            isEnglishView
                              ? 'font-serif font-bold text-[11pt]'
                              : 'font-muol-light text-[11pt]'
                          }
                        >
                          {resolved.title}
                        </p>
                        <p className="font-bold">
                          {isEnglishView
                            ? 'Activity & Workshop Photographs'
                            : 'រូបភាពដំណើរការ និងសកម្មភាព'}
                        </p>
                      </div>
                      <div className="space-y-2.5">
                        {Array.from({ length: Math.ceil(photos.length / 2) }, (_, rowIdx) => {
                          const rowPhotos = photos.slice(rowIdx * 2, rowIdx * 2 + 2);
                          return (
                            <div
                              key={rowPhotos[0]?.id || rowIdx}
                              data-pdf-block="keep-together"
                              className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                            >
                              {rowPhotos.map((photo, colIdx) => {
                                const idx = rowIdx * 2 + colIdx;
                                return (
                                  <div
                                    key={photo.id}
                                    className="p-2 border border-slate-300 bg-white flex flex-col items-center text-center"
                                  >
                                    <img
                                      src={photo.dataUrl}
                                      alt={
                                        photo.caption ||
                                        (isEnglishView ? `Photo ${idx + 1}` : `រូបភាពទី ${idx + 1}`)
                                      }
                                      className="w-full h-44 object-cover"
                                      referrerPolicy="no-referrer"
                                    />
                                    {photo.caption && (
                                      <p className="text-slate-700 mt-1.5 leading-snug">
                                        {photo.caption}
                                      </p>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Standalone Composition Matrix when viewing Report-only scope */}
                  {activeScope === 'report' && roleSummaries.length > 0 && (
                    <div className="print-page-break pt-6 border-t-2 border-dashed border-slate-200 space-y-3">
                      <p className="font-bold" data-pdf-block="heading" data-pdf-keep-next="true">
                        {isEnglishView
                          ? 'Participant Composition Summary'
                          : 'តារាងសមាសភាពចូលរួម'}
                      </p>
                      <table className="w-full border-collapse">
                        <thead data-pdf-block="keep-together" data-pdf-keep-next="true">
                          <tr className="bg-slate-100">
                            <th className="border border-slate-400 py-2 px-2 text-center w-12">
                              {isEnglishView ? 'No.' : 'ល.រ'}
                            </th>
                            <th className="border border-slate-400 py-2 px-3 text-left">
                              {isEnglishView ? 'Role / Occupation' : 'តួនាទី ឬមុខរបរ'}
                            </th>
                            <th className="border border-slate-400 py-2 px-3 text-center w-20">
                              {isEnglishView ? 'Total' : 'សរុប'}
                            </th>
                            <th className="border border-slate-400 py-2 px-3 text-center w-20">
                              {isEnglishView ? 'Male' : 'ប្រុស'}
                            </th>
                            <th className="border border-slate-400 py-2 px-3 text-center w-20">
                              {isEnglishView ? 'Female' : 'ស្រី'}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {roleSummaries.map((r, idx) => {
                            const roleLabel = getLocalizedRoleLabel(r.role, language, enRolesMap);
                            return (
                              <tr key={r.role}>
                                <td className="border border-slate-400 py-1.5 px-2 text-center">
                                  {formatNum(idx + 1)}
                                </td>
                                <td className="border border-slate-400 py-1.5 px-3">{roleLabel}</td>
                                <td className="border border-slate-400 py-1.5 px-3 text-center font-semibold">
                                  {formatNum(r.total)}
                                </td>
                                <td className="border border-slate-400 py-1.5 px-3 text-center">
                                  {formatNum(r.male)}
                                </td>
                                <td className="border border-slate-400 py-1.5 px-3 text-center font-semibold">
                                  {formatNum(r.female)}
                                </td>
                              </tr>
                            );
                          })}
                          <tr className="bg-slate-50 font-bold">
                            <td colSpan={2} className="border border-slate-400 py-1.5 px-3 text-right">
                              {isEnglishView ? 'Grand Total' : 'សរុបរួម'}
                            </td>
                            <td className="border border-slate-400 py-1.5 px-3 text-center">
                              {formatNum(stats.total)}
                            </td>
                            <td className="border border-slate-400 py-1.5 px-3 text-center">
                              {formatNum(stats.male)}
                            </td>
                            <td className="border border-slate-400 py-1.5 px-3 text-center">
                              {formatNum(stats.female)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SECTION B: ATTENDANCE LIST (A4 FORMAT) */}
            {includeAttendance && (
              <div
                data-testid="preview-attendance-section"
                className={`space-y-4 ${
                  includeReport ? 'print-page-break pt-6 border-t-2 border-dashed border-slate-200' : ''
                }`}
              >
                <div
                  className={`text-center space-y-0.5 leading-[1.6] ${
                    isEnglishView ? 'font-serif font-bold' : 'font-muol-light'
                  }`}
                >
                  <p className="text-[12pt]">
                    {isEnglishView ? 'KINGDOM OF CAMBODIA' : 'ព្រះរាជាណាចក្រកម្ពុជា'}
                  </p>
                  <p className={isEnglishView ? 'text-[12pt]' : 'text-[11pt]'}>
                    {isEnglishView ? 'NATION RELIGION KING' : 'ជាតិ សាសនា ព្រះមហាក្សត្រ'}
                  </p>
                </div>

                <div
                  className={`text-center space-y-1 leading-[1.6] ${
                    isEnglishView
                      ? 'font-serif font-bold text-[12pt]'
                      : 'font-muol-light text-[12pt]'
                  }`}
                >
                  <p data-testid="attendance-list-title">{resolved.attendanceTitle}</p>
                  {resolved.linkedProgramTitle && (
                    <p
                      data-testid="attendance-linked-program-title"
                      className="text-[11pt]"
                    >
                      {resolved.linkedProgramTitle}
                    </p>
                  )}
                  {resolved.date && <p>{resolved.date}</p>}
                </div>

                <div
                  className={`space-y-4 leading-[1.6] ${
                    isEnglishView ? 'font-serif text-[10pt]' : 'font-battambang text-[10pt]'
                  }`}
                >
                  {entries.length === 0 ? (
                    <p className="text-center text-slate-500 py-6 border border-dashed border-slate-300 rounded-lg">
                      {isEnglishView
                        ? 'No attendance entries recorded yet.'
                        : 'មិនទាន់មានទិន្នន័យវត្តមានអ្នកចូលរួមនៅឡើយទេ។'}
                    </p>
                  ) : (
                    <table className="w-full border-collapse">
                      <thead data-pdf-block="keep-together" data-pdf-keep-next="true">
                        <tr className="bg-slate-100">
                          <th className="border border-slate-400 py-2 px-2 text-center w-10">
                            {isEnglishView ? 'No.' : 'ល.រ'}
                          </th>
                          <th className="border border-slate-400 py-2 px-2.5 text-left">
                            {isEnglishView ? 'Full Name' : 'ឈ្មោះ'}
                          </th>
                          <th className="border border-slate-400 py-2 px-2 text-center w-16">
                            {isEnglishView ? 'Gender' : 'ភេទ'}
                          </th>
                          <th className="border border-slate-400 py-2 px-2.5 text-left">
                            {isEnglishView ? 'Role / Occupation' : 'តួនាទី ឬមុខរបរ'}
                          </th>
                          <th className="border border-slate-400 py-2 px-2 text-center w-28">
                            {isEnglishView ? 'Phone' : 'លេខទូរស័ព្ទ'}
                          </th>
                          <th className="border border-slate-400 py-2 px-2 text-center w-28">
                            {isEnglishView ? 'Signature' : 'ហត្ថលេខា'}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {entries.map((item, idx) => (
                          <tr key={item.id}>
                            <td className="border border-slate-400 py-1.5 px-2 text-center tabular-nums">
                              {formatNum(idx + 1)}
                            </td>
                            <td className="border border-slate-400 py-1.5 px-2.5 font-semibold">
                              {item.fullName}
                            </td>
                            <td className="border border-slate-400 py-1.5 px-2 text-center">
                              {getGenderDisplayLabel(item.gender, language)}
                            </td>
                            <td className="border border-slate-400 py-1.5 px-2.5">
                              {getLocalizedRoleLabel(item.role, language, enRolesMap)}
                            </td>
                            <td className="border border-slate-400 py-1.5 px-2 text-center tabular-nums">
                              {item.phone || '—'}
                            </td>
                            <td className="border border-slate-400 py-1 px-2 text-center">
                              {item.signature ? (
                                <img
                                  src={item.signature}
                                  alt={item.fullName}
                                  className="h-10 mx-auto object-contain"
                                />
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}

                  <p className="font-bold">
                    {isEnglishView
                      ? `Total Participants: ${formatNum(stats.total)} (Male: ${formatNum(stats.male)}, Female: ${formatNum(stats.female)})`
                      : `សរុបអ្នកចូលរួម៖ ${formatNum(stats.total)} នាក់ (ប្រុស៖ ${formatNum(stats.male)} នាក់, ស្រី៖ ${formatNum(stats.female)} នាក់)`}
                  </p>

                  {roleSummaries.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <p className="font-bold" data-pdf-block="heading" data-pdf-keep-next="true">
                        {isEnglishView
                          ? 'Participant Composition Summary (By Role / Occupation)'
                          : 'តារាងសមាសភាពចូលរួម (សរុបតាមតួនាទី និងមុខរបរ)'}
                      </p>
                      <table className="w-full border-collapse">
                        <thead data-pdf-block="keep-together" data-pdf-keep-next="true">
                          <tr className="bg-slate-100">
                            <th className="border border-slate-400 py-1.5 px-2 text-center w-12">
                              {isEnglishView ? 'No.' : 'ល.រ'}
                            </th>
                            <th className="border border-slate-400 py-1.5 px-3 text-left">
                              {isEnglishView ? 'Role / Occupation' : 'តួនាទី ឬមុខរបរ'}
                            </th>
                            <th className="border border-slate-400 py-1.5 px-3 text-center w-20">
                              {isEnglishView ? 'Total' : 'សរុប'}
                            </th>
                            <th className="border border-slate-400 py-1.5 px-3 text-center w-20">
                              {isEnglishView ? 'Male' : 'ប្រុស'}
                            </th>
                            <th className="border border-slate-400 py-1.5 px-3 text-center w-20">
                              {isEnglishView ? 'Female' : 'ស្រី'}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {roleSummaries.map((r, idx) => (
                            <tr key={r.role}>
                              <td className="border border-slate-400 py-1.5 px-2 text-center tabular-nums">
                                {formatNum(idx + 1)}
                              </td>
                              <td className="border border-slate-400 py-1.5 px-3">
                                {getLocalizedRoleLabel(r.role, language, enRolesMap)}
                              </td>
                              <td className="border border-slate-400 py-1.5 px-3 text-center font-semibold tabular-nums">
                                {isEnglishView
                                  ? formatNum(r.total)
                                  : `${formatNum(r.total)} នាក់`}
                              </td>
                              <td className="border border-slate-400 py-1.5 px-3 text-center tabular-nums">
                                {isEnglishView
                                  ? formatNum(r.male)
                                  : `${formatNum(r.male)} នាក់`}
                              </td>
                              <td className="border border-slate-400 py-1.5 px-3 text-center font-semibold tabular-nums">
                                {isEnglishView
                                  ? formatNum(r.female)
                                  : `${formatNum(r.female)} នាក់`}
                              </td>
                            </tr>
                          ))}
                          <tr className="bg-slate-50 font-bold">
                            <td
                              colSpan={2}
                              className="border border-slate-400 py-1.5 px-3 text-right"
                            >
                              {isEnglishView ? 'Grand Total' : 'សរុបរួម'}
                            </td>
                            <td className="border border-slate-400 py-1.5 px-3 text-center tabular-nums">
                              {isEnglishView
                                ? formatNum(stats.total)
                                : `${formatNum(stats.total)} នាក់`}
                            </td>
                            <td className="border border-slate-400 py-1.5 px-3 text-center tabular-nums">
                              {isEnglishView
                                ? formatNum(stats.male)
                                : `${formatNum(stats.male)} នាក់`}
                            </td>
                            <td className="border border-slate-400 py-1.5 px-3 text-center tabular-nums">
                              {isEnglishView
                                ? formatNum(stats.female)
                                : `${formatNum(stats.female)} នាក់`}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Organizer Signature Footer */}
                  <div
                    data-pdf-block="keep-together"
                    className="grid grid-cols-1 sm:grid-cols-2 pt-6"
                  >
                    <div />
                    <div className="text-center space-y-1">
                      <p className="font-bold">
                        {isEnglishView
                          ? resolved.organizerRole
                            ? `Attendance Organizer (${resolved.organizerRole})`
                            : 'Attendance Organizer'
                          : resolved.organizerRole
                            ? `អ្នករៀបចំបញ្ជីវត្តមាន (${resolved.organizerRole})`
                            : 'អ្នករៀបចំបញ្ជីវត្តមាន'}
                      </p>
                      {meta.organizerSignature ? (
                        <img
                          src={meta.organizerSignature}
                          alt={isEnglishView ? 'Organizer Signature' : 'ហត្ថលេខាអ្នករៀបចំ'}
                          className="h-14 mx-auto object-contain"
                        />
                      ) : (
                        <div className="h-14" />
                      )}
                      <p className="font-bold">
                        {resolved.organizerName ||
                          (isEnglishView ? 'Signature & Full Name' : 'ហត្ថលេខា និងឈ្មោះ')}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
