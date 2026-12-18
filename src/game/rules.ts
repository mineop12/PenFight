import type {
  DeskObstacleSpec,
  FlickImpulse,
  MatchFormat,
  PenPhysicsState,
  PlayerSlot,
  RoomState,
} from './types';

// Canonical virtual arena coordinates (16:9 letterboxed/fitted cleanly across desktop & mobile)
export const ARENA_WIDTH = 1280;
export const ARENA_HEIGHT = 720;

// Rectangular wooden school desk bounds centered inside the classroom arena
export const DESK_WIDTH = 940;
export const DESK_HEIGHT = 540;
export const DESK_LEFT = (ARENA_WIDTH - DESK_WIDTH) / 2; // 170
export const DESK_TOP = (ARENA_HEIGHT - DESK_HEIGHT) / 2 + 12; // 102
export const DESK_RIGHT = DESK_LEFT + DESK_WIDTH; // 1110
export const DESK_BOTTOM = DESK_TOP + DESK_HEIGHT; // 642

// Balanced universal pen rigid-body dimensions (identical across all skins for fair play)
export const PEN_LENGTH = 152;
export const PEN_THICKNESS = 18;
export const PEN_MASS = 1.0;
export const PEN_FRICTION_AIR = 0.048; // Realistic wooden-desk drag: rewards multi-shot setups & spin
export const PEN_RESTITUTION = 0.72; // Chunky physical clack instead of overly bouncy pool balls

// Flick physics tuning
export const MIN_DRAG_DISTANCE = 14;
export const MAX_DRAG_DISTANCE = 195;
export const MIN_FLICK_SPEED = 2.6;
export const MAX_FLICK_SPEED = 20.5; // Controlled, weighty Matter.js px/step velocity cap
export const MAX_FLICK_SPIN = 0.34; // rad/step torque rewarding off-center whip strikes
export const SETTLE_LINEAR_EPS = 0.08;
export const SETTLE_ANGULAR_EPS = 0.004;
// Canonical 60Hz fixed physics timestep so 120Hz mobile screens and 60Hz PCs simulate identically
export const FIXED_PHYSICS_STEP_MS = 1000 / 60;

// Unambiguous uppercase alphabet for 6-char private room codes (omits O, 0, I, 1)
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(rng: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    const idx = Math.floor(rng() * ROOM_CODE_ALPHABET.length);
    code += ROOM_CODE_ALPHABET[idx];
  }
  return code;
}

export function isValidRoomCodeFormat(code: string): boolean {
  return /^[A-Z2-9]{6}$/.test(code);
}

export function getTargetWinsForFormat(_format: MatchFormat): number {
  return 4;
}

export function getInitialPenStates(): { p1: PenPhysicsState; p2: PenPhysicsState } {
  const centerY = DESK_TOP + DESK_HEIGHT / 2;
  // Staggered diagonal stance prevents effortless Turn-1 straight-line 1-shot knockouts
  return {
    p1: {
      x: DESK_LEFT + DESK_WIDTH * 0.27,
      y: centerY + 62,
      angle: Math.PI / 2 - 0.16,
    },
    p2: {
      x: DESK_LEFT + DESK_WIDTH * 0.73,
      y: centerY - 62,
      angle: -Math.PI / 2 - 0.16,
    },
  };
}

/**
 * Computes the 4 world-space corners of a pen given its center and rotation.
 */
export function getPenCorners(state: PenPhysicsState): Array<{ x: number; y: number }> {
  const halfL = PEN_LENGTH / 2;
  const halfT = PEN_THICKNESS / 2;
  const cos = Math.cos(state.angle);
  const sin = Math.sin(state.angle);

  const localCorners = [
    { lx: -halfL, ly: -halfT },
    { lx: halfL, ly: -halfT },
    { lx: halfL, ly: halfT },
    { lx: -halfL, ly: halfT },
  ];

  return localCorners.map(({ lx, ly }) => ({
    x: state.x + lx * cos - ly * sin,
    y: state.y + lx * sin + ly * cos,
  }));
}

export function isPointOnDesk(x: number, y: number, margin = 0): boolean {
  return (
    x >= DESK_LEFT - margin &&
    x <= DESK_RIGHT + margin &&
    y >= DESK_TOP - margin &&
    y <= DESK_BOTTOM + margin
  );
}

