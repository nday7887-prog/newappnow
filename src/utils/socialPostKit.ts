import type {
  AppLanguage,
  AppendixPhoto,
  AttendanceEntry,
  RoleSortConfig,
  SessionMeta,
} from '../types/attendance';
import {
  calculateAttendanceStats,
  calculateRoleSummaries,
  DEFAULT_ROLE_SORT_CONFIG,
  getFileDateSuffix,
  sanitizeExportFileName,
  toKhmerDigits,
} from './attendanceLogic';
import { wrapPosterText } from './qrPoster';

export type SocialCaptionStyle = 'official' | 'short' | 'invite';
export type SocialGraphicAspect = 'landscape' | 'square';

export interface SocialCaptionSet {
  official: string;
  short: string;
  invite: string;
}

function cleanText(val?: string | null): string {
  return (val || '').replace(/\r\n/g, '\n').trim();
}

function firstNonEmptyLines(text: string, maxLines = 3): string[] {
  return cleanText(text)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, maxLines);
}

export function buildFacebookCaptions(params: {
  meta: SessionMeta;
  entries: readonly AttendanceEntry[];
  language: AppLanguage;
  shareUrl?: string;
  roleSortConfig?: RoleSortConfig;
}): SocialCaptionSet {
  const { meta, entries, language, shareUrl = '', roleSortConfig = DEFAULT_ROLE_SORT_CONFIG } = params;
  const isEn = language === 'en';
  const fmt = (n: number) => (isEn ? String(n) : toKhmerDigits(n));

  const title =
    cleanText(meta.reportTitle) ||
    cleanText(meta.title) ||
    (isEn ? 'Meeting / Workshop' : 'កិច្ចប្រជុំ / សិក្ខាសាលា');
  const institutionLines = firstNonEmptyLines(meta.institutionHeader, 2);
  const location = cleanText(meta.reportLocation);
  const dateText = cleanText(meta.date) || cleanText(meta.reportSolarDate);
  const stats = calculateAttendanceStats(entries);
  const roles = calculateRoleSummaries(entries, roleSortConfig).slice(0, 6);
  const summaryLines = firstNonEmptyLines(meta.reportObjectives || meta.reportIntro || meta.meetingReport, 2);
  const outcomeLines = firstNonEmptyLines(meta.reportConclusion || meta.reportStrengths, 2);

  // 1) Official Facebook Report Post
  const officialLines: string[] = [];
  if (institutionLines.length > 0) {
    officialLines.push(`🏛 ${institutionLines.join(' - ')}`);
  }
  officialLines.push(`📌 ${title}`);
  if (dateText) officialLines.push(`📅 ${isEn ? 'Date:' : 'កាលបរិច្ឆេទ៖'} ${dateText}`);
  if (location) officialLines.push(`📍 ${isEn ? 'Venue:' : 'ទីកន្លែង៖'} ${location}`);

  if (stats.total > 0) {
    officialLines.push('');
    officialLines.push(
      isEn
        ? `👥 Total Attendance: ${fmt(stats.total)} participants (Female: ${fmt(stats.female)}, Male: ${fmt(stats.male)})`
        : `👥 សមាសភាពចូលរួមសរុប៖ ${fmt(stats.total)} នាក់ (ស្រី ${fmt(stats.female)} នាក់ · ប្រុស ${fmt(stats.male)} នាក់)`
    );
    roles.forEach((r) => {
      officialLines.push(
        isEn
          ? `  • ${r.role}: ${fmt(r.total)} (F: ${fmt(r.female)})`
          : `  − ${r.role}៖ ${fmt(r.total)} នាក់ (ស្រី ${fmt(r.female)} នាក់)`
      );
    });
  }

  if (summaryLines.length > 0) {
    officialLines.push('');
    officialLines.push(isEn ? '🎯 Summary:' : '🎯 គោលបំណង / សេចក្តីសង្ខេប៖');
    summaryLines.forEach((line) => officialLines.push(line));
  }

  if (outcomeLines.length > 0) {
    officialLines.push('');
    officialLines.push(isEn ? '✅ Key Outcomes:' : '✅ លទ្ធផល និងសេចក្តីសន្និដ្ឋាន៖');
    outcomeLines.forEach((line) => officialLines.push(line));
  }

  officialLines.push('');
  officialLines.push(
    isEn
      ? '#Report #Meeting #Cambodia #Attendance'
      : '#របាយការណ៍ #កិច្ចប្រជុំ #ការងារ #វត្តមានឌីជីថល'
  );

  // 2) Short & Engaging Facebook Caption
  const shortLines: string[] = [`✨ ${title}`];
  const metaPair: string[] = [];
  if (dateText) metaPair.push(`📅 ${dateText}`);
  if (location) metaPair.push(`📍 ${location}`);
  if (metaPair.length > 0) shortLines.push(metaPair.join(' | '));
  if (stats.total > 0) {
    shortLines.push(
      isEn
        ? `👥 Attended by ${fmt(stats.total)} participants (${fmt(stats.female)} female).`
        : `👥 មានអ្នកចូលរួមសរុប ${fmt(stats.total)} នាក់ (ស្រី ${fmt(stats.female)} នាក់)។`
    );
  }
  if (outcomeLines.length > 0) {
    shortLines.push(`✅ ${outcomeLines[0]}`);
  } else if (summaryLines.length > 0) {
    shortLines.push(summaryLines[0]);
  }
  shortLines.push('');
  shortLines.push(isEn ? '#Highlights #TeamWork' : '#សកម្មភាពការងារ #វត្តមានឌីជីថល');

  // 3) Invitation / Check-in Link Post
  const inviteLines: string[] = [
    isEn ? `📢 Invitation & Attendance Registration` : `📢 សូមគោរពអញ្ជើញចូលរួម និងចុះវត្តមាន`,
    `📌 ${title}`,
  ];
  if (dateText) inviteLines.push(`📅 ${isEn ? 'Date:' : 'កាលបរិច្ឆេទ៖'} ${dateText}`);
  if (location) inviteLines.push(`📍 ${isEn ? 'Venue:' : 'ទីកន្លែង៖'} ${location}`);
  if (shareUrl) {
    inviteLines.push('');
    inviteLines.push(isEn ? '👉 Check-in link:' : '👉 តំណភ្ជាប់ចុះវត្តមាន៖');
    inviteLines.push(shareUrl);
  }
  inviteLines.push('');
  inviteLines.push(isEn ? '#Registration #Attendance' : '#ចុះវត្តមាន #កិច្ចប្រជុំ');

  return {
    official: officialLines.join('\n'),
    short: shortLines.join('\n'),
    invite: inviteLines.join('\n'),
  };
}

