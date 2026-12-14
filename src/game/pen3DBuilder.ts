import * as THREE from 'three';
import { PEN_LENGTH, PEN_THICKNESS } from './rules';
import type { PenSkin } from './types';

// Canonical scale: 100 physics pixels = 1.0 Three.js world unit
export const WORLD_SCALE = 100;
export const PEN_LENGTH_3D = PEN_LENGTH / WORLD_SCALE; // 1.52 units
export const PEN_RADIUS_3D = (PEN_THICKNESS / WORLD_SCALE) * 0.56; // ~0.101 units (tactile silhouette)

export interface Pen3DRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  contactShadow: THREE.Mesh;
  materialsToFlash: THREE.MeshStandardMaterial[];
  dispose: () => void;
}

let sharedShadowTex: THREE.CanvasTexture | null = null;
let sharedGripBumpTex: THREE.CanvasTexture | null = null;
let sharedKnurledBumpTex: THREE.CanvasTexture | null = null;
let sharedBrushedBumpTex: THREE.CanvasTexture | null = null;
let sharedFlutedBumpTex: THREE.CanvasTexture | null = null;

function getSoftContactShadowTexture(): THREE.CanvasTexture {
  if (sharedShadowTex) return sharedShadowTex;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 128);
    const outer = ctx.createRadialGradient(128, 64, 14, 128, 64, 118);
    outer.addColorStop(0, 'rgba(14, 7, 2, 0.44)');
    outer.addColorStop(0.55, 'rgba(18, 9, 3, 0.21)');
    outer.addColorStop(1, 'rgba(18, 9, 3, 0)');
    ctx.fillStyle = outer;
    ctx.fillRect(0, 0, 256, 128);

    const core = ctx.createRadialGradient(128, 64, 4, 128, 64, 72);
    core.addColorStop(0, 'rgba(10, 4, 1, 0.74)');
    core.addColorStop(0.5, 'rgba(12, 6, 2, 0.36)');
    core.addColorStop(1, 'rgba(12, 6, 2, 0)');
    ctx.save();
    ctx.translate(128, 64);
    ctx.scale(1.35, 0.42);
    ctx.translate(-128, -64);
    ctx.fillStyle = core;
    ctx.fillRect(0, 0, 256, 128);
    ctx.restore();
  }
  sharedShadowTex = new THREE.CanvasTexture(canvas);
  sharedShadowTex.colorSpace = THREE.SRGBColorSpace;
  return sharedShadowTex;
}

function getGripBumpTexture(): THREE.CanvasTexture {
  if (sharedGripBumpTex) return sharedGripBumpTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);

  for (let y = 0; y < 128; y += 10) {
    const grad = ctx.createLinearGradient(0, y, 0, y + 10);
    grad.addColorStop(0, '#222222');
    grad.addColorStop(0.28, '#f0f0f0');
    grad.addColorStop(0.72, '#d6d6d6');
    grad.addColorStop(1, '#262626');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, 128, 10);
  }
  sharedGripBumpTex = new THREE.CanvasTexture(canvas);
  sharedGripBumpTex.wrapS = THREE.RepeatWrapping;
  sharedGripBumpTex.wrapT = THREE.RepeatWrapping;
  sharedGripBumpTex.repeat.set(2, 2.5);
  return sharedGripBumpTex;
}

function getKnurledBumpTexture(): THREE.CanvasTexture {
  if (sharedKnurledBumpTex) return sharedKnurledBumpTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#505050';
  ctx.fillRect(0, 0, 128, 128);

  // Precision diamond cross-hatch knurling for drafting pencil & machined metal grips
  const step = 8;
  for (let y = 0; y < 128; y += step) {
    for (let x = 0; x < 128; x += step) {
      ctx.fillStyle = '#ececec';
      ctx.beginPath();
      ctx.moveTo(x + step * 0.5, y + 0.8);
      ctx.lineTo(x + step - 0.8, y + step * 0.5);
      ctx.lineTo(x + step * 0.5, y + step - 0.8);
      ctx.lineTo(x + 0.8, y + step * 0.5);
      ctx.closePath();
      ctx.fill();
    }
  }
  sharedKnurledBumpTex = new THREE.CanvasTexture(canvas);
  sharedKnurledBumpTex.wrapS = THREE.RepeatWrapping;
  sharedKnurledBumpTex.wrapT = THREE.RepeatWrapping;
  sharedKnurledBumpTex.repeat.set(3, 2.5);
  return sharedKnurledBumpTex;
}

function getBrushedMetalBumpTexture(): THREE.CanvasTexture {
  if (sharedBrushedBumpTex) return sharedBrushedBumpTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 2) {
    const shade = 104 + ((x * 37) % 52);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(x, 0, 1.5, 128);
  }
  sharedBrushedBumpTex = new THREE.CanvasTexture(canvas);
  sharedBrushedBumpTex.wrapS = THREE.RepeatWrapping;
  sharedBrushedBumpTex.wrapT = THREE.RepeatWrapping;
  sharedBrushedBumpTex.repeat.set(3, 1);
  return sharedBrushedBumpTex;
}