/**
 * A pen is knocked off the desk when its center of mass crosses past the desk edge
 * OR when no part of its body overlaps the desk.
 * Using center-of-mass outside the desk edge matches real-world tipping physics:
 * once a pen's balance point leaves the wooden rim, gravity pulls it off the table!
 */
export function isPenOffDesk(state: PenPhysicsState): boolean {
  const centerOnDesk = isPointOnDesk(state.x, state.y, 4);
  if (!centerOnDesk) {
    return true;
  }
  const corners = getPenCorners(state);
  const anyCornerInside = corners.some((c) => isPointOnDesk(c.x, c.y, 0));
  return !anyCornerInside;
}

/**
 * Computes a fair, physically realistic flick velocity & off-center angular spin
 * from dragging backwards from a grab point on or near the pen.
 */
export function computeFlickImpulse(params: {
  pen: PenPhysicsState;
  grabX: number;
  grabY: number;
  dragX: number;
  dragY: number;
  sensitivity?: number;
  speedMultiplier?: number;
  spinMultiplier?: number;
}): FlickImpulse | null {
  const {
    pen,
    grabX,
    grabY,
    dragX,
    dragY,
    sensitivity = 1,
    speedMultiplier = 1,
    spinMultiplier = 1,
  } = params;

  // Pull back vector -> launch direction is opposite of drag vector
  const rawDx = grabX - dragX;
  const rawDy = grabY - dragY;
  const rawDist = Math.hypot(rawDx, rawDy);

  if (rawDist < MIN_DRAG_DISTANCE) {
    return null;
  }

  const scaledDist = Math.min(rawDist * sensitivity, MAX_DRAG_DISTANCE);
  const normalizedPower = Math.max(0, Math.min(1, (scaledDist - MIN_DRAG_DISTANCE) / (MAX_DRAG_DISTANCE - MIN_DRAG_DISTANCE)));
  // Smooth ease-out curve for delicate taps up to controlled full-power flicks
  const baseSpeed = MIN_FLICK_SPEED + Math.pow(normalizedPower, 1.15) * (MAX_FLICK_SPEED - MIN_FLICK_SPEED);
  const speed = baseSpeed * speedMultiplier;

  const dirX = rawDx / rawDist;
  const dirY = rawDy / rawDist;
  const vx = dirX * speed;
  const vy = dirY * speed;

  // Compute lever arm from pen center to grab point so flicking near the tip imparts realistic spin!
  const relX = grabX - pen.x;
  const relY = grabY - pen.y;
  // Project grab offset onto the pen's longitudinal axis so far-away clicks don't exaggerate torque
  const axisX = Math.cos(pen.angle);
  const axisY = Math.sin(pen.angle);
  const alongPen = Math.max(-PEN_LENGTH * 0.48, Math.min(PEN_LENGTH * 0.48, relX * axisX + relY * axisY));
  const clampedHitX = alongPen * axisX;
  const clampedHitY = alongPen * axisY;

  // 2D cross product r x F gives realistic rotational torque
  const cross = clampedHitX * dirY - clampedHitY * dirX;
  const normalizedLever = cross / (PEN_LENGTH * 0.5); // -1..1
  const maxSpin = MAX_FLICK_SPIN * Math.max(1, spinMultiplier);
  const spin = Math.max(
    -maxSpin,
    Math.min(maxSpin, normalizedLever * normalizedPower * MAX_FLICK_SPIN * 0.95 * spinMultiplier)
  );

  return {
    vx: Number(vx.toFixed(4)),
    vy: Number(vy.toFixed(4)),
    spin: Number(spin.toFixed(4)),
    hitX: Number(clampedHitX.toFixed(2)),
    hitY: Number(clampedHitY.toFixed(2)),
    power: Number(normalizedPower.toFixed(3)),
  };
}

export interface RoundResolution {
  knockedOut: 'none' | 'p1' | 'p2' | 'both';
  roundWinner: PlayerSlot | null;
  nextScores: { p1: number; p2: number };
  matchWinner: PlayerSlot | null;
  nextTurn: PlayerSlot;
}

