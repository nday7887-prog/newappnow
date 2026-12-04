import React, { useCallback, useEffect, useId, useImperativeHandle, useRef, useState } from 'react';
import { ClipboardPaste, Copy, Eraser, ImagePlus, PenTool } from 'lucide-react';

import type { AppLanguage } from '../types/attendance';
import { BLUEPRINT_LIMITS } from '../utils/attendanceLogic';
import { UI_COPY } from '../utils/i18n';

export interface SignaturePadHandle {
  clear: () => void;
  hasSignature: () => boolean;
  getDataUrl: () => string;
}

interface SignaturePadProps {
  label: string;
  required?: boolean;
  placeholder?: string;
  heightClass?: string;
  initialValue?: string;
  language?: AppLanguage;
  testId?: string;
  onChange?: (dataUrl: string) => void;
  onCommit?: (dataUrl: string) => void;
  onNotify?: (message: string, type: 'success' | 'error' | 'info') => void;
}

const PEN_COLOR = '#1d4ed8';
const SIGNATURE_CLIPBOARD_KEY = 'attendance_copied_signature_v1';
const SIGNATURE_CLIPBOARD_EVENT = 'attendance-signature-copied';

let inMemoryCopiedSignature = '';

function readCopiedSignature(): string {
  if (inMemoryCopiedSignature) return inMemoryCopiedSignature;
  try {
    return window.localStorage.getItem(SIGNATURE_CLIPBOARD_KEY) || '';
  } catch {
    return '';
  }
}

