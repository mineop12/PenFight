import Phaser from 'phaser';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  DESK_BOTTOM,
  DESK_HEIGHT,
  DESK_LEFT,
  DESK_RIGHT,
  DESK_TOP,
  DESK_WIDTH,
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
import { renderPenToCanvas } from './penRenderer';
import { soundEngine } from './sound';
import type { FlickImpulse, PenPhysicsState, PenSkin, PlayerSlot, SettingsState } from './types';

const DESK_IMG_URL = '/src/assets/images/classroom_desk_topdown_1797235385309.jpg';
const FLOOR_IMG_URL = '/src/assets/images/classroom_floor_bg_1797235386039.jpg';

export interface SceneCallbacks {
  onLocalFlick: (slot: PlayerSlot, impulse: FlickImpulse) => void;
  onTurnSettled: (result: {
    penStates: { p1: PenPhysicsState; p2: PenPhysicsState };
    p1Off: boolean;
    p2Off: boolean;
    collisionsThisTurn: number;
    hardestFlickPower: number;
  }) => void;
  onCollisionEffect?: (intensity: number) => void;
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
}

interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: number;
}

interface PenActor {
  slot: PlayerSlot;
  body: MatterJS.BodyType;
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image;
  fellOff: boolean;
  fallProgress: number;
  fallVx: number;
  fallVy: number;
  fallSpin: number;
  hitFlashTimer: number;
}

export class PenFightScene extends Phaser.Scene {
  private callbacks: SceneCallbacks;
  private settings: SettingsState;
  private pens: Record<PlayerSlot, PenActor | null> = { p1: null, p2: null };

  private activeTurn: PlayerSlot = 'p1';
  private canControl: Record<PlayerSlot, boolean> = { p1: true, p2: false };
  private isResolving = false;
  private isPausedSim = false;
  private settleFrames = 0;
  private turnElapsedMs = 0;
  private collisionsThisTurn = 0;
  private hardestFlickPower = 0;

  // Fixed 60Hz physics accumulator so 120Hz/144Hz mobile & PC devices run identical Matter.js steps
  private physicsAccumulatorMs = 0;

  // Hitstop & camera trauma juice
  private hitstopTimer = 0;
  private shakeTrauma = 0;

  // Drag-to-flick aiming state
  private isDragging = false;
  private isTouchDrag = false;
  private dragPointerId: number | null = null;
  private grabX = 0;
  private grabY = 0;
  private dragX = 0;
  private dragY = 0;
  private activeDragSlot: PlayerSlot | null = null;

  // Visual layers
  private aimGfx!: Phaser.GameObjects.Graphics;
  private fxGfx!: Phaser.GameObjects.Graphics;
  private auraGfx!: Phaser.GameObjects.Graphics;
  private powerText!: Phaser.GameObjects.Text;

  // Zero-GC pooled particle ring buffer
  private particles: PooledParticle[] = [];
  private particleCursor = 0;

  // Pending round load if called before create() completes
  private pendingRound: RoundLoadConfig | null = null;
  private sceneReady = false;
  private auraPhase = 0;

