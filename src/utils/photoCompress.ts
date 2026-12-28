import { BLUEPRINT_LIMITS } from './attendanceLogic';

export function computeScaledDimensions(
  srcWidth: number,
  srcHeight: number,
  maxWidth: number,
  maxHeight = maxWidth
): { width: number; height: number } {
  if (srcWidth <= 0 || srcHeight <= 0) {
    return { width: Math.min(maxWidth, 640), height: Math.min(maxHeight, 480) };
  }
  const ratio = Math.min(1, maxWidth / srcWidth, maxHeight / srcHeight);
  return {
    width: Math.max(1, Math.round(srcWidth * ratio)),
    height: Math.max(1, Math.round(srcHeight * ratio)),
  };
}

/**
 * Compress a canvas source (image or video element) into a JPEG data URL
 * guaranteed to fit inside BLUEPRINT_LIMITS.PHOTO_DATA_MAX when feasible.
 */
export function compressCanvasSourceToDataUrl(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  maxBytes = BLUEPRINT_LIMITS.PHOTO_DATA_MAX
): string | null {
  const attempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 1200, quality: 0.82 },
    { maxDim: 960, quality: 0.76 },
    { maxDim: 760, quality: 0.72 },
    { maxDim: 640, quality: 0.65 },
  ];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  for (const attempt of attempts) {
    const { width, height } = computeScaledDimensions(
      srcWidth,
      srcHeight,
      attempt.maxDim,
      attempt.maxDim
    );
    canvas.width = width;
    canvas.height = height;
    ctx.drawImage(source, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', attempt.quality);
    if (dataUrl.length <= maxBytes) {
      return dataUrl;
    }
  }

  return null;
}

export async function compressImageFileToDataUrl(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = (ev) => {
      const result = ev.target?.result;
      if (typeof result !== 'string') {
        resolve(null);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(null);
      img.onload = () => {
        resolve(compressCanvasSourceToDataUrl(img, img.width, img.height));
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}
