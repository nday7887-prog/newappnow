import React, { useCallback, useEffect, useId, useImperativeHandle, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Eraser,
  ImagePlus,
  Loader2,
  Maximize2,
  PenTool,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';

import type { AppLanguage } from '../types/attendance';
import { BLUEPRINT_LIMITS } from '../utils/attendanceLogic';
import { UI_COPY } from '../utils/i18n';

export interface SignaturePadHandle {
  clear: () => void;
  hasSignature: () => boolean;
  getDataUrl: () => string;
  openFullscreen: (tool?: DrawTool) => void;
  focusPad: () => void;
}

type DrawTool = 'pen' | 'eraser';

interface DrawPoint {
  x: number;
  y: number;
  w?: number;
}

interface DrawStroke {
  tool: DrawTool;
  size: number;
  points: DrawPoint[];
}

interface HistoryEntry {
  baseUrl: string;
  strokes: DrawStroke[];
}

interface SignaturePadProps {
  label: string;
  required?: boolean;
  placeholder?: string;
  heightClass?: string;
  initialValue?: string;
  language?: AppLanguage;
  testId?: string;
  hasError?: boolean;
  errorText?: string;
  primaryActionLabel?: string;
  primaryActionBusy?: boolean;
  onPrimaryAction?: (dataUrl: string) => Promise<boolean | void> | boolean | void;
  onChange?: (dataUrl: string) => void;
  onCommit?: (dataUrl: string) => void;
  onNotify?: (message: string, type: 'success' | 'error' | 'info') => void;
}

const PEN_COLOR = '#1e40af';
const PEN_BASE_WIDTH = 3.3;
const PEN_MIN_WIDTH = 2.0;
const PEN_MAX_WIDTH = 4.6;
const ERASER_SIZES = [
  { id: 'sm', size: 16, dot: 'w-2.5 h-2.5' },
  { id: 'md', size: 30, dot: 'w-3.5 h-3.5' },
  { id: 'lg', size: 48, dot: 'w-5 h-5' },
] as const;
const MAX_UNDO_STEPS = 25;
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

function findSignatureBounds(
  canvas: HTMLCanvasElement
): { x: number; y: number; width: number; height: number } | null {
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width === 0 || canvas.height === 0) return null;
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x++) {
      if (data[rowOffset + x * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;

  const pad = Math.max(18, Math.round(Math.min(width, height) * 0.04));
  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const sw = Math.min(width - sx, maxX - minX + 1 + pad * 2);
  const sh = Math.min(height - sy, maxY - minY + 1 + pad * 2);
  return { x: sx, y: sy, width: sw, height: sh };
}

function compressCanvasToDataUrl(canvas: HTMLCanvasElement): string {
  const bounds = findSignatureBounds(canvas);
  if (!bounds) return '';

  const maxW = 720;
  const maxH = 320;
  const baseScale = Math.min(1, maxW / bounds.width, maxH / bounds.height);
  let targetW = Math.max(160, Math.round(bounds.width * baseScale));
  let targetH = Math.max(72, Math.round(bounds.height * baseScale));

  for (let attempt = 0; attempt < 4; attempt++) {
    const out = document.createElement('canvas');
    out.width = targetW;
    out.height = targetH;
    const outCtx = out.getContext('2d');
    if (!outCtx) return '';
    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';
    outCtx.drawImage(
      canvas,
      bounds.x,
      bounds.y,
      bounds.width,
      bounds.height,
      0,
      0,
      targetW,
      targetH
    );

    const pngUrl = out.toDataURL('image/png', 1.0);
    if (pngUrl.length <= BLUEPRINT_LIMITS.SIGNATURE_MAX) {
      return pngUrl;
    }
    targetW = Math.max(140, Math.round(targetW * 0.78));
    targetH = Math.max(64, Math.round(targetH * 0.78));
  }

  return canvas.toDataURL('image/png', 0.9);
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
      hasError = false,
      errorText,
      primaryActionLabel,
      primaryActionBusy = false,
      onPrimaryAction,
      onChange,
      onCommit,
      onNotify,
    },
    ref
  ) {
    const t = UI_COPY[language];
    const resolvedPlaceholder = placeholder || t.sigDefaultPlaceholder;
    const uploadInputId = useId();

    const [previewUrl, setPreviewUrl] = useState<string>(initialValue);
    const snapshotUrlRef = useRef<string>(initialValue);
    const prevInitialValueRef = useRef<string>(initialValue);
    const triggerButtonRef = useRef<HTMLButtonElement>(null);
    const [hasClipboardSig, setHasClipboardSig] = useState<boolean>(() =>
      Boolean(typeof window !== 'undefined' ? readCopiedSignature() : '')
    );

    // Fullscreen modal state
    const [isOpen, setIsOpen] = useState(false);
    const [activeTool, setActiveTool] = useState<DrawTool>('pen');
    const [eraserSize, setEraserSize] = useState<number>(ERASER_SIZES[1].size);
    const [modalEmpty, setModalEmpty] = useState(true);
    const [canUndo, setCanUndo] = useState(false);
    const [primarySubmitting, setPrimarySubmitting] = useState(false);
    const [cursorPos, setCursorPos] = useState<{ x: number; y: number; visible: boolean }>({
      x: 0,
      y: 0,
      visible: false,
    });

    const modalWrapperRef = useRef<HTMLDivElement>(null);
    const modalCanvasRef = useRef<HTMLCanvasElement>(null);
    const isDrawingRef = useRef(false);
    const activePointerIdRef = useRef<number | null>(null);
    const baseImageUrlRef = useRef<string>('');
    const baseImageElRef = useRef<HTMLImageElement | null>(null);
    const strokesRef = useRef<DrawStroke[]>([]);
    const currentStrokeRef = useRef<DrawStroke | null>(null);
    const historyRef = useRef<HistoryEntry[]>([]);
    const dprRef = useRef<number>(2);
    const canvasSizeRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });
    const lastPointRef = useRef<{ x: number; y: number; t: number; w: number } | null>(null);
    const lastMidPointRef = useRef<{ x: number; y: number } | null>(null);

    const isEmpty = !previewUrl;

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

    // Keep preview in sync ONLY when parent actually changes initialValue (e.g., switching session or edit target)
    useEffect(() => {
      if (initialValue === prevInitialValueRef.current) return;
      prevInitialValueRef.current = initialValue;
      if (isOpen) return;
      snapshotUrlRef.current = initialValue;
      setPreviewUrl(initialValue);
    }, [initialValue, isOpen]);

    const applySignatureDataUrl = useCallback(
      (dataUrl: string) => {
        snapshotUrlRef.current = dataUrl;
        setPreviewUrl(dataUrl);
        onChange?.(dataUrl);
        onCommit?.(dataUrl);
      },
      [onChange, onCommit]
    );

    const clear = useCallback(() => {
      applySignatureDataUrl('');
    }, [applySignatureDataUrl]);

    const configureStrokeStyle = useCallback(
      (ctx: CanvasRenderingContext2D, tool: DrawTool, size: number) => {
        const dpr = dprRef.current;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (tool === 'eraser') {
          ctx.globalCompositeOperation = 'destination-out';
          ctx.strokeStyle = 'rgba(0,0,0,1)';
          ctx.fillStyle = 'rgba(0,0,0,1)';
          ctx.lineWidth = size;
        } else {
          ctx.globalCompositeOperation = 'source-over';
          ctx.strokeStyle = PEN_COLOR;
          ctx.fillStyle = PEN_COLOR;
          ctx.lineWidth = size;
        }
      },
      []
    );

    const drawStrokeOnCtx = useCallback(
      (ctx: CanvasRenderingContext2D, stroke: DrawStroke, width: number, height: number) => {
        if (stroke.points.length === 0 || width <= 0 || height <= 0) return;
        configureStrokeStyle(ctx, stroke.tool, stroke.size);

        const toPx = (pt: DrawPoint) => ({
          x: pt.x * width,
          y: pt.y * height,
          w: typeof pt.w === 'number' ? pt.w : stroke.size,
        });
        const first = toPx(stroke.points[0]);

        if (stroke.points.length === 1) {
          ctx.beginPath();
          ctx.arc(first.x, first.y, first.w / 2, 0, Math.PI * 2);
          ctx.fill();
          return;
        }

        if (stroke.tool === 'eraser') {
          ctx.beginPath();
          ctx.moveTo(first.x, first.y);
          for (let i = 1; i < stroke.points.length - 1; i++) {
            const curr = toPx(stroke.points[i]);
            const next = toPx(stroke.points[i + 1]);
            ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) / 2, (curr.y + next.y) / 2);
          }
          const last = toPx(stroke.points[stroke.points.length - 1]);
          ctx.lineTo(last.x, last.y);
          ctx.stroke();
          return;
        }

        // Smooth velocity-sensitive quadratic Bezier fountain-pen ink rendering
        let prevMid = { x: first.x, y: first.y };
        for (let i = 1; i < stroke.points.length; i++) {
          const prev = toPx(stroke.points[i - 1]);
          const curr = toPx(stroke.points[i]);
          const mid = { x: (prev.x + curr.x) / 2, y: (prev.y + curr.y) / 2 };
          ctx.lineWidth = (prev.w + curr.w) / 2;
          ctx.beginPath();
          ctx.moveTo(prevMid.x, prevMid.y);
          ctx.quadraticCurveTo(prev.x, prev.y, mid.x, mid.y);
          ctx.stroke();
          prevMid = mid;
        }
        const last = toPx(stroke.points[stroke.points.length - 1]);
        ctx.lineWidth = last.w;
        ctx.beginPath();
        ctx.moveTo(prevMid.x, prevMid.y);
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
      },
      [configureStrokeStyle]
    );

    const redrawModalCanvas = useCallback(() => {
      const canvas = modalCanvasRef.current;
      if (!canvas) return;
      const { width, height } = canvasSizeRef.current;
      if (width <= 0 || height <= 0) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();

      const img = baseImageElRef.current;
      if (baseImageUrlRef.current && img && img.complete && img.naturalWidth > 0) {
        const dpr = dprRef.current;
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.globalCompositeOperation = 'source-over';
        const pad = 16;
        const box = fitContain(
          img.naturalWidth,
          img.naturalHeight,
          Math.max(40, width - pad * 2),
          Math.max(40, height - pad * 2)
        );
        ctx.drawImage(img, box.x + pad, box.y + pad, box.width, box.height);
        ctx.restore();
      }

      for (const stroke of strokesRef.current) {
        drawStrokeOnCtx(ctx, stroke, width, height);
      }
    }, [drawStrokeOnCtx]);

    const loadBaseImageAndRedraw = useCallback(
      (url: string) => {
        baseImageUrlRef.current = url;
        if (!url) {
          baseImageElRef.current = null;
          redrawModalCanvas();
          return;
        }
        const img = new Image();
        img.onload = () => {
          if (baseImageUrlRef.current !== url) return;
          baseImageElRef.current = img;
          redrawModalCanvas();
        };
        img.src = url;
      },
      [redrawModalCanvas]
    );

    const syncModalCanvasSize = useCallback(() => {
      const canvas = modalCanvasRef.current;
      const wrapper = modalWrapperRef.current;
      if (!canvas || !wrapper) return;

      const rect = wrapper.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 2);
      dprRef.current = dpr;
      canvasSizeRef.current = { width: rect.width, height: rect.height };
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);

      redrawModalCanvas();
    }, [redrawModalCanvas]);

    const openFullscreen = useCallback(
      (tool: DrawTool = 'pen') => {
        const startUrl = snapshotUrlRef.current || '';
        setActiveTool(tool);
        baseImageUrlRef.current = startUrl;
        baseImageElRef.current = null;
        strokesRef.current = [];
        currentStrokeRef.current = null;
        historyRef.current = [];
        setCanUndo(false);
        setModalEmpty(!startUrl);
        setCursorPos({ x: 0, y: 0, visible: false });
        setPrimarySubmitting(false);
        setIsOpen(true);
      },
      []
    );

    // Initialize fullscreen canvas & lock body scroll when modal opens
    useEffect(() => {
      if (!isOpen) return;
      const prevOverflow = document.body.style.overflow;
      const prevOverscroll = document.body.style.overscrollBehavior;
      document.body.style.overflow = 'hidden';
      document.body.style.overscrollBehavior = 'none';

      const rafId = window.requestAnimationFrame(() => {
        syncModalCanvasSize();
        if (baseImageUrlRef.current) {
          loadBaseImageAndRedraw(baseImageUrlRef.current);
        }
      });

      const handleResize = () => {
        syncModalCanvasSize();
      };

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && !primarySubmitting && !primaryActionBusy) {
          setIsOpen(false);
        }
      };

      window.addEventListener('resize', handleResize);
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        window.cancelAnimationFrame(rafId);
        document.body.style.overflow = prevOverflow;
        document.body.style.overscrollBehavior = prevOverscroll;
        window.removeEventListener('resize', handleResize);
        window.removeEventListener('keydown', handleKeyDown);
      };
    }, [isOpen, syncModalCanvasSize, loadBaseImageAndRedraw, primarySubmitting, primaryActionBusy]);

    useImperativeHandle(
      ref,
      () => ({
        clear,
        hasSignature: () => Boolean(snapshotUrlRef.current),
        getDataUrl: () => snapshotUrlRef.current || '',
        openFullscreen,
        focusPad: () => {
          triggerButtonRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          window.setTimeout(() => triggerButtonRef.current?.focus({ preventScroll: true }), 180);
        },
      }),
      [clear, openFullscreen]
    );

    const pushHistorySnapshot = () => {
      historyRef.current.push({
        baseUrl: baseImageUrlRef.current,
        strokes: strokesRef.current.slice(),
      });
      if (historyRef.current.length > MAX_UNDO_STEPS) {
        historyRef.current.shift();
      }
      setCanUndo(historyRef.current.length > 0);
    };

    const recomputeModalEmpty = () => {
      const hasPen = strokesRef.current.some((s) => s.tool === 'pen');
      setModalEmpty(!baseImageUrlRef.current && !hasPen);
    };

    const handleUndo = () => {
      const prev = historyRef.current.pop();
      if (!prev) return;
      setCanUndo(historyRef.current.length > 0);
      strokesRef.current = prev.strokes;
      if (prev.baseUrl !== baseImageUrlRef.current) {
        loadBaseImageAndRedraw(prev.baseUrl);
      } else {
        redrawModalCanvas();
      }
      recomputeModalEmpty();
    };

    const handleClearModal = () => {
      if (baseImageUrlRef.current || strokesRef.current.length > 0) {
        pushHistorySnapshot();
      }
      baseImageUrlRef.current = '';
      baseImageElRef.current = null;
      strokesRef.current = [];
      currentStrokeRef.current = null;
      redrawModalCanvas();
      setModalEmpty(true);
    };

    const getCanvasPoint = (clientX: number, clientY: number): DrawPoint => {
      const canvas = modalCanvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        canvasSizeRef.current = { width: rect.width, height: rect.height };
      }
      return {
        x: clientX - rect.left,
        y: clientY - rect.top,
      };
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (isDrawingRef.current && activePointerIdRef.current !== null && activePointerIdRef.current !== e.pointerId) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();

      const canvas = modalCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const pt = getCanvasPoint(e.clientX, e.clientY);
      const { width, height } = canvasSizeRef.current;
      if (width <= 0 || height <= 0) return;

      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore pointer capture issues on older WebViews
      }

      pushHistorySnapshot();
      isDrawingRef.current = true;
      activePointerIdRef.current = e.pointerId;

      const now = e.timeStamp || performance.now();
      const baseSize = activeTool === 'eraser' ? eraserSize : PEN_BASE_WIDTH;
      lastPointRef.current = { x: pt.x, y: pt.y, t: now, w: baseSize };
      lastMidPointRef.current = { x: pt.x, y: pt.y };

      const stroke: DrawStroke = {
        tool: activeTool,
        size: baseSize,
        points: [{ x: pt.x / width, y: pt.y / height, w: baseSize }],
      };
      currentStrokeRef.current = stroke;
      strokesRef.current.push(stroke);

      if (e.pointerType === 'mouse') {
        setCursorPos({ x: pt.x, y: pt.y, visible: true });
      }

      configureStrokeStyle(ctx, stroke.tool, baseSize);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, baseSize / 2, 0, Math.PI * 2);
      ctx.fill();

      if (stroke.tool === 'pen') {
        setModalEmpty(false);
      }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const mainPt = getCanvasPoint(e.clientX, e.clientY);
      if (e.pointerType === 'mouse') {
        setCursorPos({ x: mainPt.x, y: mainPt.y, visible: true });
      }
      if (!isDrawingRef.current || activePointerIdRef.current !== e.pointerId) return;
      e.preventDefault();
      e.stopPropagation();

      const canvas = modalCanvasRef.current;
      const stroke = currentStrokeRef.current;
      if (!canvas || !stroke) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { width, height } = canvasSizeRef.current;
      if (width <= 0 || height <= 0) return;

      const native = e.nativeEvent as PointerEvent;
      const coalesced =
        typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
      const samples = coalesced.length > 0 ? coalesced : [native];

      configureStrokeStyle(ctx, stroke.tool, stroke.size);

      for (const sample of samples) {
        const pt = getCanvasPoint(sample.clientX, sample.clientY);
        const prev = lastPointRef.current || {
          x: pt.x,
          y: pt.y,
          t: sample.timeStamp || performance.now(),
          w: stroke.size,
        };
        const dx = pt.x - prev.x;
        const dy = pt.y - prev.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < 0.35) continue;

        const now = sample.timeStamp || performance.now();
        const dt = Math.max(1, now - prev.t);
        const dist = Math.sqrt(distSq);
        const velocity = dist / dt; // px / ms

        let nextWidth = stroke.size;
        if (stroke.tool === 'pen') {
          // Graceful fountain-pen taper: thicker on slow deliberate strokes, finer on fast swoops
          const targetWidth = Math.max(
            PEN_MIN_WIDTH,
            Math.min(PEN_MAX_WIDTH, PEN_MAX_WIDTH - velocity * 1.45)
          );
          nextWidth = prev.w * 0.68 + targetWidth * 0.32;
        }

        stroke.points.push({ x: pt.x / width, y: pt.y / height, w: nextWidth });

        const mid = { x: (prev.x + pt.x) / 2, y: (prev.y + pt.y) / 2 };
        const prevMid = lastMidPointRef.current || { x: prev.x, y: prev.y };

        ctx.lineWidth = stroke.tool === 'pen' ? (prev.w + nextWidth) / 2 : stroke.size;
        ctx.beginPath();
        ctx.moveTo(prevMid.x, prevMid.y);
        ctx.quadraticCurveTo(prev.x, prev.y, mid.x, mid.y);
        ctx.stroke();

        lastMidPointRef.current = mid;
        lastPointRef.current = { x: pt.x, y: pt.y, t: now, w: nextWidth };
      }
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!isDrawingRef.current || activePointerIdRef.current !== e.pointerId) return;
      const canvas = modalCanvasRef.current;
      const stroke = currentStrokeRef.current;
      const last = lastPointRef.current;
      const lastMid = lastMidPointRef.current;
      if (canvas && stroke && last && lastMid) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          configureStrokeStyle(ctx, stroke.tool, stroke.tool === 'pen' ? last.w : stroke.size);
          ctx.beginPath();
          ctx.moveTo(lastMid.x, lastMid.y);
          ctx.lineTo(last.x, last.y);
          ctx.stroke();
        }
      }

      isDrawingRef.current = false;
      activePointerIdRef.current = null;
      lastPointRef.current = null;
      lastMidPointRef.current = null;
      currentStrokeRef.current = null;

      if (canvas) {
        try {
          canvas.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
      }
      recomputeModalEmpty();
    };

    const exportCurrentModalUrl = () => {
      const canvas = modalCanvasRef.current;
      if (!canvas) return '';
      redrawModalCanvas();
      return compressCanvasToDataUrl(canvas);
    };

    const handleSaveModal = () => {
      const url = exportCurrentModalUrl();
      applySignatureDataUrl(url);
      setIsOpen(false);
    };

    const handlePrimaryModalAction = async () => {
      if (!onPrimaryAction || primarySubmitting || primaryActionBusy) return;
      const url = exportCurrentModalUrl();
      applySignatureDataUrl(url);
      setPrimarySubmitting(true);
      try {
        await onPrimaryAction(url);
      } finally {
        setPrimarySubmitting(false);
        setIsOpen(false);
      }
    };

    const handleCopy = useCallback(async () => {
      const url = snapshotUrlRef.current;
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
    }, [onNotify, t.sigCopiedToast]);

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

    const fullscreenPortal =
      isOpen && typeof document !== 'undefined'
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`${t.sigFullscreenTitle} - ${label}`}
              data-testid={`${testId}-fullscreen-modal`}
              className="fixed inset-0 z-[100] bg-slate-100 flex flex-col select-none overscroll-none"
            >
              {/* Top Toolbar */}
              <div className="bg-white border-b border-slate-200 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                    {t.sigFullscreenTitle}
                  </h3>
                  <p className="text-xs text-slate-500 truncate">{label}</p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  {/* Pen / Eraser Mode Switch */}
                  <div
                    role="group"
                    aria-label={t.sigFullscreenTitle}
                    className="inline-flex items-center rounded-lg border border-slate-300 bg-slate-100 p-0.5"
                  >
                    <button
                      type="button"
                      data-testid={`${testId}-tool-pen`}
                      aria-pressed={activeTool === 'pen'}
                      onClick={() => setActiveTool('pen')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        activeTool === 'pen'
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <PenTool className="w-3.5 h-3.5" />
                      <span>{t.sigToolPen}</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`${testId}-tool-eraser`}
                      aria-pressed={activeTool === 'eraser'}
                      onClick={() => setActiveTool('eraser')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        activeTool === 'eraser'
                          ? 'bg-white text-rose-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Eraser className="w-3.5 h-3.5" />
                      <span>{t.sigToolEraser}</span>
                    </button>
                  </div>

                  {/* Eraser Brush Size Picker */}
                  {activeTool === 'eraser' && (
                    <div
                      role="group"
                      aria-label={t.sigEraserSizeLabel}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 border border-rose-200"
                    >
                      {ERASER_SIZES.map((opt) => {
                        const selected = eraserSize === opt.size;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            data-testid={`${testId}-eraser-size-${opt.id}`}
                            aria-pressed={selected}
                            aria-label={`${t.sigEraserSizeLabel} ${opt.size}px`}
                            onClick={() => setEraserSize(opt.size)}
                            className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors ${
                              selected
                                ? 'bg-rose-600 text-white shadow-xs'
                                : 'bg-white text-rose-600 hover:bg-rose-100 border border-rose-200'
                            }`}
                          >
                            <span
                              className={`${opt.dot} rounded-full border-2 ${
                                selected ? 'border-white bg-white/40' : 'border-rose-500 bg-rose-100'
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <button
                    type="button"
                    data-testid={`${testId}-undo-btn`}
                    disabled={!canUndo}
                    onClick={handleUndo}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{t.sigUndoBtn}</span>
                  </button>

                  <button
                    type="button"
                    data-testid={`${testId}-modal-clear-btn`}
                    onClick={handleClearModal}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.clearSigBtn}</span>
                  </button>

                  <button
                    type="button"
                    disabled={primarySubmitting || primaryActionBusy}
                    onClick={() => setIsOpen(false)}
                    aria-label={t.cancelBtn}
                    className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-40 rounded-lg transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Fullscreen Drawing Area */}
              <div className="flex-1 min-h-0 p-3 sm:p-5 flex items-center justify-center touch-none overscroll-none">
                <div
                  ref={modalWrapperRef}
                  className="signature-pad-grid relative w-full h-full max-w-5xl rounded-2xl border-2 border-dashed border-slate-300 bg-white shadow-sm overflow-hidden touch-none overscroll-none"
                >
                  {/* Signature Baseline Guide */}
                  <div className="pointer-events-none absolute z-0 left-8 right-8 bottom-[26%] border-b border-dashed border-slate-300" />

                  <canvas
                    ref={modalCanvasRef}
                    data-testid={`${testId}-fullscreen-canvas`}
                    className={`relative z-10 w-full h-full block touch-none select-none ${
                      activeTool === 'eraser' ? 'cursor-none' : 'cursor-crosshair'
                    }`}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    onPointerLeave={(e) => {
                      if (e.pointerType === 'mouse') {
                        setCursorPos((prev) => ({ ...prev, visible: false }));
                      }
                    }}
                  />

                  {/* Eraser Visual Ring Cursor (Mouse) */}
                  {activeTool === 'eraser' && cursorPos.visible && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute z-20 rounded-full border-2 border-rose-500 bg-rose-200/25 -translate-x-1/2 -translate-y-1/2"
                      style={{
                        left: `${cursorPos.x}px`,
                        top: `${cursorPos.y}px`,
                        width: `${eraserSize}px`,
                        height: `${eraserSize}px`,
                      }}
                    />
                  )}

                  {modalEmpty && activeTool === 'pen' && (
                    <div className="pointer-events-none absolute z-0 inset-0 flex flex-col items-center justify-center text-slate-400 px-4 text-center">
                      <PenTool className="w-8 h-8 mb-2 opacity-50" />
                      <span className="text-sm font-medium">{t.sigEmptyCanvasHint}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Bottom Action Bar */}
              <div className="bg-white border-t border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <p className="text-xs text-slate-600 hidden sm:block">{t.sigFullscreenHint}</p>
                <div className="flex items-center gap-2.5 ml-auto w-full sm:w-auto justify-end">
                  <button
                    type="button"
                    data-testid={`${testId}-cancel-btn`}
                    disabled={primarySubmitting || primaryActionBusy}
                    onClick={() => setIsOpen(false)}
                    className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 text-sm font-medium rounded-xl transition-colors whitespace-nowrap"
                  >
                    {t.cancelBtn}
                  </button>
                  {onPrimaryAction && primaryActionLabel && !modalEmpty ? (
                    <button
                      type="button"
                      data-testid={`${testId}-primary-submit-btn`}
                      disabled={primarySubmitting || primaryActionBusy}
                      onClick={() => void handlePrimaryModalAction()}
                      className="flex-1 sm:flex-initial min-h-[44px] px-6 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors whitespace-nowrap shadow-xs"
                    >
                      {primarySubmitting || primaryActionBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                      <span>{primaryActionLabel}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-testid={`${testId}-done-btn`}
                      onClick={handleSaveModal}
                      className="flex-1 sm:flex-initial min-h-[44px] px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors whitespace-nowrap shadow-xs"
                    >
                      <Check className="w-4 h-4" />
                      <span>{t.sigDoneBtn}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>,
            document.body
          )
        : null;

    return (
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
          <span className="text-sm font-medium text-slate-700">
            {label}
            {required && <span className="text-rose-600 ml-1">*</span>}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid={`${testId}-open-fullscreen-btn`}
              onClick={() => openFullscreen('pen')}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>{t.sigFullscreenBtn}</span>
            </button>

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

            {!isEmpty && (
              <button
                type="button"
                data-testid={`${testId}-inline-eraser-btn`}
                onClick={() => openFullscreen('eraser')}
                aria-label={`${t.sigToolEraser} ${label}`}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>{t.sigToolEraser}</span>
              </button>
            )}

            <button
              type="button"
              onClick={clear}
              aria-label={`${t.clearSigBtn} ${label}`}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 border border-rose-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t.clearSigBtn}</span>
            </button>
          </div>
        </div>

        <button
          ref={triggerButtonRef}
          type="button"
          data-testid={testId}
          data-has-signature={isEmpty ? 'false' : 'true'}
          aria-invalid={hasError ? 'true' : undefined}
          onClick={() => openFullscreen('pen')}
          className={`signature-pad-grid group relative w-full ${heightClass} rounded-lg border border-dashed bg-white overflow-hidden focus:outline-none focus:ring-2 transition-colors flex items-center justify-center p-2 cursor-pointer ${
            hasError
              ? 'border-rose-500 ring-2 ring-rose-200 focus:ring-rose-500'
              : 'border-slate-300 hover:border-indigo-500 focus:ring-indigo-600'
          }`}
        >
          {previewUrl ? (
            <>
              <img
                src={previewUrl}
                alt={label}
                data-testid={`${testId}-preview-img`}
                className="max-w-full max-h-full object-contain pointer-events-none"
              />
              <span className="pointer-events-none absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/95 border border-slate-200 text-[11px] font-medium text-slate-600 opacity-90 group-hover:text-indigo-700 group-hover:border-indigo-200 transition-colors">
                <Maximize2 className="w-3 h-3" />
                <span>{t.sigTapToSign}</span>
              </span>
            </>
          ) : (
            <div
              className={`pointer-events-none flex flex-col items-center justify-center transition-colors text-center px-3 ${
                hasError ? 'text-rose-600' : 'text-slate-500 group-hover:text-indigo-700'
              }`}
            >
              <PenTool className="w-5 h-5 mb-1 opacity-80" />
              <span className="text-xs font-medium">{resolvedPlaceholder}</span>
            </div>
          )}
        </button>

        {hasError && errorText && (
          <p className="mt-1 text-xs font-medium text-rose-600" role="alert">
            {errorText}
          </p>
        )}

        {fullscreenPortal}
      </div>
    );
  }
);
