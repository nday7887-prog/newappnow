import QRCode from 'qrcode';
import type { AppLanguage } from '../types/attendance';
import { getFileDateSuffix, sanitizeExportFileName } from './attendanceLogic';
import { UI_COPY } from './i18n';

export interface QrPosterOptions {
  shareUrl: string;
  topic: string;
  roomName: string;
  sessionId: string;
  eventDate?: string;
  language: AppLanguage;
}

export function wrapPosterText(
  text: string,
  maxWidth: number,
  measureText: (candidate: string) => number,
  maxLines = 4
): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  const pushCharWrapped = (segment: string) => {
    let chunk = '';
    for (const ch of segment) {
      const next = chunk + ch;
      if (chunk && measureText(next) > maxWidth) {
        lines.push(chunk);
        chunk = ch;
        if (lines.length >= maxLines) return;
      } else {
        chunk = next;
      }
    }
    if (chunk && lines.length < maxLines) {
      current = chunk;
    } else {
      current = '';
    }
  };

  for (const word of words) {
    if (lines.length >= maxLines) break;
    const candidate = current ? `${current} ${word}` : word;
    if (measureText(candidate) <= maxWidth) {
      current = candidate;
    } else if (current) {
      lines.push(current);
      current = '';
      if (lines.length >= maxLines) break;
      if (measureText(word) <= maxWidth) {
        current = word;
      } else {
        pushCharWrapped(word);
      }
    } else {
      pushCharWrapped(word);
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  return lines.slice(0, maxLines);
}

export function buildQrPosterFileName(options: {
  topic: string;
  roomName: string;
  sessionId: string;
  language: AppLanguage;
}): string {
  const fallbackTopic = options.language === 'en' ? 'Attendance' : 'ចុះវត្តមាន';
  const safeTopic = sanitizeExportFileName(options.topic, fallbackTopic).slice(0, 60).trim();
  const safeRoom = sanitizeExportFileName(options.roomName || options.sessionId, options.sessionId)
    .slice(0, 32)
    .trim();
  const dateSuffix = getFileDateSuffix();
  return `QR_${safeTopic}_${safeRoom}_${dateSuffix}.png`;
}

function drawRoundedRectPath(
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

function drawCornerBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  length: number,
  radius: number
) {
  ctx.save();
  ctx.strokeStyle = '#4f46e5';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Top-left
  ctx.beginPath();
  ctx.moveTo(x, y + length);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.lineTo(x + length, y);
  ctx.stroke();

  // Top-right
  ctx.beginPath();
  ctx.moveTo(x + w - length, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + length);
  ctx.stroke();

  // Bottom-left
  ctx.beginPath();
  ctx.moveTo(x, y + h - length);
  ctx.lineTo(x, y + h - radius);
  ctx.quadraticCurveTo(x, y + h, x + radius, y + h);
  ctx.lineTo(x + length, y + h);
  ctx.stroke();

  // Bottom-right
  ctx.beginPath();
  ctx.moveTo(x + w - length, y + h);
  ctx.lineTo(x + w - radius, y + h);
  ctx.quadraticCurveTo(x + w, y + h, x + w, y + h - radius);
  ctx.lineTo(x + w, y + h - length);
  ctx.stroke();

  ctx.restore();
}

export async function renderQrPosterCanvas(
  canvas: HTMLCanvasElement,
  options: QrPosterOptions
): Promise<void> {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const t = UI_COPY[options.language];
  const primaryFont = "'Kantumruy Pro', 'Battambang', system-ui, sans-serif";
  const monoFont = "'JetBrains Mono', ui-monospace, monospace";

  const width = 960;
  const outerPad = 48;
  const cardX = outerPad;
  const cardY = outerPad;
  const cardW = width - outerPad * 2;
  const headerH = 148;
  const contentMaxW = cardW - 112;

  const resolvedTopic =
    options.topic.trim() ||
    (options.language === 'en' ? t.defaultSessionTitle : 'បញ្ជីវត្តមានអ្នកចូលរួមកិច្ចប្រជុំ');
  const resolvedRoom = options.roomName.trim() || options.sessionId;
  const dateText = (options.eventDate || '').trim();

  // Measure wrapped topic & room lines before sizing canvas height
  ctx.font = `700 34px ${primaryFont}`;
  const topicLines = wrapPosterText(
    resolvedTopic,
    contentMaxW,
    (candidate) => ctx.measureText(candidate).width,
    3
  );

  ctx.font = `700 26px ${primaryFont}`;
  const roomLines = wrapPosterText(
    resolvedRoom,
    contentMaxW - 56,
    (candidate) => ctx.measureText(candidate).width,
    2
  );

  const topicLineH = 48;
  const topicBlockH = Math.max(1, topicLines.length) * topicLineH;
  const dateBlockH = dateText ? 34 : 0;
  const qrBoxSize = 460;
  const roomLineH = 36;
  const roomBoxH = 88 + Math.max(1, roomLines.length) * roomLineH + (resolvedRoom !== options.sessionId ? 26 : 0);
  const footerH = 72;

  const cardH =
    headerH +
    46 + // top padding below header
    28 + // topic kicker
    topicBlockH +
    dateBlockH +
    36 + // gap before QR box
    qrBoxSize +
    38 + // gap before room card
    roomBoxH +
    footerH;

  const totalHeight = outerPad * 2 + cardH;

  canvas.width = width;
  canvas.height = totalHeight;

  // Background gradient canvas
  const bgGrad = ctx.createLinearGradient(0, 0, width, totalHeight);
  bgGrad.addColorStop(0, '#eef2ff');
  bgGrad.addColorStop(0.5, '#f8fafc');
  bgGrad.addColorStop(1, '#e0e7ff');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, totalHeight);

  // Subtle decorative corner glow behind poster
  ctx.save();
  ctx.fillStyle = 'rgba(79, 70, 229, 0.06)';
  ctx.beginPath();
  ctx.arc(width - 60, 80, 180, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(70, totalHeight - 80, 160, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Main Poster Card shadow + surface
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.14)';
  ctx.shadowBlur = 38;
  ctx.shadowOffsetY = 16;
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  // Crisp 1.5px card border
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Clip header banner to top rounded corners
  ctx.save();
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.clip();

  const headerGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + headerH);
  headerGrad.addColorStop(0, '#1e1b4b');
  headerGrad.addColorStop(0.55, '#312e81');
  headerGrad.addColorStop(1, '#4338ca');
  ctx.fillStyle = headerGrad;
  ctx.fillRect(cardX, cardY, cardW, headerH);

  // Subtle gold ceremonial bottom accent strip
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(cardX, cardY + headerH - 6, cardW, 6);

  // Header brand + scan prompt
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#c7d2fe';
  ctx.font = `600 18px ${primaryFont}`;
  ctx.fillText(t.brandTitle, width / 2, cardY + 48);

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 30px ${primaryFont}`;
  ctx.fillText(t.qrPosterBannerTitle, width / 2, cardY + 96);

  ctx.restore();

  // Topic Kicker & Meeting Topic Title
  let cursorY = cardY + headerH + 46;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#4f46e5';
  ctx.font = `700 17px ${primaryFont}`;
  ctx.fillText(t.qrPosterTopicHeading, width / 2, cursorY);
  cursorY += 28;

  ctx.fillStyle = '#0f172a';
  ctx.font = `700 34px ${primaryFont}`;
  topicLines.forEach((line, idx) => {
    ctx.fillText(line, width / 2, cursorY + idx * topicLineH);
  });
  cursorY += topicBlockH;

  if (dateText) {
    ctx.fillStyle = '#475569';
    ctx.font = `500 20px ${primaryFont}`;
    ctx.fillText(dateText, width / 2, cursorY + 4);
    cursorY += dateBlockH;
  }

  cursorY += 36;

  // QR Frame Card + Corner Brackets
  const qrFrameX = (width - qrBoxSize) / 2;
  const qrFrameY = cursorY;

  ctx.save();
  ctx.shadowColor = 'rgba(79, 70, 229, 0.12)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  drawRoundedRectPath(ctx, qrFrameX, qrFrameY, qrBoxSize, qrBoxSize, 26);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  drawRoundedRectPath(ctx, qrFrameX, qrFrameY, qrBoxSize, qrBoxSize, 26);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Generate crisp offscreen QR canvas with generous quiet zone and Level H ECC
  const qrSize = qrBoxSize - 48;
  const qrOffscreen = document.createElement('canvas');
  await QRCode.toCanvas(qrOffscreen, options.shareUrl, {
    width: qrSize,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });

  ctx.drawImage(qrOffscreen, qrFrameX + 24, qrFrameY + 24, qrSize, qrSize);
  drawCornerBrackets(ctx, qrFrameX + 10, qrFrameY + 10, qrBoxSize - 20, qrBoxSize - 20, 44, 18);

  cursorY = qrFrameY + qrBoxSize + 38;

  // Room Name Card
  const roomCardX = cardX + 56;
  const roomCardW = cardW - 112;
  drawRoundedRectPath(ctx, roomCardX, cursorY, roomCardW, roomBoxH, 20);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Small indigo top accent bar inside room card
  ctx.save();
  drawRoundedRectPath(ctx, roomCardX, cursorY, roomCardW, roomBoxH, 20);
  ctx.clip();
  ctx.fillStyle = '#4f46e5';
  ctx.fillRect(roomCardX, cursorY, 8, roomBoxH);
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#4f46e5';
  ctx.font = `700 17px ${primaryFont}`;
  ctx.fillText(t.qrPosterRoomHeading, width / 2, cursorY + 22);

  ctx.fillStyle = '#0f172a';
  ctx.font = `700 26px ${primaryFont}`;
  roomLines.forEach((line, idx) => {
    ctx.fillText(line, width / 2, cursorY + 52 + idx * roomLineH);
  });

  if (resolvedRoom !== options.sessionId) {
    ctx.fillStyle = '#64748b';
    ctx.font = `500 16px ${monoFont}`;
    ctx.fillText(
      `${t.roomCodeLabel} ${options.sessionId}`,
      width / 2,
      cursorY + 56 + roomLines.length * roomLineH
    );
  }

  cursorY += roomBoxH;

  // Footer Scan Guidance
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#475569';
  ctx.font = `500 18px ${primaryFont}`;
  ctx.fillText(t.qrPosterScanNote, width / 2, cursorY + footerH / 2);
}
