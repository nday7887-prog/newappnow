import React, { useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import { Copy, Download, ExternalLink, FileSpreadsheet, Plus, QrCode, X } from 'lucide-react';
import type { AppLanguage } from '../types/attendance';
import { getFileDateSuffix } from '../utils/attendanceLogic';
import { UI_COPY } from '../utils/i18n';

interface QrShareModalProps {
  open: boolean;
  sessionId: string;
  eventTitle: string;
  shareUrl: string;
  language?: AppLanguage;
  onClose: () => void;
  onCreateNewRoom: () => void;
  onPreviewParticipantMode: () => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
}

export function QrShareModal({
  open,
  sessionId,
  eventTitle,
  shareUrl,
  language = 'km',
  onClose,
  onCreateNewRoom,
  onPreviewParticipantMode,
  onNotify,
}: QrShareModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    void QRCode.toCanvas(
      canvasRef.current,
      shareUrl,
      {
        width: 192,
        margin: 2,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      },
      (err) => {
        if (err) {
          console.error('QR generation error:', err);
        }
      }
    );
  }, [open, shareUrl]);

  if (!open) return null;

  const t = UI_COPY[language];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      onNotify(t.toastLinkCopied, 'success');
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
      a.download = `QR_${language === 'en' ? 'Attendance' : 'ចុះវត្តមាន'}_${getFileDateSuffix()}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-5">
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

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col items-center">
          <div className="bg-white p-2 rounded-lg border border-slate-200">
            <canvas ref={canvasRef} data-testid="qr-canvas" />
          </div>
          <p className="text-xs font-semibold text-slate-800 mt-3 text-center">
            {eventTitle}
          </p>
          <button
            type="button"
            onClick={handleDownloadQr}
            className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-medium transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.downloadQrBtn}</span>
          </button>
        </div>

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

          <div className="flex items-center gap-2">
            <input
              id="shareLinkInput"
              type="text"
              readOnly
              value={shareUrl}
              onClick={(e) => e.currentTarget.select()}
              className="flex-1 min-w-0 px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono text-slate-700 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{t.copyLinkBtn}</span>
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
