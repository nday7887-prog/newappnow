import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  FilePlus2,
  LayoutTemplate,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { AppLanguage } from '../types/attendance';
import type {
  ReportTemplateField,
  ReportTemplateFieldType,
  ReportTemplateSchema,
} from '../types/reportTemplates';
import { generateRecordId } from '../utils/attendanceLogic';
import { UI_COPY } from '../utils/i18n';
import { createEmptyCustomTemplateSchema } from '../utils/reportTemplates';
import { SmoothInput } from './SmoothField';

interface ReportTemplateBuilderModalProps {
  open: boolean;
  language: AppLanguage;
  templates: readonly ReportTemplateSchema[];
  initialEditTemplateId?: string | null;
  onClose: () => void;
  onSaveTemplate: (template: ReportTemplateSchema, activate?: boolean) => void;
  onDeleteTemplate: (templateId: string) => void;
  onSelectTemplate: (templateId: string) => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
}

export function ReportTemplateBuilderModal({
  open,
  language,
  templates,
  initialEditTemplateId = null,
  onClose,
  onSaveTemplate,
  onDeleteTemplate,
  onSelectTemplate,
  onNotify,
}: ReportTemplateBuilderModalProps) {
  const t = UI_COPY[language];
  const [activeTab, setActiveTab] = useState<'list' | 'editor'>('editor');
  const [draft, setDraft] = useState<ReportTemplateSchema>(() =>
    createEmptyCustomTemplateSchema('')
  );

  useEffect(() => {
    if (!open) return;
    if (initialEditTemplateId) {
      const target = templates.find((tpl) => tpl.id === initialEditTemplateId);
      if (target) {
        setDraft({
          ...target,
          fields: target.fields.map((f) => ({
            ...f,
            tableColumns: f.tableColumns ? [...f.tableColumns] : undefined,
          })),
        });
        setActiveTab('editor');
        return;
      }
    }
    setDraft(createEmptyCustomTemplateSchema(''));
    setActiveTab(templates.length > 0 ? 'list' : 'editor');
  }, [open, initialEditTemplateId, templates]);

  if (!open) return null;

  const startNew = () => {
    setDraft(createEmptyCustomTemplateSchema(''));
    setActiveTab('editor');
  };

  const startEdit = (tpl: ReportTemplateSchema) => {
    setDraft({
      ...tpl,
      fields: tpl.fields.map((f) => ({
        ...f,
        tableColumns: f.tableColumns ? [...f.tableColumns] : undefined,
      })),
    });
    setActiveTab('editor');
  };

  const handleDuplicate = (tpl: ReportTemplateSchema) => {
    const copy: ReportTemplateSchema = {
      ...tpl,
      id: generateRecordId('tpl'),
      name: `${tpl.name} (${language === 'en' ? 'Copy' : 'ចម្លង'})`,
      fields: tpl.fields.map((f) => ({
        ...f,
        id: generateRecordId('fld'),
        tableColumns: f.tableColumns ? [...f.tableColumns] : undefined,
      })),
      updatedAtMs: Date.now(),
    };
    onSaveTemplate(copy, false);
    onNotify(t.builderSavedToast, 'success');
  };

  const addField = () => {
    const nextField: ReportTemplateField = {
      id: generateRecordId('fld'),
      label: '',
      type: 'textarea',
      placeholder: '',
    };
    setDraft((prev) => ({ ...prev, fields: [...prev.fields, nextField] }));
  };

  const updateField = (id: string, patch: Partial<ReportTemplateField>) => {
    setDraft((prev) => ({
      ...prev,
      fields: prev.fields.map((f) => (f.id === id ? { ...f, ...patch } : f)),
    }));
  };

  const removeField = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      fields: prev.fields.filter((f) => f.id !== id),
    }));
  };

  const moveField = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    setDraft((prev) => {
      if (target < 0 || target >= prev.fields.length) return prev;
      const next = [...prev.fields];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return { ...prev, fields: next };
    });
  };

  const handleSave = (activate: boolean) => {
    const cleanName = draft.name.trim();
    if (!cleanName) {
      onNotify(t.builderNameRequiredError, 'error');
      return;
    }
    const cleanFields = draft.fields
      .filter((f) => f.label.trim().length > 0)
      .map((f) => ({
        ...f,
        label: f.label.trim(),
        placeholder: (f.placeholder || '').trim(),
        tableColumns:
          f.type === 'table'
            ? (f.tableColumns && f.tableColumns.length > 0
                ? f.tableColumns
                : ['ថ្ងៃ ខែ ឆ្នាំ', 'សកម្មភាពការងារ', 'លទ្ធផល']
              )
                .map((c) => c.trim())
                .filter(Boolean)
            : undefined,
      }));

    const finalTpl: ReportTemplateSchema = {
      ...draft,
      name: cleanName,
      docTitle: (draft.docTitle || cleanName).trim(),
      fields:
        cleanFields.length > 0
          ? cleanFields
          : [
              {
                id: generateRecordId('fld'),
                label: 'I. ខ្លឹមសារ',
                type: 'textarea',
                placeholder: '',
              },
            ],
      updatedAtMs: Date.now(),
    };
    onSaveTemplate(finalTpl, activate);
    onNotify(t.builderSavedToast, 'success');
    if (activate) {
      onClose();
    } else {
      setActiveTab('list');
    }
  };

  const fieldTypeOptions: { value: ReportTemplateFieldType; label: string }[] = [
    { value: 'text', label: t.builderFieldTypeText },
    { value: 'textarea', label: t.builderFieldTypeTextarea },
    { value: 'list', label: t.builderFieldTypeList },
    { value: 'date', label: t.builderFieldTypeDate },
    { value: 'table', label: t.builderFieldTypeTable },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="template-builder-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-5"
    >
      <div className="bg-white rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/80 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="p-2 bg-indigo-50 text-indigo-700 rounded-lg border border-indigo-100 shrink-0">
              <LayoutTemplate className="w-5 h-5" />
            </div>
            <div>
              <h3 id="template-builder-title" className="text-base font-semibold text-slate-900">
                {t.builderModalTitle}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">{t.builderModalSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeBtn}
            className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 bg-slate-50/40 flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('list')}
              className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors ${
                activeTab === 'list'
                  ? 'border-indigo-600 text-indigo-700 bg-white'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.builderTabList(templates.length)}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('editor')}
              className={`px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors ${
                activeTab === 'editor'
                  ? 'border-indigo-600 text-indigo-700 bg-white'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.builderTabEditor}
            </button>
          </div>
          {activeTab === 'list' && (
            <button
              type="button"
              onClick={startNew}
              className="mb-1.5 inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg transition-colors"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>{t.builderNewBtn}</span>
            </button>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {activeTab === 'list' && (
            <>
              {templates.length === 0 ? (
                <div className="py-10 px-4 text-center border border-dashed border-slate-300 rounded-xl bg-slate-50/70 space-y-3">
                  <LayoutTemplate className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-sm text-slate-600">{t.builderEmptyList}</p>
                  <button
                    type="button"
                    onClick={startNew}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t.builderNewBtn}</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {templates.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="p-3.5 border border-slate-200 rounded-xl bg-white hover:border-indigo-200 transition-colors flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">{tpl.name}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {tpl.docTitle} · {tpl.fields.length}{' '}
                          {language === 'en' ? 'fields' : 'ប្រអប់'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectTemplate(tpl.id);
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{t.builderUseBtn}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(tpl)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>{t.editTemplateBtn}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicate(tpl)}
                          title={t.duplicateTemplateBtn}
                          className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteTemplate(tpl.id);
                            onNotify(t.builderDeletedToast, 'info');
                          }}
                          title={t.deleteTemplateBtn}
                          className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {activeTab === 'editor' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.builderNameLabel} *
                  </label>
                  <SmoothInput
                    type="text"
                    value={draft.name}
                    onValueChange={(val) => setDraft((prev) => ({ ...prev, name: val }))}
                    placeholder={t.builderNamePlaceholder}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-battambang focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.builderDocTitleLabel}
                  </label>
                  <SmoothInput
                    type="text"
                    value={draft.docTitle}
                    onValueChange={(val) => setDraft((prev) => ({ ...prev, docTitle: val }))}
                    placeholder={t.builderDocTitlePlaceholder}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-battambang focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.builderSubtitlePrefixLabel}
                  </label>
                  <SmoothInput
                    type="text"
                    value={draft.subtitlePrefix}
                    onValueChange={(val) => setDraft((prev) => ({ ...prev, subtitlePrefix: val }))}
                    placeholder={t.builderSubtitlePrefixPlaceholder}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-battambang focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              </div>

              {/* Header & Signature Toggles */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <p className="text-xs font-semibold text-slate-800">{t.builderHeaderOptionsLabel}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.showNationHeader}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, showNationHeader: e.target.checked }))
                      }
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span>{t.builderShowNation}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.showInstitutionHeader}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, showInstitutionHeader: e.target.checked }))
                      }
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span>{t.builderShowInstitution}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.includeComposition}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, includeComposition: e.target.checked }))
                      }
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span>{t.builderIncludeComposition}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.includePhotos}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, includePhotos: e.target.checked }))
                      }
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span>{t.builderIncludePhotos}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={draft.showLeftSignature}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, showLeftSignature: e.target.checked }))
                      }
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span>{t.builderShowLeftSig}</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  {draft.showLeftSignature && (
                    <>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          {t.builderLeftSigHeaderLabel}
                        </label>
                        <SmoothInput
                          type="text"
                          value={draft.leftSigHeader}
                          onValueChange={(val) =>
                            setDraft((prev) => ({ ...prev, leftSigHeader: val }))
                          }
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs font-battambang"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          {t.builderLeftSigTitleLabel}
                        </label>
                        <SmoothInput
                          type="text"
                          value={draft.leftSigTitle}
                          onValueChange={(val) =>
                            setDraft((prev) => ({ ...prev, leftSigTitle: val }))
                          }
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs font-battambang"
                        />
                      </div>
                    </>
                  )}
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      {t.builderRightSigTitleLabel}
                    </label>
                    <SmoothInput
                      type="text"
                      value={draft.rightSigTitle}
                      onValueChange={(val) =>
                        setDraft((prev) => ({ ...prev, rightSigTitle: val }))
                      }
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs font-battambang"
                    />
                  </div>
                </div>
              </div>

              {/* Dynamic Fields */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-800">{t.builderFieldsLabel}</p>
                  <button
                    type="button"
                    onClick={addField}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.builderAddFieldBtn}</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {draft.fields.map((field, idx) => (
                    <div
                      key={field.id}
                      className="p-3 rounded-xl border border-slate-200 bg-white space-y-2"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-400 w-5 text-center">
                          {idx + 1}.
                        </span>
                        <SmoothInput
                          type="text"
                          value={field.label}
                          onValueChange={(val) => updateField(field.id, { label: val })}
                          placeholder={t.builderFieldLabelPlaceholder}
                          className="flex-1 min-w-[160px] px-2.5 py-1.5 border border-slate-300 rounded-md text-xs sm:text-sm font-battambang focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                        <select
                          value={field.type}
                          onChange={(e) => {
                            const nextType = e.target.value as ReportTemplateFieldType;
                            updateField(field.id, {
                              type: nextType,
                              tableColumns:
                                nextType === 'table' && !field.tableColumns?.length
                                  ? ['ថ្ងៃ ខែ ឆ្នាំ', 'សកម្មភាពការងារ', 'លទ្ធផល']
                                  : field.tableColumns,
                            });
                          }}
                          className="px-2 py-1.5 border border-slate-300 rounded-md text-xs bg-slate-50 text-slate-800"
                        >
                          {fieldTypeOptions.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveField(idx, -1)}
                            className="p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 rounded"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draft.fields.length - 1}
                            onClick={() => moveField(idx, 1)}
                            className="p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 rounded"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={draft.fields.length <= 1}
                            onClick={() => removeField(field.id)}
                            className="p-1 text-rose-600 hover:bg-rose-50 disabled:opacity-30 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {field.type === 'table' ? (
                        <div className="pl-7">
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            {t.builderTableColsLabel}
                          </label>
                          <SmoothInput
                            type="text"
                            value={(field.tableColumns || []).join(', ')}
                            onValueChange={(val) =>
                              updateField(field.id, {
                                tableColumns: val.split(','),
                              })
                            }
                            placeholder="ថ្ងៃ ខែ ឆ្នាំ, សកម្មភាពការងារ, លទ្ធផល"
                            className="w-full px-2.5 py-1.5 border border-slate-200 bg-slate-50 rounded-md text-xs font-battambang"
                          />
                        </div>
                      ) : (
                        <div className="pl-7">
                          <SmoothInput
                            type="text"
                            value={field.placeholder || ''}
                            onValueChange={(val) => updateField(field.id, { placeholder: val })}
                            placeholder={t.builderFieldPlaceholderInput}
                            className="w-full px-2.5 py-1.5 border border-slate-200 bg-slate-50 rounded-md text-xs font-battambang"
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
          >
            {t.closeBtn}
          </button>
          {activeTab === 'editor' && (
            <>
              <button
                type="button"
                onClick={() => handleSave(false)}
                className="px-3.5 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded-lg"
              >
                {t.builderSaveBtn}
              </button>
              <button
                type="button"
                onClick={() => handleSave(true)}
                className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
              >
                {t.builderSaveBtn} &amp; {t.builderUseBtn}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
