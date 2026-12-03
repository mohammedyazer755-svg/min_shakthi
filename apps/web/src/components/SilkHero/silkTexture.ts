import * as THREE from 'three';

export interface MeasuredRect {
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize?: number;
  lineHeight?: number;
  letterSpacing?: number;
}

export interface SilkHeroLayoutMetrics {
  containerWidth: number;
  containerHeight: number;
  navCapabilities?: MeasuredRect;
  navPreview?: MeasuredRect;
  brandTitle?: MeasuredRect;
  brandSub?: MeasuredRect;
  statusBadge?: MeasuredRect;
  navSignIn?: MeasuredRect;
  navbar?: MeasuredRect;
  eyebrow?: MeasuredRect;
  headline1?: MeasuredRect;
  headline2?: MeasuredRect;
  subtitle?: MeasuredRect;
  ctaExplore?: MeasuredRect;
  ctaSignIn?: MeasuredRect;
  cap1?: MeasuredRect;
  cap2?: MeasuredRect;
  cap3?: MeasuredRect;
  arch?: MeasuredRect;
}

const SERIF_FONT = '"Playfair Display", Georgia, "Times New Roman", serif';
const SANS_FONT = '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rTopLeft: number,
  rTopRight = rTopLeft,
  rBottomRight = rTopLeft,
  rBottomLeft = rTopLeft
): void {
  ctx.beginPath();
  ctx.moveTo(x + rTopLeft, y);
  ctx.lineTo(x + w - rTopRight, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rTopRight);
  ctx.lineTo(x + w, y + h - rBottomRight);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rBottomRight, y + h);
  ctx.lineTo(x + rBottomLeft, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rBottomLeft);
  ctx.lineTo(x, y + rTopLeft);
  ctx.quadraticCurveTo(x, y, x + rTopLeft, y);
  ctx.closePath();
}

function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  letterSpacingPx: number,
  align: 'left' | 'center' | 'right' = 'left'
): void {
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalWidth =
    widths.reduce((acc, w) => acc + w, 0) + Math.max(0, chars.length - 1) * letterSpacingPx;

  let cursorX = x;
  if (align === 'center') cursorX = x - totalWidth * 0.5;
  else if (align === 'right') cursorX = x - totalWidth;

  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i]!, cursorX, y);
    cursorX += widths[i]! + letterSpacingPx;
  }
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): void {
  const words = text.split(/\s+/);
  let line = '';
  let currentY = y;

  for (let i = 0; i < words.length; i++) {
    const candidate = line ? `${line} ${words[i]}` : words[i]!;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      ctx.fillText(line, x, currentY);
      line = words[i]!;
      currentY += lineHeight;
    } else {
      line = candidate;
    }
  }
  if (line) {
    ctx.fillText(line, x, currentY);
  }
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = w / Math.max(1, h);

  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio;
    sx = (img.naturalWidth - sw) * 0.5;
  } else {
    sh = img.naturalWidth / boxRatio;
    sy = (img.naturalHeight - sh) * 0.5;
  }

  // Slight 3.5% inner crop so pre-baked pale arch corners blend cleanly with clip path
  const zoomMarginX = sw * 0.035;
  const zoomMarginY = sh * 0.035;
  ctx.drawImage(
    img,
    sx + zoomMarginX,
    sy + zoomMarginY,
    sw - zoomMarginX * 2,
    sh - zoomMarginY * 2,
    x,
    y,
    w,
    h
  );
}