function getFlutedBumpTexture(): THREE.CanvasTexture {
  if (sharedFlutedBumpTex) return sharedFlutedBumpTex;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  for (let x = 0; x < 256; x += 16) {
    const grad = ctx.createLinearGradient(x, 0, x + 16, 0);
    grad.addColorStop(0, '#2a2a2a');
    grad.addColorStop(0.25, '#f2f2f2');
    grad.addColorStop(0.5, '#ffffff');
    grad.addColorStop(0.75, '#e2e2e2');
    grad.addColorStop(1, '#2a2a2a');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, 16, 64);
  }
  sharedFlutedBumpTex = new THREE.CanvasTexture(canvas);
  sharedFlutedBumpTex.wrapS = THREE.RepeatWrapping;
  sharedFlutedBumpTex.wrapT = THREE.RepeatWrapping;
  sharedFlutedBumpTex.repeat.set(1, 1);
  return sharedFlutedBumpTex;
}

function createGripTexture(baseHex: string, pattern: 'ribbed' | 'knurled' | 'wavy'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);

  if (pattern === 'knurled') {
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.lineWidth = 1.4;
    for (let i = -128; i < 256; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 128, 128);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i + 128, 0);
      ctx.lineTo(i, 128);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    for (let y = 4; y < 128; y += 8) {
      for (let x = 4; x < 128; x += 8) {
        ctx.fillRect(x - 1, y - 1, 2, 2);
      }
    }
  } else if (pattern === 'wavy') {
    for (let y = 6; y < 128; y += 14) {
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let x = 0; x <= 128; x += 8) {
        const wy = y + Math.sin((x / 128) * Math.PI * 4) * 3;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
  } else {
    for (let y = 0; y < 128; y += 10) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fillRect(0, y, 128, 3);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(0, y + 3, 128, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2.5);
  return tex;
}

function createBarrelTexture(skin: PenSkin): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  if (skin.id === 'mechanical_pencil') {
    // Authentic hexagonal drafting pencil yellow lacquer with subtle cedar edge highlights & crisp imprint
    ctx.fillStyle = skin.barrelColor;
    ctx.fillRect(0, 0, 512, 256);
    for (let x = 0; x < 512; x += 85.33) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.fillRect(x, 0, 8, 256);
      ctx.fillStyle = 'rgba(120, 53, 15, 0.16)';
      ctx.fillRect(x + 78, 0, 7, 256);
    }
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.font = 'bold 20px monospace';
    ctx.save();
    ctx.translate(256, 134);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('DRAFT 0.5 · HB', -72, 6);
    ctx.restore();
  } else if (skin.id === 'golden_chalk') {
    // Varsity Gold: Alternating 24k fluted gold columns & deep emerald championship enamel stripes
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#f59e0b');
    grad.addColorStop(0.5, '#fde047');
    grad.addColorStop(1, '#b45309');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Deep emerald enamel inlaid flutes
    for (let x = 16; x < 512; x += 64) {
      ctx.fillStyle = '#065f46';
      ctx.fillRect(x, 18, 22, 220);
      ctx.fillStyle = 'rgba(254, 240, 138, 0.55)';
      ctx.fillRect(x - 3, 18, 3, 220);
      ctx.fillRect(x + 22, 18, 3, 220);
    }
    // Gold ornamental border bands
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(0, 0, 512, 18);
    ctx.fillRect(0, 238, 512, 18);
  } else if (skin.id === 'fountain_pen') {
    // Deep piano burgundy lacquer with subtle warm depth & twin gold hairline inlays
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#991b1b');
    grad.addColorStop(0.35, '#7f1d1d');
    grad.addColorStop(0.75, '#450a0a');
    grad.addColorStop(1, '#7f1d1d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Subtle warm marble sheen swirl
    ctx.fillStyle = 'rgba(248, 113, 113, 0.1)';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.ellipse(i * 95 + 30, 128 + Math.sin(i) * 40, 75, 22, 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(0, 14, 512, 5);
    ctx.fillRect(0, 238, 512, 5);
  } else if (skin.id === 'premium_metallic') {
    // Precision brushed titanium with machined dark-chrome micro-grooves
    const grad = ctx.createLinearGradient(0, 0, 512, 0);
    grad.addColorStop(0, '#94a3b8');
    grad.addColorStop(0.25, '#cbd5e1');
    grad.addColorStop(0.5, '#64748b');
    grad.addColorStop(0.75, '#e2e8f0');
    grad.addColorStop(1, '#94a3b8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    for (let y = 0; y < 256; y += 2) {
      ctx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
      ctx.fillRect(0, y, 512, 1);
    }
    // Crisp machined collar rings
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 24, 512, 6);
    ctx.fillRect(0, 226, 512, 6);
  } else if (skin.id === 'custom_colorful') {
    // Modern tri-tone diagonal chevron graphic wrap using user's chosen custom colors
    ctx.fillStyle = skin.barrelColor;
    ctx.fillRect(0, 0, 512, 256);

    ctx.fillStyle = skin.capColor;
    for (let x = -256; x < 768; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 48, 0);
      ctx.lineTo(x + 176, 256);
      ctx.lineTo(x + 128, 256);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = skin.gripColor;
    for (let x = -256; x < 768; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x + 48, 0);
      ctx.lineTo(x + 66, 0);
      ctx.lineTo(x + 194, 256);
      ctx.lineTo(x + 176, 256);
      ctx.closePath();
      ctx.fill();
    }
  } else if (skin.id === 'black_gel') {
    // Stealth matte-onyx barrel with crisp white/silver technical markings
    ctx.fillStyle = '#181c24';
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.22)';
    ctx.fillRect(0, 18, 512, 3);
    ctx.fillRect(0, 235, 512, 3);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
    ctx.font = 'bold 18px sans-serif';
    ctx.save();
    ctx.translate(160, 128);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('ONYX GEL 0.5', -62, 6);
    ctx.restore();
  } else if (skin.id === 'red_ballpoint') {
    // Glossy red teacher's clicker pen with clean cream pinstripe + ink check marks
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#ef4444');
    grad.addColorStop(0.5, '#dc2626');
    grad.addColorStop(1, '#991b1b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.fillRect(0, 14, 512, 5);
    ctx.fillRect(0, 236, 512, 5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.font = 'bold 18px sans-serif';
    ctx.save();
    ctx.translate(220, 128);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('CLICK 0.7', -44, 6);
    ctx.restore();
  } else {
    // Classic blue translucent barrel tint
    ctx.fillStyle = skin.barrelColor;
    ctx.fillRect(0, 0, 512, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Constructs a distinct, museum-grade 12–16 part composite 3D pen model tailored specifically
 * to each of the 8 pen designs in PEN_CATALOG, aligned along local +X (-halfL tail to +halfL tip)
 * and resting flush on y = 0.
 */
export function buildPen3DModel(
  skin: PenSkin,
  accentColor: string,
  castShadow: boolean
): Pen3DRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = PEN_RADIUS_3D;
  root.add(bodyGroup);

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableTexs: THREE.Texture[] = [];
  const materialsToFlash: THREE.MeshStandardMaterial[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T, flashable = false): T => {
    disposableMats.push(m);
    if (flashable && m instanceof THREE.MeshStandardMaterial) {
      materialsToFlash.push(m);
    }
    return m;
  };

  const L = PEN_LENGTH_3D;
  const R = PEN_RADIUS_3D;
  const halfL = L * 0.5;

  const isClassicBlue = skin.id === 'classic_blue';
  const isRedClicker = skin.id === 'red_ballpoint';
  const isBlackGel = skin.id === 'black_gel';
  const isPencil = skin.id === 'mechanical_pencil';
  const isFountain = skin.id === 'fountain_pen';
  const isTitanium = skin.id === 'premium_metallic';
  const isCustom = skin.id === 'custom_colorful';
  const isVarsityGold = skin.id === 'golden_chalk';

  const isMetallic = isTitanium || isVarsityGold;

  const barrelTex = createBarrelTexture(skin);
  disposableTexs.push(barrelTex);
  const brushedBump = getBrushedMetalBumpTexture();

  // --- Tailored PBR Materials with rich roughness/metalness contrast ---
  const barrelMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: isClassicBlue ? null : barrelTex,
      color: new THREE.Color(isClassicBlue ? '#e0f2fe' : 0xffffff),
      roughness: isVarsityGold
        ? 0.16
        : isTitanium
          ? 0.22
          : isFountain
            ? 0.08
            : isBlackGel
              ? 0.62
              : isPencil
                ? 0.36
                : isClassicBlue
                  ? 0.12
                  : 0.2,
      metalness: isVarsityGold
        ? 0.88
        : isTitanium
          ? 0.92
          : isFountain
            ? 0.18
            : isBlackGel
              ? 0.06
              : 0.05,
      anisotropy: isMetallic ? 0.85 : 0,
      bumpMap: isVarsityGold
        ? getFlutedBumpTexture()
        : isTitanium
          ? brushedBump
          : null,
      bumpScale: isVarsityGold ? 0.016 : isTitanium ? 0.008 : 0,
      clearcoat: isFountain || isVarsityGold || isClassicBlue || isRedClicker ? 1.0 : isBlackGel ? 0.12 : 0.65,
      clearcoatRoughness: isFountain || isClassicBlue ? 0.06 : 0.15,
      transparent: isClassicBlue,
      opacity: isClassicBlue ? 0.54 : 1.0,
      depthWrite: !isClassicBlue,
      envMapIntensity: isMetallic || isFountain ? 1.45 : 1.2,
    }),
    true
  );

  const capMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(skin.capColor),
      roughness: isPencil ? 0.88 : isBlackGel ? 0.56 : isVarsityGold ? 0.14 : isFountain ? 0.08 : 0.22,
      metalness: isTitanium ? 0.9 : isVarsityGold ? 0.35 : isFountain ? 0.18 : 0.08,
      clearcoat: isPencil ? 0 : isBlackGel ? 0.18 : 0.88,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.25,
    }),
    true
  );

  const gripPattern = isPencil || isTitanium || isVarsityGold ? 'knurled' : isCustom ? 'wavy' : 'ribbed';
  const effectiveGripColor = isRedClicker ? '#27272a' : isClassicBlue ? '#2563eb' : skin.gripColor;
  const gripTex = createGripTexture(effectiveGripColor, gripPattern);
  disposableTexs.push(gripTex);
  const gripMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: gripTex,
      bumpMap: gripPattern === 'knurled' ? getKnurledBumpTexture() : getGripBumpTexture(),
      bumpScale: gripPattern === 'knurled' ? 0.024 : 0.018,
      roughness: isPencil || isTitanium || isVarsityGold ? 0.36 : isBlackGel || isRedClicker ? 0.88 : 0.78,
      metalness: isPencil || isTitanium ? 0.72 : isVarsityGold ? 0.84 : 0.04,
      envMapIntensity: isPencil || isMetallic ? 1.25 : 0.85,
    }),
    true
  );

  const clipMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(isRedClicker ? '#e2e8f0' : skin.clipColor),
      roughness: isClassicBlue ? 0.24 : 0.12,
      metalness: isClassicBlue || isCustom ? 0.25 : 0.96,
      anisotropy: isClassicBlue || isCustom ? 0 : 0.82,
      bumpMap: isClassicBlue || isCustom ? null : brushedBump,
      bumpScale: 0.005,
      clearcoat: 0.65,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.48,
    }),
    false
  );

  const chromeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      roughness: 0.12,
      metalness: 0.96,
      anisotropy: 0.7,
      clearcoat: 0.5,
      envMapIntensity: 1.5,
    }),
    false
  );

  const tipMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(skin.tipColor),
      roughness: 0.14,
      metalness: 0.95,
      anisotropy: 0.7,
      clearcoat: 0.45,
      envMapIntensity: 1.45,
    }),
    false
  );

  const accentMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(accentColor),
      roughness: 0.2,
      metalness: 0.38,
      clearcoat: 0.8,
      emissive: new THREE.Color(accentColor),
      emissiveIntensity: 0.24,
    }),
    false
  );

  const addPart = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y = 0,
    z = 0,
    rotZ = -Math.PI / 2
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.z = rotZ;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    bodyGroup.add(mesh);
    return mesh;
  };

  // Layout along X from -halfL (tail) to +halfL (tip)
  const tailLen = L * 0.18;
  const barrelLen = L * 0.44;
  const gripLen = L * 0.21;
  const coneLen = L * 0.17;

  const tailX = -halfL + tailLen * 0.5;
  const barrelX = -halfL + tailLen + barrelLen * 0.5;
  const gripX = -halfL + tailLen + barrelLen + gripLen * 0.5;
  const coneStart = -halfL + tailLen + barrelLen + gripLen;

  // =========================================================================
  // 1. TAIL / FINIAL / ERASER / CLICKER MECHANISM (Bespoke per pen!)
  // =========================================================================
  if (isPencil) {
    // Beveled soft pink eraser + ribbed aluminum ferrule with twin crimp rings + lead indicator band
    const eraserPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(R * 0.68, 0.008),
      new THREE.Vector2(R * 0.85, 0.03),
      new THREE.Vector2(R * 0.87, tailLen * 0.48),
    ];
    const eraserGeo = trackGeo(new THREE.LatheGeometry(eraserPts, 20));
    addPart(eraserGeo, capMat, -halfL);

    const ferruleGeo = trackGeo(new THREE.CylinderGeometry(R * 0.99, R * 0.99, tailLen * 0.54, 22));
    addPart(ferruleGeo, chromeMat, -halfL + tailLen * 0.74);

    const crimpGeo = trackGeo(new THREE.TorusGeometry(R * 1.01, R * 0.065, 8, 22));
    for (const cx of [-halfL + tailLen * 0.58, -halfL + tailLen * 0.74, -halfL + tailLen * 0.9]) {
      const crimp = new THREE.Mesh(crimpGeo, chromeMat);
      crimp.position.set(cx, 0, 0);
      crimp.rotation.y = Math.PI / 2;
      bodyGroup.add(crimp);
    }
  } else if (isFountain) {
    // Cigar-tapered burgundy finial with gold crown button + ornate triple cap bands
    const finialPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(R * 0.56, 0.025),
      new THREE.Vector2(R * 0.86, 0.085),
      new THREE.Vector2(R * 1.02, 0.18),
      new THREE.Vector2(R * 1.06, tailLen),
    ];
    const finialGeo = trackGeo(new THREE.LatheGeometry(finialPts, 26));
    addPart(finialGeo, capMat, -halfL);

    // Gold finial dome jewel
    const finialCapGeo = trackGeo(new THREE.SphereGeometry(R * 0.42, 14, 10));
    const finialCap = new THREE.Mesh(finialCapGeo, clipMat);
    finialCap.position.set(-halfL + 0.015, 0, 0);
    finialCap.scale.set(0.55, 1, 1);
    bodyGroup.add(finialCap);

    // Triple gold cap bands (thick center + twin fine flanks)
    addPart(trackGeo(new THREE.CylinderGeometry(R * 1.11, R * 1.11, 0.048, 26)), clipMat, -halfL + tailLen);
    addPart(trackGeo(new THREE.CylinderGeometry(R * 1.08, R * 1.08, 0.014, 26)), clipMat, -halfL + tailLen - 0.04);
    addPart(trackGeo(new THREE.CylinderGeometry(R * 1.08, R * 1.08, 0.014, 26)), clipMat, -halfL + tailLen + 0.04);
  } else if (isVarsityGold) {
    // Royal championship crowned emerald & gold finial with faceted emerald cabochon
    const emeraldMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x059669,
        roughness: 0.08,
        metalness: 0.15,
        clearcoat: 1.0,
        emissive: 0x064e3b,
        emissiveIntensity: 0.35,
      })
    );
    const jewelGeo = trackGeo(new THREE.OctahedronGeometry(R * 0.58, 1));
    const jewel = new THREE.Mesh(jewelGeo, emeraldMat);
    jewel.position.set(-halfL + 0.022, 0, 0);
    jewel.scale.set(0.6, 1, 1);
    bodyGroup.add(jewel);

    const crownPts = [
      new THREE.Vector2(R * 0.65, 0.02),
      new THREE.Vector2(R * 0.96, 0.06),
      new THREE.Vector2(R * 1.08, 0.11),
      new THREE.Vector2(R * 0.98, 0.15),
      new THREE.Vector2(R * 1.04, tailLen),
    ];
    addPart(trackGeo(new THREE.LatheGeometry(crownPts, 24)), capMat, -halfL);
    addPart(trackGeo(new THREE.CylinderGeometry(R * 1.12, R * 1.12, 0.045, 24)), clipMat, -halfL + tailLen);
  } else if (isTitanium) {
    // Machined twist-action knurled gunmetal tail cap with beveled chrome crown
    const knurlCapMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x334155,
        roughness: 0.32,
        metalness: 0.88,
        bumpMap: getKnurledBumpTexture(),
        bumpScale: 0.022,
      }),
      true
    );
    addPart(trackGeo(new THREE.CylinderGeometry(R * 0.72, R * 0.94, 0.045, 16)), chromeMat, -halfL + 0.022);
    addPart(trackGeo(new THREE.CylinderGeometry(R * 0.98, R * 0.98, tailLen * 0.82, 8)), knurlCapMat, tailX + 0.022);
    addPart(trackGeo(new THREE.CylinderGeometry(R * 1.05, R * 1.05, 0.025, 24)), chromeMat, -halfL + tailLen);
  } else if (isClassicBlue) {
    // Classic school ballpoint vented navy end plug + stepped tapered cap collar
    addPart(trackGeo(new THREE.CylinderGeometry(R * 0.76, R * 0.94, tailLen * 0.42, 6)), capMat, -halfL + tailLen * 0.22);
    addPart(trackGeo(new THREE.CylinderGeometry(R * 1.02, R * 0.98, tailLen * 0.58, 6)), capMat, -halfL + tailLen * 0.72);
    // Tiny iconic top vent hole detail
    const ventMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x0f172a }));
    addPart(trackGeo(new THREE.CylinderGeometry(R * 0.24, R * 0.24, 0.012, 10)), ventMat, -halfL + 0.004);
  } else {
    // Retractable clicker plunger (Red Clicker, Black Gel, Custom Colourful)
    const clickerGeo = trackGeo(new THREE.CylinderGeometry(R * 0.56, R * 0.64, tailLen * 0.46, 20));
    addPart(clickerGeo, isBlackGel ? chromeMat : clipMat, -halfL + tailLen * 0.16);

    const plungerCrown = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(R * 0.56, 14, 10)),
      isBlackGel ? chromeMat : clipMat
    );
    plungerCrown.position.set(-halfL + 0.008, 0, 0);
    plungerCrown.scale.set(0.45, 1, 1);
    bodyGroup.add(plungerCrown);

    addPart(trackGeo(new THREE.CylinderGeometry(R * 1.01, R * 0.93, tailLen * 0.78, 24)), capMat, tailX + tailLen * 0.12);

    // Teacher's Red Clicker gets a realistic side-release thumb button!
    if (isRedClicker) {
      const sideBtn = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.09, R * 0.45, R * 0.36)),
        chromeMat
      );
      sideBtn.position.set(-halfL + tailLen * 0.68, 0, R * 0.95);
      bodyGroup.add(sideBtn);
    }
  }

  // =========================================================================
  // 2. MAIN PEN BARREL (Unique Silhouette & Interior per Pen!)
  // =========================================================================
  if (isFountain) {
    // Sculpted Cigar-Profile LatheGeometry barrel (gently fuller center)
    const cigarPts = [
      new THREE.Vector2(R * 1.05, 0),
      new THREE.Vector2(R * 1.12, barrelLen * 0.35),
      new THREE.Vector2(R * 1.1, barrelLen * 0.72),
      new THREE.Vector2(R * 1.0, barrelLen + 0.02),
    ];
    addPart(trackGeo(new THREE.LatheGeometry(cigarPts, 28)), barrelMat, -halfL + tailLen);
  } else if (isClassicBlue) {
    // Iconic 6-sided crystal-clear hexagonal barrel with visible cobalt ink tube, brass plug & nose spring!
    const hexBarrel = addPart(
      trackGeo(new THREE.CylinderGeometry(R * 1.02, R * 1.01, barrelLen + 0.02, 6)),
      barrelMat,
      barrelX
    );
    hexBarrel.renderOrder = 3;

    const inkMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(skin.barrelSecondary),
        roughness: 0.22,
        metalness: 0.1,
        clearcoat: 0.6,
      })
    );
    // Visible inner ink cartridge running inside the transparent barrel
    addPart(trackGeo(new THREE.CylinderGeometry(R * 0.36, R * 0.36, barrelLen * 0.95, 14)), inkMat, barrelX - 0.02);

    // Brass ink connector plug + coiled steel spring rings near front
    const brassMat = trackMat(
      new THREE.MeshPhysicalMaterial({ color: 0xd97706, roughness: 0.24, metalness: 0.9 })
    );
    addPart(trackGeo(new THREE.CylinderGeometry(R * 0.44, R * 0.44, 0.055, 14)), brassMat, barrelX + barrelLen * 0.42);
    for (let i = 0; i < 4; i++) {
      const coil = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(R * 0.48, R * 0.045, 6, 16)),
        chromeMat
      );
      coil.position.set(barrelX + barrelLen * 0.22 + i * 0.032, 0, 0);
      coil.rotation.y = Math.PI / 2;
      bodyGroup.add(coil);
    }
  } else if (isPencil) {
    // Crisp 6-sided hexagonal drafting barrel
    addPart(trackGeo(new THREE.CylinderGeometry(R * 0.98, R * 0.98, barrelLen + 0.02, 6)), barrelMat, barrelX);
    // Lead-grade black & silver indicator collar near top of barrel
    const indicatorMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.3 }));
    addPart(trackGeo(new THREE.CylinderGeometry(R * 1.02, R * 1.02, 0.052, 20)), indicatorMat, -halfL + tailLen + 0.085);
  } else if (isTitanium) {
    // Precision-machined octagonal (8-sided) titanium executive barrel with chamfered shoulders
    addPart(trackGeo(new THREE.CylinderGeometry(R * 1.02, R * 1.01, barrelLen + 0.02, 8)), barrelMat, barrelX);
  } else {
    // Smooth high-segment barrel (Red Clicker, Black Gel, Custom Colourful, Varsity Gold)
    const segs = isVarsityGold ? 32 : 28;
    addPart(trackGeo(new THREE.CylinderGeometry(R * 1.01, R * 1.0, barrelLen + 0.02, segs)), barrelMat, barrelX);

    // Red Clicker ink-level window slot along upper flank
    if (isRedClicker) {
      const windowMat = trackMat(
        new THREE.MeshPhysicalMaterial({ color: 0x7f1d1d, roughness: 0.1, metalness: 0.1, clearcoat: 1.0 })
      );
      const slot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(barrelLen * 0.44, R * 0.22, R * 0.22)), windowMat);
      slot.position.set(barrelX, 0, R * 0.93);
      bodyGroup.add(slot);
    }
  }

  // =========================================================================
  // 3. PLAYER IDENTITY COLLAR & MID-BARREL TRIM RING
  // =========================================================================
  const ringGeo = trackGeo(new THREE.TorusGeometry(R * (isFountain ? 1.08 : 1.05), R * 0.14, 12, 26));
  const ringMesh = new THREE.Mesh(ringGeo, accentMat);
  ringMesh.position.set(-halfL + tailLen + 0.032, 0, 0);
  ringMesh.rotation.y = Math.PI / 2;
  ringMesh.castShadow = castShadow;
  bodyGroup.add(ringMesh);

  // Center metallic separator ring between barrel & grip
  const trimMat = isBlackGel || isPencil || isTitanium ? chromeMat : clipMat;
  addPart(
    trackGeo(new THREE.CylinderGeometry(R * 1.07, R * 1.07, isVarsityGold ? 0.055 : 0.036, 26)),
    trimMat,
    -halfL + tailLen + barrelLen
  );

  // =========================================================================
  // 4. ERGONOMIC GRIP SECTION (Contoured Hourglass / Knurled / Sculpted!)
  // =========================================================================
  if (isBlackGel || isCustom) {
    // Contoured hourglass soft-cushion rubber grip via LatheGeometry!
    const gripPts = [
      new THREE.Vector2(R * 1.03, 0),
      new THREE.Vector2(R * 1.11, gripLen * 0.24),
      new THREE.Vector2(R * 1.05, gripLen * 0.56),
      new THREE.Vector2(R * 1.1, gripLen * 0.85),
      new THREE.Vector2(R * 1.01, gripLen),
    ];
    addPart(trackGeo(new THREE.LatheGeometry(gripPts, 26)), gripMat, -halfL + tailLen + barrelLen);
  } else if (isFountain) {
    // Smooth concave black lacquer grip section leading into the gold nib
    const secPts = [
      new THREE.Vector2(R * 1.0, 0),
      new THREE.Vector2(R * 0.88, gripLen * 0.45),
      new THREE.Vector2(R * 0.82, gripLen * 0.8),
      new THREE.Vector2(R * 0.9, gripLen),
    ];
    const secMat = trackMat(
      new THREE.MeshPhysicalMaterial({ color: 0x1c1917, roughness: 0.14, metalness: 0.12, clearcoat: 0.9 })
    );
    addPart(trackGeo(new THREE.LatheGeometry(secPts, 24)), secMat, -halfL + tailLen + barrelLen);
    // Gold nib-collar band
    addPart(trackGeo(new THREE.CylinderGeometry(R * 0.93, R * 0.93, 0.022, 24)), clipMat, coneStart);
  } else if (isClassicBlue) {
    // Frosted translucent ribbed finger grip matching translucent school ballpoint
    const blueGripMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        map: gripTex,
        bumpMap: getGripBumpTexture(),
        bumpScale: 0.018,
        roughness: 0.44,
        metalness: 0.06,
        transparent: true,
        opacity: 0.66,
      }),
      true
    );
    addPart(trackGeo(new THREE.CylinderGeometry(R * 1.05, R * 1.03, gripLen, 24)), blueGripMat, gripX);
  } else {
    // Precision knurled / textured cylindrical grip (Mechanical Pencil, Titanium, Varsity Gold, Red Clicker)
    addPart(trackGeo(new THREE.CylinderGeometry(R * 1.05, R * 1.04, gripLen, 24)), gripMat, gripX);
    if (isTitanium) {
      // Recessed twin silver rings inside machined titanium grip
      const r1 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(R * 1.06, R * 0.045, 8, 24)), chromeMat);
      r1.position.set(gripX - gripLen * 0.25, 0, 0);
      r1.rotation.y = Math.PI / 2;
      bodyGroup.add(r1);
      const r2 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(R * 1.06, R * 0.045, 8, 24)), chromeMat);
      r2.position.set(gripX + gripLen * 0.25, 0, 0);
      r2.rotation.y = Math.PI / 2;
      bodyGroup.add(r2);
    }
  }

  // =========================================================================
  // 5. NOSE CONE & WRITING TIP / CALLIGRAPHY NIB / DRAFTING LEAD SLEEVE
  // =========================================================================
  if (isFountain) {
    // Ribbed dark ebonite ink feed directly beneath the gold nib
    const feedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.55 }));
    const feedGeo = trackGeo(new THREE.CylinderGeometry(R * 0.22, R * 0.42, coneLen * 0.72, 12));
    addPart(feedGeo, feedMat, coneStart + coneLen * 0.36, -R * 0.2, 0);

    // Sculpted ornate gold calligraphy nib (ExtrudeGeometry with flared wings + engraved slit + breather hole)
    const nibShape = new THREE.Shape();
    nibShape.moveTo(0, -R * 0.54);
    nibShape.quadraticCurveTo(coneLen * 0.26, -R * 0.8, coneLen * 0.44, -R * 0.66);
    nibShape.lineTo(coneLen * 1.02, 0);
    nibShape.lineTo(coneLen * 0.44, R * 0.66);
    nibShape.quadraticCurveTo(coneLen * 0.26, R * 0.8, 0, R * 0.54);
    nibShape.closePath();

    const nibGeo = trackGeo(
      new THREE.ExtrudeGeometry(nibShape, {
        depth: 0.022,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 2,
      })
    );
    nibGeo.rotateX(Math.PI / 2);
    const nibMesh = new THREE.Mesh(nibGeo, tipMat);
    nibMesh.position.set(coneStart + 0.01, 0.014, 0);
    nibMesh.castShadow = castShadow;
    bodyGroup.add(nibMesh);

    // Central dark slit + breather hole on top of nib
    const slitMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x451a03 }));
    const breather = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(R * 0.13, R * 0.13, 0.01, 10)), slitMat);
    breather.position.set(coneStart + coneLen * 0.42, 0.026, 0);
    bodyGroup.add(breather);

    const slitLine = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(coneLen * 0.52, 0.008, 0.012)), slitMat);
    slitLine.position.set(coneStart + coneLen * 0.7, 0.026, 0);
    bodyGroup.add(slitLine);

    // Polished rhodium/silver iridium tipping point
    const iridium = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(R * 0.12, 10, 8)), chromeMat);
    iridium.position.set(coneStart + coneLen * 1.02, 0.006, 0);
    bodyGroup.add(iridium);
  } else if (isPencil) {
    // Stepped telescopic drafting cone + thin 0.5mm chrome lead pipe + dark graphite lead!
    const draftPts = [
      new THREE.Vector2(R * 1.0, 0),
      new THREE.Vector2(R * 0.72, coneLen * 0.34),
      new THREE.Vector2(R * 0.5, coneLen * 0.38),
      new THREE.Vector2(R * 0.36, coneLen * 0.62),
      new THREE.Vector2(R * 0.24, coneLen * 0.66),
      new THREE.Vector2(R * 0.16, coneLen * 0.8),
    ];
    addPart(trackGeo(new THREE.LatheGeometry(draftPts, 22)), chromeMat, coneStart);

    // Ultra-fine drafting sleeve + graphite tip
    addPart(trackGeo(new THREE.CylinderGeometry(R * 0.09, R * 0.1, coneLen * 0.24, 10)), chromeMat, halfL - coneLen * 0.12);
    const graphiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.45, metalness: 0.35 }));
    addPart(trackGeo(new THREE.CylinderGeometry(R * 0.048, R * 0.055, coneLen * 0.16, 10)), graphiteMat, halfL + 0.015);
  } else {
    // Sculpted curved LatheGeometry nose cone (stepped for Titanium/Varsity Gold, smooth for Gel/Ballpoint)
    const lathePts = isMetallic
      ? [
          new THREE.Vector2(R * 1.03, 0),
          new THREE.Vector2(R * 0.96, coneLen * 0.15),
          new THREE.Vector2(R * 0.82, coneLen * 0.22),
          new THREE.Vector2(R * 0.62, coneLen * 0.52),
          new THREE.Vector2(R * 0.38, coneLen * 0.78),
          new THREE.Vector2(R * 0.2, coneLen * 0.92),
        ]
      : [
          new THREE.Vector2(R * 1.01, 0),
          new THREE.Vector2(R * 0.94, coneLen * 0.18),
          new THREE.Vector2(R * 0.68, coneLen * 0.48),
          new THREE.Vector2(R * 0.4, coneLen * 0.76),
          new THREE.Vector2(R * 0.21, coneLen * 0.92),
        ];
    addPart(trackGeo(new THREE.LatheGeometry(lathePts, 26)), isBlackGel ? chromeMat : tipMat, coneStart);

    // Fine stainless writing needle + polished tungsten roller ball
    const needleRadiusTop = isBlackGel ? R * 0.095 : R * 0.125;
    addPart(
      trackGeo(new THREE.CylinderGeometry(needleRadiusTop, R * 0.19, coneLen * 0.24, 14)),
      chromeMat,
      halfL - coneLen * 0.04
    );
    const ball = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(R * 0.11, 10, 10)), chromeMat);
    ball.position.set(halfL + 0.01, 0, 0);
    bodyGroup.add(ball);
  }

  // =========================================================================
  // 6. SCULPTED POCKET CLIP (Bespoke Profile per Pen!)
  // =========================================================================
  const clipLen = barrelLen * (isFountain || isVarsityGold ? 0.74 : 0.66);
  const clipAnchorX = -halfL + tailLen + 0.015;
  const activeClipMat = isPencil ? chromeMat : clipMat;

  if (isFountain || isVarsityGold) {
    // Tapered luxury spear/arrow pocket clip extruded with smooth bevels
    const clipShape = new THREE.Shape();
    clipShape.moveTo(0, -R * 0.18);
    clipShape.lineTo(clipLen * 0.78, -R * 0.12);
    clipShape.lineTo(clipLen, 0);
    clipShape.lineTo(clipLen * 0.78, R * 0.12);
    clipShape.lineTo(0, R * 0.18);
    clipShape.closePath();

    const clipGeo = trackGeo(
      new THREE.ExtrudeGeometry(clipShape, {
        depth: R * 0.14,
        bevelEnabled: true,
        bevelThickness: 0.005,
        bevelSize: 0.005,
        bevelSegments: 2,
      })
    );
    clipGeo.rotateX(Math.PI / 2);
    const clipMesh = new THREE.Mesh(clipGeo, activeClipMat);
    clipMesh.position.set(clipAnchorX, R * 1.24, 0);
    clipMesh.castShadow = castShadow;
    bodyGroup.add(clipMesh);

    const stem = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, R * 0.34, R * 0.32)), activeClipMat);
    stem.position.set(clipAnchorX + 0.02, R * 1.04, 0);
    bodyGroup.add(stem);
  } else if (isBlackGel || isTitanium) {
    // Architectural twin-rail cutout spring clip (signature gel / executive detail)
    const railGeo = trackGeo(new THREE.BoxGeometry(clipLen, R * 0.14, R * 0.1));
    for (const zOff of [-R * 0.13, R * 0.13]) {
      const rail = new THREE.Mesh(railGeo, activeClipMat);
      rail.position.set(clipAnchorX + clipLen * 0.48, R * 1.2, zOff);
      rail.castShadow = castShadow;
      bodyGroup.add(rail);
    }
    const endBridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, R * 0.18, R * 0.36)), activeClipMat);
    endBridge.position.set(clipAnchorX + clipLen * 0.94, R * 1.16, 0);
    bodyGroup.add(endBridge);

    const stem = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, R * 0.32, R * 0.36)), activeClipMat);
    stem.position.set(clipAnchorX + 0.02, R * 1.03, 0);
    bodyGroup.add(stem);
  } else {
    // Classic school-pen curved pocket clip + riser + rounded catch bead
    const clipBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(clipLen, R * 0.18, R * 0.32)),
      activeClipMat
    );
    clipBar.position.set(clipAnchorX + clipLen * 0.45, R * 1.18, 0);
    clipBar.castShadow = castShadow;
    bodyGroup.add(clipBar);

    const clipStem = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.055, R * 0.34, R * 0.32)),
      activeClipMat
    );
    clipStem.position.set(clipAnchorX + 0.01, R * 1.0, 0);
    bodyGroup.add(clipStem);

    const clipTip = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(R * 0.18, 12, 10)), activeClipMat);
    clipTip.position.set(clipAnchorX + clipLen * 0.92, R * 1.12, 0);
    bodyGroup.add(clipTip);
  }

  // =========================================================================
  // 7. DUAL-LAYER GROUNDED CONTACT SHADOW PLANE
  // =========================================================================
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(L * 1.24, R * 4.2));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: getSoftContactShadowTexture(),
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.008;
  contactShadow.renderOrder = 2;
  root.add(contactShadow);

  return {
    root,
    bodyGroup,
    contactShadow,
    materialsToFlash,
    dispose: () => {
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      disposableTexs.forEach((t) => t.dispose());
    },
  };
}
