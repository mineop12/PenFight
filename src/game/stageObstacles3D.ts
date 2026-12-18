import * as THREE from 'three';
import { DESK_BOTTOM, DESK_LEFT, DESK_RIGHT, DESK_TOP } from './rules';
import { WORLD_SCALE } from './pen3DBuilder';
import type { DeskObstacleSpec } from './types';

const DESK_CENTER_X = (DESK_LEFT + DESK_RIGHT) * 0.5;
const DESK_CENTER_Y = (DESK_TOP + DESK_BOTTOM) * 0.5;

export interface StageObstacle3DItem {
  spec: DeskObstacleSpec;
  root: THREE.Group;
  hitScalePulse: number;
}

export interface StageObstacles3DBundle {
  group: THREE.Group;
  items: StageObstacle3DItem[];
  setCastShadow: (enabled: boolean) => void;
  dispose: () => void;
}

function toWorldX(px: number): number {
  return (px - DESK_CENTER_X) / WORLD_SCALE;
}

function toWorldZ(py: number): number {
  return (py - DESK_CENTER_Y) / WORLD_SCALE;
}

function createRulerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  // Rich lacquered maple wood ruler face
  const grad = ctx.createLinearGradient(0, 0, 0, 96);
  grad.addColorStop(0, '#dcb46c');
  grad.addColorStop(0.5, '#cc9d52');
  grad.addColorStop(1, '#b8863d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 96);

  // Fine wood grain streaks
  ctx.strokeStyle = 'rgba(78, 42, 12, 0.2)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 16; i++) {
    const y = 6 + i * 5.8;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y + Math.sin(i) * 1.5);
    ctx.stroke();
  }

  // Darkened brass measurement lip along top
  ctx.fillStyle = '#8b5e18';
  ctx.fillRect(0, 0, 512, 12);

  // Crisp high-contrast centimeter & millimeter ruler ticks
  ctx.strokeStyle = '#1f1106';
  ctx.fillStyle = '#1f1106';
  ctx.font = 'bold 20px monospace';
  ctx.textAlign = 'center';
  const totalCm = 15;
  const padX = 24;
  const usableW = 512 - padX * 2;
  for (let mm = 0; mm <= totalCm * 5; mm++) {
    const x = padX + (mm / (totalCm * 5)) * usableW;
    const isCm = mm % 5 === 0;
    const tickLen = isCm ? 30 : 16;
    ctx.lineWidth = isCm ? 3.5 : 1.8;
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x, 12 + tickLen);
    ctx.stroke();
    if (isCm) {
      const num = mm / 5;
      if (num > 0 && num < totalCm) {
        ctx.fillText(String(num), x, 64);
      }
    }
  }

  // Subtle school stamp
  ctx.font = 'bold 12px sans-serif';
  ctx.fillStyle = 'rgba(42, 22, 8, 0.82)';
  ctx.fillText('ROOM 204 · STANDARD 30CM', 256, 86);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createPencilCaseTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  // Navy canvas fabric base
  ctx.fillStyle = '#1e3a5f';
  ctx.fillRect(0, 0, 256, 320);

  // Subtle woven canvas cross-hatch
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.lineWidth = 1;
  for (let x = 0; x < 256; x += 6) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 320);
    ctx.stroke();
  }
  for (let y = 0; y < 320; y += 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  // Stitched border seam
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([8, 6]);
  ctx.strokeRect(14, 14, 228, 292);
  ctx.setLineDash([]);

  // Center matte canvas label patch with high-contrast navy ink
  ctx.fillStyle = '#eee6d6';
  ctx.fillRect(42, 110, 172, 98);
  ctx.strokeStyle = '#1e3a8a';
  ctx.lineWidth = 3;
  ctx.strokeRect(47, 115, 162, 88);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DESK KIT', 128, 154);
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 13px monospace';
  ctx.fillText('PENCIL CASE', 128, 180);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadow(w: number, d: number, resources: { geos: THREE.BufferGeometry[]; mats: THREE.Material[] }): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w * 1.14, d * 1.14);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x1a0e06,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  resources.geos.push(geo);
  resources.mats.push(mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.006;
  return mesh;
}

