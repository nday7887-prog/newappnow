import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ImagePlus,
  Loader2,
  SwitchCamera,
  Trash2,
  X,
} from 'lucide-react';
import type { AppLanguage, AppendixPhoto } from '../types/attendance';
import { BLUEPRINT_LIMITS, generateRecordId } from '../utils/attendanceLogic';
import { UI_COPY } from '../utils/i18n';
import {
  compressCanvasSourceToDataUrl,
  compressImageFileToDataUrl,
} from '../utils/photoCompress';

interface CapturedShot {
  id: string;
  dataUrl: string;
  caption: string;
}

interface CameraCaptureModalProps {
  open: boolean;
  language: AppLanguage;
  existingPhotoCount: number;
  sessionId: string;
  ownerId: string;
  onSavePhotos: (photos: AppendixPhoto[]) => Promise<void>;
  onClose: () => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
}

export function CameraCaptureModal({
  open,
  language,
  existingPhotoCount,
  sessionId,
  ownerId,
  onSavePhotos,
  onClose,
  onNotify,
}: CameraCaptureModalProps) {
  const t = UI_COPY[language];
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeInputRef = useRef<HTMLInputElement>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [status, setStatus] = useState<'starting' | 'ready' | 'error'>('starting');
  const [errorMessage, setErrorMessage] = useState('');
  const [shots, setShots] = useState<CapturedShot[]>([]);
  const [flashActive, setFlashActive] = useState(false);
  const [saving, setSaving] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore track cleanup errors
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  // Reset shots and start/stop camera when modal opens or facing mode switches
  useEffect(() => {
    if (!open) {
      stopStream();
      setShots([]);
      setFlashActive(false);
      setSaving(false);
      setErrorMessage('');
      return;
    }

    let cancelled = false;
    setStatus('starting');
    setErrorMessage('');

    const startCamera = async () => {
      stopStream();

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (!cancelled) {
          setStatus('error');
          setErrorMessage(t.cameraPermissionError);
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {
            // Autoplay promise may reject silently until metadata loads
          });
        }
        if (!cancelled) {
          setStatus('ready');
        }
      } catch {
        if (!cancelled) {
          setStatus('error');
          setErrorMessage(t.cameraPermissionError);
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [open, facingMode, stopStream, t.cameraPermissionError]);

  // Close cleanly on Escape key
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, saving, onClose]);

  const handleFlipCamera = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  const handleCaptureShot = () => {
    const video = videoRef.current;
    if (!video || status !== 'ready' || video.videoWidth <= 0 || video.videoHeight <= 0) {
      return;
    }

    const dataUrl = compressCanvasSourceToDataUrl(
      video,
      video.videoWidth,
      video.videoHeight
    );

    if (!dataUrl) {
      onNotify(t.photoTooLargeError, 'error');
      return;
    }

    setFlashActive(true);
    window.setTimeout(() => setFlashActive(false), 140);

    setShots((prev) => [
      ...prev,
      {
        id: generateRecordId('shot'),
        dataUrl,
        caption: `${t.photoPrefix} ${existingPhotoCount + prev.length + 1}`,
      },
    ]);
  };

  const handleNativeCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const added: CapturedShot[] = [];
    let failed = 0;

    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      if (!file.type.startsWith('image/')) continue;
      const compressed = await compressImageFileToDataUrl(file);
      if (!compressed) {
        failed += 1;
        continue;
      }
      added.push({
        id: generateRecordId('shot'),
        dataUrl: compressed,
        caption: `${t.photoPrefix} ${existingPhotoCount + shots.length + added.length + 1}`,
      });
    }

    if (added.length > 0) {
      setShots((prev) => [...prev, ...added]);
    }
    if (failed > 0) {
      onNotify(t.photoTooLargeError, 'error');
    }
  };

  const handleUpdateShotCaption = (shotId: string, caption: string) => {
    setShots((prev) =>
      prev.map((shot) => (shot.id === shotId ? { ...shot, caption } : shot))
    );
  };

  const handleRemoveShot = (shotId: string) => {
    setShots((prev) => prev.filter((shot) => shot.id !== shotId));
  };

  const handleSave = async () => {
    if (shots.length === 0 || saving) return;
    setSaving(true);
    try {
      const baseTime = Date.now();
      const photosToSave: AppendixPhoto[] = shots.map((shot, idx) => ({
        id: generateRecordId('photo'),
        sessionId,
        ownerId,
        dataUrl: shot.dataUrl,
        caption: shot.caption.trim().slice(0, BLUEPRINT_LIMITS.CAPTION_MAX),
        createdAtMs: baseTime + idx,
      }));
      await onSavePhotos(photosToSave);
      onNotify(t.cameraSavedToast(photosToSave.length), 'success');
      onClose();
    } catch {
      onNotify(t.photoTooLargeError, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.cameraModalTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-2 sm:p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-2xl max-h-[95dvh] bg-slate-950 text-white border border-slate-800 rounded-2xl overflow-hidden flex flex-col shadow-2xl">
        {/* Top Bar */}
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2 bg-slate-900/90 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Camera className="w-4 h-4 text-indigo-400 shrink-0" />
            <h3 className="text-sm font-semibold truncate">{t.cameraModalTitle}</h3>
            {shots.length > 0 && (
              <span className="ml-1 px-2 py-0.5 text-[11px] font-semibold bg-indigo-600/90 text-white rounded-md tabular-nums whitespace-nowrap">
                {t.cameraCapturedLabel(shots.length)}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {status === 'ready' && (
              <button
                type="button"
                onClick={handleFlipCamera}
                title={t.cameraFlipBtn}
                aria-label={t.cameraFlipBtn}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg text-xs font-medium transition-colors"
              >
                <SwitchCamera className="w-4 h-4" />
                <span className="hidden sm:inline">{t.cameraFlipBtn}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              aria-label={t.closeBtn}
              className="p-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 rounded-lg transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Viewfinder Area */}
        <div className="relative bg-black flex-1 min-h-[240px] max-h-[52dvh] flex items-center justify-center overflow-hidden">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover ${
              facingMode === 'user' ? 'scale-x-[-1]' : ''
            } ${status === 'ready' ? 'opacity-100' : 'opacity-0'}`}
          />

          {/* Shutter flash feedback */}
          {flashActive && (
            <div className="pointer-events-none absolute inset-0 bg-white/80 transition-opacity duration-150" />
          )}

          {status === 'starting' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-300 px-4 text-center">
              <Loader2 className="w-7 h-7 animate-spin text-indigo-400" />
              <span className="text-xs font-medium">{t.cameraStarting}</span>
            </div>
          )}

          {status === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center bg-slate-900/95">
              <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center">
                <Camera className="w-6 h-6 text-slate-300" />
              </div>
              <p className="text-sm text-slate-200 leading-relaxed max-w-sm">
                {errorMessage || t.cameraPermissionError}
              </p>
              <p className="text-xs text-slate-400">{t.cameraNoStreamHint}</p>
              <button
                type="button"
                onClick={() => nativeInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                <Camera className="w-4 h-4" />
                <span>{t.cameraOpenNativeBtn}</span>
              </button>
            </div>
          )}

          {/* Live Shutter Button Overlay */}
          {status === 'ready' && (
            <div className="absolute bottom-3 inset-x-0 flex items-center justify-center gap-4 px-4">
              <button
                type="button"
                onClick={() => nativeInputRef.current?.click()}
                title={t.cameraOpenNativeBtn}
                aria-label={t.cameraOpenNativeBtn}
                className="p-2.5 rounded-full bg-slate-900/80 hover:bg-slate-800 text-white border border-white/20 transition-colors"
              >
                <ImagePlus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleCaptureShot}
                data-testid="camera-shutter-btn"
                aria-label={t.cameraShutterBtn}
                className="w-16 h-16 rounded-full border-4 border-white bg-white/20 hover:bg-white/35 active:scale-95 transition-all flex items-center justify-center shadow-lg"
              >
                <span className="w-12 h-12 rounded-full bg-white block" />
              </button>
              <button
                type="button"
                onClick={handleFlipCamera}
                title={t.cameraFlipBtn}
                aria-label={t.cameraFlipBtn}
                className="p-2.5 rounded-full bg-slate-900/80 hover:bg-slate-800 text-white border border-white/20 transition-colors"
              >
                <SwitchCamera className="w-4 h-4" />
              </button>
            </div>
          )}

          <input
            ref={nativeInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(ev) => void handleNativeCapture(ev)}
          />
        </div>

        {/* Captured Shots Strip */}
        {shots.length > 0 && (
          <div className="border-t border-slate-800 bg-slate-900/95 px-3 py-2.5 shrink-0">
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {shots.map((shot, idx) => (
                <div
                  key={shot.id}
                  className="w-40 shrink-0 bg-slate-800 border border-slate-700 rounded-lg overflow-hidden"
                >
                  <div className="relative h-20 bg-black">
                    <img
                      src={shot.dataUrl}
                      alt={shot.caption || `${t.photoShortPrefix} ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveShot(shot.id)}
                      aria-label={t.cameraRemoveShotAria}
                      className="absolute top-1 right-1 p-1 bg-rose-600 hover:bg-rose-700 text-white rounded-md transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="p-1.5">
                    <input
                      type="text"
                      maxLength={BLUEPRINT_LIMITS.CAPTION_MAX}
                      value={shot.caption}
                      onChange={(ev) => handleUpdateShotCaption(shot.id, ev.target.value)}
                      placeholder={t.cameraCaptionPlaceholder}
                      className="w-full px-2 py-1 bg-slate-900 border border-slate-700 rounded text-[11px] font-battambang text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="px-4 py-3 border-t border-slate-800 bg-slate-900 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-xs font-medium rounded-lg transition-colors"
          >
            {t.closeBtn}
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={shots.length === 0 || saving}
            data-testid="camera-save-shots-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-700 disabled:text-slate-400 text-white text-xs font-semibold rounded-lg transition-colors"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Check className="w-3.5 h-3.5" />
            )}
            <span>{t.cameraSaveShotsBtn(shots.length)}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
