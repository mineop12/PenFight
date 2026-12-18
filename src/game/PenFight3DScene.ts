import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import Matter from 'matter-js';
import {
  DESK_BOTTOM,
  DESK_LEFT,
  DESK_RIGHT,
  DESK_TOP,
  FIXED_PHYSICS_STEP_MS,
  MAX_DRAG_DISTANCE,
  MIN_DRAG_DISTANCE,
  PEN_FRICTION_AIR,
  PEN_LENGTH,
  PEN_MASS,
  PEN_RESTITUTION,
  PEN_THICKNESS,
  SETTLE_ANGULAR_EPS,
  SETTLE_LINEAR_EPS,
  computeFlickImpulse,
  isPenOffDesk,
} from './rules';
import {
  PEN_RADIUS_3D,
  WORLD_SCALE,
  buildPen3DModel,
  type Pen3DRig,
} from './pen3DBuilder';
import {
  FLOOR_Y,
  buildClassroom3D,
  type Classroom3DEnvironment,
} from './classroom3DBuilder';
import {
  buildStageObstacles3D,
  type StageObstacles3DBundle,
} from './stageObstacles3D';
import {
  getDeskStageById,
  getEffectivePenPhysics,
  type EffectivePenPhysics,
} from './stages';
import { soundEngine, type PenSoundStyle } from './sound';
import type {
  CameraViewMode,
  DeskObstacleKind,
  DeskStageId,
  FlickImpulse,
  GraphicsQuality,
  PenPhysicsState,
  PenSkin,
  PlayerSlot,
  SettingsState,
} from './types';

export type { CameraViewMode };

export interface AimReadoutState {
  visible: boolean;
  screenX: number;
  screenY: number;
  text: string;
  color: string;
}

export interface SceneCallbacks {
  onLocalFlick: (slot: PlayerSlot, impulse: FlickImpulse) => void;
  onTurnSettled: (result: {
    penStates: { p1: PenPhysicsState; p2: PenPhysicsState };
    p1Off: boolean;
    p2Off: boolean;
    collisionsThisTurn: number;
    obstacleHitsThisTurn: number;
    hardestFlickPower: number;
    shotAbsSpin: number;
    shotSlot: PlayerSlot | null;
    shotSeq: number;
  }) => void;
  onCollisionEffect?: (intensity: number) => void;
  onAimReadout?: (readout: AimReadoutState) => void;
}

export interface RoundLoadConfig {
  p1Skin: PenSkin;
  p2Skin: PenSkin;
  p1Color: string;
  p2Color: string;
  penStates: { p1: PenPhysicsState; p2: PenPhysicsState };
  activeTurn: PlayerSlot;
  canLocalControlP1: boolean;
  canLocalControlP2: boolean;
  stageId?: DeskStageId;
  penClassesEnabled?: boolean;
}

interface Pen3DActor {
  slot: PlayerSlot;
  style: PenSoundStyle;
  accentColorHex: number;
  physics: EffectivePenPhysics;
  body: Matter.Body;
  rig: Pen3DRig;
  rollAngle: number;
  trailCooldown: number;
  fellOff: boolean;
  fallProgress: number;
  fallX: number;
  fallY: number;
  fallZ: number;
  fallVx: number;
  fallVy: number;
  fallVz: number;
  fallYaw: number;
  fallPitch: number;
  fallRoll: number;
  fallYawVel: number;
  fallPitchVel: number;
  fallRollVel: number;
  bouncedFloor: boolean;
  hitFlashTimer: number;
}

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  life: number;
  maxLife: number;
  size: number;
  color: number;
}

interface PuffParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  startSize: number;
  endSize: number;
  peakAlpha: number;
  r: number;
  g: number;
  b: number;
}

// Canonical 2D desk center mapped to Three.js world origin (0, 0, 0)
const DESK_CENTER_X = (DESK_LEFT + DESK_RIGHT) * 0.5; // 640
const DESK_CENTER_Y = (DESK_TOP + DESK_BOTTOM) * 0.5; // 372

function toWorldX(px: number): number {
  return (px - DESK_CENTER_X) / WORLD_SCALE;
}

function toWorldZ(py: number): number {
  return (py - DESK_CENTER_Y) / WORLD_SCALE;
}

function toPhysicsX(wx: number): number {
  return wx * WORLD_SCALE + DESK_CENTER_X;
}

function toPhysicsY(wz: number): number {
  return wz * WORLD_SCALE + DESK_CENTER_Y;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return false;
  }
}

const SPARK_COUNT = 104;
const PUFF_COUNT = 96;

export class PenFight3DScene {
  private container: HTMLElement;
  private callbacks: SceneCallbacks;
  private settings: SettingsState;
  private isSoftwareGl: boolean;

  // Three.js core
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envRenderTarget: THREE.WebGLRenderTarget;
  private classroom: Classroom3DEnvironment;
  private keyLight: THREE.DirectionalLight;

  // Matter.js deterministic 60Hz engine (zero gravity top-down desk plane)
  private engine: Matter.Engine;
  private pens: Record<PlayerSlot, Pen3DActor | null> = { p1: null, p2: null };
  private currentStageId: DeskStageId = 'classic';
  private penClassesEnabled = false;
  private obstacleBodies: Matter.Body[] = [];
  private obstacleKindByBodyId = new Map<number, DeskObstacleKind>();
  private obstacleBundle: StageObstacles3DBundle | null = null;
  private obstacleItemByBodyId = new Map<number, number>();

  // Turn & simulation state
  private activeTurn: PlayerSlot = 'p1';
  private canControl: Record<PlayerSlot, boolean> = { p1: true, p2: false };
  private isResolving = false;
  private resolvingSlot: PlayerSlot | null = null;
  private resolvingSeq = 0;
  private isPausedSim = false;
  private settleFrames = 0;
  private turnElapsedMs = 0;
  private collisionsThisTurn = 0;
  private obstacleHitsThisTurn = 0;
  private hardestFlickPower = 0;
  private lastShotAbsSpin = 0;
  private physicsAccumulatorMs = 0;

  // Juice & KO slow-mo
  private hitstopTimer = 0;
  private koSlowMoTimer = 0;
  private koSlowMoDuration = 0.88;
  private shakeTrauma = 0;
  private auraPhase = 0;

  // Spherical camera framing & view mode (smooth orbital transitions across all 5 angles)
  private cameraMode: CameraViewMode = 'angled';
  private camAzCurrent = 0;
  private camAzTarget = 0;
  private camPitchCurrent = THREE.MathUtils.degToRad(39);
  private camPitchTarget = THREE.MathUtils.degToRad(39);
  private camDistCurrent = 12.6;
  private camDistTarget = 12.6;
  private camLookCurrent = new THREE.Vector3(0, -0.18, 0.08);
  private camLookTarget = new THREE.Vector3(0, -0.18, 0.08);
  private camFovCurrent = 38;
  private camFovTarget = 38;
  private viewportWidth = 1280;
  private viewportHeight = 720;

  // Pointer drag-to-flick state (raycasted onto y = 0 tabletop plane)
  private isDragging = false;
  private isTouchDrag = false;
  private dragPointerId: number | null = null;
  private activeDragSlot: PlayerSlot | null = null;
  private grabX = 0;
  private grabY = 0;
  private dragX = 0;
  private dragY = 0;
  private lastReadoutVisible = false;
  private lastAimTickBucket = 0;

  // 3D Active-turn aura & aiming overlays (pre-allocated, zero GC)
  private auraGroup: THREE.Group;
  private auraGeos: THREE.BufferGeometry[] = [];
  private auraMat: THREE.MeshBasicMaterial;
  private aimGroup: THREE.Group;
  private grabDotMesh: THREE.Mesh;
  private tetherMesh: THREE.Mesh;
  private tetherMat: THREE.MeshBasicMaterial;
  private pullRingMesh: THREE.Mesh;
  private pullDiscMesh: THREE.Mesh;
  private pullDiscMat: THREE.MeshBasicMaterial;
  private cueDots: THREE.Mesh[] = [];
  private cueDotMats: THREE.MeshBasicMaterial[] = [];
  private cueChevron: THREE.Mesh;
  private cueChevronMat: THREE.MeshBasicMaterial;

  // Pooled 3D InstancedMesh spark particles
  private sparkMesh: THREE.InstancedMesh;
  private sparks: SparkParticle[] = [];
  private sparkCursor = 0;

  // Pooled 3D soft-glow chalk/trail/impact puff particles (ShaderMaterial Points, zero GC)
  private puffPoints: THREE.Points;
  private puffMat: THREE.ShaderMaterial;
  private puffPositions: Float32Array;
  private puffColors: Float32Array;
  private puffSizes: Float32Array;
  private puffAlphas: Float32Array;
  private puffs: PuffParticle[] = [];
  private puffCursor = 0;

  // Floating sunlit classroom dust motes & 3D collision shockwave ring
  private rimLight: THREE.DirectionalLight;
  private windowSoftbox: THREE.RectAreaLight | null = null;
  private dustPoints: THREE.Points;
  private dustTex: THREE.CanvasTexture;
  private dustBasePos: Float32Array;
  private dustPhases: Float32Array;
  private shockwaveRing: THREE.Mesh;
  private shockwaveMat: THREE.MeshBasicMaterial;
  private shockwaveLife = 0;
  private shockwaveMaxLife = 0.34;
  private shockwavePeakScale = 1;
  private atmosphereTime = 0;

  // Reusable scratch objects (zero allocations inside render loop)
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndcPointer = new THREE.Vector2();
  private readonly deskPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly rayHitPoint = new THREE.Vector3();
  private readonly projVec = new THREE.Vector3();
  private readonly dummyMatrix = new THREE.Matrix4();
  private readonly dummyPos = new THREE.Vector3();
  private readonly dummyEuler = new THREE.Euler();
  private readonly dummyQuat = new THREE.Quaternion();
  private readonly dummyScale = new THREE.Vector3();
  private readonly scratchColor = new THREE.Color();
  private readonly flashColor = new THREE.Color(0xfffbeb);
  private readonly zeroColor = new THREE.Color(0x000000);
  private readonly upAxis = new THREE.Vector3(0, 1, 0);
  private readonly tempDir = new THREE.Vector3();

  // Loop & lifecycle
  private disposed = false;
  private rafId: number | null = null;
  private swTimerId: number | null = null;
  private lastFrameTime = 0;

  // Bound event listeners for clean teardown
  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: (e: PointerEvent) => void;
  private readonly onPointerCancelBound: (e: PointerEvent) => void;
  private readonly onContextMenuBound: (e: MouseEvent) => void;