export function buildStageObstacles3D(
  obstacles: readonly DeskObstacleSpec[],
  castShadow: boolean
): StageObstacles3DBundle {
  const group = new THREE.Group();
  const items: StageObstacle3DItem[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  let rulerTex: THREE.CanvasTexture | null = null;
  let caseTex: THREE.CanvasTexture | null = null;

  for (const spec of obstacles) {
    const root = new THREE.Group();
    const w3 = spec.width / WORLD_SCALE;
    const d3 = spec.height / WORLD_SCALE;

    root.add(createContactShadow(w3, d3, { geos, mats }));

    if (spec.kind === 'eraser') {
      // Classic dual-tone pink/blue school rubber eraser with crisp paper sleeve
      const h3 = 0.24;
      const pinkW = w3 * 0.66;
      const blueW = w3 * 0.34;

      const pinkGeo = new THREE.BoxGeometry(pinkW, h3, d3);
      const pinkMat = new THREE.MeshStandardMaterial({
        color: 0xf472b6,
        roughness: 0.84,
        metalness: 0.02,
      });
      const pinkMesh = new THREE.Mesh(pinkGeo, pinkMat);
      pinkMesh.position.set(-blueW * 0.5, h3 * 0.5, 0);
      pinkMesh.castShadow = castShadow;
      pinkMesh.receiveShadow = true;

      const blueGeo = new THREE.BoxGeometry(blueW, h3, d3);
      const blueMat = new THREE.MeshStandardMaterial({
        color: 0x3b82f6,
        roughness: 0.86,
        metalness: 0.02,
      });
      const blueMesh = new THREE.Mesh(blueGeo, blueMat);
      blueMesh.position.set(pinkW * 0.5, h3 * 0.5, 0);
      blueMesh.castShadow = castShadow;
      blueMesh.receiveShadow = true;

      // Crisp cream paper wrapper around the middle
      const sleeveGeo = new THREE.BoxGeometry(w3 * 0.44, h3 + 0.014, d3 + 0.014);
      const sleeveMat = new THREE.MeshStandardMaterial({
        color: 0xfbf8f1,
        roughness: 0.65,
        metalness: 0.02,
      });
      const sleeveMesh = new THREE.Mesh(sleeveGeo, sleeveMat);
      sleeveMesh.position.set(-w3 * 0.06, h3 * 0.5, 0);
      sleeveMesh.castShadow = castShadow;
      sleeveMesh.receiveShadow = true;

      // Thin blue band on paper wrapper
      const stripeGeo = new THREE.BoxGeometry(w3 * 0.14, h3 + 0.018, d3 + 0.018);
      const stripeMat = new THREE.MeshStandardMaterial({
        color: 0x1d4ed8,
        roughness: 0.5,
      });
      const stripeMesh = new THREE.Mesh(stripeGeo, stripeMat);
      stripeMesh.position.set(-w3 * 0.06, h3 * 0.5, 0);

      geos.push(pinkGeo, blueGeo, sleeveGeo, stripeGeo);
      mats.push(pinkMat, blueMat, sleeveMat, stripeMat);
      root.add(pinkMesh, blueMesh, sleeveMesh, stripeMesh);
    } else if (spec.kind === 'ruler') {
      // Maple wooden classroom ruler with printed millimeter markings & brass lip
      if (!rulerTex) {
        rulerTex = createRulerTexture();
        texs.push(rulerTex);
      }
      const h3 = 0.16;
      const bodyGeo = new THREE.BoxGeometry(w3, h3, d3);
      const topMat = new THREE.MeshStandardMaterial({
        map: rulerTex,
        roughness: 0.72,
        metalness: 0.02,
      });
      const sideMat = new THREE.MeshStandardMaterial({
        color: 0xb0803c,
        roughness: 0.68,
        metalness: 0.04,
      });
      const rulerMesh = new THREE.Mesh(bodyGeo, [
        sideMat,
        sideMat,
        topMat,
        sideMat,
        sideMat,
        sideMat,
      ]);
      rulerMesh.position.y = h3 * 0.5;
      rulerMesh.castShadow = castShadow;
      rulerMesh.receiveShadow = true;

      // Brass highlight strip along front edge
      const brassGeo = new THREE.BoxGeometry(w3, 0.04, 0.035);
      const brassMat = new THREE.MeshStandardMaterial({
        color: 0xd4a438,
        roughness: 0.28,
        metalness: 0.85,
      });
      const brassMesh = new THREE.Mesh(brassGeo, brassMat);
      brassMesh.position.set(0, h3 - 0.02, -d3 * 0.5 + 0.018);

      geos.push(bodyGeo, brassGeo);
      mats.push(topMat, sideMat, brassMat);
      root.add(rulerMesh, brassMesh);
    } else {
      // Zippered navy school pencil case with top patch & gold zipper pull
      if (!caseTex) {
        caseTex = createPencilCaseTexture();
        texs.push(caseTex);
      }
      const h3 = 0.36;
      const boxGeo = new THREE.BoxGeometry(w3, h3, d3);
      const topMat = new THREE.MeshStandardMaterial({
        map: caseTex,
        roughness: 0.88,
        metalness: 0.02,
      });
      const fabricMat = new THREE.MeshStandardMaterial({
        color: 0x162c49,
        roughness: 0.84,
        metalness: 0.04,
      });
      const caseMesh = new THREE.Mesh(boxGeo, [
        fabricMat,
        fabricMat,
        topMat,
        fabricMat,
        fabricMat,
        fabricMat,
      ]);
      caseMesh.position.y = h3 * 0.5;
      caseMesh.castShadow = castShadow;
      caseMesh.receiveShadow = true;

      // Metallic gold zipper rail & pull tab
      const zipGeo = new THREE.BoxGeometry(w3 + 0.012, 0.035, 0.045);
      const zipMat = new THREE.MeshStandardMaterial({
        color: 0xeab308,
        roughness: 0.3,
        metalness: 0.82,
      });
      const zipMesh = new THREE.Mesh(zipGeo, zipMat);
      zipMesh.position.set(0, h3 * 0.56, d3 * 0.5 - 0.008);

      const pullGeo = new THREE.BoxGeometry(0.11, 0.03, 0.14);
      const pullMesh = new THREE.Mesh(pullGeo, zipMat);
      pullMesh.position.set(w3 * 0.32, h3 * 0.52, d3 * 0.5 + 0.055);
      pullMesh.rotation.y = 0.25;

      geos.push(boxGeo, zipGeo, pullGeo);
      mats.push(topMat, fabricMat, zipMat);
      root.add(caseMesh, zipMesh, pullMesh);
    }

    root.position.set(toWorldX(spec.x), 0, toWorldZ(spec.y));
    root.rotation.y = -spec.angle;
    group.add(root);
    items.push({ spec, root, hitScalePulse: 0 });
  }

  return {
    group,
    items,
    setCastShadow(enabled: boolean) {
      group.traverse((obj: THREE.Object3D) => {
        if ((obj as THREE.Mesh).isMesh && (obj as THREE.Mesh).geometry.type !== 'PlaneGeometry') {
          obj.castShadow = enabled;
        }
      });
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