  constructor(callbacks: SceneCallbacks, settings: SettingsState) {
    super({ key: 'PenFightScene' });
    this.callbacks = callbacks;
    this.settings = settings;
    for (let i = 0; i < 64; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 0.35,
        size: 3,
        color: 0xffffff,
      });
    }
  }

  public preload(): void {
    this.load.image('classroom_desk', DESK_IMG_URL);
    this.load.image('classroom_floor', FLOOR_IMG_URL);
  }

  public create(): void {
    this.cameras.main.setBackgroundColor('#24180f');

    // Pre-bake static classroom floor + beveled wooden desk + chalk markings into ONE cached Canvas texture.
    // Eliminates per-frame geometry masking & heavy overdraw on mobile and software renderers.
    this.buildBakedArenaBackground();

    // 4. Graphics overlays (aura, aim guide, pooled particles)
    this.auraGfx = this.add.graphics().setDepth(8);
    this.aimGfx = this.add.graphics().setDepth(24);
    this.fxGfx = this.add.graphics().setDepth(26);
    this.powerText = this.add
      .text(0, 0, '', {
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#FFFBEB',
        stroke: '#1C1917',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(28)
      .setVisible(false);

    // 5. Matter.js collision listener for crisp clacks, hitstop & spark bursts
    this.matter.world.on('collisionstart', (event: Phaser.Physics.Matter.Events.CollisionStartEvent) => {
      for (const pair of event.pairs) {
        const { bodyA, bodyB } = pair;
        const p1 = this.pens.p1;
        const p2 = this.pens.p2;
        if (!p1 || !p2) continue;
        const isPenPair =
          (bodyA === p1.body && bodyB === p2.body) ||
          (bodyA === p2.body && bodyB === p1.body);
        if (!isPenPair) continue;

        const rvx = bodyA.velocity.x - bodyB.velocity.x;
        const rvy = bodyA.velocity.y - bodyB.velocity.y;
        const relSpeed = Math.hypot(rvx, rvy);
        if (relSpeed < 0.6) continue;

        const intensity = Math.min(1, relSpeed / 14);
        this.collisionsThisTurn += 1;
        soundEngine.playCollision(intensity);
        this.callbacks.onCollisionEffect?.(intensity);

        // Contact point for directional chalk/spark particles
        const support = pair.collision.supports?.[0];
        const cx = support ? support.x : (p1.body.position.x + p2.body.position.x) / 2;
        const cy = support ? support.y : (p1.body.position.y + p2.body.position.y) / 2;

        this.spawnBurst(cx, cy, Math.round(8 + intensity * 16), intensity > 0.55 ? 0xfef08a : 0xffffff);

        if (intensity > 0.35) {
          this.hitstopTimer = Math.min(0.06, 0.025 + intensity * 0.035);
          this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.25 + intensity * 0.55);
          p1.hitFlashTimer = 0.065;
          p2.hitFlashTimer = 0.065;
          this.triggerHaptic(Math.round(14 + intensity * 18));
        }
      }
    });

    // 6. Pointer drag-back input handlers (mouse + mobile touch)
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.isPausedSim || this.isResolving || this.isDragging) return;
      if (!this.canControl[this.activeTurn]) return;

      const pen = this.pens[this.activeTurn];
      if (!pen || pen.fellOff) return;

      const isTouch =
        pointer.wasTouch ||
        (pointer.event as PointerEvent | undefined)?.pointerType === 'touch';
      const grabRadius = isTouch ? 68 : 50;

      const distToPen = this.distanceToPenSegment(
        pointer.worldX,
        pointer.worldY,
        pen.body.position.x,
        pen.body.position.y,
        pen.body.angle
      );
      if (distToPen <= grabRadius) {
        this.isDragging = true;
        this.isTouchDrag = isTouch;
        this.dragPointerId = pointer.id;
        this.activeDragSlot = this.activeTurn;
        this.grabX = pointer.worldX;
        this.grabY = pointer.worldY;
        this.dragX = pointer.worldX;
        this.dragY = pointer.worldY;
        soundEngine.playPenClick();
        this.triggerHaptic(8);
      }
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!this.isDragging || pointer.id !== this.dragPointerId) return;
      this.dragX = pointer.worldX;
      this.dragY = pointer.worldY;
    });

    const cancelDrag = () => {
      if (!this.isDragging) return;
      this.isDragging = false;
      this.isTouchDrag = false;
      this.dragPointerId = null;
      this.activeDragSlot = null;
      this.aimGfx.clear();
      this.powerText.setVisible(false);
    };

    const handleRelease = (pointer: Phaser.Input.Pointer) => {
      if (!this.isDragging || pointer.id !== this.dragPointerId) return;
      const slot = this.activeDragSlot;
      this.isDragging = false;
      this.isTouchDrag = false;
      this.dragPointerId = null;
      this.activeDragSlot = null;
      this.aimGfx.clear();
      this.powerText.setVisible(false);

      if (!slot || this.isPausedSim || this.isResolving || slot !== this.activeTurn) return;
      const pen = this.pens[slot];
      if (!pen || pen.fellOff) return;

      const impulse = computeFlickImpulse({
        pen: { x: pen.body.position.x, y: pen.body.position.y, angle: pen.body.angle },
        grabX: this.grabX,
        grabY: this.grabY,
        dragX: pointer.worldX,
        dragY: pointer.worldY,
        sensitivity: this.settings.dragSensitivity,
      });

      if (!impulse) return;
      this.callbacks.onLocalFlick(slot, impulse);
    };

    this.input.on('pointerup', handleRelease);
    this.input.on('pointerupoutside', handleRelease);
    this.input.on('pointercancel', cancelDrag);
    this.input.on('gameout', () => {
      // Only cancel on mouse/touch OS interruption when pointer is no longer down
      if (!this.input.activePointer.isDown) {
        cancelDrag();
      }
    });

    this.sceneReady = true;
    if (this.pendingRound) {
      const cfg = this.pendingRound;
      this.pendingRound = null;
      this.loadRound(cfg);
    }
  }

  public updateSettings(next: SettingsState): void {
    this.settings = next;
  }

  public setPaused(paused: boolean): void {
    this.isPausedSim = paused;
    if (paused) {
      this.isDragging = false;
      this.dragPointerId = null;
      this.aimGfx.clear();
      this.powerText.setVisible(false);
    }
  }

  public setTurnAndPermissions(
    activeTurn: PlayerSlot,
    canLocalControlP1: boolean,
    canLocalControlP2: boolean
  ): void {
    this.activeTurn = activeTurn;
    this.canControl.p1 = canLocalControlP1;
    this.canControl.p2 = canLocalControlP2;
  }

  public loadRound(cfg: RoundLoadConfig): void {
    if (!this.sceneReady) {
      this.pendingRound = cfg;
      return;
    }

    this.clearPens();
    this.isResolving = false;
    this.isDragging = false;
    this.isTouchDrag = false;
    this.physicsAccumulatorMs = 0;
    this.settleFrames = 0;
    this.turnElapsedMs = 0;
    this.collisionsThisTurn = 0;
    this.hardestFlickPower = 0;
    this.hitstopTimer = 0;
    this.shakeTrauma = 0;
    this.aimGfx.clear();
    this.powerText.setVisible(false);

    this.activeTurn = cfg.activeTurn;
    this.canControl.p1 = cfg.canLocalControlP1;
    this.canControl.p2 = cfg.canLocalControlP2;

    this.pens.p1 = this.createPenActor('p1', cfg.p1Skin, cfg.p1Color, cfg.penStates.p1);
    this.pens.p2 = this.createPenActor('p2', cfg.p2Skin, cfg.p2Color, cfg.penStates.p2);
  }

  public syncPenStates(states: { p1: PenPhysicsState; p2: PenPhysicsState }): void {
    if (!this.sceneReady) return;
    (['p1', 'p2'] as PlayerSlot[]).forEach((slot) => {
      const actor = this.pens[slot];
      const st = states[slot];
      if (!actor || !st) return;
      this.matter.body.setPosition(actor.body, { x: st.x, y: st.y }, false);
      this.matter.body.setAngle(actor.body, st.angle, false);
      this.matter.body.setVelocity(actor.body, { x: 0, y: 0 });
      this.matter.body.setAngularVelocity(actor.body, 0);
      actor.fellOff = isPenOffDesk(st);
      actor.fallProgress = actor.fellOff ? 1 : 0;
      actor.sprite.setPosition(st.x, st.y).setRotation(st.angle).setScale(actor.fellOff ? 0.58 : 0.5).setAlpha(actor.fellOff ? 0.45 : 1);
      actor.shadow.setPosition(st.x + 6, st.y + 9).setRotation(st.angle).setScale(0.5).setAlpha(actor.fellOff ? 0 : 0.35);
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
        : { x: 400, y: 372, angle: Math.PI / 2 },
      p2: this.pens.p2
        ? {
            x: Number(this.pens.p2.body.position.x.toFixed(2)),
            y: Number(this.pens.p2.body.position.y.toFixed(2)),
            angle: Number(this.pens.p2.body.angle.toFixed(4)),
          }
        : { x: 880, y: 372, angle: -Math.PI / 2 },
    };
  }

  public executeShot(slot: PlayerSlot, impulse: FlickImpulse): void {
    const actor = this.pens[slot];
    if (!actor || actor.fellOff) return;

    this.matter.body.setVelocity(actor.body, { x: impulse.vx, y: impulse.vy });
    this.matter.body.setAngularVelocity(actor.body, impulse.spin);

    this.isResolving = true;
    this.physicsAccumulatorMs = 0;
    this.settleFrames = 0;
    this.turnElapsedMs = 0;
    this.collisionsThisTurn = 0;
    this.hardestFlickPower = Math.round(impulse.power * 100);

    soundEngine.playFlick(impulse.power);
    this.triggerHaptic(Math.round(10 + impulse.power * 14));
    this.spawnBurst(
      actor.body.position.x + impulse.hitX,
      actor.body.position.y + impulse.hitY,
      Math.round(5 + impulse.power * 8),
      0xfef3c7
    );
  }

  private createPenActor(
    slot: PlayerSlot,
    skin: PenSkin,
    accentColor: string,
    state: PenPhysicsState
  ): PenActor {
    const texKey = `pen_tex_${slot}_${skin.id}_${accentColor}_${skin.barrelColor}_${skin.capColor}_${skin.clipColor}`;
    if (!this.textures.exists(texKey)) {
      const canvas = renderPenToCanvas(skin, accentColor);
      this.textures.addCanvas(texKey, canvas);
    }

    const body = this.matter.add.rectangle(state.x, state.y, PEN_LENGTH, PEN_THICKNESS, {
      chamfer: { radius: 8 },
      frictionAir: PEN_FRICTION_AIR,
      friction: 0.25,
      frictionStatic: 0.4,
      restitution: PEN_RESTITUTION,
      mass: PEN_MASS,
      slop: 0.02,
      label: `pen_${slot}`,
    });

    this.matter.body.setAngle(body, state.angle, false);

    // Soft cast shadow underneath pen
    const shadow = this.add
      .image(state.x + 6, state.y + 9, texKey)
      .setScale(0.5)
      .setTint(0x120a05)
      .setAlpha(0.36)
      .setRotation(state.angle)
      .setDepth(10);

    // Crisp 2x sprite rendered at 0.5 scale for razor-sharp edges
    const sprite = this.add
      .image(state.x, state.y, texKey)
      .setScale(0.5)
      .setRotation(state.angle)
      .setDepth(14);

    return {
      slot,
      body,
      sprite,
      shadow,
      fellOff: false,
      fallProgress: 0,
      fallVx: 0,
      fallVy: 0,
      fallSpin: 0,
      hitFlashTimer: 0,
    };
  }

  private clearPens(): void {
    (['p1', 'p2'] as PlayerSlot[]).forEach((slot) => {
      const actor = this.pens[slot];
      if (!actor) return;
      this.matter.world.remove(actor.body);
      actor.sprite.destroy();
      actor.shadow.destroy();
      this.pens[slot] = null;
    });
  }

  public update(_time: number, rawDelta: number): void {
    const dt = Math.min(rawDelta / 1000, 0.05);
    this.auraPhase += dt * 3.2;

    // Update hitstop & camera trauma shake in real dt
    if (this.shakeTrauma > 0) {
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.4);
      const shakeMag = this.shakeTrauma * this.shakeTrauma * 9;
      this.cameras.main.setScroll(
        (Math.random() * 2 - 1) * shakeMag,
        (Math.random() * 2 - 1) * shakeMag
      );
    } else {
      this.cameras.main.setScroll(0, 0);
    }

    this.updateParticles(dt);

    if (this.isPausedSim) {
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.syncVisuals(dt);
      return;
    }

    // Deterministic fixed 60Hz Matter.js stepping for identical cross-play physics on 60Hz PC & 120Hz mobile
    this.physicsAccumulatorMs = Math.min(this.physicsAccumulatorMs + dt * 1000, FIXED_PHYSICS_STEP_MS * 4);
    while (this.physicsAccumulatorMs >= FIXED_PHYSICS_STEP_MS) {
      this.matter.world.step(FIXED_PHYSICS_STEP_MS);
      this.physicsAccumulatorMs -= FIXED_PHYSICS_STEP_MS;
    }

    // Update pen physics visual sync & off-desk KO detection
    this.syncVisuals(dt);
    this.drawActiveAura();
    this.drawAimGuide();

    if (this.isResolving) {
      this.turnElapsedMs += dt * 1000;
      const p1 = this.pens.p1;
      const p2 = this.pens.p2;
      if (!p1 || !p2) return;

      // Check for newly fallen pens
      ([p1, p2] as PenActor[]).forEach((actor) => {
        if (!actor.fellOff) {
          const off = isPenOffDesk({
            x: actor.body.position.x,
            y: actor.body.position.y,
            angle: actor.body.angle,
          });
          if (off) {
            actor.fellOff = true;
            actor.fallProgress = 0;
            actor.fallVx = actor.body.velocity.x * 0.45;
            actor.fallVy = actor.body.velocity.y * 0.45;
            actor.fallSpin = actor.body.angularVelocity + (Math.random() > 0.5 ? 0.14 : -0.14);
            actor.body.isSensor = true;
            this.matter.body.setVelocity(actor.body, { x: 0, y: 0 });
            this.matter.body.setAngularVelocity(actor.body, 0);
            soundEngine.playKnockoutFall();
            this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.5);
            this.spawnBurst(actor.body.position.x, actor.body.position.y, 18, 0xf59e0b);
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
          this.matter.body.setVelocity(p1.body, { x: 0, y: 0 });
          this.matter.body.setAngularVelocity(p1.body, 0);
        }
        if (!p2.fellOff) {
          this.matter.body.setVelocity(p2.body, { x: 0, y: 0 });
          this.matter.body.setAngularVelocity(p2.body, 0);
        }
        this.isResolving = false;
        this.callbacks.onTurnSettled({
          penStates: this.getCurrentPenStates(),
          p1Off: p1.fellOff,
          p2Off: p2.fellOff,
          collisionsThisTurn: this.collisionsThisTurn,
          hardestFlickPower: this.hardestFlickPower,
        });
      }
    }
  }

  private syncVisuals(dt: number): void {
    (['p1', 'p2'] as PlayerSlot[]).forEach((slot) => {
      const actor = this.pens[slot];
      if (!actor) return;

      if (actor.hitFlashTimer > 0) {
        actor.hitFlashTimer = Math.max(0, actor.hitFlashTimer - dt);
      }

      if (actor.fellOff) {
        actor.fallProgress = Math.min(1, actor.fallProgress + dt * 2.1);
        const ease = 1 - Math.pow(1 - actor.fallProgress, 2);
        const nx = actor.sprite.x + actor.fallVx * dt * 28;
        const ny = actor.sprite.y + actor.fallVy * dt * 28 + ease * 1.4;
        actor.sprite
          .setPosition(nx, ny)
          .setRotation(actor.sprite.rotation + actor.fallSpin * dt * 25)
          .setScale(0.5 * (1 - ease * 0.34))
          .setAlpha(1 - ease * 0.55)
          .setDepth(1.5);
        actor.shadow.setAlpha(Math.max(0, 0.32 * (1 - ease * 1.4)));
        return;
      }

      const speed = Math.hypot(actor.body.velocity.x, actor.body.velocity.y);
      const lift = Math.min(4, speed * 0.14);

      actor.sprite
        .setPosition(actor.body.position.x, actor.body.position.y)
        .setRotation(actor.body.angle)
        .setScale(0.5)
        .setAlpha(1)
        .setDepth(14);

      actor.shadow
        .setPosition(actor.body.position.x + 5 + lift, actor.body.position.y + 8 + lift)
        .setRotation(actor.body.angle)
        .setScale(0.5)
        .setAlpha(0.35 - lift * 0.025)
        .setDepth(10);
    });
  }

  private drawActiveAura(): void {
    this.auraGfx.clear();
    if (this.isResolving || this.isPausedSim) return;
    if (!this.canControl[this.activeTurn]) return;

    const actor = this.pens[this.activeTurn];
    if (!actor || actor.fellOff) return;

    const pulse = 0.5 + 0.5 * Math.sin(this.auraPhase);
    const x = actor.body.position.x;
    const y = actor.body.position.y;
    const angle = actor.body.angle;

    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const halfL = PEN_LENGTH * 0.5 + 10 + pulse * 4;
    const halfT = PEN_THICKNESS * 0.5 + 10 + pulse * 3;

    const corners = [
      { lx: -halfL, ly: -halfT },
      { lx: halfL, ly: -halfT },
      { lx: halfL, ly: halfT },
      { lx: -halfL, ly: halfT },
    ].map(({ lx, ly }) => ({
      x: x + lx * cos - ly * sin,
      y: y + lx * sin + ly * cos,
    }));

    this.auraGfx.lineStyle(2.5, 0xfef08a, 0.42 + pulse * 0.32);
    this.auraGfx.beginPath();
    this.auraGfx.moveTo(corners[0].x, corners[0].y);
    for (let i = 1; i < corners.length; i++) {
      this.auraGfx.lineTo(corners[i].x, corners[i].y);
    }
    this.auraGfx.closePath();
    this.auraGfx.strokePath();
  }

  private drawAimGuide(): void {
    this.aimGfx.clear();
    if (!this.isDragging || !this.activeDragSlot) {
      this.powerText.setVisible(false);
      return;
    }
    const actor = this.pens[this.activeDragSlot];
    if (!actor || actor.fellOff) return;

    const impulse = computeFlickImpulse({
      pen: { x: actor.body.position.x, y: actor.body.position.y, angle: actor.body.angle },
      grabX: this.grabX,
      grabY: this.grabY,
      dragX: this.dragX,
      dragY: this.dragY,
      sensitivity: this.settings.dragSensitivity,
    });

    const rawDx = this.grabX - this.dragX;
    const rawDy = this.grabY - this.dragY;
    const rawDist = Math.hypot(rawDx, rawDy);

    // Grab anchor dot on the pen
    this.aimGfx.fillStyle(0xfef9c3, 0.95);
    this.aimGfx.fillCircle(this.grabX, this.grabY, 6);
    this.aimGfx.lineStyle(2, 0x1c1917, 0.85);
    this.aimGfx.strokeCircle(this.grabX, this.grabY, 6);

    if (!impulse || rawDist < MIN_DRAG_DISTANCE) {
      this.powerText.setVisible(false);
      return;
    }

    const power = impulse.power;
    const color = power < 0.45 ? 0x10b981 : power < 0.78 ? 0xf59e0b : 0xef4444;

    // Clamped pullback tether
    const clampedDragDist = Math.min(rawDist, MAX_DRAG_DISTANCE);
    const pullX = this.grabX - (rawDx / rawDist) * clampedDragDist;
    const pullY = this.grabY - (rawDy / rawDist) * clampedDragDist;

    this.aimGfx.lineStyle(3.5, color, 0.88);
    this.aimGfx.lineBetween(this.grabX, this.grabY, pullX, pullY);

    // Finger pull ring
    this.aimGfx.lineStyle(3, 0xffffff, 0.9);
    this.aimGfx.strokeCircle(pullX, pullY, 12);
    this.aimGfx.fillStyle(color, 0.35);
    this.aimGfx.fillCircle(pullX, pullY, 11);

    // Short tactical directional cue (rewards real eye-aiming instead of a full-desk laser)
    if (this.settings.showAimGuide) {
      const dirX = rawDx / rawDist;
      const dirY = rawDy / rawDist;
      const previewLen = 34 + power * 68;
      const dotCount = 5;
      for (let i = 1; i <= dotCount; i++) {
        const t = i / dotCount;
        const px = this.grabX + dirX * previewLen * t;
        const py = this.grabY + dirY * previewLen * t;
        const radius = Math.max(2, (1 - t * 0.55) * 4.4);
        this.aimGfx.fillStyle(color, 0.85 - t * 0.55);
        this.aimGfx.fillCircle(px, py, radius);
      }

      // Compact directional chevron
      const tipX = this.grabX + dirX * (previewLen + 11);
      const tipY = this.grabY + dirY * (previewLen + 11);
      const perpX = -dirY;
      const perpY = dirX;
      this.aimGfx.fillStyle(color, 0.9);
      this.aimGfx.fillTriangle(
        tipX,
        tipY,
        tipX - dirX * 11 + perpX * 6,
        tipY - dirY * 11 + perpY * 6,
        tipX - dirX * 11 - perpX * 6,
        tipY - dirY * 11 - perpY * 6
      );
    }

    // Power readout offset higher above touch thumb so fingers never obscure the value
    const pct = Math.round(power * 100);
    const spinTag = Math.abs(impulse.spin) > 0.08 ? (impulse.spin > 0 ? ' ↻' : ' ↺') : '';
    this.powerText
      .setText(`${pct}%${spinTag}`)
      .setPosition(pullX, pullY - (this.isTouchDrag ? 44 : 26))
      .setVisible(true);
  }

  private triggerHaptic(durationMs: number): void {
    if (this.settings.muted) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(durationMs);
      }
    } catch {
      // Ignore on browsers that block vibration without prior gesture
    }
  }

  private spawnBurst(x: number, y: number, count: number, color: number): void {
    const budget = this.settings.graphicsQuality === 'high' ? count : Math.ceil(count * 0.5);
    for (let i = 0; i < budget; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;
      const ang = Math.random() * Math.PI * 2;
      const spd = 65 + Math.random() * 195;
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.life = 0;
      p.maxLife = 0.22 + Math.random() * 0.22;
      p.size = 2.2 + Math.random() * 3.2;
      p.color = color;
    }
  }

  private updateParticles(dt: number): void {
    this.fxGfx.clear();

    // Crisp white impact ring flash on colliding pens (zero Canvas tint overhead & Phaser 4 safe)
    (['p1', 'p2'] as PlayerSlot[]).forEach((slot) => {
      const actor = this.pens[slot];
      if (!actor || actor.hitFlashTimer <= 0 || actor.fellOff) return;
      const alpha = Math.min(0.85, actor.hitFlashTimer * 14);
      const x = actor.body.position.x;
      const y = actor.body.position.y;
      const angle = actor.body.angle;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const halfL = PEN_LENGTH * 0.5 + 3;
      const halfT = PEN_THICKNESS * 0.5 + 3;
      const corners = [
        { lx: -halfL, ly: -halfT },
        { lx: halfL, ly: -halfT },
        { lx: halfL, ly: halfT },
        { lx: -halfL, ly: halfT },
      ].map(({ lx, ly }) => ({
        x: x + lx * cos - ly * sin,
        y: y + lx * sin + ly * cos,
      }));
      this.fxGfx.fillStyle(0xffffff, alpha * 0.55);
      this.fxGfx.lineStyle(3, 0xfef9c3, alpha);
      this.fxGfx.beginPath();
      this.fxGfx.moveTo(corners[0].x, corners[0].y);
      for (let i = 1; i < corners.length; i++) {
        this.fxGfx.lineTo(corners[i].x, corners[i].y);
      }
      this.fxGfx.closePath();
      this.fxGfx.fillPath();
      this.fxGfx.strokePath();
    });

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
      const alpha = 1 - p.life / p.maxLife;
      this.fxGfx.fillStyle(p.color, alpha);
      this.fxGfx.fillCircle(p.x, p.y, p.size * (0.4 + alpha * 0.6));
    }
  }

  private buildBakedArenaBackground(): void {
    const texKey = 'baked_desk_arena';
    if (!this.textures.exists(texKey)) {
      const canvas = document.createElement('canvas');
      canvas.width = ARENA_WIDTH;
      canvas.height = ARENA_HEIGHT;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        // Warm dark classroom base
        ctx.fillStyle = '#24180f';
        ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

        // Classroom floor photo (cropped below top baseboard so HUD sits over warm floorboards)
        if (this.textures.exists('classroom_floor')) {
          const floorSource = this.textures.get('classroom_floor').getSourceImage() as HTMLImageElement;
          if (floorSource && floorSource.naturalWidth > 0) {
            const fy = floorSource.naturalHeight * 0.18;
            const fh = floorSource.naturalHeight * 0.82;
            ctx.save();
            ctx.globalAlpha = 0.68;
            ctx.drawImage(
              floorSource,
              0,
              fy,
              floorSource.naturalWidth,
              fh,
              -20,
              -20,
              ARENA_WIDTH + 40,
              ARENA_HEIGHT + 40
            );
            ctx.restore();
          }
        }

        // Warm vignette + top HUD readability gradient
        ctx.fillStyle = 'rgba(22, 14, 8, 0.44)';
        ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
        const topFade = ctx.createLinearGradient(0, 0, 0, 110);
        topFade.addColorStop(0, 'rgba(18, 11, 6, 0.72)');
        topFade.addColorStop(1, 'rgba(18, 11, 6, 0)');
        ctx.fillStyle = topFade;
        ctx.fillRect(0, 0, ARENA_WIDTH, 110);

        // Deep desk shadow & bevel
        ctx.save();
        ctx.shadowColor = 'rgba(8, 4, 2, 0.78)';
        ctx.shadowBlur = 32;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 18;
        ctx.fillStyle = '#4e2f16';
        ctx.beginPath();
        ctx.roundRect(DESK_LEFT - 4, DESK_TOP - 3, DESK_WIDTH + 8, DESK_HEIGHT + 13, 16);
        ctx.fill();
        ctx.restore();

        // Rounded wooden desk surface clip (cropped slightly inward for seamless edge-to-edge wood grain)
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(DESK_LEFT, DESK_TOP, DESK_WIDTH, DESK_HEIGHT, 12);
        ctx.clip();

        ctx.fillStyle = '#b77b3d';
        ctx.fillRect(DESK_LEFT, DESK_TOP, DESK_WIDTH, DESK_HEIGHT);

        if (this.textures.exists('classroom_desk')) {
          const deskSource = this.textures.get('classroom_desk').getSourceImage() as HTMLImageElement;
          if (deskSource && deskSource.naturalWidth > 0) {
            const sx = deskSource.naturalWidth * 0.025;
            const sy = deskSource.naturalHeight * 0.032;
            const sw = deskSource.naturalWidth * 0.95;
            const sh = deskSource.naturalHeight * 0.936;
            ctx.drawImage(deskSource, sx, sy, sw, sh, DESK_LEFT, DESK_TOP, DESK_WIDTH, DESK_HEIGHT);
          }
        }
        ctx.restore();

        // Crisp desk top bevel highlight
        ctx.strokeStyle = 'rgba(254, 243, 199, 0.24)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(DESK_LEFT + 1.5, DESK_TOP + 1.5, DESK_WIDTH - 3, DESK_HEIGHT - 3, 11);
        ctx.stroke();

        // Subtle chalk center divider
        const centerX = DESK_LEFT + DESK_WIDTH / 2;
        ctx.strokeStyle = 'rgba(254, 249, 195, 0.2)';
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 12]);
        ctx.beginPath();
        ctx.moveTo(centerX, DESK_TOP + 24);
        ctx.lineTo(centerX, DESK_BOTTOM - 24);
        ctx.stroke();
        ctx.setLineDash([]);

        // Subtle inner rim warning line
        ctx.strokeStyle = 'rgba(92, 46, 14, 0.32)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(DESK_LEFT + 12, DESK_TOP + 12, DESK_WIDTH - 24, DESK_HEIGHT - 24, 8);
        ctx.stroke();
      }
      this.textures.addCanvas(texKey, canvas);
    }

    this.add.image(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, texKey).setDepth(0);
  }

  private distanceToPenSegment(px: number, py: number, cx: number, cy: number, angle: number): number {
    const halfL = PEN_LENGTH / 2;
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
