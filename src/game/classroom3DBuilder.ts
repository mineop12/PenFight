import * as THREE from 'three';
import { DESK_HEIGHT, DESK_WIDTH } from './rules';
import { WORLD_SCALE } from './pen3DBuilder';

export const DESK_WIDTH_3D = DESK_WIDTH / WORLD_SCALE; // 9.40
export const DESK_DEPTH_3D = DESK_HEIGHT / WORLD_SCALE; // 5.40
export const DESK_THICKNESS_3D = 0.36;
export const FLOOR_Y = -4.0;

export interface Classroom3DEnvironment {
  group: THREE.Group;
  dispose: () => void;
}

function createDeskWoodTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 640;

  // 1. Albedo Canvas — rich laminated honey-oak school desk
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const ctx = colorCanvas.getContext('2d')!;

  // 3 slightly varied rich honey-oak planks laminated together
  const plankColors = [
    ['#b37438', '#a4652c', '#925622'],
    ['#bc7d40', '#ac6d33', '#9a5d27'],
    ['#ac6e34', '#9d5f29', '#8a4f1f'],
  ];
  const plankH = h / 3;
  plankColors.forEach(([c0, c1, c2], idx) => {
    const y0 = idx * plankH;
    const g = ctx.createLinearGradient(0, y0, w, y0 + plankH);
    g.addColorStop(0, c0);
    g.addColorStop(0.55, c1);
    g.addColorStop(1, c2);
    ctx.fillStyle = g;
    ctx.fillRect(0, y0, w, plankH + 1);
  });

  // Multi-octave organic wood grain fibers + subtle cathedral arches
  for (let i = 0; i < 320; i++) {
    const y = (i / 320) * h;
    const plankIdx = Math.min(2, Math.floor(y / plankH));
    const amp = 3.5 + Math.sin(i * 0.19 + plankIdx * 2.1) * 8.5;
    const freq = 0.0042 + (i % 9) * 0.00075;
    const alpha = 0.045 + (i % 6) * 0.014;
    ctx.strokeStyle =
      i % 4 === 0
        ? `rgba(255, 232, 188, ${alpha * 0.72})`
        : `rgba(74, 36, 12, ${alpha * 1.15})`;
    ctx.lineWidth = 0.9 + (i % 3) * 0.75;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 18) {
      const yy =
        y +
        Math.sin(x * freq + i * 0.35 + plankIdx * 1.7) * amp +
        Math.cos(x * freq * 2.1 - i * 0.12) * 1.8;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }

  // Natural oak wood knots (3 subtle elliptical knots along planks)
  const knots = [
    { x: 225, y: 120, rx: 32, ry: 10, rot: 0.04 },
    { x: 770, y: 495, rx: 38, ry: 11, rot: -0.05 },
    { x: 640, y: 145, rx: 24, ry: 7, rot: 0.03 },
  ];
  for (const k of knots) {
    ctx.save();
    ctx.translate(k.x, k.y);
    ctx.rotate(k.rot);
    for (let ring = 4; ring >= 1; ring--) {
      const ratio = ring / 4;
      ctx.strokeStyle = `rgba(68, 32, 10, ${0.14 + (1 - ratio) * 0.18})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, k.rx * ratio, k.ry * ratio, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(54, 24, 8, 0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 0, k.rx * 0.2, k.ry * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Plank join seams with subtle highlight/shadow lip
  for (const sy of [plankH, plankH * 2]) {
    ctx.strokeStyle = 'rgba(58, 28, 8, 0.34)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, sy);
    ctx.lineTo(w, sy);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 232, 192, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, sy + 1.8);
    ctx.lineTo(w, sy + 1.8);
    ctx.stroke();
  }

  // Nostalgic desk scratches & faint compass-arc doodle
  ctx.strokeStyle = 'rgba(60, 30, 10, 0.16)';
  ctx.lineWidth = 1.1;
  for (let s = 0; s < 34; s++) {
    const sx = ((s * 173 + 64) % (w - 140)) + 70;
    const sy = ((s * 97 + 45) % (h - 90)) + 45;
    const len = 14 + (s % 6) * 8;
    const ang = ((s * 37) % 100) * 0.06;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    ctx.stroke();
  }

  // Soft chalk battle center divider & center ring with chalky grain texture
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 250, 236, 0.36)';
  ctx.lineWidth = 3.5;
  ctx.setLineDash([14, 12]);
  ctx.beginPath();
  ctx.moveTo(w / 2, 24);
  ctx.lineTo(w / 2, h - 24);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 62, 0, Math.PI * 2);
  ctx.stroke();
  // Subtle chalk dust speckles around center circle
  ctx.fillStyle = 'rgba(255, 252, 240, 0.22)';
  for (let d = 0; d < 42; d++) {
    const a = (d / 42) * Math.PI * 2;
    const r = 56 + ((d * 17) % 14);
    ctx.fillRect(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, 2, 2);
  }

  // Dark carved-in perimeter inlay border
  ctx.strokeStyle = 'rgba(66, 32, 10, 0.34)';
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 14, w - 28, h - 28);
  ctx.strokeStyle = 'rgba(255, 236, 198, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(18, 18, w - 36, h - 36);
  ctx.restore();

  // Warm golden-hour vignette & soft worn center sheen
  const edgeGrad = ctx.createRadialGradient(w * 0.45, h * 0.44, h * 0.25, w / 2, h / 2, w * 0.64);
  edgeGrad.addColorStop(0, 'rgba(255, 240, 206, 0.11)');
  edgeGrad.addColorStop(0.65, 'rgba(255, 224, 175, 0.02)');
  edgeGrad.addColorStop(1, 'rgba(42, 18, 5, 0.30)');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, w, h);

  // 2. Roughness Map (polished varnished center ~0.34, slightly rougher worn edges ~0.58)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 320;
  const rctx = roughCanvas.getContext('2d')!;
  const rGrad = rctx.createRadialGradient(256, 160, 40, 256, 160, 280);
  rGrad.addColorStop(0, '#5a5a5a');
  rGrad.addColorStop(1, '#989898');
  rctx.fillStyle = rGrad;
  rctx.fillRect(0, 0, 512, 320);
  for (let i = 0; i < 160; i++) {
    const y = (i / 160) * 320;
    const v = 90 + ((i * 23) % 48);
    rctx.fillStyle = `rgba(${v},${v},${v},0.45)`;
    rctx.fillRect(0, y, 512, 2);
  }

  // 3. Bump Map (fine wood grain pores + plank joints + scratches)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 320;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 320);
  for (let i = 0; i < 180; i++) {
    const y = (i / 180) * 320;
    const shade = i % 2 === 0 ? '#969696' : '#686868';
    bctx.strokeStyle = shade;
    bctx.lineWidth = 1.1;
    bctx.beginPath();
    for (let x = 0; x <= 512; x += 24) {
      const yy = y + Math.sin(x * 0.01 + i * 0.3) * 3.5;
      if (x === 0) bctx.moveTo(x, yy);
      else bctx.lineTo(x, yy);
    }
    bctx.stroke();
  }
  bctx.fillStyle = '#303030';
  bctx.fillRect(0, Math.round(320 / 3), 512, 2);
  bctx.fillRect(0, Math.round((320 * 2) / 3), 512, 2);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, roughnessMap, bumpMap };
}

function createFloorTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const ctx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bctx = bCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rctx = rCanvas.getContext('2d')!;

  const plankPalette = ['#5e3c22', '#52331c', '#664226', '#4a2e19', '#5a3920', '#634025', '#4e311b', '#58371e'];
  const plankH = 64;

  for (let row = 0; row < 8; row++) {
    const y = row * plankH;
    const jointX = ((row * 179 + 84) % 390) + 50;

    // Two staggered boards per row with distinct wood tones
    const colA = plankPalette[row % plankPalette.length];
    const colB = plankPalette[(row + 3) % plankPalette.length];
    ctx.fillStyle = colA;
    ctx.fillRect(0, y + 1, jointX - 1, plankH - 2);
    ctx.fillStyle = colB;
    ctx.fillRect(jointX + 1, y + 1, size - jointX - 1, plankH - 2);

    // Subtle wood grain fibers inside each plank
    for (let g = 0; g < 16; g++) {
      const gy = y + 3 + (g / 16) * (plankH - 6);
      ctx.strokeStyle = g % 3 === 0 ? 'rgba(255, 214, 165, 0.055)' : 'rgba(20, 9, 3, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(size, gy + Math.sin(row + g) * 2.5);
      ctx.stroke();
    }

    // Crisp recessed plank joints
    ctx.fillStyle = 'rgba(18, 9, 4, 0.72)';
    ctx.fillRect(0, y, size, 2.2);
    ctx.fillRect(jointX - 1, y, 2.2, plankH);

    // Bump & Roughness per plank
    bctx.fillStyle = '#8a8a8a';
    bctx.fillRect(0, y + 2, size, plankH - 3);
    bctx.fillStyle = '#202020';
    bctx.fillRect(0, y, size, 2.5);
    bctx.fillRect(jointX - 1, y, 2.5, plankH);

    const roughValA = 104 + ((row * 17) % 36);
    const roughValB = 112 + ((row * 29) % 36);
    rctx.fillStyle = `rgb(${roughValA},${roughValA},${roughValA})`;
    rctx.fillRect(0, y, jointX, plankH);
    rctx.fillStyle = `rgb(${roughValB},${roughValB},${roughValB})`;
    rctx.fillRect(jointX, y, size - jointX, plankH);
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(7, 7);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(7, 7);
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(7, 7);
  roughnessMap.anisotropy = maxAnisotropy;

  return { map, bumpMap, roughnessMap };
}

function createWainscotTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#6f4524';
  ctx.fillRect(0, 0, 512, 256);

  // Vertical beadboard wainscot panels with warm recessed bevels
  const panelW = 64;
  for (let x = 0; x < 512; x += panelW) {
    const grad = ctx.createLinearGradient(x, 0, x + panelW, 0);
    grad.addColorStop(0, '#5a3519');
    grad.addColorStop(0.12, '#794c28');
    grad.addColorStop(0.88, '#6c4221');
    grad.addColorStop(1, '#4f2d14');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, panelW, 256);

    // Subtle inset rectangular trim frame on each panel
    ctx.strokeStyle = 'rgba(42, 20, 8, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 10, 26, panelW - 20, 198);
    ctx.strokeStyle = 'rgba(255, 224, 180, 0.12)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 12, 28, panelW - 24, 194);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(9, 1);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createPlasterWallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#e3d5bc');
  grad.addColorStop(0.65, '#d6c4a5');
  grad.addColorStop(1, '#c3ad89');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle warm plaster speckle
  for (let i = 0; i < 650; i++) {
    const x = (i * 97) % 512;
    const y = (i * 53) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 250, 238, 0.08)' : 'rgba(92, 72, 48, 0.05)';
    ctx.fillRect(x, y, 4, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(4, 1);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createChalkboardTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(512, 256, 60, 512, 256, 620);
  grad.addColorStop(0, '#234436');
  grad.addColorStop(0.6, '#1b362b');
  grad.addColorStop(1, '#12261e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Realistic wiped-eraser chalk haze streaks
  ctx.fillStyle = 'rgba(242, 250, 244, 0.045)';
  for (let i = 0; i < 16; i++) {
    ctx.beginPath();
    ctx.ellipse(
      140 + ((i * 197) % 760),
      110 + ((i * 89) % 300),
      110 + (i % 4) * 35,
      26 + (i % 3) * 14,
      (i % 5 - 2) * 0.08,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  // Handwritten chalkboard lessons & Pen Fight Club doodle
  ctx.fillStyle = 'rgba(248, 252, 246, 0.78)';
  ctx.font = 'bold 64px Georgia, serif';
  ctx.fillText('ROOM 204', 76, 134);

  ctx.strokeStyle = 'rgba(248, 252, 246, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(74, 152);
  ctx.lineTo(410, 152);
  ctx.stroke();

  ctx.font = '34px monospace';
  ctx.fillStyle = 'rgba(248, 252, 246, 0.56)';
  ctx.fillText('F = m * a   |   Pen Fight Club', 76, 224);
  ctx.fillText('1. Drag back   2. Spin whip   3. Knock off!', 76, 294);
  ctx.fillStyle = 'rgba(253, 224, 71, 0.55)';
  ctx.fillText('★ Best of 6 Championship Desk ★', 76, 376);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createClockFaceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8f4e8';
  ctx.beginPath();
  ctx.arc(128, 128, 122, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.strokeStyle = '#1f1a16';
    ctx.lineWidth = i % 3 === 0 ? 6 : 3;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 92, 128 + Math.sin(a) * 92);
    ctx.lineTo(128 + Math.cos(a) * 110, 128 + Math.sin(a) * 110);
    ctx.stroke();
  }

  // Clock hands pointing at 3:15 (after-school pen fight hour!)
  ctx.strokeStyle = '#1f1a16';
  ctx.lineCap = 'round';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(182, 134);
  ctx.stroke();

  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(206, 128);
  ctx.stroke();

  ctx.fillStyle = '#b91c1c';
  ctx.beginPath();
  ctx.arc(128, 128, 8, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createFloorAOShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 22, 128, 128, 124);
  grad.addColorStop(0, 'rgba(12, 6, 2, 0.56)');
  grad.addColorStop(0.55, 'rgba(14, 7, 2, 0.30)');
  grad.addColorStop(1, 'rgba(14, 7, 2, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the upgraded high-detail 3D school desk arena (varnished clearcoat oak with bump/roughness maps,
 * molded beveled trim rim, slotted brass screws, recessed pencil channel, steel cubby & legs, floor AO shadow)
 * + rich sunlit 3D classroom interior (paneled wainscoting, chair rail, chalk tray + eraser, sunlit window,
 * wall clock, flanking classmate desks with chairs & notebooks).
 */
export function buildClassroom3D(
  maxAnisotropy: number,
  enableShadows: boolean
): Classroom3DEnvironment {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // --- 1. Hero Wooden School Desk (Top surface strictly at y = 0) ---
  const deskWood = createDeskWoodTextures(maxAnisotropy);
  texs.push(deskWood.map, deskWood.roughnessMap, deskWood.bumpMap);

  const topMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: deskWood.map,
      roughnessMap: deskWood.roughnessMap,
      bumpMap: deskWood.bumpMap,
      bumpScale: 0.018,
      roughness: 0.54,
      metalness: 0.02,
      clearcoat: 0.28,
      clearcoatRoughness: 0.34,
      envMapIntensity: 0.85,
    })
  );

  const edgeWoodMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x7a481f,
      roughness: 0.54,
      metalness: 0.04,
      clearcoat: 0.3,
      clearcoatRoughness: 0.32,
    })
  );

  const darkTrimWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c3314,
      roughness: 0.62,
      metalness: 0.04,
    })
  );

  const steelMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x343a42,
      roughness: 0.32,
      metalness: 0.84,
      clearcoat: 0.25,
      envMapIntensity: 1.25,
    })
  );

  const brassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd4aa4d,
      roughness: 0.22,
      metalness: 0.92,
      clearcoat: 0.4,
      envMapIntensity: 1.35,
    })
  );

  // Main varnished oak desk slab (top face strictly at y = 0)
  const topGeo = trackGeo(new THREE.BoxGeometry(DESK_WIDTH_3D, DESK_THICKNESS_3D, DESK_DEPTH_3D));
  const topMesh = new THREE.Mesh(topGeo, [
    edgeWoodMat,
    edgeWoodMat,
    topMat, // +Y playing surface
    edgeWoodMat,
    edgeWoodMat,
    edgeWoodMat,
  ]);
  topMesh.position.set(0, -DESK_THICKNESS_3D * 0.5, 0);
  topMesh.receiveShadow = true;
  topMesh.castShadow = enableShadows;
  group.add(topMesh);

  // Lower beveled oak bullnose lip framing the bottom edge of the tabletop for rich silhouette highlights
  const trimLipGeo = trackGeo(
    new THREE.BoxGeometry(DESK_WIDTH_3D + 0.08, 0.09, DESK_DEPTH_3D + 0.08)
  );
  const trimLip = new THREE.Mesh(trimLipGeo, darkTrimWoodMat);
  trimLip.position.set(0, -DESK_THICKNESS_3D + 0.045, 0);
  trimLip.castShadow = enableShadows;
  group.add(trimLip);

  // Carved wooden pencil groove inset near far desk edge (flush decorative channel with rim highlight)
  const grooveMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5d3213,
      roughness: 0.78,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const grooveGeo = trackGeo(new THREE.BoxGeometry(DESK_WIDTH_3D * 0.44, 0.008, 0.16));
  const grooveMesh = new THREE.Mesh(grooveGeo, grooveMat);
  grooveMesh.position.set(0, 0.002, -DESK_DEPTH_3D * 0.42);
  grooveMesh.receiveShadow = true;
  group.add(grooveMesh);

  // 4 slotted brass flush corner screws on the desk top corners
  const screwGeo = trackGeo(new THREE.CylinderGeometry(0.072, 0.072, 0.012, 16));
  const slotGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.014, 0.018));
  const slotMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3a2410, roughness: 0.8 }));
  const sx = DESK_WIDTH_3D * 0.5 - 0.32;
  const sz = DESK_DEPTH_3D * 0.5 - 0.32;
  [
    [-sx, -sz, 0.4],
    [sx, -sz, -0.7],
    [-sx, sz, 1.1],
    [sx, sz, -0.25],
  ].forEach(([cx, cz, rot]) => {
    const screw = new THREE.Mesh(screwGeo, brassMat);
    screw.position.set(cx, 0.003, cz);
    group.add(screw);

    const slot = new THREE.Mesh(slotGeo, slotMat);
    slot.position.set(cx, 0.004, cz);
    slot.rotation.y = rot;
    group.add(slot);
  });

  // Steel under-desk book-cubby frame + front horizontal crossbar
  const apronGeo = trackGeo(new THREE.BoxGeometry(DESK_WIDTH_3D - 0.7, 0.66, DESK_DEPTH_3D - 0.7));
  const apronMesh = new THREE.Mesh(apronGeo, steelMat);
  apronMesh.position.set(0, -DESK_THICKNESS_3D - 0.33, 0);
  apronMesh.castShadow = enableShadows;
  group.add(apronMesh);

  // 4 tubular steel desk legs with brushed chrome height-adjust sleeves & rubber feet
  const legHeight = Math.abs(FLOOR_Y) - DESK_THICKNESS_3D;
  const legGeo = trackGeo(new THREE.CylinderGeometry(0.115, 0.1, legHeight, 14));
  const sleeveGeo = trackGeo(new THREE.CylinderGeometry(0.125, 0.125, 0.48, 14));
  const footGeo = trackGeo(new THREE.CylinderGeometry(0.135, 0.15, 0.14, 14));
  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x181615, roughness: 0.9, metalness: 0.04 })
  );
  const chromeMat = trackMat(
    new THREE.MeshPhysicalMaterial({ color: 0xcbd5e1, roughness: 0.18, metalness: 0.94, clearcoat: 0.4 })
  );
  const lx = DESK_WIDTH_3D * 0.5 - 0.55;
  const lz = DESK_DEPTH_3D * 0.5 - 0.55;
  for (const [px, pz] of [
    [-lx, -lz],
    [lx, -lz],
    [-lx, lz],
    [lx, lz],
  ]) {
    const leg = new THREE.Mesh(legGeo, steelMat);
    leg.position.set(px, -DESK_THICKNESS_3D - legHeight * 0.5, pz);
    leg.castShadow = enableShadows;
    group.add(leg);

    const sleeve = new THREE.Mesh(sleeveGeo, chromeMat);
    sleeve.position.set(px, FLOOR_Y + 0.78, pz);
    group.add(sleeve);

    const foot = new THREE.Mesh(footGeo, rubberMat);
    foot.position.set(px, FLOOR_Y + 0.07, pz);
    group.add(foot);
  }

  // --- 2. Grounded Hardwood Classroom Floor + Baked Under-Desk AO Shadows ---
  const floorTex = createFloorTextures(maxAnisotropy);
  texs.push(floorTex.map, floorTex.bumpMap, floorTex.roughnessMap);
  const floorGeo = trackGeo(new THREE.PlaneGeometry(54, 46));
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: floorTex.map,
      bumpMap: floorTex.bumpMap,
      bumpScale: 0.028,
      roughnessMap: floorTex.roughnessMap,
      roughness: 0.62,
      metalness: 0.04,
      envMapIntensity: 0.85,
    })
  );
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.y = FLOOR_Y;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Soft baked ambient-occlusion shadow pool directly under the hero school desk
  const aoTex = createFloorAOShadowTexture();
  texs.push(aoTex);
  const aoMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const heroAoGeo = trackGeo(new THREE.PlaneGeometry(DESK_WIDTH_3D * 1.48, DESK_DEPTH_3D * 1.6));
  heroAoGeo.rotateX(-Math.PI / 2);
  const heroAo = new THREE.Mesh(heroAoGeo, aoMat);
  heroAo.position.set(0.45, FLOOR_Y + 0.02, 0.35);
  group.add(heroAo);

  // --- 3. Architectural Classroom Walls, Paneled Wainscoting, Chair Rail & Window ---
  const plasterTex = createPlasterWallTexture(maxAnisotropy);
  const wainscotTex = createWainscotTexture(maxAnisotropy);
  texs.push(plasterTex, wainscotTex);

  const wallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: plasterTex,
      roughness: 0.9,
      metalness: 0.0,
    })
  );
  const wainscotMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: wainscotTex,
      roughness: 0.62,
      metalness: 0.04,
    })
  );
  const railMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x563216,
      roughness: 0.55,
      metalness: 0.04,
    })
  );

  // Back Classroom Wall + Paneled Wainscoting + Molded Chair Rail
  const backWallGeo = trackGeo(new THREE.PlaneGeometry(54, 18));
  const backWall = new THREE.Mesh(backWallGeo, wallMat);
  backWall.position.set(0, FLOOR_Y + 9, -10.8);
  group.add(backWall);

  const wainscotGeo = trackGeo(new THREE.BoxGeometry(54, 4.4, 0.18));
  const wainscot = new THREE.Mesh(wainscotGeo, wainscotMat);
  wainscot.position.set(0, FLOOR_Y + 2.2, -10.68);
  group.add(wainscot);

  const backRailGeo = trackGeo(new THREE.BoxGeometry(54, 0.22, 0.32));
  const backRail = new THREE.Mesh(backRailGeo, railMat);
  backRail.position.set(0, FLOOR_Y + 4.42, -10.62);
  group.add(backRail);

  // Left & Right Classroom Side Walls + Paneled Wainscoting + Chair Rails
  const sideWallGeo = trackGeo(new THREE.PlaneGeometry(46, 18));
  const sideWainscotGeo = trackGeo(new THREE.BoxGeometry(0.18, 4.4, 46));
  const sideRailGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.22, 46));

  const rightWall = new THREE.Mesh(sideWallGeo, wallMat);
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.position.set(20, FLOOR_Y + 9, 4);
  group.add(rightWall);

  const rightWainscot = new THREE.Mesh(sideWainscotGeo, wainscotMat);
  rightWainscot.position.set(19.88, FLOOR_Y + 2.2, 4);
  group.add(rightWainscot);

  const rightRail = new THREE.Mesh(sideRailGeo, railMat);
  rightRail.position.set(19.82, FLOOR_Y + 4.42, 4);
  group.add(rightRail);

  const leftWall = new THREE.Mesh(sideWallGeo, wallMat);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-20, FLOOR_Y + 9, 4);
  group.add(leftWall);

  const leftWainscot = new THREE.Mesh(sideWainscotGeo, wainscotMat);
  leftWainscot.position.set(-19.88, FLOOR_Y + 2.2, 4);
  group.add(leftWainscot);

  const leftRail = new THREE.Mesh(sideRailGeo, railMat);
  leftRail.position.set(-19.82, FLOOR_Y + 4.42, 4);
  group.add(leftRail);

  // Sunlit Golden-Hour Classroom Window on the Right Wall (visible in Behind Pen / Isometric views)
  const windowGlassMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfff3cf,
    })
  );
  const windowFrameMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf1e8d6, roughness: 0.65 })
  );
  for (const wz of [-2.8, 3.8]) {
    const winGroup = new THREE.Group();
    winGroup.position.set(19.82, FLOOR_Y + 8.4, wz);
    winGroup.rotation.y = -Math.PI / 2;

    const glass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.2, 5.2)), windowGlassMat);
    winGroup.add(glass);

    const frameOuter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.6, 5.6, 0.14)), windowFrameMat);
    frameOuter.position.z = -0.08;
    winGroup.add(frameOuter);

    const vMullion = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 5.3, 0.16)), windowFrameMat);
    vMullion.position.z = 0.04;
    winGroup.add(vMullion);

    const hMullion = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.3, 0.14, 0.16)), windowFrameMat);
    hMullion.position.z = 0.04;
    winGroup.add(hMullion);

    group.add(winGroup);
  }

  // --- 4. Framed Green ROOM 204 Chalkboard + Chalk Tray, Chalk Sticks & Felt Eraser + Wall Clock ---
  const chalkTex = createChalkboardTexture(maxAnisotropy);
  texs.push(chalkTex);
  const boardGeo = trackGeo(new THREE.PlaneGeometry(11.6, 4.6));
  const boardMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: chalkTex,
      roughness: 0.88,
      metalness: 0.02,
    })
  );
  const boardMesh = new THREE.Mesh(boardGeo, boardMat);
  boardMesh.position.set(0, FLOOR_Y + 7.1, -10.56);
  group.add(boardMesh);

  const boardFrameGeo = trackGeo(new THREE.BoxGeometry(12.1, 5.1, 0.18));
  const boardFrame = new THREE.Mesh(boardFrameGeo, edgeWoodMat);
  boardFrame.position.set(0, FLOOR_Y + 7.1, -10.67);
  group.add(boardFrame);

  // Protruding wooden chalk ledge + chalk sticks + felt chalkboard eraser
  const chalkTrayGeo = trackGeo(new THREE.BoxGeometry(11.8, 0.16, 0.42));
  const chalkTray = new THREE.Mesh(chalkTrayGeo, railMat);
  chalkTray.position.set(0, FLOOR_Y + 4.62, -10.42);
  group.add(chalkTray);

  const chalkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.95 }));
  const yellowChalkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.95 }));
  const chalkStickGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.45, 8));
  chalkStickGeo.rotateZ(Math.PI / 2);
  const stick1 = new THREE.Mesh(chalkStickGeo, chalkMat);
  stick1.position.set(-2.2, FLOOR_Y + 4.74, -10.35);
  stick1.rotation.y = 0.12;
  group.add(stick1);
  const stick2 = new THREE.Mesh(chalkStickGeo, yellowChalkMat);
  stick2.position.set(-1.5, FLOOR_Y + 4.74, -10.32);
  stick2.rotation.y = -0.18;
  group.add(stick2);

  // Felt chalkboard eraser resting on tray
  const eraserWood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.75, 0.16, 0.24)), edgeWoodMat);
  eraserWood.position.set(2.8, FLOOR_Y + 4.86, -10.34);
  group.add(eraserWood);
  const eraserFelt = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.75, 0.12, 0.24)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.95 }))
  );
  eraserFelt.position.set(2.8, FLOOR_Y + 4.74, -10.34);
  group.add(eraserFelt);

  // Round Classroom Wall Clock beside the chalkboard
  const clockTex = createClockFaceTexture(maxAnisotropy);
  texs.push(clockTex);
  const clockBezel = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.95, 0.95, 0.18, 24)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.4, metalness: 0.45 }))
  );
  clockBezel.rotation.x = Math.PI / 2;
  clockBezel.position.set(8.2, FLOOR_Y + 8.3, -10.66);
  group.add(clockBezel);

  const clockFace = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.84, 24)),
    trackMat(new THREE.MeshStandardMaterial({ map: clockTex, roughness: 0.4 }))
  );
  clockFace.position.set(8.2, FLOOR_Y + 8.3, -10.56);
  group.add(clockFace);

  // --- 5. Flanking Classmate Desks, Wooden Chairs, Notebooks & Grounded Floor AO ---
  const bgDeskTopGeo = trackGeo(new THREE.BoxGeometry(5.6, 0.26, 3.4));
  const bgDeskMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x996333,
      roughness: 0.56,
      metalness: 0.04,
      clearcoat: 0.28,
    })
  );
  const bgLegGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 3.7, 10));
  const bgAoGeo = trackGeo(new THREE.PlaneGeometry(7.2, 4.8));
  bgAoGeo.rotateX(-Math.PI / 2);

  const notebookGeo = trackGeo(new THREE.BoxGeometry(1.18, 0.09, 1.54));
  const notebookSpineGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.1, 1.55));
  const chairSeatGeo = trackGeo(new THREE.BoxGeometry(2.0, 0.14, 1.8));
  const chairBackGeo = trackGeo(new THREE.BoxGeometry(2.0, 0.95, 0.14));
  const chairLegGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 2.05, 8));
  const chairWoodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x875429, roughness: 0.62, metalness: 0.04 })
  );
  const spineMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.7 }));

  const notebookColors = [0x1d4ed8, 0xb91c1c, 0x15803d, 0xd97706];
  const bgPositions: Array<[number, number]> = [
    [-10.4, -5.2],
    [10.4, -5.2],
    [-11.2, 2.2],
    [11.2, 2.2],
  ];

  bgPositions.forEach(([bx, bz], idx) => {
    const bgGroup = new THREE.Group();
    bgGroup.position.set(bx, FLOOR_Y, bz);

    // Baked floor AO shadow under classmate desk
    const bAo = new THREE.Mesh(bgAoGeo, aoMat);
    bAo.position.set(0.25, 0.02, 0.2);
    bgGroup.add(bAo);

    const bTop = new THREE.Mesh(bgDeskTopGeo, bgDeskMat);
    bTop.position.y = 3.75;
    bgGroup.add(bTop);

    // Closed composition notebook with dark binding spine
    const nbGroup = new THREE.Group();
    nbGroup.position.set(idx % 2 === 0 ? 1.15 : -1.15, 3.92, 0.15);
    nbGroup.rotation.y = idx % 2 === 0 ? 0.24 : -0.2;
    const nbMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: notebookColors[idx % notebookColors.length],
        roughness: 0.68,
        metalness: 0.05,
      })
    );
    nbGroup.add(new THREE.Mesh(notebookGeo, nbMat));
    const spine = new THREE.Mesh(notebookSpineGeo, spineMat);
    spine.position.x = -0.53;
    nbGroup.add(spine);
    bgGroup.add(nbGroup);

    // 4 tubular steel desk legs
    for (const [lxOff, lzOff] of [
      [-2.3, -1.3],
      [2.3, -1.3],
      [-2.3, 1.3],
      [2.3, 1.3],
    ]) {
      const bLeg = new THREE.Mesh(bgLegGeo, steelMat);
      bLeg.position.set(lxOff, 1.85, lzOff);
      bgGroup.add(bLeg);
    }

    // Tucked-in 3D wooden student chair behind each neighbor desk
    const chair = new THREE.Group();
    chair.position.set(0, 0, 2.05);
    chair.rotation.y = idx % 2 === 0 ? 0.12 : -0.14;
    const seat = new THREE.Mesh(chairSeatGeo, chairWoodMat);
    seat.position.y = 2.05;
    chair.add(seat);
    const back = new THREE.Mesh(chairBackGeo, chairWoodMat);
    back.position.set(0, 3.1, 0.85);
    chair.add(back);
    for (const [cxOff, czOff] of [
      [-0.82, -0.75],
      [0.82, -0.75],
      [-0.82, 0.75],
      [0.82, 0.75],
    ]) {
      const cLeg = new THREE.Mesh(chairLegGeo, steelMat);
      cLeg.position.set(cxOff, 1.02, czOff);
      chair.add(cLeg);
    }
    bgGroup.add(chair);

    group.add(bgGroup);
  });

  return {
    group,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