export function buildSocialImageFileName(
  topic: string,
  kind: 'cover_landscape' | 'cover_square' | 'photo',
  index?: number
): string {
  const safeTopic = sanitizeExportFileName(topic || 'Report', 'Social').slice(0, 48).trim();
  const dateSuffix = getFileDateSuffix();
  if (kind === 'photo') {
    const idxText = String((index ?? 0) + 1).padStart(2, '0');
    return `FB_Photo_${idxText}_${safeTopic}_${dateSuffix}.jpg`;
  }
  const tag = kind === 'cover_square' ? '1080x1080' : '1200x630';
  return `FB_Cover_${tag}_${safeTopic}_${dateSuffix}.png`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  targetW: number,
  targetH: number
) {
  const imgRatio = img.width / img.height;
  const targetRatio = targetW / targetH;
  let drawW = targetW;
  let drawH = targetH;
  let offsetX = 0;
  let offsetY = 0;
  if (imgRatio > targetRatio) {
    drawW = targetH * imgRatio;
    offsetX = (targetW - drawW) / 2;
  } else {
    drawH = targetW / imgRatio;
    offsetY = (targetH - drawH) / 2;
  }
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
}

export async function renderSocialGraphicCanvas(
  canvas: HTMLCanvasElement,
  options: {
    meta: SessionMeta;
    entries: readonly AttendanceEntry[];
    coverPhoto?: AppendixPhoto | null;
    aspect: SocialGraphicAspect;
    language: AppLanguage;
  }
): Promise<void> {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isSquare = options.aspect === 'square';
  const width = isSquare ? 1080 : 1200;
  const height = isSquare ? 1080 : 630;
  canvas.width = width;
  canvas.height = height;

  const isEn = options.language === 'en';
  const fmt = (n: number) => (isEn ? String(n) : toKhmerDigits(n));
  const primaryFont = "'Kantumruy Pro', 'Battambang', system-ui, sans-serif";

  const stats = calculateAttendanceStats(options.entries);
  const title =
    cleanText(options.meta.reportTitle) ||
    cleanText(options.meta.title) ||
    (isEn ? 'Meeting / Workshop Report' : 'របាយការណ៍កិច្ចប្រជុំ');
  const orgLine = firstNonEmptyLines(options.meta.institutionHeader, 1)[0] || '';
  const dateText = cleanText(options.meta.date) || cleanText(options.meta.reportSolarDate);
  const locationText = cleanText(options.meta.reportLocation);

  // Background: cover photo or royal indigo ceremonial gradient
  const img = options.coverPhoto?.dataUrl ? await loadImage(options.coverPhoto.dataUrl) : null;
  if (img) {
    drawCoverImage(ctx, img, width, height);
    const overlay = ctx.createLinearGradient(0, 0, 0, height);
    overlay.addColorStop(0, 'rgba(15, 23, 42, 0.45)');
    overlay.addColorStop(0.45, 'rgba(30, 27, 75, 0.62)');
    overlay.addColorStop(1, 'rgba(15, 23, 42, 0.94)');
    ctx.fillStyle = overlay;
    ctx.fillRect(0, 0, width, height);
  } else {
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, '#1e1b4b');
    bgGrad.addColorStop(0.55, '#312e81');
    bgGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
    ctx.beginPath();
    ctx.arc(width - 100, 90, isSquare ? 260 : 200, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(99, 102, 241, 0.18)';
    ctx.beginPath();
    ctx.arc(90, height - 60, isSquare ? 240 : 180, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Ceremonial top accent strip
  const accentGrad = ctx.createLinearGradient(0, 0, width, 0);
  accentGrad.addColorStop(0, '#f59e0b');
  accentGrad.addColorStop(0.5, '#fbbf24');
  accentGrad.addColorStop(1, '#6366f1');
  ctx.fillStyle = accentGrad;
  ctx.fillRect(0, 0, width, 12);

  const padX = isSquare ? 72 : 68;
  const maxContentW = width - padX * 2;

  // Top Org Kicker
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  if (orgLine) {
    ctx.font = `600 ${isSquare ? 26 : 22}px ${primaryFont}`;
    const orgLines = wrapPosterText(orgLine, maxContentW, (c) => ctx.measureText(c).width, 1);
    ctx.fillStyle = '#fde68a';
    ctx.fillText(orgLines[0] || orgLine, padX, isSquare ? 68 : 48);
  } else {
    ctx.font = `600 ${isSquare ? 24 : 20}px ${primaryFont}`;
    ctx.fillStyle = '#c7d2fe';
    ctx.fillText(isEn ? 'OFFICIAL EVENT SUMMARY' : 'របាយការណ៍សកម្មភាពផ្លូវការ', padX, isSquare ? 68 : 48);
  }

  // Title positioned neatly in lower-middle area
  const titleFontSize = isSquare ? 52 : 42;
  const titleLineH = isSquare ? 74 : 60;
  ctx.font = `700 ${titleFontSize}px ${primaryFont}`;
  const titleLines = wrapPosterText(title, maxContentW, (c) => ctx.measureText(c).width, isSquare ? 4 : 3);
  const titleBlockH = Math.max(1, titleLines.length) * titleLineH;

  const bottomCardH = isSquare ? 132 : 96;
  const bottomY = height - (isSquare ? 72 : 48) - bottomCardH;
  const metaLineH = isSquare ? 42 : 34;
  const metaCount = (dateText ? 1 : 0) + (locationText ? 1 : 0);
  const metaBlockH = metaCount * metaLineH;

  const titleStartY = Math.max(
    isSquare ? 260 : 140,
    bottomY - 34 - metaBlockH - (metaCount > 0 ? 18 : 0) - titleBlockH
  );

  // Subtle gold bar above title
  ctx.fillStyle = '#f59e0b';
  drawRoundedRect(ctx, padX, titleStartY - 26, 86, 8, 4);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${titleFontSize}px ${primaryFont}`;
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, padX, titleStartY + idx * titleLineH);
  });

  // Date & Location metadata lines
  let metaCursorY = titleStartY + titleBlockH + 18;
  ctx.font = `500 ${isSquare ? 28 : 23}px ${primaryFont}`;
  ctx.fillStyle = '#e2e8f0';
  if (dateText) {
    ctx.fillText(`📅 ${dateText}`, padX, metaCursorY);
    metaCursorY += metaLineH;
  }
  if (locationText) {
    const locLines = wrapPosterText(`📍 ${locationText}`, maxContentW, (c) => ctx.measureText(c).width, 1);
    ctx.fillText(locLines[0] || `📍 ${locationText}`, padX, metaCursorY);
  }

  // Bottom frosted stats bar
  ctx.save();
  drawRoundedRect(ctx, padX, bottomY, maxContentW, bottomCardH, 20);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  const midY = bottomY + bottomCardH / 2;
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${isSquare ? 30 : 25}px ${primaryFont}`;
  ctx.fillStyle = '#ffffff';
  if (stats.total > 0) {
    const summaryText = isEn
      ? `Total: ${fmt(stats.total)}  ·  Female: ${fmt(stats.female)}  ·  Male: ${fmt(stats.male)}`
      : `អ្នកចូលរួមសរុប ${fmt(stats.total)} នាក់  ·  ស្រី ${fmt(stats.female)}  ·  ប្រុស ${fmt(stats.male)}`;
    ctx.fillText(summaryText, padX + 30, midY);
  } else {
    ctx.fillText(
      isEn ? 'Digital Attendance & Official Report' : 'ប្រព័ន្ធចុះវត្តមាន និងរបាយការណ៍ផ្លូវការ',
      padX + 30,
      midY
    );
  }
}