  constructor(
    container: HTMLElement,
    callbacks: SceneCallbacks,
    settings: SettingsState,
    initialCameraMode: CameraViewMode = 'angled'
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.settings = settings;
    this.cameraMode = initialCameraMode;
    this.isSoftwareGl = detectSoftwareWebGL();

    const rect = container.getBoundingClientRect();
    this.viewportWidth = Math.max(1, Math.round(rect.width || window.innerWidth));
    this.viewportHeight = Math.max(1, Math.round(rect.height || window.innerHeight));

    // 1. WebGLRenderer setup with software-WebGL safety guard
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setSize(this.viewportWidth, this.viewportHeight, false);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;

    const enableShadows = !this.isSoftwareGl && settings.graphicsQuality !== 'low';
    this.renderer.shadowMap.enabled = enableShadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.container.appendChild(this.renderer.domElement);

    // 2. Scene, horizon-matched atmospheric fog, and RoomEnvironment IBL (all devices)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x2b1c12);
    this.scene.fog = new THREE.FogExp2(0x2b1c12, 0.015);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // 3. Perspective Camera
    this.camera = new THREE.PerspectiveCamera(
      38,
      this.viewportWidth / this.viewportHeight,
      0.2,
      80
    );
    this.computeCameraTargets();
    this.camAzCurrent = this.camAzTarget;
    this.camPitchCurrent = this.camPitchTarget;
    this.camDistCurrent = this.camDistTarget;
    this.camLookCurrent.copy(this.camLookTarget);
    this.camFovCurrent = this.camFovTarget;
    this.camera.fov = this.camFovCurrent;
    this.applySphericalCameraPose(0, 0);
    this.camera.updateProjectionMatrix();

    // 4. Golden-hour sunlight + cool classroom contrast lighting rig
    const hemiLight = new THREE.HemisphereLight(0x95bce8, 0x4d2e17, 0.62);
    this.scene.add(hemiLight);

    const initialShadowRes = settings.graphicsQuality === 'high' ? 2048 : 1024;
    this.keyLight = new THREE.DirectionalLight(0xffe6ba, 2.15);
    this.keyLight.position.set(8.5, 12.5, 4.8);
    this.keyLight.castShadow = enableShadows;
    this.keyLight.shadow.mapSize.set(initialShadowRes, initialShadowRes);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 30;
    this.keyLight.shadow.camera.left = -7.5;
    this.keyLight.shadow.camera.right = 7.5;
    this.keyLight.shadow.camera.top = 6.5;
    this.keyLight.shadow.camera.bottom = -6.5;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.keyLight.shadow.radius = settings.graphicsQuality === 'high' ? 3 : 2;
    this.scene.add(this.keyLight);

    // Cool sky rim fill from the opposite side to carve out metallic pen barrels
    this.rimLight = new THREE.DirectionalLight(0xa6ccff, 0.58);
    this.rimLight.position.set(-9.0, 6.0, -6.0);
    this.scene.add(this.rimLight);

    // Elongated window softbox highlight on hardware GPUs (skipped on software WebGL)
    if (!this.isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      this.windowSoftbox = new THREE.RectAreaLight(0xffe3b0, 1.8, 8.0, 4.5);
      this.windowSoftbox.position.set(14.0, 5.5, 0.0);
      this.windowSoftbox.lookAt(0, 0, 0);
      this.scene.add(this.windowSoftbox);
    }

    // 5. Build 3D School Desk + Classroom Interior
    const maxAniso = this.isSoftwareGl
      ? 1
      : settings.graphicsQuality === 'low'
        ? 1
        : Math.min(
            settings.graphicsQuality === 'high' ? 8 : 4,
            this.renderer.capabilities.getMaxAnisotropy()
          );
    this.classroom = buildClassroom3D(maxAniso, enableShadows);
    this.scene.add(this.classroom.group);

    // 6. Build Bold 3D Active-Turn Ribbon Frame & Aim Guide Primitives
    this.auraGroup = new THREE.Group();
    this.auraMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const auraHalfL = 0.92;
    const auraHalfW = 0.24;
    const barThick = 0.036;
    const longBarGeo = new THREE.PlaneGeometry(auraHalfL * 2 + barThick, barThick);
    longBarGeo.rotateX(-Math.PI / 2);
    const shortBarGeo = new THREE.PlaneGeometry(barThick, auraHalfW * 2 - barThick);
    shortBarGeo.rotateX(-Math.PI / 2);
    this.auraGeos.push(longBarGeo, shortBarGeo);

    const topBar = new THREE.Mesh(longBarGeo, this.auraMat);
    topBar.position.set(0, 0, -auraHalfW);
    const botBar = new THREE.Mesh(longBarGeo, this.auraMat);
    botBar.position.set(0, 0, auraHalfW);
    const leftBar = new THREE.Mesh(shortBarGeo, this.auraMat);
    leftBar.position.set(-auraHalfL, 0, 0);
    const rightBar = new THREE.Mesh(shortBarGeo, this.auraMat);
    rightBar.position.set(auraHalfL, 0, 0);

    this.auraGroup.add(topBar, botBar, leftBar, rightBar);
    this.auraGroup.position.y = 0.022;
    this.auraGroup.visible = false;
    this.scene.add(this.auraGroup);

    this.aimGroup = new THREE.Group();
    this.aimGroup.visible = false;
    this.scene.add(this.aimGroup);

    const grabGeo = new THREE.SphereGeometry(0.085, 14, 12);
    const grabMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
    this.grabDotMesh = new THREE.Mesh(grabGeo, grabMat);
    this.aimGroup.add(this.grabDotMesh);

    const tetherGeo = new THREE.CylinderGeometry(0.032, 0.032, 1, 10);
    this.tetherMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.9,
    });
    this.tetherMesh = new THREE.Mesh(tetherGeo, this.tetherMat);
    this.aimGroup.add(this.tetherMesh);

    const pullRingGeo = new THREE.TorusGeometry(0.16, 0.028, 10, 24);
    pullRingGeo.rotateX(Math.PI / 2);
    const pullRingMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.pullRingMesh = new THREE.Mesh(pullRingGeo, pullRingMat);
    this.aimGroup.add(this.pullRingMesh);

    const pullDiscGeo = new THREE.CircleGeometry(0.15, 24);
    pullDiscGeo.rotateX(-Math.PI / 2);
    this.pullDiscMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    this.pullDiscMesh = new THREE.Mesh(pullDiscGeo, this.pullDiscMat);
    this.aimGroup.add(this.pullDiscMesh);

    const cueDotGeo = new THREE.SphereGeometry(0.055, 10, 8);
    for (let i = 0; i < 5; i++) {
      const m = new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.85,
      });
      const mesh = new THREE.Mesh(cueDotGeo, m);
      mesh.visible = false;
      this.cueDots.push(mesh);
      this.cueDotMats.push(m);
      this.aimGroup.add(mesh);
    }

    const chevronGeo = new THREE.ConeGeometry(0.09, 0.22, 10);
    this.cueChevronMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.92,
    });
    this.cueChevron = new THREE.Mesh(chevronGeo, this.cueChevronMat);
    this.cueChevron.visible = false;
    this.aimGroup.add(this.cueChevron);

    // 7. Pooled 3D InstancedMesh Sparks
    const sparkGeo = new THREE.OctahedronGeometry(0.068, 0);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_COUNT);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dummyScale.set(0, 0, 0);
    this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
    for (let i = 0; i < SPARK_COUNT; i++) {
      this.sparks.push({
        active: false,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        life: 0,
        maxLife: 0.35,
        size: 1,
        color: 0xffffff,
      });
      this.sparkMesh.setMatrixAt(i, this.dummyMatrix);
      this.sparkMesh.setColorAt(i, this.scratchColor.setHex(0xffffff));
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.sparkMesh);

    // 7a. Pooled 3D Soft Glow & Chalk-Dust Puff Particles (zero-GC ShaderMaterial Points)
    this.puffPositions = new Float32Array(PUFF_COUNT * 3);
    this.puffColors = new Float32Array(PUFF_COUNT * 3);
    this.puffSizes = new Float32Array(PUFF_COUNT);
    this.puffAlphas = new Float32Array(PUFF_COUNT);
    for (let i = 0; i < PUFF_COUNT; i++) {
      this.puffPositions[i * 3 + 1] = -10;
      this.puffColors[i * 3] = 1;
      this.puffColors[i * 3 + 1] = 1;
      this.puffColors[i * 3 + 2] = 1;
      this.puffs.push({
        active: false,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.35,
        startSize: 0.4,
        endSize: 0.9,
        peakAlpha: 0.5,
        r: 1,
        g: 1,
        b: 1,
      });
    }
    const puffGeo = new THREE.BufferGeometry();
    const puffPosAttr = new THREE.BufferAttribute(this.puffPositions, 3);
    puffPosAttr.setUsage(THREE.DynamicDrawUsage);
    const puffColAttr = new THREE.BufferAttribute(this.puffColors, 3);
    puffColAttr.setUsage(THREE.DynamicDrawUsage);
    const puffSizeAttr = new THREE.BufferAttribute(this.puffSizes, 1);
    puffSizeAttr.setUsage(THREE.DynamicDrawUsage);
    const puffAlphaAttr = new THREE.BufferAttribute(this.puffAlphas, 1);
    puffAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    puffGeo.setAttribute('position', puffPosAttr);
    puffGeo.setAttribute('aColor', puffColAttr);
    puffGeo.setAttribute('aSize', puffSizeAttr);
    puffGeo.setAttribute('aAlpha', puffAlphaAttr);

    this.puffMat = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: this.renderer.getPixelRatio() },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute vec3 aColor;
        varying float vAlpha;
        varying vec3 vColor;
        uniform float uPixelRatio;
        void main() {
          vAlpha = aAlpha;
          vColor = aColor;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = aSize * uPixelRatio * (250.0 / max(1.0, -mvPosition.z));
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          if (vAlpha <= 0.005) discard;
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float halo = smoothstep(0.5, 0.02, d);
          float core = smoothstep(0.24, 0.0, d);
          float glow = halo * halo * 0.85 + core * 0.65;
          gl_FragColor = vec4(vColor, glow * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.puffPoints = new THREE.Points(puffGeo, this.puffMat);
    this.puffPoints.frustumCulled = false;
    this.scene.add(this.puffPoints);

    // 7b. Floating sunlit golden dust motes drifting across the desk & classroom
    const dustCount = 56;
    const dustPositions = new Float32Array(dustCount * 3);
    this.dustBasePos = new Float32Array(dustCount * 3);
    this.dustPhases = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i++) {
      // Deterministic golden-angle spread across classroom volume
      const frac = (i + 0.5) / dustCount;
      const angle = i * 2.39996;
      const radius = 2.6 + Math.sqrt(frac) * 9.5;
      const bx = Math.cos(angle) * radius;
      const by = 1.05 + ((i * 73) % 100) * 0.048;
      const bz = Math.sin(angle) * radius * 0.72 - 0.8;
      this.dustBasePos[i * 3] = bx;
      this.dustBasePos[i * 3 + 1] = by;
      this.dustBasePos[i * 3 + 2] = bz;
      dustPositions[i * 3] = bx;
      dustPositions[i * 3 + 1] = by;
      dustPositions[i * 3 + 2] = bz;
      this.dustPhases[i] = i * 1.17;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    this.dustTex = this.createDustMoteTexture();
    const dustMat = new THREE.PointsMaterial({
      map: this.dustTex,
      color: 0xffebb8,
      size: 0.11,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.dustPoints.frustumCulled = false;
    this.scene.add(this.dustPoints);

    // 7c. Pooled 3D expanding collision shockwave ring on the wooden desk surface
    const ringGeo = new THREE.RingGeometry(0.12, 0.21, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.shockwaveMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.shockwaveRing = new THREE.Mesh(ringGeo, this.shockwaveMat);
    this.shockwaveRing.position.set(0, 0.018, 0);
    this.shockwaveRing.visible = false;
    this.scene.add(this.shockwaveRing);

    // 8. Deterministic Matter.js 2D Rigid-Body Engine (canonical 1280×720 desk space)
    this.engine = Matter.Engine.create({
      gravity: { x: 0, y: 0, scale: 0 },
      enableSleeping: false,
    });

    Matter.Events.on(this.engine, 'collisionStart', (event) => {
      for (const pair of event.pairs) {
        const { bodyA, bodyB } = pair;
        const p1 = this.pens.p1;
        const p2 = this.pens.p2;
        if (!p1 || !p2) continue;
        const isPenPair =
          (bodyA === p1.body && bodyB === p2.body) ||
          (bodyA === p2.body && bodyB === p1.body);

        if (!isPenPair) {
          // Check pen vs classroom desk obstacle collision
          const obsKindA = this.obstacleKindByBodyId.get(bodyA.id);
          const obsKindB = this.obstacleKindByBodyId.get(bodyB.id);
          const obsKind = obsKindA ?? obsKindB;
          const obsBody = obsKindA ? bodyA : obsKindB ? bodyB : null;
          const penBody = obsKindA ? bodyB : obsKindB ? bodyA : null;
          if (!obsKind || !obsBody || !penBody) continue;
          if (penBody !== p1.body && penBody !== p2.body) continue;

          const speed = Math.hypot(penBody.velocity.x, penBody.velocity.y);
          if (speed < 0.7) continue;

          const intensity = Math.min(1, speed / 13);
          this.obstacleHitsThisTurn += 1;
          soundEngine.playObstacleHit(obsKind, intensity);
          const support = pair.collision.supports?.[0];
          const cx = support ? support.x : penBody.position.x;
          const cy = support ? support.y : penBody.position.y;
          const wx = toWorldX(cx);
          const wz = toWorldZ(cy);

          const sparkColor =
            obsKind === 'eraser' ? 0xf9a8d4 : obsKind === 'ruler' ? 0xfde68a : 0x93c5fd;
          this.spawnBurst3D(wx, PEN_RADIUS_3D * 1.1, wz, Math.round(7 + intensity * 10), sparkColor);
          this.spawnPuffBurst3D(
            wx,
            PEN_RADIUS_3D * 0.85,
            wz,
            Math.round(3 + intensity * 4),
            sparkColor,
            0.48 + intensity * 0.28,
            0.56 + intensity * 0.24
          );

          const itemIdx = this.obstacleItemByBodyId.get(obsBody.id);
          if (itemIdx !== undefined && this.obstacleBundle?.items[itemIdx]) {
            this.obstacleBundle.items[itemIdx].hitScalePulse = Math.max(
              this.obstacleBundle.items[itemIdx].hitScalePulse,
              0.55 + intensity * 0.45
            );
          }
          if (intensity > 0.4) {
            this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.14 + intensity * 0.22);
          }
          continue;
        }

        const rvx = bodyA.velocity.x - bodyB.velocity.x;
        const rvy = bodyA.velocity.y - bodyB.velocity.y;
        const relSpeed = Math.hypot(rvx, rvy);
        if (relSpeed < 0.6) continue;

        const intensity = Math.min(1, relSpeed / 14);
        this.collisionsThisTurn += 1;
        soundEngine.playCollision(intensity, p1.style, p2.style);
        this.callbacks.onCollisionEffect?.(intensity);

        const support = pair.collision.supports?.[0];
        const cx = support ? support.x : (p1.body.position.x + p2.body.position.x) * 0.5;
        const cy = support ? support.y : (p1.body.position.y + p2.body.position.y) * 0.5;

        const wx = toWorldX(cx);
        const wz = toWorldZ(cy);
        this.spawnBurst3D(
          wx,
          PEN_RADIUS_3D * 1.15,
          wz,
          Math.round(10 + intensity * 16),
          intensity > 0.55 ? 0xfef08a : 0xffffff
        );
        if (intensity > 0.3) {
          this.spawnBurst3D(
            wx,
            PEN_RADIUS_3D * 1.1,
            wz,
            Math.round(5 + intensity * 9),
            0xfb923c
          );
        }
        this.spawnPuffBurst3D(
          wx,
          PEN_RADIUS_3D * 0.9,
          wz,
          Math.round(5 + intensity * 7),
          intensity > 0.55 ? 0xfef08a : 0xfff7ed,
          0.65 + intensity * 0.38,
          0.74 + intensity * 0.24
        );
        this.spawnShockwave(wx, wz, intensity);

        if (intensity > 0.35) {
          this.hitstopTimer = Math.min(0.06, 0.025 + intensity * 0.035);
          this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.28 + intensity * 0.52);
          p1.hitFlashTimer = 0.085;
          p2.hitFlashTimer = 0.085;
          this.triggerHaptic(Math.round(14 + intensity * 18));
        }
      }
    });

    // 9. Attach unified mouse + touch pointer handlers
    this.onPointerDownBound = this.handlePointerDown.bind(this);
    this.onPointerMoveBound = this.handlePointerMove.bind(this);
    this.onPointerUpBound = this.handlePointerUp.bind(this);
    this.onPointerCancelBound = this.handlePointerCancel.bind(this);
    this.onContextMenuBound = (e: MouseEvent) => e.preventDefault();

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerCancelBound);
    dom.addEventListener('contextmenu', this.onContextMenuBound);

    // Apply initial graphics quality tier (high / balanced / low)
    this.applyGraphicsQuality(settings.graphicsQuality, false);

    // Pre-compile shaders on hardware GPUs (skip on software WebGL)
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Start render & physics loop
    this.lastFrameTime = performance.now();
    this.scheduleNextFrame();
  }

  public updateSettings(next: SettingsState): void {
    const prevQuality = this.settings.graphicsQuality;
    this.settings = next;
    if (prevQuality !== next.graphicsQuality) {
      this.applyGraphicsQuality(next.graphicsQuality, true);
    }
  }

  private applyGraphicsQuality(quality: GraphicsQuality, renderNow: boolean): void {
    // 1. Resolution scaling (pixel ratio)
    const rawDpr = window.devicePixelRatio || 1;
    const targetDpr = this.isSoftwareGl
      ? 1
      : quality === 'high'
        ? Math.min(rawDpr, 2)
        : quality === 'balanced'
          ? Math.min(rawDpr, 1.35)
          : Math.min(rawDpr, 1);
    this.renderer.setPixelRatio(targetDpr);
    this.renderer.setSize(this.viewportWidth, this.viewportHeight, false);
    this.puffMat.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();

    // 2. Real-time shadow quality (hardware GPUs)
    const enableShadows = !this.isSoftwareGl && quality !== 'low';
    this.renderer.shadowMap.enabled = enableShadows;
    this.keyLight.castShadow = enableShadows;
    const targetShadowRes = quality === 'high' ? 2048 : 1024;
    if (
      enableShadows &&
      (this.keyLight.shadow.mapSize.x !== targetShadowRes ||
        this.keyLight.shadow.mapSize.y !== targetShadowRes)
    ) {
      this.keyLight.shadow.map?.dispose();
      this.keyLight.shadow.map = null;
      this.keyLight.shadow.mapSize.set(targetShadowRes, targetShadowRes);
    }
    this.keyLight.shadow.radius = quality === 'high' ? 3 : 2;
    this.renderer.shadowMap.needsUpdate = true;

    // Update pen & stage obstacle shadow casting live when toggled mid-match
    (['p1', 'p2'] as PlayerSlot[]).forEach((slot) => {
      const pen = this.pens[slot];
      if (!pen) return;
      pen.rig.bodyGroup.traverse((obj: THREE.Object3D) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = enableShadows;
        }
      });
    });
    this.obstacleBundle?.setCastShadow(enableShadows);

    // 3. Lighting & atmosphere tiering
    this.scene.environmentIntensity =
      quality === 'high' ? 1.0 : quality === 'balanced' ? 0.86 : 0.68;
    this.rimLight.visible = quality !== 'low';
    if (this.windowSoftbox) {
      this.windowSoftbox.visible = quality === 'high';
    }

    // Floating dust motes: full on High, subtle on Balanced, disabled on Low
    const dustMat = this.dustPoints.material as THREE.PointsMaterial;
    if (quality === 'low') {
      this.dustPoints.visible = false;
    } else {
      this.dustPoints.visible = true;
      dustMat.opacity = quality === 'high' ? 0.3 : 0.16;
    }

    if (quality === 'low') {
      this.shockwaveRing.visible = false;
      this.shockwaveLife = 0;
    }

    if (renderNow && !this.disposed) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public setCameraView(mode: CameraViewMode): void {
    this.cameraMode = mode;
    this.computeCameraTargets();
  }

  public getCameraView(): CameraViewMode {
    return this.cameraMode;
  }

  public resize(): void {
    if (this.disposed) return;
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || window.innerWidth));
    const h = Math.max(1, Math.round(rect.height || window.innerHeight));
    if (w === this.viewportWidth && h === this.viewportHeight) return;

    this.viewportWidth = w;
    this.viewportHeight = h;
    this.camera.aspect = w / h;
    this.computeCameraTargets();
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.puffMat.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
  }

  public setPaused(paused: boolean): void {
    this.isPausedSim = paused;
    if (paused) {
      this.cancelDrag();
      soundEngine.updateDeskSlide(0);
    }
  }

  public setTurnAndPermissions(
    activeTurn: PlayerSlot,
    canLocalControlP1: boolean,
    canLocalControlP2: boolean
  ): void {
    const turnChanged = this.activeTurn !== activeTurn;
    this.activeTurn = activeTurn;
    this.canControl.p1 = canLocalControlP1;
    this.canControl.p2 = canLocalControlP2;
    if (turnChanged) {
      const isNowLocalTurn = activeTurn === 'p1' ? canLocalControlP1 : canLocalControlP2;
      if (isNowLocalTurn) {
        soundEngine.playTurnChime(true);
      }
    }
    if (this.cameraMode === 'behind') {
      this.computeCameraTargets();
    }
  }

  public loadRound(cfg: RoundLoadConfig): void {
    this.clearPens();
    this.isResolving = false;
    this.resolvingSlot = null;
    this.resolvingSeq = 0;
    this.cancelDrag();
    soundEngine.updateDeskSlide(0);
    this.physicsAccumulatorMs = 0;
    this.settleFrames = 0;
    this.turnElapsedMs = 0;
    this.collisionsThisTurn = 0;
    this.obstacleHitsThisTurn = 0;
    this.hardestFlickPower = 0;
    this.lastShotAbsSpin = 0;
    this.hitstopTimer = 0;
    this.koSlowMoTimer = 0;
    this.shakeTrauma = 0;

    this.penClassesEnabled = Boolean(cfg.penClassesEnabled);
    this.loadStageObstacles(cfg.stageId ?? 'classic');

    this.activeTurn = cfg.activeTurn;
    this.canControl.p1 = cfg.canLocalControlP1;
    this.canControl.p2 = cfg.canLocalControlP2;
    if (this.cameraMode === 'behind') {
      this.computeCameraTargets();
      this.camAzCurrent = this.camAzTarget;
      this.camPitchCurrent = this.camPitchTarget;
      this.camDistCurrent = this.camDistTarget;
      this.camLookCurrent.copy(this.camLookTarget);
      this.applySphericalCameraPose(0, 0);
    }

    this.pens.p1 = this.createPenActor('p1', cfg.p1Skin, cfg.p1Color, cfg.penStates.p1);
    this.pens.p2 = this.createPenActor('p2', cfg.p2Skin, cfg.p2Color, cfg.penStates.p2);
    this.resetVfxParticles();
    this.syncVisuals(0);
    this.updateActiveAura();
    this.renderer.render(this.scene, this.camera);
  }

  public syncPenStates(states: { p1: PenPhysicsState; p2: PenPhysicsState }): void {
    // Authoritative snapshot sync supersedes any in-progress remote replay simulation
    this.isResolving = false;
    this.resolvingSlot = null;
    this.resolvingSeq = 0;
    this.physicsAccumulatorMs = 0;
    this.settleFrames = 0;
    this.turnElapsedMs = 0;
    soundEngine.updateDeskSlide(0);

    (['p1', 'p2'] as PlayerSlot[]).forEach((slot) => {
      const actor = this.pens[slot];
      const st = states[slot];
      if (!actor || !st) return;

      Matter.Body.setPosition(actor.body, { x: st.x, y: st.y });
      Matter.Body.setAngle(actor.body, st.angle);
      Matter.Body.setVelocity(actor.body, { x: 0, y: 0 });
      Matter.Body.setAngularVelocity(actor.body, 0);

      const off = isPenOffDesk(st);
      actor.fellOff = off;
      actor.fallProgress = off ? 1 : 0;
      actor.body.isSensor = off;

      const wx = toWorldX(st.x);
      const wz = toWorldZ(st.y);
      if (off) {
        actor.fallX = wx;
        actor.fallY = FLOOR_Y + PEN_RADIUS_3D;
        actor.fallZ = wz;
        actor.fallYaw = -st.angle;
        actor.fallPitch = 0;
        actor.rig.root.position.set(wx, FLOOR_Y, wz);
        actor.rig.root.rotation.set(0, -st.angle, 0);
        actor.rig.contactShadow.visible = false;
      } else {
        actor.rig.root.position.set(wx, 0, wz);
        actor.rig.root.rotation.set(0, -st.angle, 0);
        actor.rig.bodyGroup.rotation.set(actor.rollAngle, 0, 0);
        actor.rig.contactShadow.visible = true;
      }
    });
  }

  public getCurrentPenStates(): { p1: PenPhysicsState; p2: PenPhysicsState } {
    return {
      p1: this.pens.p1
        ? {
            x: Number(this.pens.p1.body.position.x.toFixed(2)),
            y: Number(this.pens.p1.body.position.y.toFixed(2)),
            angle: Number(this.pens.p1.body.angle.toFixed(4)),
          }
        : { x: 424, y: 434, angle: Math.PI / 2 - 0.16 },
      p2: this.pens.p2
        ? {
            x: Number(this.pens.p2.body.position.x.toFixed(2)),
            y: Number(this.pens.p2.body.position.y.toFixed(2)),
            angle: Number(this.pens.p2.body.angle.toFixed(4)),
          }
        : { x: 856, y: 310, angle: -Math.PI / 2 - 0.16 },
    };
  }

  public executeShot(slot: PlayerSlot, impulse: FlickImpulse, shotSeq = 0): void {
    const actor = this.pens[slot];
    if (!actor || actor.fellOff) return;

    this.cancelDrag();
    Matter.Body.setVelocity(actor.body, { x: impulse.vx, y: impulse.vy });
    Matter.Body.setAngularVelocity(actor.body, impulse.spin);

    this.isResolving = true;
    this.resolvingSlot = slot;
    this.resolvingSeq = shotSeq;
    this.physicsAccumulatorMs = 0;
    this.settleFrames = 0;
    this.turnElapsedMs = 0;
    this.collisionsThisTurn = 0;
    this.obstacleHitsThisTurn = 0;
    this.hardestFlickPower = Math.round(impulse.power * 100);
    this.lastShotAbsSpin = Math.abs(impulse.spin);
    this.koSlowMoTimer = 0;

    soundEngine.playFlick(impulse.power, actor.style);
    this.triggerHaptic(Math.round(10 + impulse.power * 14));
    const hitWx = toWorldX(actor.body.position.x + impulse.hitX);
    const hitWz = toWorldZ(actor.body.position.y + impulse.hitY);
    const vLen = Math.hypot(impulse.vx, impulse.vy) || 1;
    const launchDirX = impulse.vx / vLen;
    const launchDirZ = impulse.vy / vLen;

    // Directional flick spark spray opposite/across launch + warm desk chalk puff
    this.spawnDirectionalBurst3D(
      hitWx,
      PEN_RADIUS_3D,
      hitWz,
      -launchDirX,
      -launchDirZ,
      Math.round(7 + impulse.power * 10),
      0xfef3c7,
      1.05,
      0.7 + impulse.power * 0.65
    );
    this.spawnPuffBurst3D(
      hitWx,
      PEN_RADIUS_3D * 0.75,
      hitWz,
      Math.round(4 + impulse.power * 5),
      actor.accentColorHex,
      0.55 + impulse.power * 0.35,
      0.65 + impulse.power * 0.28
    );
    if (impulse.power >= 0.65) {
      this.spawnShockwave(hitWx, hitWz, impulse.power * 0.45);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    soundEngine.updateDeskSlide(0);

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.swTimerId !== null) {
      window.clearTimeout(this.swTimerId);
      this.swTimerId = null;
    }

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('pointercancel', this.onPointerCancelBound);
    dom.removeEventListener('contextmenu', this.onContextMenuBound);

    this.clearPens();
    this.clearStageObstacles();
    this.classroom.dispose();

    this.auraGeos.forEach((g) => g.dispose());
    this.auraMat.dispose();
    this.grabDotMesh.geometry.dispose();
    (this.grabDotMesh.material as THREE.Material).dispose();
    this.tetherMesh.geometry.dispose();
    this.tetherMat.dispose();
    this.pullRingMesh.geometry.dispose();
    (this.pullRingMesh.material as THREE.Material).dispose();
    this.pullDiscMesh.geometry.dispose();
    this.pullDiscMat.dispose();
    this.cueDots.forEach((d, idx) => {
      if (idx === 0) d.geometry.dispose();
      this.cueDotMats[idx].dispose();
    });
    this.cueChevron.geometry.dispose();
    this.cueChevronMat.dispose();
    this.sparkMesh.geometry.dispose();
    (this.sparkMesh.material as THREE.Material).dispose();
    this.puffPoints.geometry.dispose();
    this.puffMat.dispose();
    this.dustPoints.geometry.dispose();
    (this.dustPoints.material as THREE.Material).dispose();
    this.dustTex.dispose();
    this.shockwaveRing.geometry.dispose();
    this.shockwaveMat.dispose();

    this.envRenderTarget.dispose();
    Matter.Engine.clear(this.engine);

    this.renderer.dispose();
    if (dom.parentElement) {
      dom.parentElement.removeChild(dom);
    }
  }

  private applySphericalCameraPose(shakeX: number, shakeY: number): void {
    const koFrac =
      this.koSlowMoTimer > 0 ? Math.sin(Math.min(1, this.koSlowMoTimer / this.koSlowMoDuration) * Math.PI) : 0;
    const dist = this.camDistCurrent * (1 - koFrac * 0.085);
    const horiz = Math.cos(this.camPitchCurrent) * dist;
    const cx = this.camLookCurrent.x + Math.sin(this.camAzCurrent) * horiz;
    const cy = this.camLookCurrent.y + Math.sin(this.camPitchCurrent) * dist;
    const cz = this.camLookCurrent.z + Math.cos(this.camAzCurrent) * horiz;
    this.camera.position.set(cx + shakeX, cy + shakeY, cz);
    this.camera.lookAt(this.camLookCurrent);
  }

  private getBehindFocusSide(): PlayerSlot {
    // In Local 2P (both controllable), orbit behind whoever's turn it is;
    // in Practice or Online, stay steadily behind the local player's own side.
    if (this.canControl.p1 && this.canControl.p2) {
      return this.activeTurn;
    }
    if (this.canControl.p2 && !this.canControl.p1) {
      return 'p2';
    }
    return 'p1';
  }

  private computeCameraTargets(): void {
    const aspect = Math.max(0.4, this.viewportWidth / this.viewportHeight);
    const isPortrait = aspect < 0.88;
    const halfDeskW = 4.7;
    const halfDeskD = 2.7;

    const fitDistance = (
      azRad: number,
      fovDeg: number,
      marginW: number,
      marginD: number,
      minBase: number
    ) => {
      const tanHalf = Math.tan(THREE.MathUtils.degToRad(fovDeg) * 0.5);
      const projW =
        halfDeskW * Math.abs(Math.cos(azRad)) + halfDeskD * Math.abs(Math.sin(azRad));
      const projD =
        halfDeskW * Math.abs(Math.sin(azRad)) + halfDeskD * Math.abs(Math.cos(azRad));
      const distW = (projW + marginW) / (tanHalf * aspect);
      const distD = (projD + marginD) / tanHalf;
      return Math.max(minBase, distW, distD);
    };

    switch (this.cameraMode) {
      case 'overhead': {
        const fov = isPortrait ? 46 : 38;
        const az = 0;
        this.camFovTarget = fov;
        this.camAzTarget = az;
        this.camPitchTarget = THREE.MathUtils.degToRad(79);
        this.camDistTarget = fitDistance(az, fov, isPortrait ? 0.55 : 0.75, isPortrait ? 1.3 : 0.85, 10.6);
        this.camLookTarget.set(0, 0, isPortrait ? 0.15 : 0.08);
        return;
      }

      case 'low': {
        // Dramatic low desk-level tabletop view framing the pens & ROOM 204 chalkboard
        const fov = isPortrait ? 46 : 38;
        const az = 0;
        this.camFovTarget = fov;
        this.camAzTarget = az;
        this.camPitchTarget = THREE.MathUtils.degToRad(isPortrait ? 30 : 21);
        this.camDistTarget = fitDistance(az, fov, isPortrait ? 0.75 : 0.85, isPortrait ? 1.6 : 0.9, 11.4);
        this.camLookTarget.set(0, 0.06, -0.35);
        return;
      }

      case 'isometric': {
        // Stylish diagonal 3/4 corner view for maximum 3D depth perception
        const fov = isPortrait ? 46 : 37;
        const az = THREE.MathUtils.degToRad(-32);
        this.camFovTarget = fov;
        this.camAzTarget = az;
        this.camPitchTarget = THREE.MathUtils.degToRad(isPortrait ? 48 : 37);
        this.camDistTarget = fitDistance(az, fov, isPortrait ? 0.65 : 0.75, isPortrait ? 1.2 : 0.75, 12.6);
        this.camLookTarget.set(0, -0.14, 0.02);
        return;
      }

      case 'behind': {
        // Over-the-shoulder lengthwise aim looking down the wooden desk toward the opponent
        const side = this.getBehindFocusSide();
        const fov = isPortrait ? 48 : 40;
        const az = side === 'p2' ? Math.PI * 0.5 : -Math.PI * 0.5;
        this.camFovTarget = fov;
        this.camAzTarget = az;
        this.camPitchTarget = THREE.MathUtils.degToRad(isPortrait ? 42 : 29);
        this.camDistTarget = fitDistance(az, fov, isPortrait ? 0.85 : 1.05, isPortrait ? 0.9 : 0.4, 11.5);
        this.camLookTarget.set(side === 'p2' ? -0.45 : 0.45, -0.06, 0);
        return;
      }

      case 'angled':
      default: {
        // Classic balanced 3D classroom perspective
        const fov = isPortrait ? 48 : 38;
        const az = 0;
        this.camFovTarget = fov;
        this.camAzTarget = az;
        this.camPitchTarget = THREE.MathUtils.degToRad(isPortrait ? 54 : 39);
        this.camDistTarget = fitDistance(az, fov, isPortrait ? 0.95 : 1.05, isPortrait ? 2.1 : 1.55, 12.3);
        this.camLookTarget.set(0, -0.18, isPortrait ? 0.05 : 0.08);
        return;
      }
    }
  }

  private createPenActor(
    slot: PlayerSlot,
    skin: PenSkin,
    accentColor: string,
    state: PenPhysicsState
  ): Pen3DActor {
    const physics = getEffectivePenPhysics(skin.id, this.penClassesEnabled);
    const body = Matter.Bodies.rectangle(state.x, state.y, PEN_LENGTH, PEN_THICKNESS, {
      chamfer: { radius: 8 },
      frictionAir: physics.frictionAir,
      friction: 0.25,
      frictionStatic: 0.4,
      restitution: physics.restitution,
      mass: physics.mass,
      slop: 0.02,
      label: `pen_${slot}`,
    });
    Matter.Body.setAngle(body, state.angle);
    Matter.Composite.add(this.engine.world, body);

    const castShadow = !this.isSoftwareGl && this.settings.graphicsQuality !== 'low';
    const rig = buildPen3DModel(skin, accentColor, castShadow);
    rig.root.position.set(toWorldX(state.x), 0, toWorldZ(state.y));
    rig.root.rotation.set(0, -state.angle, 0);
    this.scene.add(rig.root);

    const parsedHex = parseInt(accentColor.replace('#', ''), 16);
    const accentColorHex = Number.isFinite(parsedHex) ? parsedHex : 0xfef3c7;

    return {
      slot,
      style: skin.style,
      accentColorHex,
      physics,
      body,
      rig,
      rollAngle: 0,
      trailCooldown: 0,
      fellOff: false,
      fallProgress: 0,
      fallX: toWorldX(state.x),
      fallY: 0,
      fallZ: toWorldZ(state.y),
      fallVx: 0,
      fallVy: 0,
      fallVz: 0,
      fallYaw: -state.angle,
      fallPitch: 0,
      fallRoll: 0,
      fallYawVel: 0,
      fallPitchVel: 0,
      fallRollVel: 0,
      bouncedFloor: false,
      hitFlashTimer: 0,
    };
  }

  private clearStageObstacles(): void {
    for (const body of this.obstacleBodies) {
      Matter.Composite.remove(this.engine.world, body);
    }
    this.obstacleBodies = [];
    this.obstacleKindByBodyId.clear();
    this.obstacleItemByBodyId.clear();
    if (this.obstacleBundle) {
      this.scene.remove(this.obstacleBundle.group);
      this.obstacleBundle.dispose();
      this.obstacleBundle = null;
    }
  }

  private loadStageObstacles(stageId: DeskStageId): void {
    if (this.currentStageId === stageId && (stageId === 'classic' || this.obstacleBundle)) {
      return;
    }
    this.clearStageObstacles();
    this.currentStageId = stageId;

    const stage = getDeskStageById(stageId);
    if (stage.obstacles.length === 0) return;

    const castShadow = !this.isSoftwareGl && this.settings.graphicsQuality !== 'low';
    const bundle = buildStageObstacles3D(stage.obstacles, castShadow);
    this.obstacleBundle = bundle;
    this.scene.add(bundle.group);

    stage.obstacles.forEach((spec, idx) => {
      const body = Matter.Bodies.rectangle(spec.x, spec.y, spec.width, spec.height, {
        isStatic: true,
        angle: spec.angle,
        chamfer: { radius: spec.kind === 'eraser' ? 8 : 4 },
        restitution: spec.restitution,
        friction: 0.18,
        label: `obstacle_${spec.id}`,
      });
      Matter.Composite.add(this.engine.world, body);
      this.obstacleBodies.push(body);
      this.obstacleKindByBodyId.set(body.id, spec.kind);
      this.obstacleItemByBodyId.set(body.id, idx);
    });
  }

  private clearPens(): void {
    (['p1', 'p2'] as PlayerSlot[]).forEach((slot) => {
      const actor = this.pens[slot];
      if (!actor) return;
      Matter.Composite.remove(this.engine.world, actor.body);
      this.scene.remove(actor.rig.root);
      actor.rig.dispose();
      this.pens[slot] = null;
    });
  }

  private raycastDeskPhysicsPoint(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this.ndcPointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndcPointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndcPointer, this.camera);

    const hit = this.raycaster.ray.intersectPlane(this.deskPlane, this.rayHitPoint);
    if (!hit) return null;
    return {
      x: toPhysicsX(this.rayHitPoint.x),
      y: toPhysicsY(this.rayHitPoint.z),
    };
  }

  private handlePointerDown(e: PointerEvent): void {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (this.isPausedSim || this.isResolving || this.isDragging) return;
    if (!this.canControl[this.activeTurn]) return;

    const pen = this.pens[this.activeTurn];
    if (!pen || pen.fellOff) return;

    const pt = this.raycastDeskPhysicsPoint(e.clientX, e.clientY);
    if (!pt) return;

    const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
    // Generous grab tolerance in 3D perspective (especially for fingers on mobile)
    const grabRadius = isTouch ? 74 : 54;

    const dist = this.distanceToPenSegment(
      pt.x,
      pt.y,
      pen.body.position.x,
      pen.body.position.y,
      pen.body.angle
    );

    if (dist <= grabRadius) {
      this.isDragging = true;
      this.isTouchDrag = isTouch;
      this.dragPointerId = e.pointerId;
      this.activeDragSlot = this.activeTurn;
      this.grabX = pt.x;
      this.grabY = pt.y;
      this.dragX = pt.x;
      this.dragY = pt.y;
      try {
        this.renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
      this.lastAimTickBucket = 0;
      soundEngine.playPenClick(pen.style);
      this.triggerHaptic(8);
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.isDragging || e.pointerId !== this.dragPointerId) return;
    const pt = this.raycastDeskPhysicsPoint(e.clientX, e.clientY);
    if (!pt) return;
    this.dragX = pt.x;
    this.dragY = pt.y;
  }

  private handlePointerUp(e: PointerEvent): void {
    if (!this.isDragging || e.pointerId !== this.dragPointerId) return;
    const pt = this.raycastDeskPhysicsPoint(e.clientX, e.clientY);
    const releaseX = pt ? pt.x : this.dragX;
    const releaseY = pt ? pt.y : this.dragY;

    const slot = this.activeDragSlot;
    this.cancelDrag();

    if (!slot || this.isPausedSim || this.isResolving || slot !== this.activeTurn) return;
    const pen = this.pens[slot];
    if (!pen || pen.fellOff) return;

    const impulse = computeFlickImpulse({
      pen: { x: pen.body.position.x, y: pen.body.position.y, angle: pen.body.angle },
      grabX: this.grabX,
      grabY: this.grabY,
      dragX: releaseX,
      dragY: releaseY,
      sensitivity: this.settings.dragSensitivity,
      speedMultiplier: pen.physics.speedMultiplier,
      spinMultiplier: pen.physics.spinMultiplier,
    });

    if (!impulse) return;
    this.callbacks.onLocalFlick(slot, impulse);
  }

  private handlePointerCancel(e: PointerEvent): void {
    if (this.isDragging && e.pointerId === this.dragPointerId) {
      this.cancelDrag();
    }
  }

  private cancelDrag(): void {
    if (this.dragPointerId !== null) {
      try {
        if (this.renderer.domElement.hasPointerCapture(this.dragPointerId)) {
          this.renderer.domElement.releasePointerCapture(this.dragPointerId);
        }
      } catch {
        // ignore
      }
    }
    this.isDragging = false;
    this.isTouchDrag = false;
    this.dragPointerId = null;
    this.activeDragSlot = null;
    this.lastAimTickBucket = 0;
    this.aimGroup.visible = false;
    if (this.lastReadoutVisible) {
      this.lastReadoutVisible = false;
      this.callbacks.onAimReadout?.({
        visible: false,
        screenX: 0,
        screenY: 0,
        text: '',
        color: '#10b981',
      });
    }
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;

    if (this.isSoftwareGl) {
      // Mandatory software-WebGL pacing: wait for GPU fence flush + brief idle breath so UI never starves
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = typeof gl.fenceSync === 'function' ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (sync) {
        gl.flush();
        const pollFence = () => {
          if (this.disposed) {
            gl.deleteSync(sync);
            return;
          }
          const status = gl.clientWaitSync(sync, 0, 0);
          if (status === gl.TIMEOUT_EXPIRED) {
            this.swTimerId = window.setTimeout(pollFence, 12);
          } else {
            gl.deleteSync(sync);
            this.swTimerId = window.setTimeout(() => this.tick(performance.now()), 80);
          }
        };
        this.swTimerId = window.setTimeout(pollFence, 8);
      } else {
        this.swTimerId = window.setTimeout(() => this.tick(performance.now()), 80);
      }
    } else {
      this.rafId = requestAnimationFrame((now) => this.tick(now));
    }
  }

  private tick(now: number): void {
    if (this.disposed) return;

    const rawDeltaMs = Math.max(0, now - this.lastFrameTime);
    this.lastFrameTime = now;
    const dt = Math.min(rawDeltaMs / 1000, 0.05);

    this.auraPhase += dt * 3.4;

    // 1. Smoothly orbit & damp spherical camera pose toward target angle + collision shake trauma
    const dampLambda = 7.5;
    const azDelta =
      ((((this.camAzTarget - this.camAzCurrent + Math.PI) % (Math.PI * 2)) + Math.PI * 2) %
        (Math.PI * 2)) -
      Math.PI;
    this.camAzCurrent += THREE.MathUtils.damp(0, azDelta, dampLambda, dt);
    this.camPitchCurrent = THREE.MathUtils.damp(
      this.camPitchCurrent,
      this.camPitchTarget,
      dampLambda,
      dt
    );
    this.camDistCurrent = THREE.MathUtils.damp(
      this.camDistCurrent,
      this.camDistTarget,
      dampLambda,
      dt
    );
    this.camLookCurrent.x = THREE.MathUtils.damp(
      this.camLookCurrent.x,
      this.camLookTarget.x,
      dampLambda,
      dt
    );
    this.camLookCurrent.y = THREE.MathUtils.damp(
      this.camLookCurrent.y,
      this.camLookTarget.y,
      dampLambda,
      dt
    );
    this.camLookCurrent.z = THREE.MathUtils.damp(
      this.camLookCurrent.z,
      this.camLookTarget.z,
      dampLambda,
      dt
    );
    const nextFov = THREE.MathUtils.damp(this.camFovCurrent, this.camFovTarget, dampLambda, dt);
    if (Math.abs(nextFov - this.camFovCurrent) > 0.01) {
      this.camFovCurrent = nextFov;
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTrauma > 0) {
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.5);
      const mag = this.shakeTrauma * this.shakeTrauma * 0.24;
      shakeX = (Math.random() * 2 - 1) * mag;
      shakeY = (Math.random() * 2 - 1) * mag;
    }
    this.applySphericalCameraPose(shakeX, shakeY);

    // 2. Compute KO slow-motion time dilation (~0.88s dramatic edge drop easing smoothly back to 1.0)
    let simTimeScale = 1;
    if (this.koSlowMoTimer > 0) {
      this.koSlowMoTimer = Math.max(0, this.koSlowMoTimer - dt);
      const remainingFrac = this.koSlowMoTimer / this.koSlowMoDuration;
      // Hold crisp 0.28x slow-mo for the impact beat, then ease cleanly back to 1.0
      simTimeScale = remainingFrac > 0.3 ? 0.28 : 0.28 + (1 - remainingFrac / 0.3) * 0.72;
    }
    const simDt = dt * simTimeScale;

    // Step 3D sparks, glowing puff/trail particles, obstacle bounce pulses, sunlight dust & shockwave
    this.updateSparks(simDt);
    this.updatePuffs(simDt);
    this.updateAtmosphereAndShockwave(dt);
    if (this.obstacleBundle) {
      for (const item of this.obstacleBundle.items) {
        if (item.hitScalePulse > 0) {
          item.hitScalePulse = Math.max(0, item.hitScalePulse - dt * 5.2);
          const bounce = 1 + Math.sin(item.hitScalePulse * Math.PI) * 0.08 * item.hitScalePulse;
          item.root.scale.set(bounce, 1 / Math.sqrt(bounce), bounce);
        } else if (item.root.scale.x !== 1) {
          item.root.scale.set(1, 1, 1);
        }
      }
    }

    // 3. Step deterministic Matter.js physics & turn resolution
    if (!this.isPausedSim) {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
        this.syncVisuals(simDt);
      } else {
        this.physicsAccumulatorMs = Math.min(
          this.physicsAccumulatorMs + simDt * 1000,
          FIXED_PHYSICS_STEP_MS * 4
        );
        while (this.physicsAccumulatorMs >= FIXED_PHYSICS_STEP_MS) {
          Matter.Engine.update(this.engine, FIXED_PHYSICS_STEP_MS);
          this.physicsAccumulatorMs -= FIXED_PHYSICS_STEP_MS;
        }

        this.syncVisuals(simDt);
        this.updateActiveAura();
        this.updateAimGuide3D();
        this.checkTurnResolution(simDt);
      }
    }

    // 4. Render 3D scene
    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  }

  private checkTurnResolution(dt: number): void {
    if (!this.isResolving) return;

    this.turnElapsedMs += dt * 1000;
    const p1 = this.pens.p1;
    const p2 = this.pens.p2;
    if (!p1 || !p2) return;

    // Detect newly knocked-off pens and launch realistic 3D gravity tumble off the desk edge
    ([p1, p2] as Pen3DActor[]).forEach((actor) => {
      if (!actor.fellOff) {
        const off = isPenOffDesk({
          x: actor.body.position.x,
          y: actor.body.position.y,
          angle: actor.body.angle,
        });
        if (off) {
          actor.fellOff = true;
          actor.fallProgress = 0;
          actor.bouncedFloor = false;
          actor.fallX = toWorldX(actor.body.position.x);
          actor.fallY = 0;
          actor.fallZ = toWorldZ(actor.body.position.y);
          actor.fallVx = actor.body.velocity.x * (60 / WORLD_SCALE) * 0.65;
          actor.fallVy = 0.65;
          actor.fallVz = actor.body.velocity.y * (60 / WORLD_SCALE) * 0.65;
          actor.fallYaw = -actor.body.angle;
          actor.fallPitch = 0;
          actor.fallRoll = actor.rollAngle;
          actor.fallYawVel = -actor.body.angularVelocity * 42;
          actor.fallPitchVel = (Math.random() > 0.5 ? 1 : -1) * (5.2 + Math.random() * 3.5);
          actor.fallRollVel = (Math.random() > 0.5 ? 1 : -1) * (7.0 + Math.random() * 4.0);

          actor.body.isSensor = true;
          Matter.Body.setVelocity(actor.body, { x: 0, y: 0 });
          Matter.Body.setAngularVelocity(actor.body, 0);

          soundEngine.playKnockoutFall();
          soundEngine.playKoSlowMoImpact();
          this.koSlowMoTimer = this.koSlowMoDuration;
          this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.52);
          this.spawnBurst3D(actor.fallX, 0.14, actor.fallZ, 22, 0xf59e0b);
          this.spawnBurst3D(actor.fallX, 0.16, actor.fallZ, 12, actor.accentColorHex);
          this.spawnPuffBurst3D(actor.fallX, 0.14, actor.fallZ, 10, 0xfef08a, 0.72, 0.78);
          this.spawnShockwave(actor.fallX, actor.fallZ, 0.95);
        }
      }
    });

    const p1Speed = p1.fellOff ? 0 : Math.hypot(p1.body.velocity.x, p1.body.velocity.y);
    const p2Speed = p2.fellOff ? 0 : Math.hypot(p2.body.velocity.x, p2.body.velocity.y);
    const p1Ang = p1.fellOff ? 0 : Math.abs(p1.body.angularVelocity);
    const p2Ang = p2.fellOff ? 0 : Math.abs(p2.body.angularVelocity);

    const fallsFinished =
      (!p1.fellOff || p1.fallProgress >= 1) && (!p2.fellOff || p2.fallProgress >= 1);

    const allStopped =
      p1Speed < SETTLE_LINEAR_EPS &&
      p2Speed < SETTLE_LINEAR_EPS &&
      p1Ang < SETTLE_ANGULAR_EPS &&
      p2Ang < SETTLE_ANGULAR_EPS &&
      fallsFinished;

    if (allStopped) {
      this.settleFrames += 1;
    } else {
      this.settleFrames = 0;
    }

    if (this.settleFrames >= 10 || this.turnElapsedMs > 5500) {
      if (!p1.fellOff) {
        Matter.Body.setVelocity(p1.body, { x: 0, y: 0 });
        Matter.Body.setAngularVelocity(p1.body, 0);
      }
      if (!p2.fellOff) {
        Matter.Body.setVelocity(p2.body, { x: 0, y: 0 });
        Matter.Body.setAngularVelocity(p2.body, 0);
      }
      const shotSlot = this.resolvingSlot;
      const shotSeq = this.resolvingSeq;
      this.isResolving = false;
      this.resolvingSlot = null;
      this.resolvingSeq = 0;
      this.koSlowMoTimer = 0;
      soundEngine.updateDeskSlide(0);
      this.callbacks.onTurnSettled({
        penStates: this.getCurrentPenStates(),
        p1Off: p1.fellOff,
        p2Off: p2.fellOff,
        collisionsThisTurn: this.collisionsThisTurn,
        obstacleHitsThisTurn: this.obstacleHitsThisTurn,
        hardestFlickPower: this.hardestFlickPower,
        shotAbsSpin: this.lastShotAbsSpin,
        shotSlot,
        shotSeq,
      });
    }
  }

  private syncVisuals(dt: number): void {
    let maxSlideSpeed = 0;

    (['p1', 'p2'] as PlayerSlot[]).forEach((slot) => {
      const actor = this.pens[slot];
      if (!actor) return;

      // Emissive collision impact flash
      if (actor.hitFlashTimer > 0) {
        actor.hitFlashTimer = Math.max(0, actor.hitFlashTimer - dt);
        const intensity = Math.min(1, actor.hitFlashTimer * 13);
        for (const mat of actor.rig.materialsToFlash) {
          mat.emissive.copy(this.flashColor);
          mat.emissiveIntensity = intensity * 0.85;
        }
      } else {
        for (const mat of actor.rig.materialsToFlash) {
          if (mat.emissiveIntensity !== 0) {
            mat.emissive.copy(this.zeroColor);
            mat.emissiveIntensity = 0;
          }
        }
      }

      // 3D Falling off the wooden school desk down onto the classroom floor
      if (actor.fellOff) {
        actor.fallProgress = Math.min(1, actor.fallProgress + dt * 1.45);
        actor.fallVy -= 26.0 * dt;
        actor.fallX += actor.fallVx * dt;
        actor.fallY += actor.fallVy * dt;
        actor.fallZ += actor.fallVz * dt;

        actor.fallYaw += actor.fallYawVel * dt;
        actor.fallPitch += actor.fallPitchVel * dt;
        actor.fallRoll += actor.fallRollVel * dt;

        if (actor.fallY <= FLOOR_Y) {
          actor.fallY = FLOOR_Y;
          if (!actor.bouncedFloor) {
            actor.bouncedFloor = true;
            soundEngine.playFloorBounce(actor.style);
            this.spawnPuffBurst3D(
              actor.fallX,
              FLOOR_Y + 0.08,
              actor.fallZ,
              7,
              0xe7d9c4,
              0.52,
              0.55
            );
            this.spawnBurst3D(actor.fallX, FLOOR_Y + 0.08, actor.fallZ, 7, 0xfef3c7);
            actor.fallVy = Math.abs(actor.fallVy) * 0.28;
            actor.fallVx *= 0.45;
            actor.fallVz *= 0.45;
            actor.fallPitchVel *= 0.25;
            actor.fallRollVel *= 0.35;
          } else {
            actor.fallVy = 0;
            actor.fallVx *= 0.82;
            actor.fallVz *= 0.82;
            actor.fallPitch = THREE.MathUtils.damp(actor.fallPitch, 0, 12, dt);
            actor.fallPitchVel *= 0.7;
            actor.fallYawVel *= 0.8;
            actor.fallRollVel *= 0.8;
          }
        }

        actor.rig.root.position.set(actor.fallX, actor.fallY, actor.fallZ);
        actor.rig.root.rotation.set(0, actor.fallYaw, 0);
        actor.rig.bodyGroup.rotation.set(actor.fallRoll, 0, actor.fallPitch);
        actor.rig.contactShadow.visible = actor.fallY > -0.15;
        return;
      }

      // Normal on-desk 3D position, yaw, and authentic barrel rolling
      const wx = toWorldX(actor.body.position.x);
      const wz = toWorldZ(actor.body.position.y);
      const angle = actor.body.angle;

      if (dt > 0) {
        const linearSpeed = Math.hypot(actor.body.velocity.x, actor.body.velocity.y);
        if (linearSpeed > maxSlideSpeed) {
          maxSlideSpeed = linearSpeed;
        }
        const perpSpeedPx =
          actor.body.velocity.x * -Math.sin(angle) + actor.body.velocity.y * Math.cos(angle);
        const perpWorldPerSec = perpSpeedPx * (60 / WORLD_SCALE);
        actor.rollAngle += (perpWorldPerSec / PEN_RADIUS_3D) * dt * 0.55;

        // Tasteful desk-chalk glide & spin wake trail while sliding quickly
        if (this.isResolving && this.settings.graphicsQuality !== 'low') {
          const angSpeed = Math.abs(actor.body.angularVelocity);
          if (linearSpeed > 4.0 || angSpeed > 0.14) {
            actor.trailCooldown -= dt;
            if (actor.trailCooldown <= 0) {
              actor.trailCooldown = this.settings.graphicsQuality === 'high' ? 0.025 : 0.045;
              const speedFactor = Math.min(1, linearSpeed / 16);
              const vLen = linearSpeed || 1;
              const backX = -actor.body.velocity.x / vLen;
              const backZ = -actor.body.velocity.y / vLen;
              const jx = (Math.random() - 0.5) * 0.14;
              const jz = (Math.random() - 0.5) * 0.14;
              this.spawnPuff(
                wx + backX * 0.2 + jx,
                0.06,
                wz + backZ * 0.2 + jz,
                backX * 0.4 + (Math.random() - 0.5) * 0.25,
                0.24 + Math.random() * 0.28,
                backZ * 0.4 + (Math.random() - 0.5) * 0.25,
                0.22 + speedFactor * 0.18,
                0.28 + speedFactor * 0.22,
                0.76 + speedFactor * 0.46,
                0.48 + speedFactor * 0.28,
                linearSpeed > 7.5 && Math.random() < 0.45 ? actor.accentColorHex : 0xfff3d6
              );
              if (linearSpeed > 8.5 && Math.random() < 0.42) {
                this.spawnDirectionalBurst3D(
                  wx + backX * 0.22,
                  PEN_RADIUS_3D * 0.8,
                  wz + backZ * 0.22,
                  backX,
                  backZ,
                  1,
                  0xfef3c7,
                  0.6,
                  0.45 + speedFactor * 0.35
                );
              }
            }
          } else {
            actor.trailCooldown = 0;
          }
        }
      }

      actor.rig.root.position.set(wx, 0, wz);
      actor.rig.root.rotation.set(0, -angle, 0);
      actor.rig.bodyGroup.rotation.set(actor.rollAngle, 0, 0);
      actor.rig.contactShadow.visible = true;
    });

    if (dt > 0 && this.isResolving && !this.isPausedSim) {
      soundEngine.updateDeskSlide(Math.min(1, maxSlideSpeed / 18));
    } else {
      soundEngine.updateDeskSlide(0);
    }
  }

  private updateActiveAura(): void {
    if (this.isResolving || this.isPausedSim || !this.canControl[this.activeTurn]) {
      this.auraGroup.visible = false;
      return;
    }

    const actor = this.pens[this.activeTurn];
    if (!actor || actor.fellOff) {
      this.auraGroup.visible = false;
      return;
    }

    const pulse = 0.5 + 0.5 * Math.sin(this.auraPhase);
    this.auraGroup.visible = true;
    this.auraGroup.position.set(
      toWorldX(actor.body.position.x),
      0.022,
      toWorldZ(actor.body.position.y)
    );
    this.auraGroup.rotation.y = -actor.body.angle;
    const scalePulse = 1 + pulse * 0.05;
    this.auraGroup.scale.set(scalePulse, 1, 1 + pulse * 0.12);
    this.auraMat.opacity = 0.55 + pulse * 0.35;
  }

  private updateAimGuide3D(): void {
    if (!this.isDragging || !this.activeDragSlot) {
      this.aimGroup.visible = false;
      if (this.lastReadoutVisible) {
        this.lastReadoutVisible = false;
        this.callbacks.onAimReadout?.({
          visible: false,
          screenX: 0,
          screenY: 0,
          text: '',
          color: '#10b981',
        });
      }
      return;
    }

    const actor = this.pens[this.activeDragSlot];
    if (!actor || actor.fellOff) {
      this.aimGroup.visible = false;
      return;
    }

    this.aimGroup.visible = true;
    const grabWx = toWorldX(this.grabX);
    const grabWz = toWorldZ(this.grabY);
    this.grabDotMesh.position.set(grabWx, 0.075, grabWz);

    const impulse = computeFlickImpulse({
      pen: { x: actor.body.position.x, y: actor.body.position.y, angle: actor.body.angle },
      grabX: this.grabX,
      grabY: this.grabY,
      dragX: this.dragX,
      dragY: this.dragY,
      sensitivity: this.settings.dragSensitivity,
      speedMultiplier: actor.physics.speedMultiplier,
      spinMultiplier: actor.physics.spinMultiplier,
    });

    const rawDx = this.grabX - this.dragX;
    const rawDy = this.grabY - this.dragY;
    const rawDist = Math.hypot(rawDx, rawDy);

    if (!impulse || rawDist < MIN_DRAG_DISTANCE) {
      this.lastAimTickBucket = 0;
      this.tetherMesh.visible = false;
      this.pullRingMesh.visible = false;
      this.pullDiscMesh.visible = false;
      this.cueDots.forEach((d) => (d.visible = false));
      this.cueChevron.visible = false;
      if (this.lastReadoutVisible) {
        this.lastReadoutVisible = false;
        this.callbacks.onAimReadout?.({
          visible: false,
          screenX: 0,
          screenY: 0,
          text: '',
          color: '#10b981',
        });
      }
      return;
    }

    const power = impulse.power;
    const tickBucket = power >= 0.95 ? 4 : Math.floor(power * 4);
    if (tickBucket > 0 && tickBucket !== this.lastAimTickBucket) {
      this.lastAimTickBucket = tickBucket;
      soundEngine.playAimTick(power);
    } else if (tickBucket === 0) {
      this.lastAimTickBucket = 0;
    }
    const colorHex = power < 0.45 ? 0x10b981 : power < 0.78 ? 0xf59e0b : 0xef4444;
    const colorCss = power < 0.45 ? '#10b981' : power < 0.78 ? '#f59e0b' : '#ef4444';

    const clampedDist = Math.min(rawDist, MAX_DRAG_DISTANCE);
    const dirX = rawDx / rawDist;
    const dirY = rawDy / rawDist;

    const pullPhysX = this.grabX - dirX * clampedDist;
    const pullPhysY = this.grabY - dirY * clampedDist;
    const pullWx = toWorldX(pullPhysX);
    const pullWz = toWorldZ(pullPhysY);

    // 3D Pullback Tether Cylinder
    const dxW = pullWx - grabWx;
    const dzW = pullWz - grabWz;
    const tetherLen = Math.max(0.01, Math.hypot(dxW, dzW));
    this.tetherMesh.visible = true;
    this.tetherMesh.position.set((grabWx + pullWx) * 0.5, 0.065, (grabWz + pullWz) * 0.5);
    this.tetherMesh.scale.set(1, tetherLen, 1);
    this.tempDir.set(dxW / tetherLen, 0, dzW / tetherLen);
    this.tetherMesh.quaternion.setFromUnitVectors(this.upAxis, this.tempDir);
    this.tetherMat.color.setHex(colorHex);

    // 3D Pull Handle Ring & Disc
    this.pullRingMesh.visible = true;
    this.pullRingMesh.position.set(pullWx, 0.065, pullWz);
    this.pullDiscMesh.visible = true;
    this.pullDiscMesh.position.set(pullWx, 0.055, pullWz);
    this.pullDiscMat.color.setHex(colorHex);

    // Short tactical directional 3D cue dots + cone chevron
    if (this.settings.showAimGuide) {
      const previewLenW = (34 + power * 68) / WORLD_SCALE;
      const dotCount = this.cueDots.length;
      for (let i = 0; i < dotCount; i++) {
        const t = (i + 1) / dotCount;
        const dot = this.cueDots[i];
        dot.visible = true;
        dot.position.set(
          grabWx + dirX * previewLenW * t,
          0.085,
          grabWz + dirY * previewLenW * t
        );
        const s = Math.max(0.45, 1.15 - t * 0.55);
        dot.scale.setScalar(s);
        this.cueDotMats[i].color.setHex(colorHex);
        this.cueDotMats[i].opacity = 0.88 - t * 0.52;
      }

      this.cueChevron.visible = true;
      const tipDistW = previewLenW + 0.16;
      this.cueChevron.position.set(grabWx + dirX * tipDistW, 0.09, grabWz + dirY * tipDistW);
      this.tempDir.set(dirX, 0, dirY).normalize();
      this.cueChevron.quaternion.setFromUnitVectors(this.upAxis, this.tempDir);
      this.cueChevronMat.color.setHex(colorHex);
    } else {
      this.cueDots.forEach((d) => (d.visible = false));
      this.cueChevron.visible = false;
    }

    // Project pull handle to screen coordinates for crisp HUD power+spin label
    this.projVec.set(pullWx, 0.25, pullWz).project(this.camera);
    const screenX = (this.projVec.x * 0.5 + 0.5) * this.viewportWidth;
    const screenY = (-this.projVec.y * 0.5 + 0.5) * this.viewportHeight - (this.isTouchDrag ? 54 : 30);

    const pct = Math.round(power * 100);
    const spinTag = Math.abs(impulse.spin) > 0.08 ? (impulse.spin > 0 ? ' ↻' : ' ↺') : '';
    this.lastReadoutVisible = true;
    this.callbacks.onAimReadout?.({
      visible: true,
      screenX,
      screenY,
      text: `${pct}%${spinTag}`,
      color: colorCss,
    });
  }

  private resetVfxParticles(): void {
    this.dummyPos.set(0, -10, 0);
    this.dummyQuat.identity();
    this.dummyScale.set(0, 0, 0);
    this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
    for (let i = 0; i < SPARK_COUNT; i++) {
      this.sparks[i].active = false;
      this.sparkMesh.setMatrixAt(i, this.dummyMatrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < PUFF_COUNT; i++) {
      this.puffs[i].active = false;
      this.puffPositions[i * 3 + 1] = -10;
      this.puffSizes[i] = 0;
      this.puffAlphas[i] = 0;
    }
    (this.puffPoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.puffPoints.geometry.getAttribute('aSize') as THREE.BufferAttribute).needsUpdate = true;
    (this.puffPoints.geometry.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
    this.shockwaveLife = 0;
    this.shockwaveRing.visible = false;
  }

  private getQualityBudget(count: number, minLow = 2): number {
    if (this.settings.graphicsQuality === 'high') return count;
    if (this.settings.graphicsQuality === 'balanced') return Math.max(2, Math.ceil(count * 0.6));
    return Math.max(minLow, Math.ceil(count * 0.25));
  }

  private spawnBurst3D(x: number, y: number, z: number, count: number, color: number): void {
    const budget = this.getQualityBudget(count, 3);
    for (let i = 0; i < budget; i++) {
      const p = this.sparks[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % SPARK_COUNT;
      const ang = Math.random() * Math.PI * 2;
      const horizSpd = 1.1 + Math.random() * 3.1;
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(ang) * horizSpd;
      p.vy = 1.6 + Math.random() * 2.8;
      p.vz = Math.sin(ang) * horizSpd;
      p.rx = Math.random() * Math.PI * 2;
      p.ry = Math.random() * Math.PI * 2;
      p.rz = Math.random() * Math.PI * 2;
      p.vrx = (Math.random() - 0.5) * 18;
      p.vry = (Math.random() - 0.5) * 18;
      p.vrz = (Math.random() - 0.5) * 18;
      p.life = 0;
      p.maxLife = 0.24 + Math.random() * 0.24;
      p.size = 0.55 + Math.random() * 0.85;
      p.color = color;
    }
  }

  private spawnDirectionalBurst3D(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    count: number,
    color: number,
    spreadRad = 0.9,
    speedScale = 1
  ): void {
    const budget = this.getQualityBudget(count, 2);
    const baseAng = Math.atan2(dirZ, dirX);
    for (let i = 0; i < budget; i++) {
      const p = this.sparks[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % SPARK_COUNT;
      const ang = baseAng + (Math.random() - 0.5) * 2 * spreadRad;
      const horizSpd = (1.3 + Math.random() * 2.9) * speedScale;
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(ang) * horizSpd;
      p.vy = (1.2 + Math.random() * 2.1) * speedScale;
      p.vz = Math.sin(ang) * horizSpd;
      p.rx = Math.random() * Math.PI * 2;
      p.ry = Math.random() * Math.PI * 2;
      p.rz = Math.random() * Math.PI * 2;
      p.vrx = (Math.random() - 0.5) * 20;
      p.vry = (Math.random() - 0.5) * 20;
      p.vrz = (Math.random() - 0.5) * 20;
      p.life = 0;
      p.maxLife = 0.2 + Math.random() * 0.2;
      p.size = 0.48 + Math.random() * 0.72;
      p.color = color;
    }
  }

  private spawnPuff(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxLife: number,
    startSize: number,
    endSize: number,
    peakAlpha: number,
    colorHex: number
  ): void {
    const p = this.puffs[this.puffCursor];
    this.puffCursor = (this.puffCursor + 1) % PUFF_COUNT;
    this.scratchColor.setHex(colorHex);
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = 0;
    p.maxLife = maxLife;
    p.startSize = startSize;
    p.endSize = endSize;
    p.peakAlpha = peakAlpha;
    p.r = this.scratchColor.r;
    p.g = this.scratchColor.g;
    p.b = this.scratchColor.b;
  }

  private spawnPuffBurst3D(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    sizeScale = 0.5,
    alphaScale = 0.55
  ): void {
    const budget = this.getQualityBudget(count, 2);
    for (let i = 0; i < budget; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.45 + Math.random() * 1.45;
      this.spawnPuff(
        x + (Math.random() - 0.5) * 0.16,
        y + Math.random() * 0.06,
        z + (Math.random() - 0.5) * 0.16,
        Math.cos(ang) * spd,
        0.35 + Math.random() * 0.65,
        Math.sin(ang) * spd,
        0.24 + Math.random() * 0.22,
        0.35 * sizeScale,
        (1.05 + Math.random() * 0.45) * sizeScale,
        alphaScale * (0.75 + Math.random() * 0.25),
        colorHex
      );
    }
  }

  private updateSparks(dt: number): void {
    let dirty = false;
    for (let i = 0; i < SPARK_COUNT; i++) {
      const p = this.sparks[i];
      if (!p.active) continue;
      dirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.dummyPos.set(0, -10, 0);
        this.dummyQuat.identity();
        this.dummyScale.set(0, 0, 0);
        this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.sparkMesh.setMatrixAt(i, this.dummyMatrix);
        continue;
      }

      p.vy -= 13.5 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      p.rz += p.vrz * dt;
      if (p.y < 0.03) {
        p.y = 0.03;
        p.vy = Math.abs(p.vy) * 0.35;
      }

      const alpha = 1 - p.life / p.maxLife;
      const s = p.size * alpha;
      this.dummyPos.set(p.x, p.y, p.z);
      this.dummyEuler.set(p.rx, p.ry, p.rz);
      this.dummyQuat.setFromEuler(this.dummyEuler);
      this.dummyScale.set(s, s, s * 1.65);
      this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
      this.sparkMesh.setMatrixAt(i, this.dummyMatrix);
      this.sparkMesh.setColorAt(i, this.scratchColor.setHex(p.color));
    }

    if (dirty) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
      if (this.sparkMesh.instanceColor) {
        this.sparkMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private updatePuffs(dt: number): void {
    let dirty = false;
    for (let i = 0; i < PUFF_COUNT; i++) {
      const p = this.puffs[i];
      if (!p.active) continue;
      dirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.puffPositions[i * 3 + 1] = -10;
        this.puffSizes[i] = 0;
        this.puffAlphas[i] = 0;
        continue;
      }

      const t = p.life / p.maxLife;
      const drag = Math.max(0, 1 - dt * 3.8);
      p.vx *= drag;
      p.vz *= drag;
      p.vy = p.vy * drag + dt * 0.25;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const i3 = i * 3;
      this.puffPositions[i3] = p.x;
      this.puffPositions[i3 + 1] = p.y;
      this.puffPositions[i3 + 2] = p.z;
      this.puffColors[i3] = p.r;
      this.puffColors[i3 + 1] = p.g;
      this.puffColors[i3 + 2] = p.b;

      const eased = 1 - (1 - t) * (1 - t);
      this.puffSizes[i] = p.startSize + (p.endSize - p.startSize) * eased;
      // Smooth quick fade-in (first 18%) then soft dissipate
      const envelope = t < 0.18 ? t / 0.18 : 1 - (t - 0.18) / 0.82;
      this.puffAlphas[i] = p.peakAlpha * envelope * envelope;
    }

    if (dirty) {
      (this.puffPoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (this.puffPoints.geometry.getAttribute('aColor') as THREE.BufferAttribute).needsUpdate = true;
      (this.puffPoints.geometry.getAttribute('aSize') as THREE.BufferAttribute).needsUpdate = true;
      (this.puffPoints.geometry.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  private createDustMoteTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255, 250, 224, 1)');
    grad.addColorStop(0.32, 'rgba(255, 232, 178, 0.58)');
    grad.addColorStop(0.7, 'rgba(255, 212, 136, 0.14)');
    grad.addColorStop(1, 'rgba(255, 212, 136, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private spawnShockwave(wx: number, wz: number, intensity: number): void {
    if (this.settings.graphicsQuality === 'low') return;
    this.shockwaveRing.position.set(wx, 0.018, wz);
    this.shockwaveRing.scale.set(0.65, 1, 0.65);
    this.shockwaveMat.color.setHex(intensity > 0.55 ? 0xfef08a : 0xfff7ed);
    this.shockwaveMat.opacity = Math.min(0.88, 0.45 + intensity * 0.43);
    this.shockwaveMaxLife = 0.24 + intensity * 0.16;
    this.shockwaveLife = this.shockwaveMaxLife;
    this.shockwavePeakScale = 3.2 + intensity * 3.8;
    this.shockwaveRing.visible = true;
  }

  private updateAtmosphereAndShockwave(dt: number): void {
    // Gentle zero-GC sunlit dust drift (skipped completely on Low quality)
    if (this.dustPoints.visible) {
      this.atmosphereTime += dt;
      const t = this.atmosphereTime;
      const posAttr = this.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const count = this.dustPhases.length;
      for (let i = 0; i < count; i++) {
        const ph = this.dustPhases[i];
        const i3 = i * 3;
        arr[i3] = this.dustBasePos[i3] + Math.sin(t * 0.28 + ph) * 0.34;
        arr[i3 + 1] = this.dustBasePos[i3 + 1] + Math.sin(t * 0.42 + ph * 1.3) * 0.18;
        arr[i3 + 2] = this.dustBasePos[i3 + 2] + Math.cos(t * 0.24 + ph * 0.8) * 0.26;
      }
      posAttr.needsUpdate = true;
    }

    // Expanding 3D impact shockwave ring
    if (this.shockwaveLife > 0) {
      this.shockwaveLife = Math.max(0, this.shockwaveLife - dt);
      const progress = 1 - this.shockwaveLife / this.shockwaveMaxLife;
      const eased = 1 - (1 - progress) * (1 - progress);
      const s = 0.65 + eased * this.shockwavePeakScale;
      this.shockwaveRing.scale.set(s, 1, s);
      this.shockwaveMat.opacity = (1 - progress) * (1 - progress) * 0.78;
      if (this.shockwaveLife <= 0) {
        this.shockwaveRing.visible = false;
      }
    }
  }

  private triggerHaptic(durationMs: number): void {
    if (this.settings.muted) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(durationMs);
      }
    } catch {
      // Ignore on browsers that block vibration
    }
  }

  private distanceToPenSegment(
    px: number,
    py: number,
    cx: number,
    cy: number,
    angle: number
  ): number {
    const halfL = PEN_LENGTH * 0.5;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const ax = cx - cos * halfL;
    const ay = cy - sin * halfL;
    const bx = cx + cos * halfL;
    const by = cy + sin * halfL;

    const abx = bx - ax;
    const aby = by - ay;
    const apx = px - ax;
    const apy = py - ay;
    const abLenSq = abx * abx + aby * aby;
    const t = Math.max(0, Math.min(1, (apx * abx + apy * aby) / abLenSq));
    const closestX = ax + abx * t;
    const closestY = ay + aby * t;
    return Math.hypot(px - closestX, py - closestY);
  }
}