function drawCapabilityIcon(
  ctx: CanvasRenderingContext2D,
  kind: 'pulse' | 'layers' | 'trend',
  cx: number,
  cy: number,
  color: string
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.45;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (kind === 'pulse') {
    ctx.beginPath();
    ctx.moveTo(cx - 5.5, cy);
    ctx.lineTo(cx - 2.8, cy);
    ctx.lineTo(cx - 1.1, cy - 4);
    ctx.lineTo(cx + 1.1, cy + 4);
    ctx.lineTo(cx + 2.8, cy);
    ctx.lineTo(cx + 5.5, cy);
    ctx.stroke();
  } else if (kind === 'layers') {
    ctx.beginPath();
    ctx.moveTo(cx, cy - 4.5);
    ctx.lineTo(cx + 5, cy - 1.8);
    ctx.lineTo(cx, cy + 0.8);
    ctx.lineTo(cx - 5, cy - 1.8);
    ctx.closePath();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - 5, cy + 1.4);
    ctx.lineTo(cx, cy + 4);
    ctx.lineTo(cx + 5, cy + 1.4);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(cx - 5.2, cy + 3.2);
    ctx.lineTo(cx - 1.6, cy - 0.5);
    ctx.lineTo(cx + 0.8, cy + 1.6);
    ctx.lineTo(cx + 5.2, cy - 3.2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx + 2.2, cy - 3.2);
    ctx.lineTo(cx + 5.2, cy - 3.2);
    ctx.lineTo(cx + 5.2, cy - 0.2);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Renders the synchronized editorial MIN-SAKTHI hero layout onto a high-DPI
 * CanvasTexture matching the measured DOM coordinates 1:1.
 */
export function paintSilkHeroTexture(
  canvas: HTMLCanvasElement,
  metrics: SilkHeroLayoutMetrics,
  heroImg: HTMLImageElement | null,
  hoveredId: string | null
): boolean {
  const { containerWidth, containerHeight } = metrics;
  if (containerWidth <= 0 || containerHeight <= 0) return false;

  const targetWidth = Math.min(3072, Math.max(1280, Math.round(containerWidth * 2.2)));
  const scale = targetWidth / containerWidth;
  const targetHeight = Math.max(640, Math.round(containerHeight * scale));

  let resized = false;
  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    resized = true;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, targetWidth, targetHeight);
  ctx.save();
  ctx.scale(scale, scale);

  // 1. Luminous Warm Ivory Silk Base (#FFF8F1 -> #FFF4E9 -> #F7E2D8)
  const bgGrad = ctx.createLinearGradient(0, 0, containerWidth, containerHeight);
  bgGrad.addColorStop(0, '#FFF9F2');
  bgGrad.addColorStop(0.55, '#FFF4E9');
  bgGrad.addColorStop(1, '#F8E3D9');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, containerWidth, containerHeight);

  // Warm studio pearl highlight on upper-left editorial field
  const glowGrad = ctx.createRadialGradient(
    containerWidth * 0.22,
    containerHeight * 0.34,
    24,
    containerWidth * 0.22,
    containerHeight * 0.34,
    containerWidth * 0.62
  );
  glowGrad.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
  glowGrad.addColorStop(1, 'rgba(255, 244, 233, 0)');
  ctx.fillStyle = glowGrad;
  ctx.fillRect(0, 0, containerWidth, containerHeight);

  // Delicate silk-rose warmth near lower-right arch border
  const roseGlow = ctx.createRadialGradient(
    containerWidth * 0.85,
    containerHeight * 0.82,
    10,
    containerWidth * 0.85,
    containerHeight * 0.82,
    containerWidth * 0.45
  );
  roseGlow.addColorStop(0, 'rgba(232, 183, 177, 0.22)');
  roseGlow.addColorStop(1, 'rgba(232, 183, 177, 0)');
  ctx.fillStyle = roseGlow;
  ctx.fillRect(0, 0, containerWidth, containerHeight);

  // Ultra-subtle woven silk horizontal sheen
  ctx.strokeStyle = 'rgba(128, 29, 56, 0.015)';
  ctx.lineWidth = 1;
  for (let y = 12; y < containerHeight; y += 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(containerWidth, y);
    ctx.stroke();
  }

  // 2. Top Navigation Bar
  if (metrics.navbar) {
    ctx.strokeStyle = 'rgba(36, 26, 27, 0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(48, metrics.navbar.y + metrics.navbar.height);
    ctx.lineTo(containerWidth - 48, metrics.navbar.y + metrics.navbar.height);
    ctx.stroke();
  }

  ctx.textBaseline = 'middle';

  const drawNavLink = (rect: MeasuredRect | undefined, label: string, id: string) => {
    if (!rect || rect.width <= 0) return;
    const isHover = hoveredId === id;
    ctx.font = `500 ${rect.fontSize ?? 13}px ${SANS_FONT}`;
    ctx.fillStyle = isHover ? '#801D38' : '#4C393B';
    ctx.textAlign = 'left';
    ctx.fillText(label, rect.x, rect.y + rect.height * 0.5);
    if (isHover) {
      ctx.strokeStyle = '#801D38';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(rect.x, rect.y + rect.height - 2);
      ctx.lineTo(rect.x + rect.width, rect.y + rect.height - 2);
      ctx.stroke();
    }
  };

  drawNavLink(metrics.navCapabilities, 'Capabilities', 'nav-benefits');
  drawNavLink(metrics.navPreview, 'Preview', 'nav-preview');

  if (metrics.brandTitle) {
    const r = metrics.brandTitle;
    ctx.font = `600 ${r.fontSize ?? 18}px ${SERIF_FONT}`;
    ctx.fillStyle = '#241A1B';
    ctx.textAlign = 'left';
    const align = containerWidth <= 768 ? 'left' : 'center';
    const anchorX = align === 'left' ? r.x : r.x + r.width * 0.5;
    drawTrackedText(
      ctx,
      'MIN-SAKTHI',
      anchorX,
      r.y + r.height * 0.5,
      r.letterSpacing ?? 4.6,
      align
    );
  }

  if (metrics.brandSub) {
    const r = metrics.brandSub;
    ctx.font = `600 ${r.fontSize ?? 8.5}px ${SANS_FONT}`;
    ctx.fillStyle = '#801D38';
    ctx.textAlign = 'left';
    const align = containerWidth <= 768 ? 'left' : 'center';
    const anchorX = align === 'left' ? r.x : r.x + r.width * 0.5;
    drawTrackedText(
      ctx,
      'BY ISWIFTPRO ELECTRONICS',
      anchorX,
      r.y + r.height * 0.5,
      r.letterSpacing ?? 1.8,
      align
    );
  }

  if (metrics.statusBadge && metrics.statusBadge.width > 0) {
    const r = metrics.statusBadge;
    ctx.fillStyle = '#7D8955';
    ctx.beginPath();
    ctx.arc(r.x + 6, r.y + r.height * 0.5, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = `500 ${r.fontSize ?? 12}px ${SANS_FONT}`;
    ctx.fillStyle = '#4E3C3E';
    ctx.textAlign = 'left';
    ctx.fillText('Secure access', r.x + 15, r.y + r.height * 0.5);
  }

  if (metrics.navSignIn) {
    const r = metrics.navSignIn;
    const isHover = hoveredId === 'nav-signin';
    drawRoundedRectPath(ctx, r.x, r.y, r.width, r.height, r.height * 0.5);
    ctx.fillStyle = isHover ? '#801D38' : 'rgba(128, 29, 56, 0.08)';
    ctx.fill();
    ctx.strokeStyle = isHover ? '#801D38' : 'rgba(128, 29, 56, 0.38)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `600 ${r.fontSize ?? 12.5}px ${SANS_FONT}`;
    ctx.fillStyle = isHover ? '#FFF4E9' : '#241A1B';
    ctx.textAlign = 'center';
    ctx.fillText('Sign In', r.x + r.width * 0.5, r.y + r.height * 0.5 + 0.5);
  }

  // 3. Left Editorial Copy & CTAs
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  if (metrics.eyebrow) {
    const r = metrics.eyebrow;
    ctx.font = `600 ${r.fontSize ?? 11}px ${SANS_FONT}`;
    ctx.fillStyle = '#801D38';
    drawTrackedText(ctx, 'INTELLIGENT ENERGY MANAGEMENT', r.x, r.y + 1, r.letterSpacing ?? 2.2, 'left');
  }

  if (metrics.headline1) {
    const r = metrics.headline1;
    const fontSize = r.fontSize ?? 66;
    const lineHeight = r.lineHeight ?? fontSize * 1.02;
    ctx.font = `500 ${fontSize}px ${SERIF_FONT}`;
    ctx.fillStyle = '#241A1B';
    drawWrappedText(ctx, 'Every watt counts.', r.x, r.y, r.width + 6, lineHeight);
  }

  if (metrics.headline2) {
    const r = metrics.headline2;
    const fontSize = r.fontSize ?? 66;
    const lineHeight = r.lineHeight ?? fontSize * 1.02;
    ctx.font = `italic 500 ${fontSize}px ${SERIF_FONT}`;
    ctx.fillStyle = '#801D38';
    drawWrappedText(ctx, 'Make it smarter.', r.x, r.y, r.width + 6, lineHeight);
  }

  if (metrics.subtitle) {
    const r = metrics.subtitle;
    const fontSize = r.fontSize ?? 15.5;
    const lineHeight = r.lineHeight ?? fontSize * 1.55;
    ctx.font = `400 ${fontSize}px ${SANS_FONT}`;
    ctx.fillStyle = '#4C3B3D';
    drawWrappedText(
      ctx,
      'Monitor, understand and optimize your electricity consumption with real-time energy intelligence built for modern businesses.',
      r.x,
      r.y,
      r.width,
      lineHeight
    );
  }

  if (metrics.ctaExplore) {
    const r = metrics.ctaExplore;
    const isHover = hoveredId === 'cta-explore';
    drawRoundedRectPath(ctx, r.x, r.y, r.width, r.height, r.height * 0.5);
    ctx.fillStyle = isHover ? '#631329' : '#801D38';
    ctx.fill();

    ctx.font = `600 ${r.fontSize ?? 13.5}px ${SANS_FONT}`;
    ctx.fillStyle = '#FFF4E9';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Explore the Platform', r.x + r.width * 0.5, r.y + r.height * 0.5 + 0.5);
  }

  if (metrics.ctaSignIn) {
    const r = metrics.ctaSignIn;
    const isHover = hoveredId === 'cta-signin';
    ctx.font = `600 ${r.fontSize ?? 13.5}px ${SANS_FONT}`;
    ctx.fillStyle = isHover ? '#801D38' : '#241A1B';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Sign In  →', r.x, r.y + r.height * 0.5);

    ctx.strokeStyle = isHover ? '#801D38' : 'rgba(36, 26, 27, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(r.x, r.y + r.height - 5);
    ctx.lineTo(r.x + r.width - 20, r.y + r.height - 5);
    ctx.stroke();
  }

  // 4. Refined Product Capability Indicators
  const drawCapability = (
    rect: MeasuredRect | undefined,
    label: string,
    iconKind: 'pulse' | 'layers' | 'trend',
    accent: string
  ) => {
    if (!rect || rect.width <= 0) return;
    const badgeSize = 24;
    const cx = rect.x + badgeSize * 0.5;
    const cy = rect.y + rect.height * 0.5;

    ctx.fillStyle = 'rgba(128, 29, 56, 0.06)';
    ctx.beginPath();
    ctx.arc(cx, cy, badgeSize * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(128, 29, 56, 0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();

    drawCapabilityIcon(ctx, iconKind, cx, cy, accent);

    ctx.font = `500 ${rect.fontSize ?? 12.5}px ${SANS_FONT}`;
    ctx.fillStyle = '#241A1B';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, rect.x + badgeSize + 10, cy + 0.5);
  };

  drawCapability(metrics.cap1, 'Real-time monitoring', 'pulse', '#7D8955');
  drawCapability(metrics.cap2, 'Five-channel telemetry', 'layers', '#801D38');
  drawCapability(metrics.cap3, 'Intelligent energy analytics', 'trend', '#241A1B');

  // 5. Right Arched Energy Hardware & Telemetry Composition
  if (metrics.arch && metrics.arch.width > 0 && metrics.arch.height > 0) {
    const r = metrics.arch;
    const archTopRadius = r.width * 0.5;
    const bottomRadius = 14;

    ctx.save();
    drawRoundedRectPath(
      ctx,
      r.x,
      r.y,
      r.width,
      r.height,
      archTopRadius,
      archTopRadius,
      bottomRadius,
      bottomRadius
    );
    ctx.clip();

    if (heroImg && heroImg.complete && heroImg.naturalWidth > 0) {
      drawCoverImage(ctx, heroImg, r.x, r.y, r.width, r.height);
    } else {
      const placeholderGrad = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.height);
      placeholderGrad.addColorStop(0, '#801D38');
      placeholderGrad.addColorStop(1, '#241A1B');
      ctx.fillStyle = placeholderGrad;
      ctx.fillRect(r.x, r.y, r.width, r.height);
    }
    ctx.restore();

    drawRoundedRectPath(
      ctx,
      r.x,
      r.y,
      r.width,
      r.height,
      archTopRadius,
      archTopRadius,
      bottomRadius,
      bottomRadius
    );
    ctx.strokeStyle = 'rgba(128, 29, 56, 0.18)';
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }

  ctx.restore();
  return resized;
}

/**
 * Generates a fine tileable silk-twill bump texture for grazing sheen highlights.
 */
export function createSilkWeaveBumpTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const warp = Math.sin((x / size) * Math.PI * 32) * 0.5 + 0.5;
      const weft = Math.sin(((y + x * 0.5) / size) * Math.PI * 32) * 0.5 + 0.5;
      const val = Math.round((warp * 0.55 + weft * 0.45) * 255);
      const idx = (y * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(16, 10);
  texture.needsUpdate = true;
  return texture;
}