/**
 * Resolves the outcome of a turn after both pens settle or fall off the desk.
 * Rules:
 * - Only P2 fell off -> P1 wins the round!
 * - Only P1 fell off -> P2 wins the round!
 * - Both fell off (mutual knockout) -> Active shooter still loses if they sacrificed themselves?
 *   Classic school rule: If BOTH pens fall off on the shooter's flick, the opponent gets the point (self-sacrifice penalty),
 *   so players must control power near the edge!
 * - Neither fell off -> turn switches to the other player.
 */
export function resolveTurnOutcome(params: {
  p1Off: boolean;
  p2Off: boolean;
  activeTurn: PlayerSlot;
  scores: { p1: number; p2: number };
  targetWins: number;
}): RoundResolution {
  const { p1Off, p2Off, activeTurn, scores, targetWins } = params;
  const otherPlayer: PlayerSlot = activeTurn === 'p1' ? 'p2' : 'p1';

  let knockedOut: RoundResolution['knockedOut'] = 'none';
  let roundWinner: PlayerSlot | null = null;

  if (p1Off && p2Off) {
    knockedOut = 'both';
    roundWinner = otherPlayer;
  } else if (p2Off) {
    knockedOut = 'p2';
    roundWinner = 'p1';
  } else if (p1Off) {
    knockedOut = 'p1';
    roundWinner = 'p2';
  }

  const nextScores = { ...scores };
  if (roundWinner) {
    nextScores[roundWinner] += 1;
  }

  let matchWinner: PlayerSlot | null = null;
  if (nextScores.p1 >= targetWins) {
    matchWinner = 'p1';
  } else if (nextScores.p2 >= targetWins) {
    matchWinner = 'p2';
  }

  return {
    knockedOut,
    roundWinner,
    nextScores,
    matchWinner,
    nextTurn: roundWinner ? (roundWinner === 'p1' ? 'p2' : 'p1') : otherPlayer,
  };
}

/**
 * Validates whether a player is allowed to submit a turn move in an online room.
 * Mirrors our Firestore & RTDB security rules client-side for immediate validation.
 */
export function validateOnlineTurnMove(
  room: Pick<RoomState, 'status' | 'phase' | 'turn' | 'hostId' | 'guestId' | 'turnSeq'>,
  actorUid: string,
  impulse: FlickImpulse
): { valid: boolean; reason?: string } {
  if (room.status !== 'playing') {
    return { valid: false, reason: 'Match is not currently active.' };
  }
  if (room.phase !== 'aiming') {
    return { valid: false, reason: 'Wait for pens to settle before flicking.' };
  }
  const expectedUid = room.turn === 'p1' ? room.hostId : room.guestId;
  if (!actorUid || actorUid !== expectedUid) {
    return { valid: false, reason: 'It is not your turn.' };
  }
  if (
    !Number.isFinite(impulse.vx) ||
    !Number.isFinite(impulse.vy) ||
    Math.hypot(impulse.vx, impulse.vy) > MAX_FLICK_SPEED * 1.2 + 2 ||
    Math.abs(impulse.spin) > MAX_FLICK_SPIN * 1.45 + 0.2
  ) {
    return { valid: false, reason: 'Flick impulse is out of valid bounds.' };
  }
  return { valid: true };
}

/**
 * Guards local online flick input so a player cannot fire twice while a shot or turn commit is in flight.
 */
export function canExecuteOnlineLocalFlick(params: {
  room: Pick<RoomState, 'status' | 'phase' | 'turn'> | null;
  localSlot: PlayerSlot;
  flickSlot: PlayerSlot;
  actionLocked: boolean;
}): boolean {
  const { room, localSlot, flickSlot, actionLocked } = params;
  if (!room || actionLocked) return false;
  if (room.status !== 'playing' || room.phase !== 'aiming') return false;
  if (flickSlot !== localSlot || room.turn !== localSlot) return false;
  return true;
}

/**
 * Ensures only the authoritative active shooter commits a resolving shot, and never twice for the same turnSeq
 * or after the server has already transitioned back to aiming/round_over.
 */
