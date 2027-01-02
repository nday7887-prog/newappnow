import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileDown,
  FileSpreadsheet,
  FileText,
  Loader2,
  Printer,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  AppLanguage,
  AppendixPhoto,
  AttendanceEntry,
  ExportScope,
  PdfExportOptions,
  RoleSortConfig,
  SessionMeta,
} from '../types/attendance';
import {
  buildDefaultExportFileName,
  calculateAttendanceStats,
  calculateRoleSummaries,
  computeReportSectionNumbers,
  DEFAULT_ROLE_SORT_CONFIG,
  getReportEnglishRolesMap,
  resolveReportViewData,
  sanitizeExportFileName,
  toKhmerDigits,
} from '../utils/attendanceLogic';
import type {
  ReportTemplateSchema,
  SessionReportTemplatesState,
} from '../types/reportTemplates';
import { computePdfPageSlices, type PdfBlockInterval } from '../utils/exporters';
import { getGenderDisplayLabel, getLocalizedRoleLabel, UI_COPY } from '../utils/i18n';
import { TemplateReportPreview } from './TemplateReportPreview';

interface ReportPreviewModalProps {
  open: boolean;
  meta: SessionMeta;
  entries: readonly AttendanceEntry[];
  photos: readonly AppendixPhoto[];
  language: AppLanguage;
  roleSortConfig?: RoleSortConfig;
  templateState?: SessionReportTemplatesState;
  customTemplates?: readonly ReportTemplateSchema[];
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
    customFileName?: string,
    pdfOptions?: PdfExportOptions
  ) => Promise<void> | void;
}

interface PageGuideLine {
  topPx: number;
  pageNumber: number;
  manual: boolean;
}

