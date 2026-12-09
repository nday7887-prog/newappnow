import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FileUp,
  Languages,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AppLanguage, AttendanceEntry, SessionMeta } from '../types/attendance';
import { UI_COPY } from '../utils/i18n';
import {
  buildCombinedTranslationPrompt,
  countTranslatedFields,
  DEFAULT_REPORT_TRANSLATION_PROMPT,
  getStoredPromptTemplate,
  parseImportedEnglishTranslation,
  saveStoredPromptTemplate,
} from '../utils/reportTranslation';

interface ReportTranslationModalProps {
  open: boolean;
  meta: SessionMeta;
  entries: readonly AttendanceEntry[];
  language: AppLanguage;
  onApplyEnglishJson: (serializedJson: string, switchToEnglish: boolean) => void;
  onClearEnglishJson: () => void;
  onClose: () => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
}

type PromptModalTab = 'export' | 'import';

export function ReportTranslationModal({
  open,
  meta,
  entries,
  language,
  onApplyEnglishJson,
  onClearEnglishJson,
  onClose,
  onNotify,
}: ReportTranslationModalProps) {
  const [activeTab, setActiveTab] = useState<PromptModalTab>('export');
  const [promptTemplate, setPromptTemplate] = useState<string>(() => getStoredPromptTemplate());
  const [importText, setImportText] = useState<string>('');
  const [switchToEnglish, setSwitchToEnglish] = useState<boolean>(true);

  const promptFileInputRef = useRef<HTMLInputElement>(null);
  const resultFileInputRef = useRef<HTMLInputElement>(null);

  const t = UI_COPY[language];

  useEffect(() => {
    if (open) {
      setPromptTemplate(getStoredPromptTemplate());
      if (meta.reportEnglishJson && meta.reportEnglishJson.trim()) {
        try {
          const pretty = JSON.stringify(JSON.parse(meta.reportEnglishJson), null, 2);
          setImportText(pretty);
        } catch {
          setImportText(meta.reportEnglishJson);
        }
      } else {
        setImportText('');
      }
    }
  }, [open, meta.reportEnglishJson]);

  const combinedPrompt = useMemo(
    () => buildCombinedTranslationPrompt(promptTemplate, meta, entries),
    [promptTemplate, meta, entries]
  );

  const parsedResult = useMemo(
    () => (importText.trim() ? parseImportedEnglishTranslation(importText) : null),
    [importText]
  );

  const savedFieldCount = useMemo(
    () => countTranslatedFields(meta.reportEnglishJson),
    [meta.reportEnglishJson]
  );

  if (!open) return null;

  const handleTemplateChange = (val: string) => {
    setPromptTemplate(val);
    saveStoredPromptTemplate(val);
  };

  const handleResetPrompt = () => {
    setPromptTemplate(DEFAULT_REPORT_TRANSLATION_PROMPT);
    saveStoredPromptTemplate(DEFAULT_REPORT_TRANSLATION_PROMPT);
  };

  const handleImportPromptFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.trim()) {
        handleTemplateChange(reader.result);
        onNotify(t.translationPromptImportedToast, 'success');
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleImportResultFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportText(reader.result);
        setActiveTab('import');
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(combinedPrompt);
      onNotify(t.translationPromptCopiedToast, 'success');
    } catch {
      onNotify(t.translationPromptCopiedToast, 'info');
    }
  };

  const handleDownloadPrompt = () => {
    const blob = new Blob([combinedPrompt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `report-translation-prompt-${meta.id}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify(t.translationPromptDownloadedToast, 'success');
  };

  const handleApplyImport = () => {
    if (!parsedResult || !parsedResult.ok) {
      onNotify(t.translationInvalidJsonError, 'error');
      return;
    }
    onApplyEnglishJson(parsedResult.serialized, switchToEnglish);
    onNotify(t.translationAppliedToast, 'success');
    onClose();
  };

  const handleClearTranslation = () => {
    setImportText('');
    onClearEnglishJson();
    onNotify(t.translationClearedToast, 'info');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-translation-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-5"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50/70">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center shrink-0">
              <Languages className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="report-translation-modal-title"
                  className="text-base font-semibold text-slate-900"
                >
                  {t.translationModalTitle}
                </h2>
                {savedFieldCount > 0 && (
                  <span className="text-[11px] font-semibold text-emerald-700">
                    · {t.translationReadyBadge} ({savedFieldCount})
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                {t.translationModalSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeBtn}
            className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 flex items-center gap-2 bg-slate-50/40">
          <button
            type="button"
            data-testid="translation-tab-export"
            onClick={() => setActiveTab('export')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'export'
                ? 'border-indigo-600 text-indigo-700 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.translationTabExport}
          </button>
          <button
            type="button"
            data-testid="translation-tab-import"
            onClick={() => setActiveTab('import')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'import'
                ? 'border-indigo-600 text-indigo-700 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.translationTabImport}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {activeTab === 'export' ? (
            <>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="promptInstructionEditor"
                    className="text-xs font-semibold text-slate-700"
                  >
                    {t.translationPromptLabel}
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={promptFileInputRef}
                      type="file"
                      accept=".txt,text/plain"
                      className="hidden"
                      onChange={handleImportPromptFile}
                    />
                    <button
                      type="button"
                      onClick={() => promptFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{t.translationImportPromptFileBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetPrompt}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{t.translationResetPromptBtn}</span>
                    </button>
                  </div>
                </div>
                <textarea
                  id="promptInstructionEditor"
                  rows={5}
                  value={promptTemplate}
                  onChange={(e) => handleTemplateChange(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="combinedPromptPreview"
                    className="text-xs font-semibold text-slate-700"
                  >
                    {t.translationFullPromptLabel}
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="copy-translation-prompt-btn"
                      onClick={() => void handleCopyPrompt()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{t.translationCopyPromptBtn}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="download-translation-prompt-btn"
                      onClick={handleDownloadPrompt}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{t.translationDownloadPromptBtn}</span>
                    </button>
                  </div>
                </div>
                <textarea
                  id="combinedPromptPreview"
                  readOnly
                  rows={9}
                  value={combinedPrompt}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 font-mono leading-relaxed focus:outline-none"
                />
              </div>
            </>
          ) : (
            <div className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="translatedJsonInput"
                  className="text-xs font-semibold text-slate-700"
                >
                  {t.translationImportInputLabel}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={resultFileInputRef}
                    type="file"
                    accept=".json,.txt,application/json,text/plain"
                    className="hidden"
                    onChange={handleImportResultFile}
                  />
                  <button
                    type="button"
                    onClick={() => resultFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                  >
                    <FileUp className="w-3.5 h-3.5" />
                    <span>{t.translationUploadResultBtn}</span>
                  </button>
                </div>
              </div>

              <textarea
                id="translatedJsonInput"
                data-testid="translation-json-input"
                rows={10}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={t.translationImportPlaceholder}
                className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />

              {parsedResult && (
                <div
                  className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center gap-2 ${
                    parsedResult.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="font-medium">
                    {parsedResult.ok
                      ? t.translationPreviewTitle(parsedResult.fieldCount)
                      : t.translationInvalidJsonError}
                  </span>
                </div>
              )}

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={switchToEnglish}
                  onChange={(e) => setSwitchToEnglish(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                />
                <span>{t.translationSwitchEnCheckbox}</span>
              </label>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <div>
            {savedFieldCount > 0 && (
              <button
                type="button"
                onClick={handleClearTranslation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.translationClearBtn}</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              {t.closeBtn}
            </button>
            {activeTab === 'import' && (
              <button
                type="button"
                data-testid="apply-translation-import-btn"
                disabled={!parsedResult || !parsedResult.ok}
                onClick={handleApplyImport}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                <Languages className="w-3.5 h-3.5" />
                <span>{t.translationApplyBtn}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