export function shouldCommitOnlineTurnSettlement(params: {
  room: Pick<RoomState, 'status' | 'phase' | 'turn' | 'turnSeq' | 'lastShot'> | null;
  localSlot: PlayerSlot;
  settledShotSlot: PlayerSlot | null;
  settledShotSeq: number;
  lastCommittedSeq: number;
  confirmedLocalShotSeq?: number;
}): boolean {
  const {
    room,
    localSlot,
    settledShotSlot,
    settledShotSeq,
    lastCommittedSeq,
    confirmedLocalShotSeq = 0,
  } = params;
  if (!room) return false;
  if (room.status !== 'playing') return false;
  if (room.turn !== localSlot) return false;
  if (settledShotSlot !== null && settledShotSlot !== localSlot) return false;

  const isConfirmedPendingEcho =
    confirmedLocalShotSeq > 0 &&
    settledShotSeq === confirmedLocalShotSeq &&
    room.phase === 'aiming' &&
    room.turnSeq === confirmedLocalShotSeq - 1;

  if (room.phase !== 'resolving' && !isConfirmedPendingEcho) return false;
  if (room.phase === 'resolving' && room.lastShot && room.lastShot.by !== localSlot) return false;

  const effectiveSeq = settledShotSeq > 0 ? settledShotSeq : room.turnSeq;
  if (effectiveSeq <= 0 || effectiveSeq <= lastCommittedSeq) return false;
  return true;
}

/**
 * Tactical CPU opponent shot calculator for Practice Mode.
 * Computes cut-shot knockout vectors toward the player's closest desk edge,
 * estimates stopping distance against desk friction, avoids reckless self-KOs,
 * and applies deliberate off-center whip spin.
 */