function PdfBreakTrigger({
  active,
  show,
  addLabel,
  removeLabel,
  onToggle,
}: {
  active: boolean;
  show: boolean;
  addLabel: string;
  removeLabel: string;
  onToggle: () => void;
}) {
  if (!show) return null;
  if (active) {
    return (
      <div
        data-pdf-ignore="true"
        className="no-print flex items-center gap-2 py-1.5 my-1 select-none"
      >
        <div className="flex-1 border-t-2 border-dashed border-rose-500" />
        <button
          type="button"
          onClick={onToggle}
          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-semibold shadow-xs transition-colors whitespace-nowrap"
        >
          <Scissors className="w-3 h-3" />
          <span>{removeLabel}</span>
          <X className="w-3 h-3" />
        </button>
        <div className="flex-1 border-t-2 border-dashed border-rose-500" />
      </div>
    );
  }
  return (
    <div
      data-pdf-ignore="true"
      className="no-print flex justify-end -mb-1 pt-0.5 select-none"
    >
      <button
        type="button"
        onClick={onToggle}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-dashed border-slate-300 hover:border-indigo-400 hover:bg-indigo-50 text-slate-500 hover:text-indigo-700 text-[10px] font-medium transition-colors whitespace-nowrap"
      >
        <Scissors className="w-2.5 h-2.5" />
        <span>+ {addLabel}</span>
      </button>
    </div>
  );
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
  roleSortConfig = DEFAULT_ROLE_SORT_CONFIG,
  templateState,
  customTemplates = [],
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
  const [showPdfGuides, setShowPdfGuides] = useState(false);
  const [manualBreakKeys, setManualBreakKeys] = useState<string[]>([]);
  const [scalePercent, setScalePercent] = useState<number>(100);
  const [photoHeightPx, setPhotoHeightPx] = useState<number>(176);
  const [estimatedPages, setEstimatedPages] = useState<number>(1);
  const [sectionGuides, setSectionGuides] = useState<Record<string, PageGuideLine[]>>({});
  const printableAreaRef = useRef<HTMLDivElement>(null);

  const stats = useMemo(() => calculateAttendanceStats(entries), [entries]);
  const roleSummaries = useMemo(
    () => calculateRoleSummaries(entries, roleSortConfig),
    [entries, roleSortConfig]
  );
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

  const manualBreakSet = useMemo(() => new Set(manualBreakKeys), [manualBreakKeys]);

  const toggleManualBreak = useCallback((key: string) => {
    setManualBreakKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }, []);

  useEffect(() => {
    if (open) {
      setActiveScope(initialScope);
      setHasCustomEditedName(false);
      if (intendedFormat === 'pdf') {
        setShowPdfGuides(true);
      }
    }
  }, [open, initialScope, intendedFormat]);

  useEffect(() => {
    if (open && !hasCustomEditedName) {
      setFileName(defaultFileName);
    }
  }, [open, defaultFileName, hasCustomEditedName]);

  // Measure rendered preview sheet sections to show accurate live A4 page break lines & total page count
  useEffect(() => {
    if (!open || !showPdfGuides) return;
    const root = printableAreaRef.current;
    if (!root) return;

    const measure = () => {
      const targetRoot = printableAreaRef.current;
      if (!targetRoot) return;
      const contentWidthMm = 210 - 16; // 194mm matching exporters.ts
      const contentHeightMm = 297 - 20; // 277mm matching exporters.ts
      const sheetNodes = Array.from(
        targetRoot.querySelectorAll<HTMLElement>('[data-pdf-preview-sheet]')
      );

      let runningPage = 1;
      const nextGuides: Record<string, PageGuideLine[]> = {};

      for (const sheetEl of sheetNodes) {
        const sheetId = sheetEl.getAttribute('data-pdf-preview-sheet') || '';
        const sheetRect = sheetEl.getBoundingClientRect();
        if (sheetRect.width <= 0 || sheetRect.height <= 0) continue;

        const ignoredHeights: { top: number; bottom: number; height: number }[] = [];
        sheetEl.querySelectorAll<HTMLElement>('[data-pdf-ignore="true"]').forEach((ig) => {
          const r = ig.getBoundingClientRect();
          if (r.height > 0) {
            ignoredHeights.push({
              top: r.top - sheetRect.top,
              bottom: r.bottom - sheetRect.top,
              height: r.height,
            });
          }
        });

        const subtractIgnoredAbove = (relY: number) => {
          let removed = 0;
          for (const ig of ignoredHeights) {
            if (ig.bottom <= relY + 1) removed += ig.height;
          }
          return Math.max(0, relY - removed);
        };

        const effectiveTotalHeight = subtractIgnoredAbove(sheetRect.height);
        const maxPageHeightPx =
          (sheetRect.width * (contentHeightMm / contentWidthMm)) / (scalePercent / 100);

        const blocks: PdfBlockInterval[] = [];
        const seen = new Set<HTMLElement>();
        const pushBlock = (el: HTMLElement, keepWithNext: boolean, pad = 2) => {
          if (seen.has(el) || el.closest('[data-pdf-ignore="true"]')) return;
          const r = el.getBoundingClientRect();
          if (r.height <= 0) return;
          seen.add(el);
          const top = subtractIgnoredAbove(Math.max(0, r.top - sheetRect.top - pad));
          const bottom = subtractIgnoredAbove(Math.max(0, r.bottom - sheetRect.top + pad));
          if (bottom > top) blocks.push({ top, bottom, keepWithNext });
        };

        sheetEl.querySelectorAll<HTMLElement>('[data-pdf-block="keep-together"]').forEach((el) => {
          pushBlock(el, el.getAttribute('data-pdf-keep-next') === 'true', 2);
        });
        sheetEl.querySelectorAll<HTMLElement>('[data-pdf-keep-next="true"]').forEach((el) => {
          pushBlock(el, true, 2);
        });
        sheetEl.querySelectorAll<HTMLElement>('tr, p, h1, h2, h3, img').forEach((el) => {
          if (el.closest('[data-pdf-block="keep-together"]')) return;
          if (el.tagName !== 'TR' && el.closest('tr')) return;
          const keepNext =
            el.getAttribute('data-pdf-keep-next') === 'true' ||
            el.tagName === 'H1' ||
            el.tagName === 'H2' ||
            el.tagName === 'H3';
          pushBlock(el, keepNext, 2);
        });

        const forcedPairs: { effectiveY: number; rawTop: number }[] = [];
        if (manualBreakKeys.length > 0) {
          sheetEl.querySelectorAll<HTMLElement>('[data-pdf-break-key]').forEach((el) => {
            const key = el.getAttribute('data-pdf-break-key');
            if (!key || !manualBreakSet.has(key)) return;
            const r = el.getBoundingClientRect();
            const rawTop = Math.max(0, r.top - sheetRect.top - 4);
            const eff = subtractIgnoredAbove(rawTop);
            if (eff > 8) {
              forcedPairs.push({ effectiveY: Math.round(eff), rawTop: Math.round(rawTop) });
            }
          });
        }

        const slices = computePdfPageSlices({
          totalHeightPx: Math.max(1, effectiveTotalHeight),
          maxPageHeightPx,
          blocks,
          forcedBreakYs: forcedPairs.map((p) => p.effectiveY),
        });

        const guideLines: PageGuideLine[] = [];
        for (let i = 0; i < slices.length - 1; i++) {
          const cutEff = slices[i].endY;
          const manualMatch = forcedPairs.find((p) => Math.abs(p.effectiveY - cutEff) <= 3);
          if (!manualMatch) {
            // Re-add ignored heights before this effective Y to position the visual line accurately
            let rawY = cutEff;
            const sortedIg = [...ignoredHeights].sort((a, b) => a.top - b.top);
            for (const ig of sortedIg) {
              if (ig.top <= rawY + 2) rawY += ig.height;
            }
            guideLines.push({
              topPx: Math.min(Math.max(4, rawY), sheetRect.height - 4),
              pageNumber: runningPage + i + 1,
              manual: false,
            });
          }
        }
        nextGuides[sheetId] = guideLines;
        runningPage += Math.max(1, slices.length);
      }

      setSectionGuides(nextGuides);
      setEstimatedPages(Math.max(1, runningPage - 1));
    };

    const rafId = window.requestAnimationFrame(() => window.requestAnimationFrame(measure));
    const timer = window.setTimeout(measure, 250);
    window.addEventListener('resize', measure);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(root);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timer);
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, [
    open,
    showPdfGuides,
    activeScope,
    language,
    scalePercent,
    photoHeightPx,
    manualBreakKeys,
    manualBreakSet,
    entries.length,
    photos.length,
    roleSummaries.length,
  ]);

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
      await onExportPdf(printableAreaRef.current, language, activeScope, effectiveFileName, {
        manualBreakKeys,
        scalePercent,
        photoHeightPx,
      });
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const renderAutoGuides = (sheetKey: string) => {
    if (!showPdfGuides) return null;
    const lines = sectionGuides[sheetKey] || [];
    if (lines.length === 0) return null;
    return lines.map((line, i) => (
      <div
        key={`${sheetKey}-guide-${i}`}
        data-pdf-ignore="true"
        style={{ top: `${Math.round(line.topPx)}px` }}
        className="no-print pointer-events-none absolute left-0 right-0 z-10 flex items-center gap-2 -translate-y-1/2"
      >
        <div className="flex-1 border-t-2 border-dashed border-indigo-400/90" />
        <span className="px-2 py-0.5 rounded-full bg-indigo-600/95 text-white text-[10px] font-semibold shadow-xs whitespace-nowrap">
          {t.pdfAutoBreakLabel(line.pageNumber)}
        </span>
        <div className="flex-1 border-t-2 border-dashed border-indigo-400/90" />
      </div>
    ));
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
      className="print-modal-root fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-5"
    >
      <div className="print-modal-card bg-slate-100 rounded-none sm:rounded-2xl w-full max-w-5xl h-[100dvh] sm:h-auto sm:max-h-[92vh] flex flex-col shadow-xl overflow-hidden">
        {/* Toolbar */}
        <div className="no-print px-3 sm:px-6 py-2.5 sm:py-3.5 bg-white border-b border-slate-200 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2 sm:gap-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 id="report-preview-title" className="text-sm sm:text-base font-semibold text-slate-900 truncate">
                {isEnglishView ? t.previewTitleEn : t.previewTitleKm}
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-500 truncate">
                {activeScopeMeta.desc}
              </p>
            </div>
            <div className="flex items-center gap-1.5 sm:hidden shrink-0">
              {/* Mobile Language Toggle */}
              <div
                role="group"
                aria-label={t.languageSwitcherLabel}
                className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={language === 'km'}
                  onClick={() => onLanguageChange('km')}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    language === 'km'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  {t.khmerShort}
                </button>
                <button
                  type="button"
                  aria-pressed={language === 'en'}
                  onClick={() => onLanguageChange('en')}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    language === 'en'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  {t.englishShort}
                </button>
              </div>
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

          <div className="grid grid-cols-4 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
            {/* Desktop Khmer / English Language Toggle */}
            <div
              role="group"
              aria-label={t.languageSwitcherLabel}
              className="hidden sm:inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5"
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
              className={`inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 px-1 sm:px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] sm:text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                intendedFormat === 'excel' ? 'ring-2 ring-emerald-300 ring-offset-1' : ''
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              data-testid="preview-download-word-btn"
              onClick={() => onExportWord(language, activeScope, effectiveFileName)}
              className={`inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 px-1 sm:px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-[10px] sm:text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                intendedFormat === 'word' ? 'ring-2 ring-blue-300 ring-offset-1' : ''
              }`}
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Word</span>
              <span className="hidden sm:inline">{isEnglishView ? 'Word (EN)' : 'Word (.doc)'}</span>
            </button>
            {onExportPdf && (
              <button
                type="button"
                data-testid="preview-download-pdf-btn"
                disabled={isGeneratingPdf}
                onClick={() => void handleDownloadPdf()}
                className={`inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 px-1 sm:px-3 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-[10px] sm:text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  intendedFormat === 'pdf' ? 'ring-2 ring-rose-300 ring-offset-1' : ''
                }`}
              >
                {isGeneratingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <FileDown className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="sm:hidden">PDF</span>
                <span className="hidden sm:inline">{isGeneratingPdf ? t.generatingPdfBtn : t.downloadPdfBtn}</span>
              </button>
            )}
            <button
              type="button"
              data-testid="preview-print-pdf-btn"
              onClick={handlePrintPdf}
              className="inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 px-1 sm:px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] sm:text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">{isEnglishView ? 'Print' : 'បោះពុម្ព'}</span>
              <span className="hidden sm:inline">{t.printPdfBtn}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.closePreviewAria}
              className="hidden sm:inline-flex p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 3-Section Download Scope Tabs + Editable Export Filename Bar */}
        <div className="no-print px-3 sm:px-6 py-2 sm:py-2.5 bg-slate-50 border-b border-slate-200 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label={t.downloadsSectionLabel}
              className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto rounded-lg border border-slate-300 bg-white p-0.5 gap-0.5"
            >
              {scopeOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={activeScope === opt.id}
                  data-testid={`preview-scope-${opt.id}`}
                  onClick={() => setActiveScope(opt.id)}
                  className={`px-1.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold rounded-md transition-colors truncate text-center ${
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
              <p className="text-[11px] sm:text-xs font-medium text-indigo-700">
                {intendedFormat === 'excel'
                  ? t.previewBeforeDownloadBannerExcel
                  : intendedFormat === 'pdf'
                    ? t.previewBeforeDownloadBannerPdf
                    : t.previewBeforeDownloadBannerWord}
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2">
            <label
              htmlFor="exportFileNameInput"
              className="text-[11px] sm:text-xs font-semibold text-slate-700 whitespace-nowrap"
            >
              {t.exportFileNameLabel}
            </label>
            <div className="flex-1 min-w-0 w-full flex items-center bg-white border border-slate-300 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-indigo-500">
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

          {/* Interactive PDF Page Setup & Break Adjustment Bar */}
          {onExportPdf && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/80">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="pdf-guides-toggle-btn"
                  aria-pressed={showPdfGuides}
                  onClick={() => setShowPdfGuides((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                    showPdfGuides
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{t.pdfGuidesToggleBtn}</span>
                </button>

                {showPdfGuides && (
                  <>
                    <span
                      data-testid="pdf-pages-count-badge"
                      className="px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-800 text-[11px] font-semibold tabular-nums whitespace-nowrap"
                    >
                      {t.pdfPagesCount(estimatedPages)}
                    </span>
                    {manualBreakKeys.length > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold tabular-nums whitespace-nowrap">
                        {t.pdfManualBreakCount(manualBreakKeys.length)}
                      </span>
                    )}
                  </>
                )}
              </div>

              {showPdfGuides && (
                <div className="flex flex-wrap items-center gap-2">
                  {/* Scale selector */}
                  <div className="inline-flex items-center gap-1 bg-white border border-slate-300 rounded-lg px-2 py-0.5">
                    <span className="text-[11px] font-medium text-slate-600 whitespace-nowrap">
                      {t.pdfScaleLabel}
                    </span>
                    {[90, 95, 100].map((val) => (
                      <button
                        key={val}
                        type="button"
                        data-testid={`pdf-scale-${val}`}
                        onClick={() => setScalePercent(val)}
                        className={`px-1.5 py-0.5 text-[11px] font-semibold rounded tabular-nums transition-colors ${
                          scalePercent === val
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {val}%
                      </button>
                    ))}
                  </div>

                  {/* Photo height selector (only shown when photos exist & report included) */}
                  {includeReport && photos.length > 0 && (
                    <div className="inline-flex items-center gap-1 bg-white border border-slate-300 rounded-lg px-2 py-0.5">
                      <span className="text-[11px] font-medium text-slate-600 whitespace-nowrap">
                        {t.pdfPhotoHeightLabel}
                      </span>
                      {[
                        { h: 145, label: t.pdfPhotoSmall },
                        { h: 176, label: t.pdfPhotoMedium },
                        { h: 210, label: t.pdfPhotoLarge },
                      ].map((opt) => (
                        <button
                          key={opt.h}
                          type="button"
                          data-testid={`pdf-photo-height-${opt.h}`}
                          onClick={() => setPhotoHeightPx(opt.h)}
                          className={`px-1.5 py-0.5 text-[11px] font-semibold rounded transition-colors whitespace-nowrap ${
                            photoHeightPx === opt.h
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {(manualBreakKeys.length > 0 || scalePercent !== 100 || photoHeightPx !== 176) && (
                    <button
                      type="button"
                      data-testid="pdf-reset-breaks-btn"
                      onClick={() => {
                        setManualBreakKeys([]);
                        setScalePercent(100);
                        setPhotoHeightPx(176);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{t.pdfResetBreaksBtn}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Scrollable A4 Document Canvas */}
        <div className="print-modal-scroll flex-1 overflow-y-auto p-4 sm:p-6">
          <div
            ref={printableAreaRef}
            id="official-report-printable-area"
            data-testid="official-report-preview-sheet"
            data-report-language={isEnglishView ? 'en' : 'km'}
            data-preview-scope={activeScope}
            className={`max-w-[794px] mx-auto bg-white border border-slate-300 shadow-xs p-3.5 sm:p-10 text-slate-900 space-y-5 sm:space-y-6 ${
              isEnglishView ? 'font-serif' : ''
            }`}
          >
            {/* SECTION A: OFFICIAL REPORT & PHOTO APPENDIX */}
            {includeReport &&
              templateState &&
              templateState.activeTemplateId !== 'standard_workshop' && (
                <div
                  data-testid="preview-report-section"
                  data-pdf-preview-sheet="report-main"
                  className="relative space-y-5"
                >
                  {renderAutoGuides('report-main')}
                  <TemplateReportPreview
                    meta={meta}
                    entries={entries}
                    photos={photos}
                    language={language}
                    roleSortConfig={roleSortConfig}
                    photoHeightPx={photoHeightPx}
                    templateState={templateState}
                    customTemplates={customTemplates}
                  />
                </div>
              )}

            {includeReport &&
              (!templateState || templateState.activeTemplateId === 'standard_workshop') && (
              <div
                data-testid="preview-report-section"
                data-pdf-preview-sheet="report-main"
                className="relative space-y-5"
              >
                {renderAutoGuides('report-main')}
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
                    <div>
                      <PdfBreakTrigger
                        active={manualBreakSet.has('sec-objectives')}
                        show={showPdfGuides}
                        addLabel={t.pdfAddBreakBtn}
                        removeLabel={t.pdfRemoveBreakBtn}
                        onToggle={() => toggleManualBreak('sec-objectives')}
                      />
                      <div data-pdf-break-key="sec-objectives" className="space-y-1">
                        <p className="font-bold" data-pdf-block="heading" data-pdf-keep-next="true">
                          {secNums.objectives}. {isEnglishView ? 'Objectives:' : 'គោលបំណង៖'}
                        </p>
                        {renderFormattedLines(resolved.reportObjectives)}
                      </div>
                    </div>
                  )}

                  <div>
                    <PdfBreakTrigger
                      active={manualBreakSet.has('sec-composition')}
                      show={showPdfGuides}
                      addLabel={t.pdfAddBreakBtn}
                      removeLabel={t.pdfRemoveBreakBtn}
                      onToggle={() => toggleManualBreak('sec-composition')}
                    />
                    <div data-pdf-break-key="sec-composition" className="space-y-1">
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
                  </div>

                  {resolved.reportProcess && secNums.process && (
                    <div>
                      <PdfBreakTrigger
                        active={manualBreakSet.has('sec-process')}
                        show={showPdfGuides}
                        addLabel={t.pdfAddBreakBtn}
                        removeLabel={t.pdfRemoveBreakBtn}
                        onToggle={() => toggleManualBreak('sec-process')}
                      />
                      <div data-pdf-break-key="sec-process" className="space-y-1">
                        <p className="font-bold" data-pdf-block="heading" data-pdf-keep-next="true">
                          {secNums.process}.{' '}
                          {isEnglishView
                            ? 'Workshop / Meeting Process'
                            : 'ដំណើរការនៃសិក្ខាសាលា / កិច្ចប្រជុំ'}
                        </p>
                        {renderFormattedLines(resolved.reportProcess)}
                      </div>
                    </div>
                  )}

                  {secNums.achievements && (
                    <div>
                      <PdfBreakTrigger
                        active={manualBreakSet.has('sec-achievements')}
                        show={showPdfGuides}
                        addLabel={t.pdfAddBreakBtn}
                        removeLabel={t.pdfRemoveBreakBtn}
                        onToggle={() => toggleManualBreak('sec-achievements')}
                      />
                      <div data-pdf-break-key="sec-achievements" className="space-y-1.5">
                        <p className="font-bold" data-pdf-block="heading" data-pdf-keep-next="true">
                          {secNums.achievements}.{' '}
                          {isEnglishView ? 'Achievements' : 'លទ្ធផលសម្រេចបាន'}
                        </p>
                        {resolved.reportStrengths && secNums.strengthsSub && (
                          <div data-pdf-break-key="sec-strengths" className="space-y-1">
                            <p className="font-bold pl-4" data-pdf-block="heading" data-pdf-keep-next="true">
                              {secNums.strengthsSub}. {isEnglishView ? 'Strengths' : 'ចំណុចល្អ'}
                            </p>
                            {renderFormattedLines(resolved.reportStrengths)}
                          </div>
                        )}
                        {resolved.reportImprovements && secNums.improvementsSub && (
                          <div>
                            <PdfBreakTrigger
                              active={manualBreakSet.has('sec-improvements')}
                              show={showPdfGuides}
                              addLabel={t.pdfAddBreakBtn}
                              removeLabel={t.pdfRemoveBreakBtn}
                              onToggle={() => toggleManualBreak('sec-improvements')}
                            />
                            <div data-pdf-break-key="sec-improvements" className="space-y-1">
                              <p className="font-bold pl-4" data-pdf-block="heading" data-pdf-keep-next="true">
                                {secNums.improvementsSub}.{' '}
                                {isEnglishView ? 'Areas for Improvement' : 'ចំណុចកែលម្អ'}
                              </p>
                              {renderFormattedLines(resolved.reportImprovements)}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {resolved.reportChallenges && secNums.challenges && (
                    <div>
                      <PdfBreakTrigger
                        active={manualBreakSet.has('sec-challenges')}
                        show={showPdfGuides}
                        addLabel={t.pdfAddBreakBtn}
                        removeLabel={t.pdfRemoveBreakBtn}
                        onToggle={() => toggleManualBreak('sec-challenges')}
                      />
                      <div data-pdf-break-key="sec-challenges" className="space-y-1">
                        <p className="font-bold" data-pdf-block="heading" data-pdf-keep-next="true">
                          {secNums.challenges}.{' '}
                          {isEnglishView
                            ? 'Challenges / Remaining Issues'
                            : 'បញ្ហាប្រឈម/ចំណុចសេសសល់'}
                        </p>
                        {renderFormattedLines(resolved.reportChallenges)}
                      </div>
                    </div>
                  )}
                  {resolved.reportSolutions && secNums.solutions && (
                    <div>
                      <PdfBreakTrigger
                        active={manualBreakSet.has('sec-solutions')}
                        show={showPdfGuides}
                        addLabel={t.pdfAddBreakBtn}
                        removeLabel={t.pdfRemoveBreakBtn}
                        onToggle={() => toggleManualBreak('sec-solutions')}
                      />
                      <div data-pdf-break-key="sec-solutions" className="space-y-1">
                        <p className="font-bold" data-pdf-block="heading" data-pdf-keep-next="true">
                          {secNums.solutions}. {isEnglishView ? 'Solutions' : 'ដំណោះស្រាយ'}
                        </p>
                        {renderFormattedLines(resolved.reportSolutions)}
                      </div>
                    </div>
                  )}
                  {resolved.reportSuggestions && secNums.suggestions && (
                    <div>
                      <PdfBreakTrigger
                        active={manualBreakSet.has('sec-suggestions')}
                        show={showPdfGuides}
                        addLabel={t.pdfAddBreakBtn}
                        removeLabel={t.pdfRemoveBreakBtn}
                        onToggle={() => toggleManualBreak('sec-suggestions')}
                      />
                      <div data-pdf-break-key="sec-suggestions" className="space-y-1">
                        <p className="font-bold" data-pdf-block="heading" data-pdf-keep-next="true">
                          {secNums.suggestions}. {isEnglishView ? 'Suggestions' : 'សំណូមពរ'}
                        </p>
                        {renderFormattedLines(resolved.reportSuggestions)}
                      </div>
                    </div>
                  )}
                  {resolved.reportNextSteps && secNums.nextSteps && (
                    <div>
                      <PdfBreakTrigger
                        active={manualBreakSet.has('sec-nextSteps')}
                        show={showPdfGuides}
                        addLabel={t.pdfAddBreakBtn}
                        removeLabel={t.pdfRemoveBreakBtn}
                        onToggle={() => toggleManualBreak('sec-nextSteps')}
                      />
                      <div data-pdf-break-key="sec-nextSteps" className="space-y-1">
                        <p className="font-bold" data-pdf-block="heading" data-pdf-keep-next="true">
                          {secNums.nextSteps}. {isEnglishView ? 'Next Steps' : 'ជំហានបន្ទាប់'}
                        </p>
                        {renderFormattedLines(resolved.reportNextSteps)}
                      </div>
                    </div>
                  )}
                  {resolved.reportConclusion && secNums.conclusion && (
                    <div>
                      <PdfBreakTrigger
                        active={manualBreakSet.has('sec-conclusion')}
                        show={showPdfGuides}
                        addLabel={t.pdfAddBreakBtn}
                        removeLabel={t.pdfRemoveBreakBtn}
                        onToggle={() => toggleManualBreak('sec-conclusion')}
                      />
                      <div data-pdf-break-key="sec-conclusion" className="space-y-1">
                        <p className="font-bold" data-pdf-block="heading" data-pdf-keep-next="true">
                          {secNums.conclusion}. {isEnglishView ? 'Conclusion' : 'សេចក្តីសន្និដ្ឋាន'}
                        </p>
                        {renderFormattedLines(resolved.reportConclusion)}
                      </div>
                    </div>
                  )}

                  {/* Dual Signature Footer */}
                  <PdfBreakTrigger
                    active={manualBreakSet.has('sec-signatures')}
                    show={showPdfGuides}
                    addLabel={t.pdfAddBreakBtn}
                    removeLabel={t.pdfRemoveBreakBtn}
                    onToggle={() => toggleManualBreak('sec-signatures')}
                  />
                  <div
                    data-pdf-block="keep-together"
                    data-pdf-break-key="sec-signatures"
                    className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 items-start"
                  >
                    <div className="text-center space-y-1">
                      <p className="font-bold">
                        {isEnglishView ? 'Seen and Approved' : 'បានឃើញ និងឯកភាព'}
                      </p>
                      <p className="font-bold">{resolved.reportApprovalTitle}</p>
                      <div className="mx-auto w-[180px] max-w-full pt-1">
                        <div className="w-full h-16 mb-1.5 flex items-center justify-center">
                          {meta.reportApprovalSignature ? (
                            <img
                              src={meta.reportApprovalSignature}
                              alt={isEnglishView ? 'Approver Signature' : 'ហត្ថលេខាអ្នកឯកភាព'}
                              data-testid="preview-approver-signature-img"
                              className="max-h-14 w-auto max-w-full object-contain"
                            />
                          ) : null}
                        </div>
                        <p
                          data-testid="preview-approver-name"
                          className={`w-full pl-[66.667%] text-left leading-relaxed whitespace-nowrap ${
                            isEnglishView
                              ? resolved.reportApprovalName
                                ? 'font-serif font-bold'
                                : 'font-serif'
                              : 'font-muol-light font-normal'
                          }`}
                        >
                          {resolved.reportApprovalName || '....................'}
                        </p>
                      </div>
                    </div>
                    <div className="text-center space-y-1">
                      {resolved.reportLunarDate && <p>{resolved.reportLunarDate}</p>}
                      <p>{resolved.reportSolarDate}</p>
                      <p className="font-bold">{resolved.reportReporterLabel}</p>
                      <div className="mx-auto w-[180px] max-w-full pt-1">
                        <div className="w-full h-16 mb-1.5 flex items-center justify-center">
                          {meta.organizerSignature ? (
                            <img
                              src={meta.organizerSignature}
                              alt={
                                isEnglishView ? 'Reporter Signature' : 'ហត្ថលេខាអ្នកធ្វើរបាយការណ៍'
                              }
                              className="max-h-14 w-auto max-w-full object-contain"
                            />
                          ) : null}
                        </div>
                        <p
                          data-testid="preview-reporter-name"
                          className={`w-full pl-[66.667%] text-left leading-relaxed whitespace-nowrap ${
                            isEnglishView
                              ? 'font-serif font-bold'
                              : 'font-muol-light font-normal'
                          }`}
                        >
                          {resolved.organizerName || '....................'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Photo Appendix */}
                  {photos.length > 0 && (
                    <div
                      data-pdf-preview-sheet="appendix"
                      className="print-page-break relative pt-6 border-t-2 border-dashed border-slate-200 space-y-4"
                    >
                      {renderAutoGuides('appendix')}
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
                          const breakKey = `photo-row-${rowIdx}`;
                          return (
                            <div key={rowPhotos[0]?.id || rowIdx}>
                              {rowIdx > 0 && (
                                <PdfBreakTrigger
                                  active={manualBreakSet.has(breakKey)}
                                  show={showPdfGuides}
                                  addLabel={t.pdfAddBreakBtn}
                                  removeLabel={t.pdfRemoveBreakBtn}
                                  onToggle={() => toggleManualBreak(breakKey)}
                                />
                              )}
                              <div
                                data-pdf-block="keep-together"
                                data-pdf-break-key={breakKey}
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
                                        data-pdf-photo="true"
                                        style={{ height: `${photoHeightPx}px` }}
                                        alt={
                                          photo.caption ||
                                          (isEnglishView ? `Photo ${idx + 1}` : `រូបភាពទី ${idx + 1}`)
                                        }
                                        className="w-full object-cover"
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
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Standalone Composition Matrix when viewing Report-only scope */}
                  {activeScope === 'report' && roleSummaries.length > 0 && (
                    <div
                      data-pdf-preview-sheet="matrix"
                      className="print-page-break relative pt-6 border-t-2 border-dashed border-slate-200 space-y-3"
                    >
                      {renderAutoGuides('matrix')}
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
                data-pdf-preview-sheet="attendance"
                className={`relative space-y-4 ${
                  includeReport ? 'print-page-break pt-6 border-t-2 border-dashed border-slate-200' : ''
                }`}
              >
                {renderAutoGuides('attendance')}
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
                    <div>
                      <PdfBreakTrigger
                        active={manualBreakSet.has('att-role-summary')}
                        show={showPdfGuides}
                        addLabel={t.pdfAddBreakBtn}
                        removeLabel={t.pdfRemoveBreakBtn}
                        onToggle={() => toggleManualBreak('att-role-summary')}
                      />
                      <div data-pdf-break-key="att-role-summary" className="space-y-2 pt-1">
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
                    </div>
                  )}

                  {/* Organizer Signature Footer */}
                  <PdfBreakTrigger
                    active={manualBreakSet.has('att-organizer-sig')}
                    show={showPdfGuides}
                    addLabel={t.pdfAddBreakBtn}
                    removeLabel={t.pdfRemoveBreakBtn}
                    onToggle={() => toggleManualBreak('att-organizer-sig')}
                  />
                  <div
                    data-pdf-block="keep-together"
                    data-pdf-break-key="att-organizer-sig"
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
                      <div className="mx-auto w-[180px] max-w-full pt-1">
                        <div className="w-full h-16 mb-1.5 flex items-center justify-center">
                          {meta.organizerSignature ? (
                            <img
                              src={meta.organizerSignature}
                              alt={isEnglishView ? 'Organizer Signature' : 'ហត្ថលេខាអ្នករៀបចំ'}
                              className="max-h-14 w-auto max-w-full object-contain"
                            />
                          ) : null}
                        </div>
                        <p
                          className={`w-full pl-[66.667%] text-left leading-relaxed whitespace-nowrap ${
                            isEnglishView
                              ? 'font-serif font-bold'
                              : 'font-muol-light font-normal'
                          }`}
                        >
                          {resolved.organizerName ||
                            (isEnglishView ? 'Signature & Full Name' : 'ហត្ថលេខា និងឈ្មោះ')}
                        </p>
                      </div>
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
