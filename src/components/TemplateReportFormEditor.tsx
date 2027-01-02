import React, { useEffect } from 'react';
import { ListChecks, Plus, RefreshCw, Trash2, Users } from 'lucide-react';
import type { AppLanguage, AttendanceEntry, RoleSortConfig } from '../types/attendance';
import type {
  CustomTableRow,
  IndividualReportRows,
  ReportTemplateSchema,
  SessionReportTemplatesState,
} from '../types/reportTemplates';
import { generateRecordId } from '../utils/attendanceLogic';
import { UI_COPY } from '../utils/i18n';
import {
  formatAttendeesFromEntries,
  formatCompositionSummaryText,
} from '../utils/reportTemplates';
import { InvitationMailMergePanel } from './InvitationMailMergePanel';
import { SmoothInput, SmoothTextarea } from './SmoothField';

interface TemplateReportFormEditorProps {
  language: AppLanguage;
  entries: readonly AttendanceEntry[];
  roleSortConfig?: RoleSortConfig;
  templateState: SessionReportTemplatesState;
  customTemplates: readonly ReportTemplateSchema[];
  onChangeState: (next: SessionReportTemplatesState) => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
}

const INPUT_CLS =
  'w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600';
const LABEL_CLS = 'block text-xs font-semibold text-slate-700 mb-1';