export function computeCpuShot(
  cpuPen: PenPhysicsState,
  targetPen: PenPhysicsState,
  rng: () => number = Math.random,
  obstacles: readonly DeskObstacleSpec[] = []
): FlickImpulse {
  const dx = targetPen.x - cpuPen.x;
  const dy = targetPen.y - cpuPen.y;
  const dist = Math.max(1, Math.hypot(dx, dy));
  const dirToTargetX = dx / dist;
  const dirToTargetY = dy / dist;

  // Identify the player's nearest desk edge and the outward knockout normal
  const edges = [
    { dist: Math.max(0, targetPen.x - DESK_LEFT), nx: -1, ny: 0 },
    { dist: Math.max(0, DESK_RIGHT - targetPen.x), nx: 1, ny: 0 },
    { dist: Math.max(0, targetPen.y - DESK_TOP), nx: 0, ny: -1 },
    { dist: Math.max(0, DESK_BOTTOM - targetPen.y), nx: 0, ny: 1 },
  ].sort((a, b) => a.dist - b.dist);

  const nearestEdge = edges[0];
  const cutAlignment = dirToTargetX * nearestEdge.nx + dirToTargetY * nearestEdge.ny;

  // Sharp, realistic aim precision with strong edge-cut shot IQ
  const jitterRad = 0.044;
  const cutFactor = 0.9;

  // Aim at a ghost contact offset behind the target pen to drive it toward its closest edge
  const offsetDist = cutAlignment > -0.15 ? 24 * cutFactor : 16 * cutFactor;
  const aimX = targetPen.x - nearestEdge.nx * offsetDist;
  const aimY = targetPen.y - nearestEdge.ny * offsetDist;

  // Check if CPU is dangerously perched on an edge with no good knockout line -> defensive angled strike
  const cpuEdgeDist = Math.min(
    cpuPen.x - DESK_LEFT,
    DESK_RIGHT - cpuPen.x,
    cpuPen.y - DESK_TOP,
    DESK_BOTTOM - cpuPen.y
  );
  const centerX = DESK_LEFT + DESK_WIDTH * 0.5;
  const centerY = DESK_TOP + DESK_HEIGHT * 0.5;

  let baseAngle = Math.atan2(aimY - cpuPen.y, aimX - cpuPen.x);
  let targetSpeed: number;

  if (cpuEdgeDist < 72 && nearestEdge.dist > 190) {
    // Reposition obliquely toward center while glancing the opponent if close
    const toCenterAngle = Math.atan2(centerY - cpuPen.y, centerX - cpuPen.x);
    baseAngle = baseAngle * 0.6 + toCenterAngle * 0.4;
    targetSpeed = Math.min(MAX_FLICK_SPEED * 0.72, dist * PEN_FRICTION_AIR * 1.15);
  } else {
    // Matter.js linear glide distance is roughly speed / PEN_FRICTION_AIR;
    // deliver enough speed to reach target + shove them past their nearest edge.
    const desiredTravel = dist + Math.min(260, nearestEdge.dist * 0.95 + 85);
    targetSpeed = desiredTravel * PEN_FRICTION_AIR;
  }

  // If a classroom desk obstacle sits directly between CPU and target, steer around its clearer flank
  if (obstacles.length > 0) {
    const segDx = aimX - cpuPen.x;
    const segDy = aimY - cpuPen.y;
    const segLenSq = Math.max(1, segDx * segDx + segDy * segDy);
    for (const obs of obstacles) {
      const t = Math.max(0.08, Math.min(0.92, ((obs.x - cpuPen.x) * segDx + (obs.y - cpuPen.y) * segDy) / segLenSq));
      const projX = cpuPen.x + segDx * t;
      const projY = cpuPen.y + segDy * t;
      const clearance = Math.max(obs.width, obs.height) * 0.52 + 24;
      const dObs = Math.hypot(obs.x - projX, obs.y - projY);
      if (dObs < clearance) {
        const sideCross = segDx * (obs.y - cpuPen.y) - segDy * (obs.x - cpuPen.x);
        const steerSign = sideCross >= 0 ? -1 : 1;
        baseAngle += steerSign * 0.42;
        break;
      }
    }
  }

  const angleError = (rng() - 0.5) * jitterRad;
  const angle = baseAngle + angleError;
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);

  // Self-KO safety check: project where the CPU pen would stop if it carries through past target
  const maxSafeGlide = computeDistanceToDeskEdge(cpuPen.x, cpuPen.y, dirX, dirY);
  const projectedGlide = targetSpeed / PEN_FRICTION_AIR;
  if (projectedGlide > maxSafeGlide - 26 && nearestEdge.dist > 110) {
    // Dial power back just enough to stay on the desk while still punishing the player
    const safeSpeed = Math.max(MIN_FLICK_SPEED + 2.5, (maxSafeGlide - 34) * PEN_FRICTION_AIR);
    const blend = 0.8;
    targetSpeed = targetSpeed * (1 - blend) + Math.min(targetSpeed, safeSpeed) * blend;
  }

  const clampedSpeed = Math.max(MIN_FLICK_SPEED + 2, Math.min(MAX_FLICK_SPEED, targetSpeed));
  const power = Math.max(
    0.15,
    Math.min(1, Math.pow((clampedSpeed - MIN_FLICK_SPEED) / (MAX_FLICK_SPEED - MIN_FLICK_SPEED), 1 / 1.15))
  );

  // Deliberate whip-spin aligned with the cut direction to sweep the rival's pen sideways
  const cutCross = dirX * nearestEdge.ny - dirY * nearestEdge.nx;
  const rawSpin = (cutCross >= 0 ? 1 : -1) * Math.min(1, Math.abs(cutCross) + 0.35) * MAX_FLICK_SPIN * 0.72;
  const spin = Number(
    Math.max(-MAX_FLICK_SPIN, Math.min(MAX_FLICK_SPIN, rawSpin + (rng() - 0.5) * 0.06)).toFixed(4)
  );

  return {
    vx: Number((dirX * clampedSpeed).toFixed(4)),
    vy: Number((dirY * clampedSpeed).toFixed(4)),
    spin,
    hitX: 0,
    hitY: 0,
    power: Number(power.toFixed(3)),
  };
}

function computeDistanceToDeskEdge(x: number, y: number, dx: number, dy: number): number {
  let minT = 1200;
  if (dx > 0.001) minT = Math.min(minT, (DESK_RIGHT - x) / dx);
  else if (dx < -0.001) minT = Math.min(minT, (DESK_LEFT - x) / dx);
  if (dy > 0.001) minT = Math.min(minT, (DESK_BOTTOM - y) / dy);
  else if (dy < -0.001) minT = Math.min(minT, (DESK_TOP - y) / dy);
  return Math.max(0, minT);
}
