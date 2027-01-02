import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Link2,
  Link2Off,
  MapPin,
  Plus,
  QrCode,
  Share2,
  X,
} from 'lucide-react';
import type { AppLanguage } from '../types/attendance';
import { formatScheduleDateTime, type AccessScheduleEvaluation } from '../utils/accessSchedule';
import { buildSocialShareMessage } from '../utils/attendanceLogic';
import { UI_COPY } from '../utils/i18n';
import { buildQrPosterFileName, renderQrPosterCanvas } from '../utils/qrPoster';

interface QrShareModalProps {
  open: boolean;
  sessionId: string;
  eventTitle: string;
  eventDate?: string;
  defaultRoomName?: string;
  shareUrl: string;
  isPublicCheckIn: boolean;
  allowParticipantViewList: boolean;
  checkInStatus?: AccessScheduleEvaluation;
  viewListStatus?: AccessScheduleEvaluation;
  language?: AppLanguage;
  onClose: () => void;
  onCreateNewRoom: () => void;
  onPreviewParticipantMode: () => void;
  onTogglePublicCheckIn: (enabled: boolean) => void;
  onToggleParticipantViewList: (enabled: boolean) => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
}

export function QrShareModal({
  open,
  sessionId,
  eventTitle,
  eventDate = '',
  defaultRoomName = '',
  shareUrl,
  isPublicCheckIn,
  allowParticipantViewList,
  checkInStatus,
  viewListStatus,
  language = 'km',
  onClose,
  onCreateNewRoom,
  onPreviewParticipantMode,
  onTogglePublicCheckIn,
  onToggleParticipantViewList,
  onNotify,
}: QrShareModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [posterTopic, setPosterTopic] = useState(eventTitle);
  const [posterRoom, setPosterRoom] = useState(defaultRoomName.trim() || sessionId);

  useEffect(() => {
    if (!open) return;
    setPosterTopic(eventTitle);
    setPosterRoom(defaultRoomName.trim() || sessionId);
  }, [open, eventTitle, defaultRoomName, sessionId]);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    let active = true;
    const canvas = canvasRef.current;

    void (async () => {
      try {
        if (typeof document !== 'undefined' && document.fonts?.ready) {
          await document.fonts.ready;
        }
        if (!active) return;
        await renderQrPosterCanvas(canvas, {
          shareUrl,
          topic: posterTopic,
          roomName: posterRoom,
          sessionId,
          eventDate,
          language,
        });
      } catch (err) {
        console.error('QR poster generation error:', err);
      }
    })();

    return () => {
      active = false;
    };
  }, [open, shareUrl, posterTopic, posterRoom, sessionId, eventDate, language]);

  if (!open) return null;

  const t = UI_COPY[language];

  const shareMessage = buildSocialShareMessage({
    title: posterTopic.trim() || eventTitle,
    location: posterRoom.trim() || defaultRoomName,
    date: eventDate,
    shareUrl,
    language,
  });

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      onNotify(t.toastLinkCopied, 'success');
    } catch {
      onNotify(t.toastLinkCopyFallback, 'info');
    }
  };

  const handleShare = async () => {
    const shareTitle = (posterTopic.trim() || eventTitle || t.brandTitle).trim();
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareMessage,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareMessage);
      onNotify(t.toastShareCopied, 'success');
    } catch {
      onNotify(t.toastLinkCopyFallback, 'info');
    }
  };

  const handleDownloadQr = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = buildQrPosterFileName({
        topic: posterTopic,
        roomName: posterRoom,
        sessionId,
        language,
      });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onNotify(t.toastQrDownloaded, 'success');
    }, 'image/png');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h2 id="qr-modal-title" className="text-base font-semibold text-slate-900">
                {t.qrModalTitle}
              </h2>
              <p className="text-xs text-slate-500">{t.qrModalSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.qrCloseAria}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3.5">
          <div className="flex justify-center">
            <canvas
              ref={canvasRef}
              data-testid="qr-canvas"
              className="w-full max-w-[300px] h-auto rounded-xl shadow-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="qrPosterTopicInput"
                className="block text-[11px] font-medium text-slate-700 mb-1"
              >
                {t.posterTopicLabel}
              </label>
              <input
                id="qrPosterTopicInput"
                data-testid="qr-poster-topic-input"
                type="text"
                value={posterTopic}
                onChange={(e) => setPosterTopic(e.target.value)}
                placeholder={t.posterTopicPlaceholder}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label
                htmlFor="qrPosterRoomInput"
                className="block text-[11px] font-medium text-slate-700 mb-1"
              >
                {t.posterRoomLabel}
              </label>
              <input
                id="qrPosterRoomInput"
                data-testid="qr-poster-room-input"
                type="text"
                value={posterRoom}
                onChange={(e) => setPosterRoom(e.target.value)}
                placeholder={t.posterRoomPlaceholder}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="flex justify-center">
            <button
              type="button"
              data-testid="qr-download-btn"
              onClick={handleDownloadQr}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shadow-xs"
            >
              <Download className="w-4 h-4" />
              <span>{t.downloadQrBtn}</span>
            </button>
          </div>
        </div>

        {/* Admin Access Controls */}
        {(() => {
          const checkInExpired = checkInStatus?.phase === 'after_close';
          const checkInWaiting = checkInStatus?.phase === 'before_open';
          const checkInEffectiveOpen = checkInStatus ? checkInStatus.isOpen : isPublicCheckIn;
          const checkInSwitchChecked = checkInExpired ? false : isPublicCheckIn;

          const viewListExpired = viewListStatus?.phase === 'after_close';
          const viewListWaiting = viewListStatus?.phase === 'before_open';
          const viewListEffectiveOpen = viewListStatus
            ? viewListStatus.isOpen
            : allowParticipantViewList;
          const viewListSwitchChecked = viewListExpired ? false : allowParticipantViewList;

          const checkInSub = checkInExpired
            ? `${t.scheduleClosedAfter}${checkInStatus?.closeAtMs ? ` · ${formatScheduleDateTime(checkInStatus.closeAtMs, language)}` : ''}`
            : checkInWaiting
              ? `${t.scheduleWaitingOpen}${checkInStatus?.openAtMs ? ` · ${formatScheduleDateTime(checkInStatus.openAtMs, language)}` : ''}`
              : checkInEffectiveOpen
                ? t.linkAccessOpen
                : t.linkAccessClosed;

          const viewListSub = viewListExpired
            ? `${t.scheduleClosedAfter}${viewListStatus?.closeAtMs ? ` · ${formatScheduleDateTime(viewListStatus.closeAtMs, language)}` : ''}`
            : viewListWaiting
              ? `${t.scheduleWaitingOpen}${viewListStatus?.openAtMs ? ` · ${formatScheduleDateTime(viewListStatus.openAtMs, language)}` : ''}`
              : viewListEffectiveOpen
                ? t.viewListAccessOpen
                : t.viewListAccessClosed;

          return (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5">
              <p className="text-xs font-semibold text-slate-800">{t.accessControlTitle}</p>

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  {checkInEffectiveOpen ? (
                    <Link2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Link2Off className="w-4 h-4 text-rose-600 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-800">{t.linkAccessLabel}</p>
                    <p
                      className={`text-[11px] leading-snug ${
                        checkInExpired || !checkInEffectiveOpen
                          ? checkInWaiting
                            ? 'text-amber-700'
                            : 'text-rose-600'
                          : 'text-emerald-700'
                      }`}
                    >
                      {checkInSub}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={checkInSwitchChecked}
                  aria-label={t.linkAccessLabel}
                  data-testid="qr-toggle-link-access"
                  onClick={() => onTogglePublicCheckIn(checkInExpired ? true : !isPublicCheckIn)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                    checkInSwitchChecked
                      ? checkInWaiting
                        ? 'bg-amber-500'
                        : 'bg-emerald-600'
                      : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                      checkInSwitchChecked ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200">
                <div className="flex items-center gap-2 min-w-0">
                  {viewListEffectiveOpen ? (
                    <Eye className="w-4 h-4 text-indigo-600 shrink-0" />
                  ) : (
                    <EyeOff className="w-4 h-4 text-amber-600 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-800">{t.viewListAccessLabel}</p>
                    <p
                      className={`text-[11px] leading-snug ${
                        viewListExpired || !viewListEffectiveOpen
                          ? viewListWaiting
                            ? 'text-amber-700'
                            : 'text-rose-600'
                          : 'text-slate-600'
                      }`}
                    >
                      {viewListSub}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={viewListSwitchChecked}
                  aria-label={t.viewListAccessLabel}
                  data-testid="qr-toggle-view-list"
                  onClick={() =>
                    onToggleParticipantViewList(viewListExpired ? true : !allowParticipantViewList)
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                    viewListSwitchChecked
                      ? viewListWaiting
                        ? 'bg-amber-500'
                        : 'bg-indigo-600'
                      : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                      viewListSwitchChecked ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {checkInExpired && (
                <p className="text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5 leading-snug">
                  {language === 'en'
                    ? 'This check-in link has passed its closing time and is closed to guests. Toggle the switch ON above to re-open.'
                    : 'ដំណភ្ជាប់ចុះវត្តមាននេះបានផុតម៉ោងបិទហើយ ដូច្នេះភ្ញៀវមិនអាចបើកទម្រង់ចុះវត្តមានបានទេ។ ចុចបើកកុងតាក់ខាងលើប្រសិនបើអ្នកចង់បើកឡើងវិញ។'}
                </p>
              )}
            </div>
          );
        })()}

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="shareLinkInput" className="text-xs font-medium text-slate-700">
              {t.participantLinkLabel}
            </label>
            <button
              type="button"
              onClick={onCreateNewRoom}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.createNewRoomCodeBtn}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              id="shareLinkInput"
              type="text"
              readOnly
              value={shareUrl}
              onClick={(e) => e.currentTarget.select()}
              className="flex-1 min-w-[160px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono text-slate-700 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-900 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{t.copyLinkBtn}</span>
            </button>
            <button
              type="button"
              data-testid="qr-share-btn"
              onClick={() => void handleShare()}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{t.shareLinkBtn}</span>
            </button>
            <a
              href={shareUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t.openNewTabAria}
              className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors shrink-0"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>

          <div
            data-testid="social-share-preview"
            className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-start gap-3"
          >
            <img
              src="./pwa-192x192.png"
              alt={t.brandTitle}
              className="w-12 h-12 rounded-xl border border-slate-200 bg-white object-contain shrink-0"
            />
            <div className="min-w-0 flex-1 space-y-0.5 font-battambang">
              <p className="text-[11px] font-medium text-indigo-700">{t.sharePreviewTitle}</p>
              <p className="text-xs font-bold text-slate-900 line-clamp-2">
                {posterTopic.trim() || eventTitle || t.brandTitle}
              </p>
              {(posterRoom.trim() || defaultRoomName.trim()) && (
                <p className="text-[11px] text-slate-600 flex items-center gap-1 truncate">
                  <MapPin className="w-3 h-3 shrink-0 text-slate-400" />
                  <span className="truncate">{posterRoom.trim() || defaultRoomName.trim()}</span>
                </p>
              )}
              {eventDate.trim() && (
                <p className="text-[11px] text-slate-600 flex items-center gap-1 truncate">
                  <Calendar className="w-3 h-3 shrink-0 text-slate-400" />
                  <span className="truncate">{eventDate.trim()}</span>
                </p>
              )}
            </div>
          </div>

          <p className="text-xs text-slate-500 font-mono">
            {t.roomCodeLabel} {sessionId}
          </p>
        </div>

        <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onPreviewParticipantMode}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{t.openParticipantPreviewBtn}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
          >
            {t.closeBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