export function TemplateReportFormEditor({
  language,
  entries,
  roleSortConfig,
  templateState,
  customTemplates,
  onChangeState,
  onNotify,
}: TemplateReportFormEditorProps) {
  const t = UI_COPY[language];
  const isEn = language === 'en';
  const id = templateState.activeTemplateId;

  // Automatically keep meeting minutes attendees synced when auto-sync is enabled
  useEffect(() => {
    if (id !== 'meeting_minutes') return;
    const d = templateState.meetingMinutes;
    if (!d.autoSyncAttendees) return;
    const nextText = formatAttendeesFromEntries(entries, language);
    if (nextText !== d.attendees) {
      onChangeState({
        ...templateState,
        meetingMinutes: { ...d, attendees: nextText },
      });
    }
  }, [id, entries, language, templateState, onChangeState]);

  if (id === 'meeting_minutes') {
    const d = templateState.meetingMinutes;
    const patch = (p: Partial<typeof d>) =>
      onChangeState({ ...templateState, meetingMinutes: { ...d, ...p } });

    const handleAutoFill = () => {
      if (entries.length === 0) {
        onNotify(t.autoFillNoEntriesToast, 'info');
        return;
      }
      const listText = formatAttendeesFromEntries(entries, language);
      patch({ attendees: listText });
      onNotify(t.autoFillAttendeesToast(entries.length), 'success');
    };

    const handleFillComposition = () => {
      if (entries.length === 0) {
        onNotify(t.autoFillNoEntriesToast, 'info');
        return;
      }
      const compText = formatCompositionSummaryText(entries, roleSortConfig, language);
      patch({ attendees: compText, autoSyncAttendees: false });
      onNotify(
        isEn
          ? 'Participant composition summary inserted!'
          : 'បានបញ្ចូលសេចក្តីសង្ខេបសមាសភាពចូលរួមរួចរាល់!',
        'success'
      );
    };

    const handleToggleAutoSync = () => {
      const nextAuto = !d.autoSyncAttendees;
      if (nextAuto) {
        const nextText = formatAttendeesFromEntries(entries, language);
        patch({ autoSyncAttendees: true, attendees: nextText });
        onNotify(
          isEn
            ? 'Auto-sync with attendance enabled.'
            : 'បានបើកការទាញវត្តមានស្វ័យប្រវត្តិ។',
          'success'
        );
      } else {
        patch({ autoSyncAttendees: false });
      }
    };

    const addAbsentee = () =>
      patch({
        absentees: [
          ...d.absentees,
          { id: generateRecordId('abs'), name: '', role: '', reason: '' },
        ],
      });

    const updateAbsentee = (absId: string, field: 'name' | 'role' | 'reason', val: string) =>
      patch({
        absentees: d.absentees.map((a) => (a.id === absId ? { ...a, [field]: val } : a)),
      });

    const removeAbsentee = (absId: string) =>
      patch({
        absentees:
          d.absentees.length > 1
            ? d.absentees.filter((a) => a.id !== absId)
            : [{ id: generateRecordId('abs'), name: '', role: '', reason: '' }],
      });

    return (
      <div className="space-y-3.5">
        <div>
          <label className={LABEL_CLS}>ស្តីអំពី (ប្រធានបទកំណត់ហេតុ)</label>
          <SmoothInput
            type="text"
            value={d.topic}
            onValueChange={(v) => patch({ topic: v })}
            placeholder="ឧទាហរណ៍៖ ការប្រជុំពិភាក្សាផែនការការងារ..."
            className={INPUT_CLS}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={LABEL_CLS}>ឆ្នាំ ខែ ថ្ងៃទី វេលាម៉ោង និងទីកន្លែង</label>
            <SmoothInput
              type="text"
              value={d.openingDateTimeLocation}
              onValueChange={(v) => patch({ openingDateTimeLocation: v })}
              placeholder="ឆ្នាំ... ខែ... ថ្ងៃទី... វេលាម៉ោង... នៅ..."
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>ក្រោមអធិបតីភាព</label>
            <SmoothInput
              type="text"
              value={d.presidedBy}
              onValueChange={(v) => patch({ presidedBy: v })}
              placeholder="ឈ្មោះ និងតួនាទីប្រធានអង្គប្រជុំ..."
              className={INPUT_CLS}
            />
          </div>
        </div>

        <div>
          <label className={LABEL_CLS}>មានបើកកិច្ចប្រជុំពិភាក្សាស្តីពី</label>
          <SmoothInput
            type="text"
            value={d.meetingSubject}
            onValueChange={(v) => patch({ meetingSubject: v })}
            placeholder="ប្រធានបទពិភាក្សា..."
            className={INPUT_CLS}
          />
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <label className="text-xs font-semibold text-slate-700">បានអញ្ជើញចូលរួមប្រជុំមាន</label>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="minutes-auto-sync-toggle"
                onClick={handleToggleAutoSync}
                className={`inline-flex items-center gap-1 px-2.5 py-1 border rounded-md text-[11px] font-semibold transition-colors ${
                  d.autoSyncAttendees
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <RefreshCw className={`w-3 h-3 ${d.autoSyncAttendees ? 'text-emerald-600' : ''}`} />
                <span>
                  {isEn
                    ? d.autoSyncAttendees
                      ? 'Auto: ON'
                      : 'Auto: OFF'
                    : d.autoSyncAttendees
                      ? 'ស្វ័យប្រវត្តិ៖ បើក'
                      : 'ស្វ័យប្រវត្តិ៖ បិទ'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleAutoFill}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-md text-[11px] font-semibold transition-colors"
              >
                <Users className="w-3.5 h-3.5" />
                <span>
                  {t.autoFillAttendeesBtn} ({entries.length})
                </span>
              </button>
              <button
                type="button"
                data-testid="minutes-fill-composition-btn"
                onClick={handleFillComposition}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-md text-[11px] font-semibold transition-colors"
              >
                <ListChecks className="w-3.5 h-3.5" />
                <span>{isEn ? 'Composition Summary' : 'សង្ខេបសមាសភាព'}</span>
              </button>
            </div>
          </div>
          <SmoothTextarea
            rows={4}
            value={d.attendees}
            onValueChange={(v) => patch({ attendees: v, autoSyncAttendees: false })}
            placeholder="១- លោក ... ជា ...\n២- អ្នកស្រី ... ជា ..."
            className={INPUT_CLS}
          />
        </div>

        {/* Absentees list */}
        <div className="space-y-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">អវត្តមានមិនបានចូលរួមប្រជុំ៖</span>
            <button
              type="button"
              onClick={addAbsentee}
              className="inline-flex items-center gap-1 px-2 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-md text-[11px] font-semibold"
            >
              <Plus className="w-3 h-3" />
              <span>{t.addRowBtn}</span>
            </button>
          </div>
          {d.absentees.map((a, idx) => (
            <div key={a.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
              <span className="hidden sm:block sm:col-span-1 text-xs text-slate-500 text-center">
                {idx + 1}.
              </span>
              <SmoothInput
                type="text"
                value={a.name}
                onValueChange={(v) => updateAbsentee(a.id, 'name', v)}
                placeholder="ឈ្មោះ..."
                className="sm:col-span-4 px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs font-battambang"
              />
              <SmoothInput
                type="text"
                value={a.role}
                onValueChange={(v) => updateAbsentee(a.id, 'role', v)}
                placeholder="ជា / តួនាទី..."
                className="sm:col-span-3 px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs font-battambang"
              />
              <SmoothInput
                type="text"
                value={a.reason}
                onValueChange={(v) => updateAbsentee(a.id, 'reason', v)}
                placeholder="មូលហេតុ..."
                className="sm:col-span-3 px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs font-battambang"
              />
              <button
                type="button"
                onClick={() => removeAbsentee(a.id)}
                className="sm:col-span-1 p-1.5 text-rose-600 hover:bg-rose-50 rounded justify-self-end"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>

        <div>
          <label className={LABEL_CLS}>របៀបវារៈអង្គប្រជុំ</label>
          <SmoothTextarea
            rows={3}
            value={d.agenda}
            onValueChange={(v) => patch({ agenda: v })}
            placeholder="១- ...\n២- ...\n៣- ..."
            className={INPUT_CLS}
          />
        </div>

        <div>
          <label className={LABEL_CLS}>ដំណើរការពិភាក្សាតាមរបៀបវារៈ</label>
          <SmoothTextarea
            rows={4}
            value={d.discussion}
            onValueChange={(v) => patch({ discussion: v })}
            placeholder="បន្ទាប់ពីបានជួបជុំគ្នាហើយ ប្រធានអង្គប្រជុំបើកសម័យប្រជុំ..."
            className={INPUT_CLS}
          />
        </div>

        <div>
          <label className={LABEL_CLS}>អង្គប្រជុំសម្រេចបាន</label>
          <SmoothTextarea
            rows={2}
            value={d.decisions}
            onValueChange={(v) => patch({ decisions: v })}
            placeholder="សេចក្តីសម្រេចរបស់អង្គប្រជុំ..."
            className={INPUT_CLS}
          />
        </div>

        <div>
          <label className={LABEL_CLS}>ឃ្លាបិទអង្គប្រជុំ</label>
          <SmoothInput
            type="text"
            value={d.closingLine}
            onValueChange={(v) => patch({ closingLine: v })}
            className={INPUT_CLS}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className={LABEL_CLS}>តួនាទី (ឆ្វេង)</label>
            <SmoothInput
              type="text"
              value={d.leftSigTitle}
              onValueChange={(v) => patch({ leftSigTitle: v })}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>តួនាទី (ស្តាំ)</label>
            <SmoothInput
              type="text"
              value={d.rightSigTitle}
              onValueChange={(v) => patch({ rightSigTitle: v })}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>ទីកន្លែង និងថ្ងៃខែឆ្នាំ</label>
            <SmoothInput
              type="text"
              value={d.datePlace}
              onValueChange={(v) => patch({ datePlace: v })}
              placeholder="ថ្ងៃទី ... ខែ ... ឆ្នាំ ..."
              className={INPUT_CLS}
            />
          </div>
        </div>
      </div>
    );
  }

  if (id === 'mission_report') {
    const d = templateState.missionReport;
    const patch = (p: Partial<typeof d>) =>
      onChangeState({ ...templateState, missionReport: { ...d, ...p } });

    return (
      <div className="space-y-3.5">
        <div>
          <label className={LABEL_CLS}>ស្តីពី (ប្រធានបទបេសកកម្ម/ទស្សនកិច្ច)</label>
          <SmoothInput
            type="text"
            value={d.topic}
            onValueChange={(v) => patch({ topic: v })}
            placeholder="ឧទាហរណ៍៖ ការចុះពិនិត្យ និងតាមដាន..."
            className={INPUT_CLS}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={LABEL_CLS}>អនុវត្តតាមលិខិតបេសកកម្មរបស់</label>
            <SmoothInput
              type="text"
              value={d.missionRefOrg}
              onValueChange={(v) => patch({ missionRefOrg: v })}
              placeholder="ក្រសួង / មន្ទីរ / អង្គភាព..."
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>ចុះថ្ងៃទី ខែ ឆ្នាំ</label>
            <SmoothInput
              type="text"
              value={d.missionRefDate}
              onValueChange={(v) => patch({ missionRefDate: v })}
              placeholder="ថ្ងៃទី ... ខែ ... ឆ្នាំ ..."
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>ក្រុមប្រតិភូ ដឹកនាំដោយលោក</label>
            <SmoothInput
              type="text"
              value={d.delegationLeader}
              onValueChange={(v) => patch({ delegationLeader: v })}
              placeholder="ឈ្មោះ និងតួនាទី..."
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>បានបំពេញបេសកកម្មនៅ</label>
            <SmoothInput
              type="text"
              value={d.location}
              onValueChange={(v) => patch({ location: v })}
              placeholder="ទីតាំង / ខេត្ត / សាលា..."
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>អស់រយៈពេល</label>
            <SmoothInput
              type="text"
              value={d.duration}
              onValueChange={(v) => patch({ duration: v })}
              placeholder="ឧ. ០៣ ថ្ងៃ"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>ចាប់ពីថ្ងៃទី ខែ ឆ្នាំ</label>
            <SmoothInput
              type="text"
              value={d.startDate}
              onValueChange={(v) => patch({ startDate: v })}
              placeholder="ថ្ងៃទី ... ខែ ... ឆ្នាំ ..."
              className={INPUT_CLS}
            />
          </div>
        </div>
        <div>
          <label className={LABEL_CLS}>សម្រេចបានលទ្ធផលជាផ្លែផ្កាដូចតទៅ ÷</label>
          <SmoothTextarea
            rows={5}
            value={d.outcomes}
            onValueChange={(v) => patch({ outcomes: v })}
            placeholder="១- ...\n២- ...\n៣- ..."
            className={INPUT_CLS}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={LABEL_CLS}>អាស្រ័យហេតុនេះសូមលោក (អ្នកទទួលរបាយការណ៍)</label>
            <SmoothInput
              type="text"
              value={d.closingRecipient}
              onValueChange={(v) => patch({ closingRecipient: v })}
              placeholder="ឧ. ប្រធានមន្ទីរ / នាយកសាលា"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>ទីកន្លែង និងថ្ងៃខែឆ្នាំ</label>
            <SmoothInput
              type="text"
              value={d.datePlace}
              onValueChange={(v) => patch({ datePlace: v })}
              className={INPUT_CLS}
            />
          </div>
        </div>
      </div>
    );
  }

  if (id === 'invitation_letter') {
    const d = templateState.invitationLetter;
    const patch = (p: Partial<typeof d>) =>
      onChangeState({ ...templateState, invitationLetter: { ...d, ...p } });
    const hasActiveRecipients =
      Array.isArray(d.recipients) && d.recipients.some((r) => r.selected && r.fullName.trim());

    return (
      <div className="space-y-3.5">
        <InvitationMailMergePanel
          language={language}
          entries={entries}
          data={d}
          onPatch={patch}
          onNotify={onNotify}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={LABEL_CLS}>ឈ្មោះអង្គភាព (ខាងឆ្វេង)</label>
            <SmoothTextarea
              rows={2}
              value={d.institutionHeader}
              onValueChange={(v) => patch({ institutionHeader: v })}
              placeholder="ឈ្មោះអង្គភាព / សាលារៀន..."
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>អ្នកអញ្ជើញ (ឧ. នាយកសាលា ...)</label>
            <SmoothInput
              type="text"
              value={d.inviterTitle}
              onValueChange={(v) => patch({ inviterTitle: v })}
              placeholder="នាយកសាលា ..."
              className={INPUT_CLS}
            />
          </div>
          {!hasActiveRecipients && (
            <>
              <div>
                <label className={LABEL_CLS}>សូមអញ្ជើញ លោក/លោកស្រី (ទម្រង់តែម្នាក់)</label>
                <SmoothInput
                  type="text"
                  value={d.inviteeName}
                  onValueChange={(v) => patch({ inviteeName: v })}
                  placeholder="ឈ្មោះអ្នកត្រូវអញ្ជើញ..."
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>ឋានៈ</label>
                <SmoothInput
                  type="text"
                  value={d.inviteeRole}
                  onValueChange={(v) => patch({ inviteeRole: v })}
                  placeholder="តួនាទី / ឋានៈ..."
                  className={INPUT_CLS}
                />
              </div>
            </>
          )}
        </div>
        <div>
          <label className={LABEL_CLS}>ចូលរួមប្រជុំពិភាក្សាការងារ</label>
          <SmoothInput
            type="text"
            value={d.purpose}
            onValueChange={(v) => patch({ purpose: v })}
            placeholder="គោលបំណងនៃកិច្ចប្រជុំ..."
            className={INPUT_CLS}
          />
        </div>
        <div>
          <label className={LABEL_CLS}>របៀបវារៈ (១- ២- ៣- ៤-)</label>
          <SmoothTextarea
            rows={4}
            value={d.agenda}
            onValueChange={(v) => patch({ agenda: v })}
            placeholder="១- ...\n២- ...\n៣- ...\n៤- ..."
            className={INPUT_CLS}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={LABEL_CLS}>កាលបរិច្ឆេទ និងវេលាម៉ោង</label>
            <SmoothInput
              type="text"
              value={d.dateTime}
              onValueChange={(v) => patch({ dateTime: v })}
              placeholder="ថ្ងៃទី ... ខែ ... ឆ្នាំ ... វេលាម៉ោង ..."
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>ទីកន្លែង (បញ្ជាក់អាស័យដ្ឋាន)</label>
            <SmoothInput
              type="text"
              value={d.venueAddress}
              onValueChange={(v) => patch({ venueAddress: v })}
              placeholder="នៅ ... (បញ្ជាក់អាស័យដ្ឋាន)"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>កាលបរិច្ឆេទចុះហត្ថលេខា</label>
            <SmoothInput
              type="text"
              value={d.datePlace}
              onValueChange={(v) => patch({ datePlace: v })}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>ពាក្យក្រោមហត្ថលេខា</label>
            <SmoothInput
              type="text"
              value={d.signatureFooter}
              onValueChange={(v) => patch({ signatureFooter: v })}
              className={INPUT_CLS}
            />
          </div>
        </div>
      </div>
    );
  }

  if (id === 'individual_report') {
    const d = templateState.individualReport;
    const patch = (p: Partial<typeof d>) =>
      onChangeState({ ...templateState, individualReport: { ...d, ...p } });

    const renderGroupEditor = (groupKey: keyof IndividualReportRows, title: string) => {
      const rows = d.rows[groupKey];
      const addRow = () =>
        patch({
          rows: {
            ...d.rows,
            [groupKey]: [
              ...rows,
              { id: generateRecordId('ind'), date: '', activity: '', result: '' },
            ],
          },
        });
      const updateRow = (
        rowId: string,
        field: 'date' | 'activity' | 'result',
        val: string
      ) =>
        patch({
          rows: {
            ...d.rows,
            [groupKey]: rows.map((r) => (r.id === rowId ? { ...r, [field]: val } : r)),
          },
        });
      const removeRow = (rowId: string) =>
        patch({
          rows: {
            ...d.rows,
            [groupKey]:
              rows.length > 1
                ? rows.filter((r) => r.id !== rowId)
                : [{ id: generateRecordId('ind'), date: '', activity: '', result: '' }],
          },
        });

      return (
        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">{title}</span>
            <button
              type="button"
              onClick={addRow}
              className="inline-flex items-center gap-1 px-2 py-1 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-[11px] font-semibold rounded-md"
            >
              <Plus className="w-3 h-3" />
              <span>{t.addRowBtn}</span>
            </button>
          </div>
          {rows.map((row) => (
            <div key={row.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
              <SmoothInput
                type="text"
                value={row.date}
                onValueChange={(v) => updateRow(row.id, 'date', v)}
                placeholder="ថ្ងៃ ខែ ឆ្នាំ"
                className="sm:col-span-3 px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs font-battambang"
              />
              <SmoothInput
                type="text"
                value={row.activity}
                onValueChange={(v) => updateRow(row.id, 'activity', v)}
                placeholder="សកម្មភាពការងារ"
                className="sm:col-span-5 px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs font-battambang"
              />
              <SmoothInput
                type="text"
                value={row.result}
                onValueChange={(v) => updateRow(row.id, 'result', v)}
                placeholder="លទ្ធផល"
                className="sm:col-span-3 px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs font-battambang"
              />
              <button
                type="button"
                onClick={() => removeRow(row.id)}
                className="sm:col-span-1 p-1.5 text-rose-600 hover:bg-rose-50 rounded justify-self-end"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      );
    };

    return (
      <div className="space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={LABEL_CLS}>ប្រចាំខែ</label>
            <SmoothInput
              type="text"
              value={d.periodMonth}
              onValueChange={(v) => patch({ periodMonth: v })}
              placeholder="ឧ. ធ្នូ"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>ឆ្នាំ</label>
            <SmoothInput
              type="text"
              value={d.periodYear}
              onValueChange={(v) => patch({ periodYear: v })}
              placeholder="ឧ. ២០២៦"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>ខ្ញុំបាទ-នាងខ្ញុំឈ្មោះ</label>
            <SmoothInput
              type="text"
              value={d.staffName}
              onValueChange={(v) => patch({ staffName: v })}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>មុខងារ</label>
            <SmoothInput
              type="text"
              value={d.staffRole}
              onValueChange={(v) => patch({ staffRole: v })}
              className={INPUT_CLS}
            />
          </div>
        </div>
        {renderGroupEditor('implemented', '១. សកម្មភាពអនុវត្ត')}
        {renderGroupEditor('nextActions', '២. សកម្មភាពបន្ត')}
        {renderGroupEditor('suggestions', '៣. សំណូមពរ')}
        <div>
          <label className={LABEL_CLS}>ធ្វើនៅ ... ថ្ងៃទី ... ខែ ... ឆ្នាំ ...</label>
          <SmoothInput
            type="text"
            value={d.datePlace}
            onValueChange={(v) => patch({ datePlace: v })}
            className={INPUT_CLS}
          />
        </div>
      </div>
    );
  }

  if (id === 'periodic_summary') {
    const d = templateState.periodicSummary;
    const patch = (p: Partial<typeof d>) =>
      onChangeState({ ...templateState, periodicSummary: { ...d, ...p } });

    return (
      <div className="space-y-3.5">
        <div>
          <label className={LABEL_CLS}>ឈ្មោះ អង្គភាព (ខាងឆ្វេង)</label>
          <SmoothTextarea
            rows={2}
            value={d.institutionHeader}
            onValueChange={(v) => patch({ institutionHeader: v })}
            className={INPUT_CLS}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={LABEL_CLS}>ប្រចាំ (ខែ / ត្រីមាស / ឆ្នាំ)</label>
            <SmoothInput
              type="text"
              value={d.periodLabel}
              onValueChange={(v) => patch({ periodLabel: v })}
              placeholder="ឧ. ខែ ធ្នូ / ត្រីមាសទី ១"
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>ឆ្នាំ</label>
            <SmoothInput
              type="text"
              value={d.yearLabel}
              onValueChange={(v) => patch({ yearLabel: v })}
              placeholder="២០២៦"
              className={INPUT_CLS}
            />
          </div>
        </div>
        <div>
          <label className={LABEL_CLS}>I. ការងារសកម្មភាពសម្រាប់ជំនាញ</label>
          <SmoothTextarea
            rows={3}
            value={d.specializedActivities}
            onValueChange={(v) => patch({ specializedActivities: v })}
            className={INPUT_CLS}
          />
        </div>
        <div>
          <label className={LABEL_CLS}>II. ការងារសកម្មភាពរួម</label>
          <SmoothTextarea
            rows={3}
            value={d.generalActivities}
            onValueChange={(v) => patch({ generalActivities: v })}
            className={INPUT_CLS}
          />
        </div>
        <div>
          <label className={LABEL_CLS}>III. ទិសដៅសកម្មភាព</label>
          <SmoothTextarea
            rows={3}
            value={d.actionPlan}
            onValueChange={(v) => patch({ actionPlan: v })}
            className={INPUT_CLS}
          />
        </div>
        <div>
          <label className={LABEL_CLS}>IV. សំណូមពរ</label>
          <SmoothTextarea
            rows={3}
            value={d.suggestions}
            onValueChange={(v) => patch({ suggestions: v })}
            className={INPUT_CLS}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className={LABEL_CLS}>តួនាទីអ្នកឯកភាព (ឆ្វេង)</label>
            <SmoothInput
              type="text"
              value={d.leftSigTitle}
              onValueChange={(v) => patch({ leftSigTitle: v })}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>តួនាទីអ្នកធ្វើរបាយការណ៍ (ស្តាំ)</label>
            <SmoothInput
              type="text"
              value={d.rightSigTitle}
              onValueChange={(v) => patch({ rightSigTitle: v })}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>ថ្ងៃខែឆ្នាំ</label>
            <SmoothInput
              type="text"
              value={d.datePlace}
              onValueChange={(v) => patch({ datePlace: v })}
              className={INPUT_CLS}
            />
          </div>
        </div>
      </div>
    );
  }

  // Custom user-created template
  const tpl = customTemplates.find((item) => item.id === id);
  if (!tpl) return null;
  const values = templateState.customDataByTemplateId[tpl.id] || {};
  const setFieldValue = (fieldId: string, val: string | CustomTableRow[]) => {
    onChangeState({
      ...templateState,
      customDataByTemplateId: {
        ...templateState.customDataByTemplateId,
        [tpl.id]: {
          ...values,
          [fieldId]: val,
        },
      },
    });
  };

  return (
    <div className="space-y-3.5">
      {tpl.fields.map((field) => {
        const val = values[field.id];
        if (field.type === 'table') {
          const cols = field.tableColumns?.length
            ? field.tableColumns
            : ['ថ្ងៃ ខែ ឆ្នាំ', 'សកម្មភាពការងារ', 'លទ្ធផល'];
          const rows: CustomTableRow[] = Array.isArray(val) ? val : [{}];
          const addRow = () => setFieldValue(field.id, [...rows, {}]);
          const updateCell = (rIdx: number, col: string, cellVal: string) =>
            setFieldValue(
              field.id,
              rows.map((r, i) => (i === rIdx ? { ...r, [col]: cellVal } : r))
            );
          const removeRow = (rIdx: number) =>
            setFieldValue(
              field.id,
              rows.length > 1 ? rows.filter((_, i) => i !== rIdx) : [{}]
            );

          return (
            <div
              key={field.id}
              className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800">{field.label}</span>
                <button
                  type="button"
                  onClick={addRow}
                  className="inline-flex items-center gap-1 px-2 py-1 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-[11px] font-semibold rounded-md"
                >
                  <Plus className="w-3 h-3" />
                  <span>{t.addRowBtn}</span>
                </button>
              </div>
              {rows.map((r, rIdx) => (
                <div key={rIdx} className="flex flex-wrap sm:flex-nowrap gap-2 items-center">
                  {cols.map((col) => (
                    <SmoothInput
                      key={col}
                      type="text"
                      value={r[col] || ''}
                      onValueChange={(v) => updateCell(rIdx, col, v)}
                      placeholder={col}
                      className="flex-1 min-w-[110px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs font-battambang"
                    />
                  ))}
                  <button
                    type="button"
                    onClick={() => removeRow(rIdx)}
                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          );
        }

        const strVal = typeof val === 'string' ? val : '';
        return (
          <div key={field.id}>
            <label className={LABEL_CLS}>{field.label}</label>
            {field.type === 'text' || field.type === 'date' ? (
              <SmoothInput
                type={field.type === 'date' ? 'text' : 'text'}
                value={strVal}
                onValueChange={(v) => setFieldValue(field.id, v)}
                placeholder={field.placeholder || ''}
                className={INPUT_CLS}
              />
            ) : (
              <SmoothTextarea
                rows={field.type === 'list' ? 4 : 3}
                value={strVal}
                onValueChange={(v) => setFieldValue(field.id, v)}
                placeholder={field.placeholder || ''}
                className={INPUT_CLS}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
