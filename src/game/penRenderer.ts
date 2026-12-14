import type { PenSkin } from './types';
import { PEN_LENGTH, PEN_THICKNESS } from './rules';

/**
 * Generates a crisp 2x resolution Canvas2D pen texture for Phaser 3 sprites
 * with realistic barrel shading, inner ink cartridge, textured grip, metallic clip,
 * specular highlight, and nib reflection.
 */
export function renderPenToCanvas(skin: PenSkin, accentRingColor?: string): HTMLCanvasElement {
  const scale = 2;
  const padX = 12;
  const padY = 14;
  const w = (PEN_LENGTH + padX * 2) * scale;
  const h = (PEN_THICKNESS + padY * 2) * scale;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.scale(scale, scale);

  const left = padX;
  const top = padY;
  const len = PEN_LENGTH;
  const thick = PEN_THICKNESS;
  const cy = top + thick / 2;

  ctx.save();

  // Optional subtle player-color collar accent near tail so players easily distinguish matching pens
  const tailWidth = 28;
  const tipWidth = 26;
  const bodyStart = left + tailWidth;
  const bodyEnd = left + len - tipWidth;
  const bodyWidth = bodyEnd - bodyStart;

  // 1. Tail cap / clicker / eraser
  if (skin.style === 'pencil') {
    // Pink eraser + silver ferrule
    drawRoundedRect(ctx, left, top + 2, 16, thick - 4, 4);
    ctx.fillStyle = skin.capColor;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(left + 14, top + 1.5, 14, thick - 3);
    ctx.strokeStyle = '#64748B';
    ctx.strokeRect(left + 14, top + 1.5, 14, thick - 3);
  } else if (skin.style === 'fountain') {
    // Rounded lacquered cap end with gold band
    drawRoundedRect(ctx, left, top + 1, tailWidth + 4, thick - 2, 8);
    ctx.fillStyle = skin.capColor;
    ctx.fill();
    ctx.fillStyle = skin.clipColor;
    ctx.fillRect(bodyStart - 4, top + 0.5, 5, thick - 1);
  } else {
    // Clicker / rear plug
    drawRoundedRect(ctx, left, top + 4, 11, thick - 8, 3);
    ctx.fillStyle = skin.clipColor;
    ctx.fill();

    drawRoundedRect(ctx, left + 8, top + 1, tailWidth - 4, thick - 2, 5);
    ctx.fillStyle = skin.capColor;
    ctx.fill();
  }

  // 2. Main Pen Barrel
  const barrelGrad = ctx.createLinearGradient(0, top, 0, top + thick);
  barrelGrad.addColorStop(0, lightenHex(skin.barrelColor, 0.25));
  barrelGrad.addColorStop(0.32, skin.barrelColor);
  barrelGrad.addColorStop(0.75, skin.barrelSecondary);
  barrelGrad.addColorStop(1, darkenHex(skin.barrelSecondary, 0.28));

  ctx.beginPath();
  ctx.roundRect(bodyStart - 2, top + 1, bodyWidth + 4, thick - 2, 3);
  ctx.fillStyle = barrelGrad;
  ctx.fill();

  // Translucent ballpoint inner ink tube detail
  if (skin.style === 'ballpoint') {
    ctx.fillStyle = skin.barrelSecondary;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(bodyStart + 8, cy - 2.4, bodyWidth - 16, 4.8);
    ctx.globalAlpha = 1;
    // Ink level brass end
    ctx.fillStyle = '#D97706';
    ctx.fillRect(bodyEnd - 12, cy - 2.4, 6, 4.8);
  }

  // Metallic brushed sheen bands
  if (skin.style === 'metallic') {
    const sheen = ctx.createLinearGradient(bodyStart, 0, bodyEnd, 0);
    sheen.addColorStop(0, 'rgba(255,255,255,0.08)');
    sheen.addColorStop(0.35, 'rgba(255,255,255,0.42)');
    sheen.addColorStop(0.55, 'rgba(255,255,255,0.06)');
    sheen.addColorStop(0.8, 'rgba(255,255,255,0.28)');
    sheen.addColorStop(1, 'rgba(255,255,255,0.04)');
    ctx.fillStyle = sheen;
    ctx.fillRect(bodyStart, top + 1, bodyWidth, thick - 2);
  }

  // Hexagonal facets for mechanical pencil
  if (skin.style === 'pencil') {
    ctx.strokeStyle = 'rgba(0,0,0,0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(bodyStart, top + 6);
    ctx.lineTo(bodyEnd, top + 6);
    ctx.moveTo(bodyStart, top + thick - 6);
    ctx.lineTo(bodyEnd, top + thick - 6);
    ctx.stroke();
  }

  // 3. Textured Rubber / Knurled Grip Section
  const gripLen = 34;
  const gripStart = bodyEnd - gripLen;
  ctx.fillStyle = skin.gripColor;
  ctx.fillRect(gripStart, top + 1.2, gripLen, thick - 2.4);
  ctx.strokeStyle = 'rgba(0,0,0,0.26)';
  ctx.lineWidth = 1;
  for (let gx = gripStart + 5; gx < bodyEnd - 3; gx += 5) {
    ctx.beginPath();
    ctx.moveTo(gx, top + 2);
    ctx.lineTo(gx, top + thick - 2);
    ctx.stroke();
  }

  // 4. Tapered Cone & Nib / Tip
  if (skin.style === 'fountain') {
    // Classic gold fountain nib
    ctx.beginPath();
    ctx.moveTo(bodyEnd, top + 3);
    ctx.lineTo(bodyEnd + 11, top + 4.5);
    ctx.lineTo(left + len, cy);
    ctx.lineTo(bodyEnd + 11, top + thick - 4.5);
    ctx.lineTo(bodyEnd, top + thick - 3);
    ctx.closePath();
    const nibGrad = ctx.createLinearGradient(bodyEnd, top, left + len, top + thick);
    nibGrad.addColorStop(0, '#FEF08A');
    nibGrad.addColorStop(0.5, skin.tipColor);
    nibGrad.addColorStop(1, '#92400E');
    ctx.fillStyle = nibGrad;
    ctx.fill();
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Nib ink slit & breather hole
    ctx.beginPath();
    ctx.moveTo(bodyEnd + 10, cy);
    ctx.lineTo(left + len - 1, cy);
    ctx.strokeStyle = '#451A03';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(bodyEnd + 9, cy, 1.8, 0, Math.PI * 2);
    ctx.fillStyle = '#451A03';
    ctx.fill();
  } else {
    // Tapered metallic cone
    ctx.beginPath();
    ctx.moveTo(bodyEnd, top + 1.5);
    ctx.lineTo(left + len - 6, cy - 2.2);
    ctx.lineTo(left + len - 6, cy + 2.2);
    ctx.lineTo(bodyEnd, top + thick - 1.5);
    ctx.closePath();

    const coneGrad = ctx.createLinearGradient(0, top, 0, top + thick);
    coneGrad.addColorStop(0, '#F8FAFC');
    coneGrad.addColorStop(0.45, skin.tipColor);
    coneGrad.addColorStop(1, '#475569');
    ctx.fillStyle = coneGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(15,23,42,0.45)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Fine ballpoint/lead tip
    ctx.beginPath();
    ctx.moveTo(left + len - 6, cy - 1.5);
    ctx.lineTo(left + len, cy);
    ctx.lineTo(left + len - 6, cy + 1.5);
    ctx.closePath();
    ctx.fillStyle = skin.style === 'pencil' ? '#1E293B' : '#334155';
    ctx.fill();
  }

  // 5. Player identification ring band near collar (subtle, clean)
  if (accentRingColor) {
    ctx.fillStyle = accentRingColor;
    ctx.fillRect(bodyStart + 2, top + 0.8, 6, thick - 1.6);
  }

  // 6. Pocket Clip along upper edge
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 2;
  ctx.shadowOffsetY = 1.5;
  drawRoundedRect(ctx, left + 16, top - 3.5, 48, 5, 2.5);
  ctx.fillStyle = skin.clipColor;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.32)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();

  // 7. Crisp top specular gloss reflection across barrel
  const gloss = ctx.createLinearGradient(0, top + 2, 0, top + 7);
  gloss.addColorStop(0, 'rgba(255,255,255,0.55)');
  gloss.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gloss;
  ctx.fillRect(bodyStart + 2, top + 2.5, bodyWidth - 6, 4.5);

  // 8. Clean outer ink outline so pen stays razor-sharp against warm honey oak desk
  ctx.strokeStyle = 'rgba(24, 17, 11, 0.55)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect(left + 1, top + 1, len - tipWidth, thick - 2, 5);
  ctx.stroke();

  ctx.restore();
  return canvas;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function lightenHex(hex: string, amount: number): string {
  const { r, g, b } = parseHex(hex);
  const nr = Math.min(255, Math.round(r + (255 - r) * amount));
  const ng = Math.min(255, Math.round(g + (255 - g) * amount));
  const nb = Math.min(255, Math.round(b + (255 - b) * amount));
  return `rgb(${nr},${ng},${nb})`;
}

function darkenHex(hex: string, amount: number): string {
  const { r, g, b } = parseHex(hex);
  const nr = Math.max(0, Math.round(r * (1 - amount)));
  const ng = Math.max(0, Math.round(g * (1 - amount)));
  const nb = Math.max(0, Math.round(b * (1 - amount)));
  return `rgb(${nr},${ng},${nb})`;
}

function parseHex(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0');
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}
