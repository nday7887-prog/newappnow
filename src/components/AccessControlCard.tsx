import React, { useEffect, useState } from 'react';
import {
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Link2,
  Link2Off,
  Save,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import type { AppLanguage } from '../types/attendance';
import { UI_COPY } from '../utils/i18n';
import {
  dateTimeLocalInputToMs,
  formatCountdownParts,
  formatScheduleDateTime,
  msToDateTimeLocalInput,
  validateScheduleWindow,
  type AccessScheduleEvaluation,
} from '../utils/accessSchedule';

export type ScheduleTarget = 'checkIn' | 'viewList';

interface AccessControlCardProps {
  language: AppLanguage;
  checkInEnabled: boolean;
  viewListEnabled: boolean;
  checkInStatus: AccessScheduleEvaluation;
  viewListStatus: AccessScheduleEvaluation;
  onToggleCheckIn: (enabled: boolean) => void;
  onToggleViewList: (enabled: boolean) => void;
  onSaveSchedule: (target: ScheduleTarget, openAtMs: number, closeAtMs: number) => void;
}

interface ScheduleRowProps {
  target: ScheduleTarget;
  label: string;
  openText: string;
  closedText: string;
  enabled: boolean;
  status: AccessScheduleEvaluation;
  language: AppLanguage;
  switchTestId: string;
  openIcon: React.ReactNode;
  closedIcon: React.ReactNode;
  onToggle: (nextEnabled: boolean) => void;
  onSaveSchedule: (target: ScheduleTarget, openAtMs: number, closeAtMs: number) => void;
}

function ScheduleRow({
  target,
  label,
  openText,
  closedText,
  enabled,
  status,
  language,
  switchTestId,
  openIcon,
  closedIcon,
  onToggle,
  onSaveSchedule,
}: ScheduleRowProps) {
  const t = UI_COPY[language];
  const [expanded, setExpanded] = useState(false);
  const [openDraft, setOpenDraft] = useState(() => msToDateTimeLocalInput(status.openAtMs));
  const [closeDraft, setCloseDraft] = useState(() => msToDateTimeLocalInput(status.closeAtMs));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!expanded) {
      setOpenDraft(msToDateTimeLocalInput(status.openAtMs));
      setCloseDraft(msToDateTimeLocalInput(status.closeAtMs));
      setErrorMsg(null);
    }
  }, [expanded, status.openAtMs, status.closeAtMs]);

  const handleOpenToggleDrawer = () => {
    setExpanded((prev) => {
      const next = !prev;
      if (next) {
        setOpenDraft(msToDateTimeLocalInput(status.openAtMs));
        setCloseDraft(msToDateTimeLocalInput(status.closeAtMs));
        setErrorMsg(null);
      }
      return next;
    });
  };

  const handleSave = () => {
    const openMs = dateTimeLocalInputToMs(openDraft);
    const closeMs = dateTimeLocalInputToMs(closeDraft);
    const validation = validateScheduleWindow(openMs, closeMs);
    if (!validation.valid) {
      setErrorMsg(t.scheduleInvalidRangeError);
      return;
    }
    setErrorMsg(null);
    onSaveSchedule(target, openMs, closeMs);
    setExpanded(false);
  };

  const handleClear = () => {
    setOpenDraft('');
    setCloseDraft('');
    setErrorMsg(null);
    onSaveSchedule(target, 0, 0);
    setExpanded(false);
  };

  const countdown =
    status.remainingMs > 0 ? formatCountdownParts(status.remainingMs, language) : null;

  let statusLine = enabled ? openText : closedText;
  let statusColor = enabled ? 'text-emerald-700' : 'text-rose-600';

  if (status.phase === 'manual_closed' && status.hasSchedule) {
    statusLine = t.scheduleEmergencyClosed;
    statusColor = 'text-rose-600';
  } else if (status.phase === 'before_open') {
    const formattedOpen = formatScheduleDateTime(status.openAtMs, language);
    statusLine = `${t.scheduleWaitingOpen}${formattedOpen ? ` · ${formattedOpen}` : ''}`;
    statusColor = 'text-amber-700';
  } else if (status.phase === 'after_close') {
    const formattedClose = formatScheduleDateTime(status.closeAtMs, language);
    statusLine = `${t.scheduleClosedAfter}${formattedClose ? ` · ${formattedClose}` : ''}`;
    statusColor = 'text-rose-600';
  } else if (status.phase === 'open' && status.closeAtMs > 0) {
    statusLine = `${t.scheduleOpenUntilPrefix} ${formatScheduleDateTime(status.closeAtMs, language)}`;
    statusColor = 'text-emerald-700';
  }

  return (
    <div className="rounded-lg bg-slate-50 border border-slate-200/90 overflow-hidden">
      <div className="flex items-center justify-between gap-2.5 px-2.5 py-2">
        <div className="flex items-start gap-2 min-w-0 flex-1">
          <span className="mt-0.5 shrink-0">{status.isOpen ? openIcon : closedIcon}</span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-slate-800 leading-snug">{label}</p>
            <p className={`text-[11px] leading-snug ${statusColor}`}>{statusLine}</p>
            {status.phase === 'before_open' && countdown && (
              <p className="text-[11px] font-medium text-amber-800 tabular-nums mt-0.5">
                {t.scheduleAutoOpenIn} {countdown.formatted}
              </p>
            )}
            {status.phase === 'open' && status.closeAtMs > 0 && countdown && (
              <p className="text-[11px] font-medium text-emerald-800 tabular-nums mt-0.5">
                {t.scheduleAutoCloseIn} {countdown.formatted}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={status.phase === 'after_close' ? false : enabled}
          data-testid={switchTestId}
          onClick={() => onToggle(status.phase === 'after_close' ? true : !enabled)}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:ring-offset-1 ${
            status.phase === 'after_close'
              ? 'bg-slate-300'
              : enabled
                ? status.phase === 'before_open'
                  ? 'bg-amber-500'
                  : 'bg-emerald-600'
                : 'bg-slate-300'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition ${
              status.phase === 'after_close'
                ? 'translate-x-0'
                : enabled
                  ? 'translate-x-5'
                  : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* Compact Schedule Toggle Bar */}
      <div className="px-2.5 pb-2 flex items-center justify-between gap-2">
        <button
          type="button"
          data-testid={`schedule-toggle-${target}`}
          onClick={handleOpenToggleDrawer}
          className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
            expanded || status.hasSchedule
              ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
          }`}
        >
          <CalendarClock className="w-3.5 h-3.5 shrink-0" />
          <span>{t.scheduleBtn}</span>
          {status.hasSchedule && (
            <span className="text-[10px] font-semibold text-indigo-800">
              · {t.scheduleActiveTag}
            </span>
          )}
          {expanded ? (
            <ChevronUp className="w-3 h-3 shrink-0" />
          ) : (
            <ChevronDown className="w-3 h-3 shrink-0" />
          )}
        </button>

        {status.hasSchedule && !expanded && (
          <button
            type="button"
            data-testid={`schedule-quick-clear-${target}`}
            onClick={handleClear}
            className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] text-rose-600 hover:bg-rose-50 transition-colors"
            title={t.scheduleClearBtn}
          >
            <Trash2 className="w-3 h-3" />
            <span>{t.scheduleClearBtn}</span>
          </button>
        )}
      </div>

      {/* Collapsible Schedule Editor Drawer */}
      {expanded && (
        <div
          data-testid={`schedule-drawer-${target}`}
          className="px-2.5 pb-2.5 pt-2 border-t border-slate-200 bg-white space-y-2.5"
        >
          {status.phase === 'manual_closed' && status.hasSchedule && (
            <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-2 py-1.5 leading-snug">
              {t.scheduleEmergencyHint}
            </p>
          )}

          <div className="space-y-2">
            <div>
              <label
                htmlFor={`schedule-open-${target}`}
                className="block text-[11px] font-medium text-slate-700 mb-1"
              >
                {t.scheduleOpenLabel}
              </label>
              <input
                id={`schedule-open-${target}`}
                data-testid={`schedule-open-input-${target}`}
                type="datetime-local"
                value={openDraft}
                onChange={(e) => {
                  setOpenDraft(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white"
              />
            </div>

            <div>
              <label
                htmlFor={`schedule-close-${target}`}
                className="block text-[11px] font-medium text-slate-700 mb-1"
              >
                {t.scheduleCloseLabel}
              </label>
              <input
                id={`schedule-close-${target}`}
                data-testid={`schedule-close-input-${target}`}
                type="datetime-local"
                value={closeDraft}
                onChange={(e) => {
                  setCloseDraft(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-2 py-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <p className="text-[11px] text-slate-500 leading-snug">{t.scheduleOptionalHint}</p>

          <div className="flex items-center justify-end gap-2 pt-0.5">
            {(status.hasSchedule || openDraft || closeDraft) && (
              <button
                type="button"
                data-testid={`schedule-clear-${target}`}
                onClick={handleClear}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.scheduleClearBtn}</span>
              </button>
            )}
            <button
              type="button"
              data-testid={`schedule-save-${target}`}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{t.scheduleSaveBtn}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export const AccessControlCard: React.FC<AccessControlCardProps> = ({
  language,
  checkInEnabled,
  viewListEnabled,
  checkInStatus,
  viewListStatus,
  onToggleCheckIn,
  onToggleViewList,
  onSaveSchedule,
}) => {
  const t = UI_COPY[language];

  return (
    <section
      aria-label={t.accessControlTitle}
      className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between gap-2.5"
    >
      <h2 className="text-xs font-semibold text-slate-700">{t.accessControlTitle}</h2>
      <div className="space-y-2">
        <ScheduleRow
          target="checkIn"
          label={t.linkAccessLabel}
          openText={t.linkAccessOpen}
          closedText={t.linkAccessClosed}
          enabled={checkInEnabled}
          status={checkInStatus}
          language={language}
          switchTestId="admin-toggle-link-access"
          openIcon={<Link2 className="w-4 h-4 text-emerald-600" />}
          closedIcon={<Link2Off className="w-4 h-4 text-rose-600" />}
          onToggle={onToggleCheckIn}
          onSaveSchedule={onSaveSchedule}
        />

        <ScheduleRow
          target="viewList"
          label={t.viewListAccessLabel}
          openText={t.viewListAccessOpen}
          closedText={t.viewListAccessClosed}
          enabled={viewListEnabled}
          status={viewListStatus}
          language={language}
          switchTestId="admin-toggle-view-list"
          openIcon={<Eye className="w-4 h-4 text-emerald-600" />}
          closedIcon={<EyeOff className="w-4 h-4 text-rose-600" />}
          onToggle={onToggleViewList}
          onSaveSchedule={onSaveSchedule}
        />
      </div>
    </section>
  );
};
