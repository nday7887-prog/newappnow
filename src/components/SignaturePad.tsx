import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Eraser, PenTool } from 'lucide-react';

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
  testId?: string;
  onChange?: (dataUrl: string) => void;
  onCommit?: (dataUrl: string) => void;
}

const PEN_COLOR = '#1d4ed8';

export const SignaturePad = React.forwardRef<SignaturePadHandle, SignaturePadProps>(
  function SignaturePad(
    {
      label,
      required = false,
      placeholder = 'សូមគូសហត្ថលេខារបស់អ្នកនៅទីនេះ',
      heightClass = 'h-40',
      initialValue = '',
      testId = 'signature-canvas',
      onChange,
      onCommit,
    },
    ref
  ) {
    const wrapperRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const isDrawingRef = useRef(false);
    const hasDrawnRef = useRef(Boolean(initialValue));
    const snapshotUrlRef = useRef(initialValue);
    const [isEmpty, setIsEmpty] = useState(!initialValue);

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
        ctx.drawImage(img, 0, 0, rect.width, rect.height);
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
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="text-sm font-medium text-slate-700">
            {label}
            {required && <span className="text-rose-600 ml-1">*</span>}
          </span>
          <div className="flex items-center gap-3">
            <span className="text-xs text-blue-700 font-medium">ទឹកប៊ិចខៀវ</span>
            <button
              type="button"
              onClick={clear}
              aria-label={`សម្អាត ${label}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 border border-rose-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Eraser className="w-3.5 h-3.5" />
              <span>សម្អាត</span>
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
              <span className="text-xs">{placeholder}</span>
            </div>
          )}
        </div>
      </div>
    );
  }
);