function writeCopiedSignature(dataUrl: string): void {
  inMemoryCopiedSignature = dataUrl;
  try {
    window.localStorage.setItem(SIGNATURE_CLIPBOARD_KEY, dataUrl);
  } catch {
    // Ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent<string>(SIGNATURE_CLIPBOARD_EVENT, { detail: dataUrl }));
}

function fitContain(srcW: number, srcH: number, dstW: number, dstH: number) {
  if (srcW <= 0 || srcH <= 0 || dstW <= 0 || dstH <= 0) {
    return { x: 0, y: 0, width: dstW, height: dstH };
  }
  const scale = Math.min(dstW / srcW, dstH / srcH);
  const width = srcW * scale;
  const height = srcH * scale;
  return {
    x: (dstW - width) / 2,
    y: (dstH - height) / 2,
    width,
    height,
  };
}

function compressUploadedSignatureImage(img: HTMLImageElement): string {
  const maxWidth = 560;
  const maxHeight = 220;
  const scale = Math.min(1, maxWidth / (img.width || maxWidth), maxHeight / (img.height || maxHeight));
  let targetW = Math.max(120, Math.round((img.width || 400) * scale));
  let targetH = Math.max(60, Math.round((img.height || 160) * scale));

  for (let attempt = 0; attempt < 3; attempt++) {
    const offscreen = document.createElement('canvas');
    offscreen.width = targetW;
    offscreen.height = targetH;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return '';
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const pngUrl = offscreen.toDataURL('image/png');
    if (pngUrl.length <= BLUEPRINT_LIMITS.SIGNATURE_MAX) {
      return pngUrl;
    }
    targetW = Math.max(120, Math.round(targetW * 0.72));
    targetH = Math.max(60, Math.round(targetH * 0.72));
  }

  const fallbackCanvas = document.createElement('canvas');
  fallbackCanvas.width = 400;
  fallbackCanvas.height = 160;
  const fCtx = fallbackCanvas.getContext('2d');
  if (!fCtx) return '';
  fCtx.fillStyle = '#ffffff';
  fCtx.fillRect(0, 0, 400, 160);
  const box = fitContain(img.width, img.height, 400, 160);
  fCtx.drawImage(img, box.x, box.y, box.width, box.height);
  return fallbackCanvas.toDataURL('image/jpeg', 0.85);
}

export const SignaturePad = React.forwardRef<SignaturePadHandle, SignaturePadProps>(
  function SignaturePad(
    {
      label,
      required = false,
      placeholder,
      heightClass = 'h-40',
      initialValue = '',
      language = 'km',
      testId = 'signature-canvas',
      onChange,
      onCommit,
      onNotify,
    },
    ref
  ) {
    const t = UI_COPY[language];
    const resolvedPlaceholder = placeholder || t.sigDefaultPlaceholder;
    const uploadInputId = useId();
    const wrapperRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const isDrawingRef = useRef(false);
    const hasDrawnRef = useRef(Boolean(initialValue));
    const snapshotUrlRef = useRef(initialValue);
    const [isEmpty, setIsEmpty] = useState(!initialValue);
    const [hasClipboardSig, setHasClipboardSig] = useState<boolean>(() =>
      Boolean(typeof window !== 'undefined' ? readCopiedSignature() : '')
    );

    useEffect(() => {
      const handleClipboardSync = () => {
        setHasClipboardSig(Boolean(readCopiedSignature()));
      };
      window.addEventListener(SIGNATURE_CLIPBOARD_EVENT, handleClipboardSync);
      window.addEventListener('storage', handleClipboardSync);
      return () => {
        window.removeEventListener(SIGNATURE_CLIPBOARD_EVENT, handleClipboardSync);
        window.removeEventListener('storage', handleClipboardSync);
      };
    }, []);

    const drawImageToCanvas = useCallback((dataUrl: string) => {
      const canvas = canvasRef.current;
      const wrapper = wrapperRef.current;
      if (!canvas || !wrapper || !dataUrl) return;

      const rect = wrapper.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const img = new Image();
      img.onload = () => {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.restore();
        const box = fitContain(img.width, img.height, rect.width, rect.height);
        ctx.drawImage(img, box.x, box.y, box.width, box.height);
      };
      img.src = dataUrl;
    }, []);

    const exportCrispPng = useCallback((): string => {
      const canvas = canvasRef.current;
      const wrapper = wrapperRef.current;
      if (!canvas || !wrapper || !hasDrawnRef.current) return '';

      const rect = wrapper.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0 || canvas.width <= 0 || canvas.height <= 0) {
        return snapshotUrlRef.current || '';
      }

      const aspectRatio = rect.width / rect.height;
      const outWidth = Math.max(480, Math.round(canvas.width));
      const outHeight = Math.max(192, Math.round(outWidth / aspectRatio));

      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = outWidth;
      exportCanvas.height = outHeight;
      const exportCtx = exportCanvas.getContext('2d');
      if (!exportCtx) return '';

      exportCtx.imageSmoothingEnabled = true;
      exportCtx.imageSmoothingQuality = 'high';
      exportCtx.drawImage(
        canvas,
        0,
        0,
        canvas.width,
        canvas.height,
        0,
        0,
        outWidth,
        outHeight
      );
      const url = exportCanvas.toDataURL('image/png', 1.0);
      snapshotUrlRef.current = url;
      return url;
    }, []);

    const syncCanvasResolution = useCallback(() => {
      const canvas = canvasRef.current;
      const wrapper = wrapperRef.current;
      if (!canvas || !wrapper) return;

      const rect = wrapper.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const dpr = Math.max(window.devicePixelRatio || 1, 2);
      const savedUrl = hasDrawnRef.current ? snapshotUrlRef.current : '';

      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = PEN_COLOR;

      if (savedUrl) {
        drawImageToCanvas(savedUrl);
      }
    }, [drawImageToCanvas]);

    useEffect(() => {
      syncCanvasResolution();
      window.addEventListener('resize', syncCanvasResolution);
      return () => window.removeEventListener('resize', syncCanvasResolution);
    }, [syncCanvasResolution]);

    useEffect(() => {
      if (isDrawingRef.current) return;
      if (initialValue && initialValue !== snapshotUrlRef.current) {
        snapshotUrlRef.current = initialValue;
        hasDrawnRef.current = true;
        setIsEmpty(false);
        drawImageToCanvas(initialValue);
      } else if (!initialValue && snapshotUrlRef.current && !hasDrawnRef.current) {
        setIsEmpty(true);
      }
    }, [initialValue, drawImageToCanvas]);

    const applySignatureDataUrl = useCallback(
      (dataUrl: string) => {
        if (!dataUrl) return;
        snapshotUrlRef.current = dataUrl;
        hasDrawnRef.current = true;
        setIsEmpty(false);
        drawImageToCanvas(dataUrl);
        onChange?.(dataUrl);
        onCommit?.(dataUrl);
      },
      [drawImageToCanvas, onChange, onCommit]
    );

    const clear = useCallback(() => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.restore();
        }
      }
      hasDrawnRef.current = false;
      snapshotUrlRef.current = '';
      setIsEmpty(true);
      onChange?.('');
      onCommit?.('');
    }, [onChange, onCommit]);

    const handleCopy = useCallback(async () => {
      const url = snapshotUrlRef.current || exportCrispPng();
      if (!url) return;
      writeCopiedSignature(url);

      try {
        if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
          const res = await fetch(url);
          const blob = await res.blob();
          await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
        }
      } catch {
        // Ignore system clipboard permission restrictions; shared in-app signature clipboard works everywhere
      }

      onNotify?.(t.sigCopiedToast, 'success');
    }, [exportCrispPng, onNotify, t.sigCopiedToast]);

    const handlePaste = useCallback(() => {
      const copied = readCopiedSignature();
      if (!copied) return;
      applySignatureDataUrl(copied);
      onNotify?.(t.sigPastedToast, 'success');
    }, [applySignatureDataUrl, onNotify, t.sigPastedToast]);

    const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        onNotify?.(t.sigUploadError, 'error');
        return;
      }

      const reader = new FileReader();
      reader.onload = (ev) => {
        const result = ev.target?.result;
        if (typeof result !== 'string') {
          onNotify?.(t.sigUploadError, 'error');
          return;
        }
        const img = new Image();
        img.onload = () => {
          const compressed = compressUploadedSignatureImage(img);
          if (!compressed || compressed.length > BLUEPRINT_LIMITS.SIGNATURE_MAX) {
            onNotify?.(t.sigUploadError, 'error');
            return;
          }
          applySignatureDataUrl(compressed);
          onNotify?.(t.sigUploadedToast, 'success');
        };
        img.onerror = () => {
          onNotify?.(t.sigUploadError, 'error');
        };
        img.src = result;
      };
      reader.readAsDataURL(file);
    };

    useImperativeHandle(
      ref,
      () => ({
        clear,
        hasSignature: () => hasDrawnRef.current,
        getDataUrl: () => exportCrispPng(),
      }),
      [clear, exportCrispPng]
    );

    const getPoint = (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      return {
        x: clientX - rect.left,
        y: clientY - rect.top,
      };
    };

    const startDraw = (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      isDrawingRef.current = true;
      hasDrawnRef.current = true;
      setIsEmpty(false);
      ctx.strokeStyle = PEN_COLOR;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const pt = getPoint(clientX, clientY);
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
    };

    const moveDraw = (clientX: number, clientY: number) => {
      if (!isDrawingRef.current) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const pt = getPoint(clientX, clientY);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    };

    const endDraw = () => {
      if (!isDrawingRef.current) return;
      isDrawingRef.current = false;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      ctx?.closePath();
      const url = exportCrispPng();
      onChange?.(url);
      onCommit?.(url);
    };

    return (
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
          <span className="text-sm font-medium text-slate-700">
            {label}
            {required && <span className="text-rose-600 ml-1">*</span>}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-blue-700 font-medium mr-1">{t.blueInk}</span>

            <label
              htmlFor={uploadInputId}
              aria-label={`${t.uploadSigBtn} ${label}`}
              className="cursor-pointer inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>{t.uploadSigBtn}</span>
            </label>
            <input
              id={uploadInputId}
              data-testid={`${testId}-upload-input`}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleUploadImage}
            />

            <button
              type="button"
              disabled={isEmpty}
              onClick={() => void handleCopy()}
              aria-label={`${t.copySigBtn} ${label}`}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 disabled:opacity-45 disabled:cursor-not-allowed border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{t.copySigBtn}</span>
            </button>

            <button
              type="button"
              disabled={!hasClipboardSig}
              onClick={handlePaste}
              aria-label={`${t.pasteSigBtn} ${label}`}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-45 disabled:cursor-not-allowed border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>{t.pasteSigBtn}</span>
            </button>

            <button
              type="button"
              onClick={clear}
              aria-label={`${t.clearSigBtn} ${label}`}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 border border-rose-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Eraser className="w-3.5 h-3.5" />
              <span>{t.clearSigBtn}</span>
            </button>
          </div>
        </div>

        <div
          ref={wrapperRef}
          className={`signature-pad-grid relative w-full ${heightClass} rounded-lg border border-dashed border-slate-300 overflow-hidden focus-within:border-indigo-600 transition-colors`}
        >
          <canvas
            ref={canvasRef}
            data-testid={testId}
            data-has-signature={isEmpty ? 'false' : 'true'}
            className="w-full h-full block touch-none cursor-crosshair"
            onMouseDown={(e) => {
              e.preventDefault();
              startDraw(e.clientX, e.clientY);
            }}
            onMouseMove={(e) => {
              if (!isDrawingRef.current) return;
              e.preventDefault();
              moveDraw(e.clientX, e.clientY);
            }}
            onMouseUp={endDraw}
            onMouseLeave={endDraw}
            onTouchStart={(e) => {
              if (e.touches.length > 0) {
                startDraw(e.touches[0].clientX, e.touches[0].clientY);
              }
            }}
            onTouchMove={(e) => {
              if (!isDrawingRef.current || e.touches.length === 0) return;
              moveDraw(e.touches[0].clientX, e.touches[0].clientY);
            }}
            onTouchEnd={endDraw}
          />

          {isEmpty && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-slate-400">
              <PenTool className="w-5 h-5 mb-1 opacity-60" />
              <span className="text-xs">{resolvedPlaceholder}</span>
            </div>
          )}
        </div>
      </div>
    );
  }
);
