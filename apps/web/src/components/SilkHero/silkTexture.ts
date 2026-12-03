import * as THREE from 'three';

export interface MeasuredRect {
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize?: number;
  lineHeight?: number;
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
  swatches?: MeasuredRect;
  swatchCaptionTitle?: MeasuredRect;
  swatchCaptionSub?: MeasuredRect;
  arch?: MeasuredRect;
  archSeal?: MeasuredRect;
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
    sy = (img.naturalHeight - sh) * 0.42;
  }

  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

/**
 * Renders the synchronized editorial MIN-SAKTHI hero layout onto a high-DPI
 * CanvasTexture matching the measured DOM coordinates 1:1.
 */
export function paintSilkHeroTexture(
  canvas: HTMLCanvasElement,
  metrics: SilkHeroLayoutMetrics,
  pavilionImg: HTMLImageElement | null,
  hoveredId: string | null
): void {
  const { containerWidth, containerHeight } = metrics;
  if (containerWidth <= 0 || containerHeight <= 0) return;

  const targetWidth = Math.min(2048, Math.max(1024, Math.round(containerWidth * 1.6)));
  const scale = targetWidth / containerWidth;
  const targetHeight = Math.max(640, Math.round(containerHeight * scale));

  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(scale, scale);

  // 1. Base silk-cream fabric gradient (#F7EDE6 -> #F5E8DF -> #EEDDD2)
  const bgGrad = ctx.createLinearGradient(0, 0, containerWidth, containerHeight);
  bgGrad.addColorStop(0, '#F8EFE8');
  bgGrad.addColorStop(0.52, '#F5E8DF');
  bgGrad.addColorStop(1, '#EEDBD0');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, containerWidth, containerHeight);

  // Soft warm studio radial lift on left editorial zone
  const glowGrad = ctx.createRadialGradient(
    containerWidth * 0.24,
    containerHeight * 0.36,
    20,
    containerWidth * 0.24,
    containerHeight * 0.36,
    containerWidth * 0.65
  );
  glowGrad.addColorStop(0, 'rgba(255, 252, 249, 0.55)');
  glowGrad.addColorStop(1, 'rgba(245, 232, 223, 0)');
  ctx.fillStyle = glowGrad;
  ctx.fillRect(0, 0, containerWidth, containerHeight);

  // Ultra-subtle silk thread micro-striation
  ctx.strokeStyle = 'rgba(97, 44, 59, 0.018)';
  ctx.lineWidth = 1;
  for (let y = 12; y < containerHeight; y += 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(containerWidth, y);
    ctx.stroke();
  }

  // 2. Top Navigation Bar
  if (metrics.navbar) {
    ctx.strokeStyle = 'rgba(48, 37, 34, 0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(32, metrics.navbar.y + metrics.navbar.height);
    ctx.lineTo(containerWidth - 32, metrics.navbar.y + metrics.navbar.height);
    ctx.stroke();
  }

  ctx.textBaseline = 'middle';

  const drawNavLink = (rect: MeasuredRect | undefined, label: string, id: string) => {
    if (!rect || rect.width <= 0) return;
    const isHover = hoveredId === id;
    ctx.font = `500 ${rect.fontSize ?? 13}px ${SANS_FONT}`;
    ctx.fillStyle = isHover ? '#612C3B' : '#4C3D39';
    ctx.textAlign = 'left';
    ctx.fillText(label, rect.x, rect.y + rect.height * 0.5);
    if (isHover) {
      ctx.strokeStyle = '#612C3B';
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
    ctx.font = `500 ${metrics.brandTitle.fontSize ?? 18}px ${SERIF_FONT}`;
    ctx.fillStyle = '#302522';
    ctx.textAlign = 'left';
    drawTrackedText(
      ctx,
      'MIN-SAKTHI',
      metrics.brandTitle.x + metrics.brandTitle.width * 0.5,
      metrics.brandTitle.y + metrics.brandTitle.height * 0.5,
      5.5,
      'center'
    );
  }

  if (metrics.brandSub) {
    ctx.font = `600 ${metrics.brandSub.fontSize ?? 9}px ${SANS_FONT}`;
    ctx.fillStyle = '#805A5E';
    ctx.textAlign = 'left';
    drawTrackedText(
      ctx,
      'ENERGY INTELLIGENCE V2',
      metrics.brandSub.x + metrics.brandSub.width * 0.5,
      metrics.brandSub.y + metrics.brandSub.height * 0.5,
      2.6,
      'center'
    );
  }

  if (metrics.statusBadge && metrics.statusBadge.width > 0) {
    const r = metrics.statusBadge;
    ctx.fillStyle = '#989D7D';
    ctx.beginPath();
    ctx.arc(r.x + 6, r.y + r.height * 0.5, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = `500 ${r.fontSize ?? 12}px ${SANS_FONT}`;
    ctx.fillStyle = '#5C4B46';
    ctx.textAlign = 'left';
    ctx.fillText('Secure access', r.x + 15, r.y + r.height * 0.5);
  }

  if (metrics.navSignIn) {
    const r = metrics.navSignIn;
    const isHover = hoveredId === 'nav-signin';
    drawRoundedRectPath(ctx, r.x, r.y, r.width, r.height, r.height * 0.5);
    ctx.fillStyle = isHover ? '#612C3B' : 'rgba(97, 44, 59, 0.08)';
    ctx.fill();
    ctx.strokeStyle = isHover ? '#612C3B' : 'rgba(97, 44, 59, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `600 ${r.fontSize ?? 12.5}px ${SANS_FONT}`;
    ctx.fillStyle = isHover ? '#F5E8DF' : '#302522';
    ctx.textAlign = 'center';
    ctx.fillText('Sign In', r.x + r.width * 0.5, r.y + r.height * 0.5 + 0.5);
  }

  // 3. Left Editorial Copy & CTAs
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  if (metrics.eyebrow) {
    const r = metrics.eyebrow;
    ctx.font = `600 ${r.fontSize ?? 11}px ${SANS_FONT}`;
    ctx.fillStyle = '#7D4754';
    drawTrackedText(ctx, 'ENERGY INTELLIGENCE · V2', r.x, r.y + 1, 2.8, 'left');
  }

  if (metrics.headline1) {
    const r = metrics.headline1;
    ctx.font = `500 ${r.fontSize ?? 72}px ${SERIF_FONT}`;
    ctx.fillStyle = '#302522';
    ctx.fillText('Energy,', r.x, r.y);
  }

  if (metrics.headline2) {
    const r = metrics.headline2;
    ctx.font = `italic 500 ${r.fontSize ?? 72}px ${SERIF_FONT}`;
    ctx.fillStyle = '#7B3547';
    ctx.fillText('reimagined.', r.x, r.y);
  }

  if (metrics.subtitle) {
    const r = metrics.subtitle;
    const fontSize = r.fontSize ?? 15.5;
    const lineHeight = r.lineHeight ?? fontSize * 1.55;
    ctx.font = `400 ${fontSize}px ${SANS_FONT}`;
    ctx.fillStyle = '#5B4944';
    drawWrappedText(
      ctx,
      'Intelligent energy monitoring for a more efficient, connected and sustainable world.',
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
    ctx.fillStyle = isHover ? '#4A1D2A' : '#612C3B';
    ctx.fill();

    ctx.font = `700 ${r.fontSize ?? 13.5}px ${SANS_FONT}`;
    ctx.fillStyle = '#FFF9F5';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Explore the Platform', r.x + r.width * 0.5, r.y + r.height * 0.5 + 0.5);
  }

  if (metrics.ctaSignIn) {
    const r = metrics.ctaSignIn;
    const isHover = hoveredId === 'cta-signin';
    ctx.font = `500 ${r.fontSize ?? 13.5}px ${SANS_FONT}`;
    ctx.fillStyle = isHover ? '#612C3B' : '#302522';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Sign In  →', r.x, r.y + r.height * 0.5);

    ctx.strokeStyle = isHover ? '#612C3B' : 'rgba(48, 37, 34, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(r.x, r.y + r.height - 6);
    ctx.lineTo(r.x + r.width - 20, r.y + r.height - 6);
    ctx.stroke();
  }

  // 4. Subtle Telemetry Palette Swatches & Architecture Tag
  if (metrics.swatches) {
    const r = metrics.swatches;
    const swatchColors = ['#F5E8DF', '#D9B6B1', '#612C3B', '#989D7D'];
    const radius = 11;
    const gap = 30;
    const cy = r.y + radius + 2;

    for (let i = 0; i < swatchColors.length; i++) {
      const cx = r.x + radius + i * gap;
      if (i === 0) {
        ctx.strokeStyle = '#302522';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(cx, cy, radius + 3.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = swatchColors[i]!;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
      if (i === 0) {
        ctx.strokeStyle = 'rgba(48, 37, 34, 0.16)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  if (metrics.swatchCaptionTitle) {
    const r = metrics.swatchCaptionTitle;
    ctx.font = `600 ${r.fontSize ?? 12.5}px ${SANS_FONT}`;
    ctx.fillStyle = '#302522';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('5-Channel Edge Ingestion', r.x, r.y);
  }

  if (metrics.swatchCaptionSub) {
    const r = metrics.swatchCaptionSub;
    ctx.font = `400 ${r.fontSize ?? 11.5}px ${SANS_FONT}`;
    ctx.fillStyle = '#6D5A54';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('ESP32 · Sub-second · Civil Sync', r.x, r.y);
  }

  // 5. Right Arched Architectural Energy Composition
  if (metrics.arch && metrics.arch.width > 0 && metrics.arch.height > 0) {
    const r = metrics.arch;
    const archTopRadius = r.width * 0.5;
    const bottomRadius = 10;

    ctx.save();
    drawRoundedRectPath(ctx, r.x, r.y, r.width, r.height, archTopRadius, archTopRadius, bottomRadius, bottomRadius);
    ctx.clip();

    if (pavilionImg && pavilionImg.complete && pavilionImg.naturalWidth > 0) {
      drawCoverImage(ctx, pavilionImg, r.x, r.y, r.width, r.height);
      // Warm editorial tone glaze for harmonious silk integration
      const glaze = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.height);
      glaze.addColorStop(0, 'rgba(245, 232, 223, 0.05)');
      glaze.addColorStop(1, 'rgba(48, 37, 34, 0.18)');
      ctx.fillStyle = glaze;
      ctx.fillRect(r.x, r.y, r.width, r.height);
    } else {
      const placeholderGrad = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.height);
      placeholderGrad.addColorStop(0, '#D9C3B4');
      placeholderGrad.addColorStop(1, '#989D7D');
      ctx.fillStyle = placeholderGrad;
      ctx.fillRect(r.x, r.y, r.width, r.height);
    }
    ctx.restore();

    // Fine hairline rim around arch
    drawRoundedRectPath(ctx, r.x, r.y, r.width, r.height, archTopRadius, archTopRadius, bottomRadius, bottomRadius);
    ctx.strokeStyle = 'rgba(48, 37, 34, 0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // 6. Small Burgundy Architectural Seal overlapping lower-left edge of arch
  if (metrics.archSeal && metrics.archSeal.width > 0) {
    const r = metrics.archSeal;
    const cx = r.x + r.width * 0.5;
    const cy = r.y + r.height * 0.5;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.08);
    ctx.fillStyle = '#532130';
    ctx.beginPath();
    ctx.ellipse(0, 0, r.width * 0.5, r.height * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = `italic 500 13px ${SERIF_FONT}`;
    ctx.fillStyle = '#F5E8DF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Live', 0, -7);

    ctx.font = `600 8.5px ${SANS_FONT}`;
    ctx.fillStyle = '#D9B6B1';
    drawTrackedText(ctx, 'EDGE OS', 0, 9, 1.8, 'center');
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Generates a subtle tileable silk-twill bump texture for grazing sheen highlights.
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
