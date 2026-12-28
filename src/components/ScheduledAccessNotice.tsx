import React from 'react';
import { CalendarClock, Clock, EyeOff, Lock } from 'lucide-react';
import type { AppLanguage } from '../types/attendance';
import { UI_COPY } from '../utils/i18n';
import { toKhmerDigits } from '../utils/attendanceLogic';
import {
  formatCountdownParts,
  formatScheduleDateTime,
  type AccessScheduleEvaluation,
} from '../utils/accessSchedule';

interface ScheduledAccessNoticeProps {
  kind: 'checkIn' | 'viewList';
  status: AccessScheduleEvaluation;
  language: AppLanguage;
  testId: string;
  children?: React.ReactNode;
}

export const ScheduledAccessNotice: React.FC<ScheduledAccessNoticeProps> = ({
  kind,
  status,
  language,
  testId,
  children,
}) => {
  const t = UI_COPY[language];
  const isWaiting = status.phase === 'before_open';
  const isExpired = status.phase === 'after_close';

  let title: string = kind === 'checkIn' ? t.participantLinkClosedTitle : t.participantListClosedTitle;
  let description: string =
    kind === 'checkIn' ? t.participantLinkClosedDesc : t.participantListClosedDesc;

  if (isWaiting) {
    title = kind === 'checkIn' ? t.participantLinkWaitingTitle : t.participantListWaitingTitle;
    description = kind === 'checkIn' ? t.participantLinkWaitingDesc : t.participantListWaitingDesc;
  } else if (isExpired) {
    title = kind === 'checkIn' ? t.participantLinkExpiredTitle : t.participantListExpiredTitle;
    description = kind === 'checkIn' ? t.participantLinkExpiredDesc : t.participantListExpiredDesc;
  }

  const fmtDigit = (n: number) => {
    const padded = String(n).padStart(2, '0');
    return language === 'km' ? toKhmerDigits(padded) : padded;
  };

  const countdown =
    isWaiting && status.remainingMs > 0 ? formatCountdownParts(status.remainingMs, language) : null;

  const openLabel = status.openAtMs > 0 ? formatScheduleDateTime(status.openAtMs, language) : '';
  const closeLabel = status.closeAtMs > 0 ? formatScheduleDateTime(status.closeAtMs, language) : '';

  const borderTone = isWaiting
    ? 'border-amber-200'
    : kind === 'viewList' && !isExpired
      ? 'border-amber-200'
      : 'border-rose-200';
  const iconTone = isWaiting
    ? 'bg-amber-50 text-amber-700 border-amber-200'
    : kind === 'viewList' && !isExpired
      ? 'bg-amber-50 text-amber-600 border-amber-200'
      : 'bg-rose-50 text-rose-600 border-rose-200';

  return (
    <section
      data-testid={testId}
      className={`bg-white border ${borderTone} rounded-xl p-6 sm:p-8 text-center space-y-4`}
    >
      <div
        className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto border ${iconTone}`}
      >
        {isWaiting ? (
          <Clock className="w-7 h-7" />
        ) : kind === 'viewList' ? (
          <EyeOff className="w-7 h-7" />
        ) : (
          <Lock className="w-7 h-7" />
        )}
      </div>

      <div className="space-y-1.5">
        <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">{description}</p>
      </div>

      {countdown && (
        <div className="max-w-sm mx-auto space-y-2 pt-1">
          <p className="text-xs font-medium text-amber-800">{t.scheduleAutoOpenIn}</p>
          <div className="grid grid-cols-4 gap-2" data-testid={`${testId}-countdown`}>
            <div className="bg-amber-50 border border-amber-200 rounded-lg py-2 px-1">
              <div className="text-xl font-bold text-amber-900 tabular-nums leading-none">
                {fmtDigit(countdown.days)}
              </div>
              <div className="text-[11px] text-amber-700 mt-1">{t.countdownDays}</div>
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-lg py-2 px-1">
              <div className="text-xl font-bold text-amber-900 tabular-nums leading-none">
                {fmtDigit(countdown.hours)}
              </div>
              <div className="text-[11px] text-amber-700 mt-1">{t.countdownHours}</div>
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-lg py-2 px-1">
              <div className="text-xl font-bold text-amber-900 tabular-nums leading-none">
                {fmtDigit(countdown.minutes)}
              </div>
              <div className="text-[11px] text-amber-700 mt-1">{t.countdownMinutes}</div>
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-lg py-2 px-1">
              <div className="text-xl font-bold text-amber-900 tabular-nums leading-none">
                {fmtDigit(countdown.seconds)}
              </div>
              <div className="text-[11px] text-amber-700 mt-1">{t.countdownSeconds}</div>
            </div>
          </div>
        </div>
      )}

      {(openLabel || closeLabel) && (
        <div className="max-w-md mx-auto bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs text-slate-700 space-y-1 text-left">
          {openLabel && (
            <div className="flex items-start gap-2">
              <CalendarClock className="w-3.5 h-3.5 text-slate-500 mt-0.5 shrink-0" />
              <span>
                <span className="font-semibold text-slate-800">{t.scheduleOpenAt}</span>{' '}
                {openLabel}
              </span>
            </div>
          )}
          {closeLabel && (
            <div className="flex items-start gap-2">
              <Clock className="w-3.5 h-3.5 text-slate-500 mt-0.5 shrink-0" />
              <span>
                <span className="font-semibold text-slate-800">{t.scheduleCloseAt}</span>{' '}
                {closeLabel}
              </span>
            </div>
          )}
        </div>
      )}

      {children && (
        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">{children}</div>
      )}
    </section>
  );
};

interface ScheduledCountdownBannerProps {
  status: AccessScheduleEvaluation;
  language: AppLanguage;
}

export const ScheduledCountdownBanner: React.FC<ScheduledCountdownBannerProps> = ({
  status,
  language,
}) => {
  const t = UI_COPY[language];
  if (status.phase !== 'open' || status.closeAtMs <= 0 || status.remainingMs <= 0) {
    return null;
  }

  const countdown = formatCountdownParts(status.remainingMs, language);
  const closeDateText = formatScheduleDateTime(status.closeAtMs, language);
  const isUrgent = status.remainingMs <= 10 * 60 * 1000;

  return (
    <div
      data-testid="scheduled-close-banner"
      className={`rounded-lg border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs ${
        isUrgent
          ? 'bg-rose-50 border-rose-200 text-rose-800'
          : 'bg-indigo-50 border-indigo-200 text-indigo-800'
      }`}
    >
      <div className="flex items-center gap-1.5 min-w-0">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">
          {t.scheduleAutoCloseIn}{' '}
          <strong className="font-semibold tabular-nums">{countdown.formatted}</strong>
        </span>
      </div>
      {closeDateText && (
        <span className="text-[11px] opacity-85 whitespace-nowrap">
          {t.scheduleCloseAt} {closeDateText}
        </span>
      )}
    </div>
  );
};
