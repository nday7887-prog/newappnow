import React, { useRef, useState } from 'react';
import {
  CheckSquare,
  Download,
  FileSpreadsheet,
  Loader2,
  Mail,
  Plus,
  Square,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { AppLanguage, AttendanceEntry } from '../types/attendance';
import type {
  InvitationEnvelopeSize,
  InvitationLetterData,
  InvitationOutputMode,
  InvitationRecipient,
} from '../types/reportTemplates';
import {
  createEmptyRecipient,
  downloadInvitationRecipientsExcelTemplate,
  KHMER_HONORIFIC_PRESETS,
  mergeAttendeesIntoRecipients,
  normalizeRecipientNameKey,
  parseRecipientsFromFile,
} from '../utils/invitationMailMerge';
import { SmoothInput } from './SmoothField';

interface InvitationMailMergePanelProps {
  language: AppLanguage;
  entries: readonly AttendanceEntry[];
  data: InvitationLetterData;
  onPatch: (patch: Partial<InvitationLetterData>) => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
}

export function InvitationMailMergePanel({
  language,
  entries,
  data,
  onPatch,
  onNotify,
}: InvitationMailMergePanelProps) {
  const isEn = language === 'en';
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const recipients = Array.isArray(data.recipients) ? data.recipients : [];
  const selectedCount = recipients.filter((r) => r.selected).length;
  const outputMode: InvitationOutputMode = data.outputMode || 'letters';
  const envelopeSize: InvitationEnvelopeSize = data.envelopeSize || 'a4_fold';
  const showEnvelopeOpts = outputMode === 'envelopes' || outputMode === 'both';

  const setRecipients = (next: InvitationRecipient[]) => {
    setConfirmClear(false);
    onPatch({ recipients: next });
  };

  const handlePullAttendees = () => {
    if (entries.length === 0) {
      onNotify(
        isEn
          ? 'No attendance entries yet to pull from.'
          : 'មិនទាន់មានឈ្មោះក្នុងបញ្ជីវត្តមានសម្រាប់ទាញយកទេ!',
        'info'
      );
      return;
    }
    const { recipients: next, addedCount } = mergeAttendeesIntoRecipients(recipients, entries);
    if (addedCount === 0) {
      onNotify(
        isEn
          ? 'All existing attendees are already in the mail merge list.'
          : 'ឈ្មោះក្នុងបញ្ជីវត្តមានទាំងអស់មាននៅក្នុងបញ្ជីរួចហើយ!',
        'info'
      );
      return;
    }
    setRecipients(next);
    onNotify(
      isEn
        ? `Added ${addedCount} ${addedCount === 1 ? 'recipient' : 'recipients'} from attendance list!`
        : `បានទាញឈ្មោះចំនួន ${addedCount} នាក់ពីបញ្ជីវត្តមានរួចរាល់!`,
      'success'
    );
  };

  const handleAddBlank = () => {
    const next = [...recipients, createEmptyRecipient({ prefix: isEn ? 'Mr.' : 'លោក' })];
    setRecipients(next);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImporting(true);
    try {
      const imported = await parseRecipientsFromFile(file);
      if (imported.length === 0) {
        onNotify(
          isEn
            ? 'No recipient rows found in the selected file.'
            : 'រកមិនឃើញទិន្នន័យឈ្មោះនៅក្នុងឯកសារនេះទេ!',
          'error'
        );
        return;
      }

      const existingKeys = new Set(
        recipients
          .map((r) => normalizeRecipientNameKey(r.fullName))
          .filter((k) => k.length > 0)
      );
      const merged = [...recipients];
      let addedCount = 0;

      for (const rcp of imported) {
        const key = normalizeRecipientNameKey(rcp.fullName);
        if (key && existingKeys.has(key)) continue;
        if (key) existingKeys.add(key);
        merged.push(rcp);
        addedCount += 1;
      }

      setRecipients(merged);
      onNotify(
        isEn
          ? `Imported ${addedCount} recipients from Excel/CSV!`
          : `បាននាំចូលឈ្មោះចំនួន ${addedCount} នាក់ពី Excel/CSV រួចរាល់!`,
        'success'
      );
    } catch {
      onNotify(
        isEn
          ? 'Could not read Excel/CSV file. Please use the sample .xlsx template.'
          : 'មិនអាចអានឯកសារ Excel/CSV បានទេ សូមប្រើឯកសារគំរូ .xlsx!',
        'error'
      );
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      await downloadInvitationRecipientsExcelTemplate();
      onNotify(
        isEn ? 'Downloaded Excel mail merge template!' : 'បានទាញយកគំរូ Excel រួចរាល់!',
        'success'
      );
    } catch {
      onNotify(
        isEn ? 'Failed to generate Excel template.' : 'មិនអាចបង្កើតគំរូ Excel បានទេ!',
        'error'
      );
    }
  };

  const handleUpdateRecipient = (id: string, patch: Partial<InvitationRecipient>) => {
    setRecipients(recipients.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleRemoveRecipient = (id: string) => {
    setRecipients(recipients.filter((r) => r.id !== id));
  };

  const handleToggleAll = () => {
    const selectAll = selectedCount < recipients.length;
    setRecipients(recipients.map((r) => ({ ...r, selected: selectAll })));
  };

  return (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 sm:p-3.5 space-y-3">
      {/* Header + Output Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex items-start sm:items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <Mail className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h4 className="text-[13px] sm:text-xs font-bold text-slate-900 leading-snug">
              {isEn ? 'Mail Merge & Envelopes' : 'បញ្ជីឈ្មោះ Mail Merge និង ស្រោមសំបុត្រ'}
            </h4>
            <p className="text-[11px] text-slate-600 leading-snug">
              {isEn
                ? 'Generate multiple invitation letters & matching envelopes'
                : 'បង្កើតលិខិតអញ្ជើញច្រើនច្បាប់ និងស្រោមសំបុត្រស្វ័យប្រវត្តិ'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto rounded-lg border border-slate-300 bg-white p-0.5 text-[11px] font-semibold">
          {(
            [
              { id: 'letters', label: isEn ? 'Letters' : 'លិខិត' },
              { id: 'envelopes', label: isEn ? 'Envelopes' : 'ស្រោមសំបុត្រ' },
              { id: 'both', label: isEn ? 'Both' : 'ទាំងពីរ' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              data-testid={`invite-output-mode-${opt.id}`}
              onClick={() => onPatch({ outputMode: opt.id })}
              className={`px-2 sm:px-2.5 py-1.5 sm:py-1 rounded-md transition-colors whitespace-nowrap text-center ${
                outputMode === opt.id
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Envelope Settings */}
      {showEnvelopeOpts && (
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 p-2.5 rounded-lg bg-white border border-indigo-100">
          <div className="sm:col-span-5">
            <span className="block text-[11px] font-semibold text-slate-700 mb-1">
              {isEn ? 'Envelope Size' : 'ទំហំស្រោមសំបុត្រ'}
            </span>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'a4_fold', label: isEn ? 'A4 (2/pg)' : 'A4 (២/ទំព័រ)' },
                  { id: 'dl', label: 'DL' },
                  { id: 'c5', label: 'C5' },
                ] as const
              ).map((sz) => (
                <button
                  key={sz.id}
                  type="button"
                  data-testid={`envelope-size-${sz.id}`}
                  onClick={() => onPatch({ envelopeSize: sz.id })}
                  className={`px-2 py-2 sm:py-1.5 rounded-md text-[11px] font-semibold border transition-colors whitespace-nowrap text-center ${
                    envelopeSize === sz.id
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {sz.label}
                </button>
              ))}
            </div>
          </div>
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              {isEn ? 'Salutation' : 'ពាក្យគោរពជូន'}
            </label>
            <SmoothInput
              type="text"
              value={data.envelopeSalutation ?? 'គោរពជូន'}
              onValueChange={(v) => onPatch({ envelopeSalutation: v })}
              placeholder="គោរពជូន"
              className="w-full px-2.5 py-2 sm:py-1.5 bg-white border border-slate-300 rounded-md text-[13px] sm:text-xs font-battambang"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              {isEn ? 'Sender (optional)' : 'អង្គភាពអ្នកផ្ញើ (ស្រេចចិត្ត)'}
            </label>
            <SmoothInput
              type="text"
              value={data.envelopeSenderText ?? ''}
              onValueChange={(v) => onPatch({ envelopeSenderText: v })}
              placeholder={isEn ? 'Defaults to header' : 'ទុកទទេដើម្បីយកអង្គភាពខាងលើ'}
              className="w-full px-2.5 py-2 sm:py-1.5 bg-white border border-slate-300 rounded-md text-[13px] sm:text-xs font-battambang"
            />
          </div>
        </div>
      )}

      {/* Action Buttons: Clean 2x2 grid on mobile, inline flex on desktop */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="mail-merge-pull-attendees-btn"
          onClick={handlePullAttendees}
          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
        >
          <Users className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {isEn
              ? `Attendees (${entries.length})`
              : `ទាញវត្តមាន (${entries.length})`}
          </span>
        </button>

        <button
          type="button"
          data-testid="mail-merge-add-btn"
          onClick={handleAddBlank}
          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
        >
          <UserPlus className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{isEn ? 'Add Name' : 'បន្ថែមឈ្មោះ'}</span>
        </button>

        <button
          type="button"
          data-testid="mail-merge-import-excel-btn"
          disabled={importing}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
        >
          {importing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : (
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
          )}
          <span className="truncate">{isEn ? 'Import Excel' : 'នាំចូល Excel'}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleDownloadTemplate()}
          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-medium transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{isEn ? 'Sample Excel' : 'គំរូ Excel'}</span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.csv,.txt"
          className="hidden"
          onChange={(ev) => void handleImportFile(ev)}
        />
      </div>

      {/* Recipient Rows */}
      {recipients.length === 0 ? (
        <div className="rounded-lg border border-dashed border-indigo-300 bg-white/75 p-3.5 sm:p-4 text-center space-y-1">
          <p className="text-xs font-medium text-slate-700 leading-relaxed">
            {isEn
              ? 'No mail merge recipients yet — pull attendees, add names, or import Excel.'
              : 'មិនទាន់មានបញ្ជីឈ្មោះ Mail Merge ទេ — អាចទាញពីវត្តមាន បន្ថែមថ្មី ឬនាំចូល Excel។'}
          </p>
          <p className="text-[11px] text-slate-500">
            {isEn
              ? 'If left empty, the single invitee name below will be used.'
              : 'ប្រសិនបើទុកទទេ ប្រព័ន្ធនឹងប្រើឈ្មោះអ្នកត្រូវអញ្ជើញតែម្នាក់ខាងក្រោម។'}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
            <button
              type="button"
              onClick={handleToggleAll}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:text-indigo-900 py-1"
            >
              {selectedCount === recipients.length ? (
                <CheckSquare className="w-4 h-4" />
              ) : (
                <Square className="w-4 h-4" />
              )}
              <span>
                {isEn
                  ? `Selected ${selectedCount}/${recipients.length}`
                  : `ជ្រើសរើស ${selectedCount}/${recipients.length} នាក់`}
              </span>
            </button>

            <div className="flex items-center gap-2">
              {confirmClear ? (
                <>
                  <button
                    type="button"
                    onClick={() => setRecipients([])}
                    className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold rounded-md"
                  >
                    {isEn ? 'Confirm Clear' : 'បញ្ជាក់លុប'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 text-[11px] font-medium rounded-md"
                  >
                    {isEn ? 'Cancel' : 'បោះបង់'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="text-[11px] font-medium text-rose-600 hover:text-rose-800 py-1"
                >
                  {isEn ? 'Clear List' : 'សម្អាតបញ្ជី'}
                </button>
              )}
            </div>
          </div>

          <div className="max-h-96 sm:max-h-80 overflow-y-auto space-y-2 pr-0.5">
            {recipients.map((rcp, idx) => (
              <div
                key={rcp.id}
                className={`p-2.5 sm:p-2 rounded-lg border transition-colors ${
                  rcp.selected
                    ? 'bg-white border-indigo-200'
                    : 'bg-slate-50 border-slate-200 opacity-75'
                }`}
              >
                {/* Row 1: mobile puts checkbox + # + prefix + delete on one neat top bar; desktop uses 12-col inline */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-1.5 items-center">
                  <div className="sm:col-span-3 flex items-center gap-2 sm:gap-1.5">
                    <input
                      type="checkbox"
                      checked={rcp.selected}
                      onChange={(ev) =>
                        handleUpdateRecipient(rcp.id, { selected: ev.target.checked })
                      }
                      aria-label={`${isEn ? 'Include recipient' : 'ជ្រើសអ្នកទទួល'} ${idx + 1}`}
                      className="w-4 h-4 rounded accent-indigo-600 shrink-0"
                    />
                    <span className="text-xs sm:text-[11px] text-slate-500 font-mono w-5 shrink-0">
                      {idx + 1}.
                    </span>
                    <select
                      value={rcp.prefix}
                      onChange={(ev) =>
                        handleUpdateRecipient(rcp.id, { prefix: ev.target.value })
                      }
                      aria-label={isEn ? 'Honorific prefix' : 'ងារ'}
                      className="flex-1 min-w-0 px-2 sm:px-1.5 py-1.5 bg-white border border-slate-300 rounded-md text-[13px] sm:text-xs font-battambang"
                    >
                      {!KHMER_HONORIFIC_PRESETS.includes(
                        rcp.prefix as (typeof KHMER_HONORIFIC_PRESETS)[number]
                      ) && <option value={rcp.prefix}>{rcp.prefix}</option>}
                      {KHMER_HONORIFIC_PRESETS.map((p) => (
                        <option key={p || 'none'} value={p}>
                          {p || (isEn ? '(None)' : '(គ្មាន)')}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleRemoveRecipient(rcp.id)}
                      aria-label={isEn ? 'Remove recipient' : 'លុបឈ្មោះ'}
                      className="sm:hidden p-1.5 text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-md shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <SmoothInput
                    type="text"
                    value={rcp.fullName}
                    onValueChange={(v) => handleUpdateRecipient(rcp.id, { fullName: v })}
                    placeholder={isEn ? 'Full Name' : 'ឈ្មោះពេញ...'}
                    className="sm:col-span-4 px-2.5 sm:px-2 py-2 sm:py-1.5 bg-white border border-slate-300 rounded-md text-[13px] sm:text-xs font-battambang"
                  />

                  <SmoothInput
                    type="text"
                    value={rcp.role}
                    onValueChange={(v) => handleUpdateRecipient(rcp.id, { role: v })}
                    placeholder={isEn ? 'Role / Rank' : 'តួនាទី / ឋានៈ...'}
                    className="sm:col-span-4 px-2.5 sm:px-2 py-2 sm:py-1.5 bg-white border border-slate-300 rounded-md text-[13px] sm:text-xs font-battambang"
                  />

                  <button
                    type="button"
                    onClick={() => handleRemoveRecipient(rcp.id)}
                    aria-label={isEn ? 'Remove recipient' : 'លុបឈ្មោះ'}
                    className="hidden sm:inline-flex sm:col-span-1 p-1.5 text-rose-600 hover:bg-rose-50 rounded-md justify-self-end"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Secondary envelope details row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-1.5 mt-2 sm:mt-1.5 sm:pl-12">
                  <SmoothInput
                    type="text"
                    value={rcp.organization}
                    onValueChange={(v) => handleUpdateRecipient(rcp.id, { organization: v })}
                    placeholder={isEn ? 'Organization (optional)' : 'អង្គភាព / ស្ថាប័ន (ស្រេចចិត្ត)...'}
                    className="px-2.5 sm:px-2 py-1.5 sm:py-1 bg-slate-50/70 focus:bg-white border border-slate-200 rounded-md text-xs sm:text-[11px] font-battambang"
                  />
                  <SmoothInput
                    type="text"
                    value={rcp.addressOrPhone}
                    onValueChange={(v) => handleUpdateRecipient(rcp.id, { addressOrPhone: v })}
                    placeholder={isEn ? 'Address / Phone (optional)' : 'អាសយដ្ឋាន ឬ ទូរស័ព្ទ (ស្រេចចិត្ត)...'}
                    className="px-2.5 sm:px-2 py-1.5 sm:py-1 bg-slate-50/70 focus:bg-white border border-slate-200 rounded-md text-xs sm:text-[11px] font-battambang"
                  />
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={handleAddBlank}
            className="w-full py-2.5 sm:py-1.5 border border-dashed border-indigo-300 hover:border-indigo-500 hover:bg-white rounded-lg text-xs font-semibold text-indigo-700 inline-flex items-center justify-center gap-1 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isEn ? 'Add another recipient' : 'បន្ថែមឈ្មោះមួយទៀត'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
