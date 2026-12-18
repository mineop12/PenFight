import {
  GoogleAuthProvider,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  onDisconnect,
  onValue,
  ref as rtdbRef,
  remove as rtdbRemove,
  set as rtdbSet,
  update as rtdbUpdate,
} from 'firebase/database';
import {
  auth,
  db,
  handleFirestoreError,
  hasRealtimeDatabaseUrl,
  isFirebaseConfigured,
  OperationType,
  rtdb,
} from '../firebase/config';
import {
  generateRoomCode,
  getInitialPenStates,
  getTargetWinsForFormat,
  isValidRoomCodeFormat,
  validateOnlineTurnMove,
} from '../game/rules';
import { computeUnlockedPens, DEFAULT_CUSTOM_COLORS, PEN_CATALOG } from '../game/pens';
import { encodeFriendlyRoomConfig } from '../game/stages';
import type {
  FlickImpulse,
  FriendlyMatchConfig,
  MatchFormat,
  MatchStats,
  ParticipantProfile,
  PenId,
  PenPhysicsState,
  PlayerProfileData,
  PlayerSlot,
  RoomState,
} from '../game/types';

export type AuthModeResult =
  | { ok: true; user: User; method: 'google' }
  | { ok: false; code: string; message: string };

export function subscribeAuth(cb: (user: User | null) => void): () => void {
  if (!auth) {
    cb(null);
    return () => {};
  }
  return onAuthStateChanged(auth, cb);
}

const INVALID_AUTH_CODES = new Set([
  'auth/user-not-found',
  'auth/user-disabled',
  'auth/user-token-expired',
  'auth/invalid-user-token',
  'auth/user-mismatch',
]);

export function isInvalidAuthError(err: unknown): boolean {
  const code = (err as { code?: string })?.code ?? '';
  return INVALID_AUTH_CODES.has(code);
}

/**
 * Verifies against Firebase Auth backend that the cached current user still exists and isn't disabled.
 * If the account was deleted in Firebase Console, signs out immediately so stale sessions cannot
 * re-create /users or /leaderboard documents.
 */
export async function verifyActiveAuthUser(user: User | null): Promise<boolean> {
  if (!user || !auth) return false;
  try {
    await user.reload();
    await user.getIdToken(true);
    return Boolean(auth.currentUser);
  } catch (err) {
    if (isInvalidAuthError(err)) {
      try {
        await signOut(auth);
      } catch {
        // ignore signOut failure
      }
      return false;
    }
    // Transient network/offline errors shouldn't unexpectedly log out an active offline user
    return true;
  }
}

export async function completePendingRedirectSignIn(): Promise<void> {
  if (!auth) return;
  try {
    await getRedirectResult(auth);
  } catch {
    // Non-fatal: auth state listener remains authoritative
  }
}

export async function signInWithGoogleAccount(): Promise<AuthModeResult> {
  if (!auth) {
    return { ok: false, code: 'not-configured', message: 'Firebase is not configured.' };
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const cred = await signInWithPopup(auth, provider);
    return { ok: true, user: cred.user, method: 'google' };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code ?? 'auth-error';

    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      return {
        ok: false,
        code,
        message: `This domain (${host}) is not authorized for Google Sign-In. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`,
      };
    }

    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return {
        ok: false,
        code,
        message: 'Google Sign-In popup was closed before finishing. Please try again.',
      };
    }

    // Mobile browsers / in-app webviews outside iframes may block popups
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      const inIframe =
        typeof window !== 'undefined' &&
        (() => {
          try {
            return window.self !== window.top;
          } catch {
            return true;
          }
        })();

      if (inIframe) {
        return {
          ok: false,
          code,
          message: 'Please allow popups for this page (or open the app in a new tab) to sign in with Google.',
        };
      }

      try {
        await signInWithRedirect(auth, provider);
        return {
          ok: false,
          code: 'redirecting',
          message: 'Redirecting to Google Sign-In…',
        };
      } catch (redirectErr: unknown) {
        return {
          ok: false,
          code: (redirectErr as { code?: string })?.code ?? code,
          message:
            redirectErr instanceof Error
              ? redirectErr.message
              : 'Unable to complete Google Sign-In on this browser.',
        };
      }
    }

    return {
      ok: false,
      code,
      message: err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.',
    };
  }
}

export async function signOutAccount(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}

export function getActiveTransportName(): 'Firebase Realtime Database' | 'Firebase Firestore (Real-Time Sync)' | 'Not Configured' {
  if (!isFirebaseConfigured) return 'Not Configured';
  return hasRealtimeDatabaseUrl && rtdb ? 'Firebase Realtime Database' : 'Firebase Firestore (Real-Time Sync)';
}

function sanitizeDisplayName(name: unknown): string {
  const trimmed = String(name ?? '').trim().slice(0, 24);
  return trimmed.length > 0 ? trimmed : 'Student';
}

function sanitizeHexColor(color: unknown, fallback: string): string {
  return typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : fallback;
}

const VALID_PEN_IDS = new Set<string>(PEN_CATALOG.map((p) => p.id));

function sanitizePenId(penId: unknown): PenId {
  return typeof penId === 'string' && VALID_PEN_IDS.has(penId)
    ? (penId as PenId)
    : 'classic_blue';
}

function sanitizeCustomColors(cc: PlayerProfileData['customPenColors'] | undefined) {
  return {
    barrel: sanitizeHexColor(cc?.barrel, DEFAULT_CUSTOM_COLORS.barrel),
    cap: sanitizeHexColor(cc?.cap, DEFAULT_CUSTOM_COLORS.cap),
    trim: sanitizeHexColor(cc?.trim, DEFAULT_CUSTOM_COLORS.trim),
  };
}

function toParticipant(profile: PlayerProfileData, uid: string, ready = false): ParticipantProfile {
  const safeRankXp = Number.isFinite(profile.rankXp) ? Math.floor(profile.rankXp) : 0;
  return {
    uid,
    displayName: sanitizeDisplayName(profile.displayName),
    profileColor: sanitizeHexColor(profile.profileColor, '#2563EB'),
    penId: sanitizePenId(profile.selectedPenId),
    customPenColors: sanitizeCustomColors(profile.customPenColors),
    rankXp: Math.max(0, Math.min(1_000_000, safeRankXp)),
    ready,
    connected: true,
    lastSeen: Date.now(),
  };
}

function sanitizeExistingParticipant(
  existing: Partial<ParticipantProfile> | null | undefined,
  uid: string,
  overrides: { ready?: boolean; connected?: boolean } = {}
): ParticipantProfile {
  const safeRankXp = Number.isFinite(existing?.rankXp) ? Math.floor(Number(existing?.rankXp)) : 0;
  return {
    uid,
    displayName: sanitizeDisplayName(existing?.displayName),
    profileColor: sanitizeHexColor(existing?.profileColor, '#2563EB'),
    penId: sanitizePenId(existing?.penId),
    customPenColors: sanitizeCustomColors(existing?.customPenColors),
    rankXp: Math.max(0, Math.min(1_000_000, safeRankXp)),
    ready: overrides.ready ?? Boolean(existing?.ready),
    connected: overrides.connected ?? true,
    lastSeen: Date.now(),
  };
}

function clampPenStateForRules(s: PenPhysicsState): PenPhysicsState {
  const twoPi = Math.PI * 2;
  const wrappedAngle = Number.isFinite(s.angle)
    ? ((((s.angle + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI
    : 0;
  return {
    x: Number(Math.max(-550, Math.min(1550, Number.isFinite(s.x) ? s.x : 640)).toFixed(2)),
    y: Number(Math.max(-550, Math.min(1150, Number.isFinite(s.y) ? s.y : 372)).toFixed(2)),
    angle: Number(wrappedAngle.toFixed(4)),
  };
}

let inFlightShotPromise: Promise<void> | null = null;

export async function loadCloudProfile(uid: string): Promise<PlayerProfileData | null> {
  if (!db || !auth?.currentUser) return null;
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as PlayerProfileData;
    return {
      ...data,
      unlockedPens: computeUnlockedPens(data),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudProfile(profile: PlayerProfileData): Promise<void> {
  if (!db || !auth?.currentUser) return;
  const uid = auth.currentUser.uid;
  const path = `users/${uid}`;
  const unlockedPens = computeUnlockedPens(profile).slice(0, 16);
  const payload = {
    uid,
    displayName: sanitizeDisplayName(profile.displayName),
    profileColor: sanitizeHexColor(profile.profileColor, '#2563EB'),
    selectedPenId: sanitizePenId(profile.selectedPenId),
    unlockedPens,
    customPenColors: sanitizeCustomColors(profile.customPenColors),
    wins: Math.max(0, Math.floor(Number.isFinite(profile.wins) ? profile.wins : 0)),
    losses: Math.max(0, Math.floor(Number.isFinite(profile.losses) ? profile.losses : 0)),
    knockouts: Math.max(0, Math.floor(Number.isFinite(profile.knockouts) ? profile.knockouts : 0)),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createPrivateRoom(
  profile: PlayerProfileData,
  format: MatchFormat,
  isRanked = false,
  friendlyConfig?: FriendlyMatchConfig
): Promise<RoomState> {
  const user = auth?.currentUser;
  if (!user) throw new Error('Sign in before creating a room.');

  const rawInitialPens = getInitialPenStates();
  const initialPens = {
    p1: clampPenStateForRules(rawInitialPens.p1),
    p2: clampPenStateForRules(rawInitialPens.p2),
  };
  const hostProfile = toParticipant(profile, user.uid, true);
  const safeFormat: MatchFormat = format === 'bo6' ? 'bo6' : 'bo6';
  const targetWins = getTargetWinsForFormat(safeFormat);
  const encodedFriendlyReaction =
    !isRanked &&
    friendlyConfig &&
    (friendlyConfig.stageId !== 'classic' || friendlyConfig.penClassesEnabled)
      ? {
          by: 'p1' as const,
          emoji: encodeFriendlyRoomConfig(friendlyConfig),
          seq: 1,
        }
      : null;

  for (let attempt = 0; attempt < 5; attempt++) {
    const roomCode = generateRoomCode();
    const roomData: RoomState = {
      roomCode,
      hostId: user.uid,
      guestId: '',
      isRanked: Boolean(isRanked),
      matchNumber: 1,
      status: 'waiting',
      format: safeFormat,
      targetWins,
      turn: 'p1',
      turnSeq: 0,
      phase: 'aiming',
      roundNumber: 1,
      scores: { p1: 0, p2: 0 },
      hostProfile,
      guestProfile: null,
      penStates: initialPens,
      lastShot: null,
      lastReaction: encodedFriendlyReaction,
      winner: null,
      rematchVotes: { p1: false, p2: false },
      stats: { totalShots: 0, collisions: 0, hardestFlick: 0 },
    };

    if (hasRealtimeDatabaseUrl && rtdb) {
      await rtdbSet(rtdbRef(rtdb, `rooms/${roomCode}`), {
        ...roomData,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      void onDisconnect(rtdbRef(rtdb, `rooms/${roomCode}/hostProfile/connected`)).set(false);
      return roomData;
    }

    if (!db) throw new Error('Firestore is not configured.');
    const roomDocRef = doc(db, 'rooms', roomCode);
    const path = `rooms/${roomCode}`;
    try {
      const existing = await getDoc(roomDocRef);
      if (existing.exists()) continue;
    } catch {
      // If a randomly generated code collides with an active room we can't read, pick another code
      continue;
    }
    try {
      await setDoc(roomDocRef, {
        ...roomData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return roomData;
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code === 'permission-denied') {
        // Refresh the Auth ID token once in case email_verified / session token was stale
        try {
          await user.getIdToken(true);
          await setDoc(roomDocRef, {
            ...roomData,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return roomData;
        } catch (retryError) {
          handleFirestoreError(retryError, OperationType.CREATE, path);
        }
      }
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  throw new Error('Could not generate a unique room code. Please try again.');
}

export async function joinPrivateRoom(
  rawCode: string,
  profile: PlayerProfileData
): Promise<{ room: RoomState; slot: PlayerSlot }> {
  const user = auth?.currentUser;
  if (!user) throw new Error('Sign in before joining a room.');

  const roomCode = rawCode.trim().toUpperCase();
  if (!isValidRoomCodeFormat(roomCode)) {
    throw new Error('Enter a valid 6-character room code.');
  }

  const participant = toParticipant(profile, user.uid, false);

  if (hasRealtimeDatabaseUrl && rtdb) {
    const roomRef = rtdbRef(rtdb, `rooms/${roomCode}`);
    const snap = await new Promise<RoomState | null>((resolve, reject) => {
      onValue(roomRef, (s) => resolve(s.exists() ? (s.val() as RoomState) : null), reject, {
        onlyOnce: true,
      });
    });
    if (!snap) throw new Error(`Room "${roomCode}" was not found.`);
    if (snap.hostId === user.uid) {
      await rtdbUpdate(roomRef, {
        'hostProfile/connected': true,
        'hostProfile/lastSeen': Date.now(),
        updatedAt: Date.now(),
      });
      void onDisconnect(rtdbRef(rtdb, `rooms/${roomCode}/hostProfile/connected`)).set(false);
      return { room: snap, slot: 'p1' };
    }
    if (snap.guestId === user.uid) {
      await rtdbUpdate(roomRef, {
        'guestProfile/connected': true,
        'guestProfile/lastSeen': Date.now(),
        updatedAt: Date.now(),
      });
      void onDisconnect(rtdbRef(rtdb, `rooms/${roomCode}/guestProfile/connected`)).set(false);
      return { room: snap, slot: 'p2' };
    }
    if (snap.status !== 'waiting' || snap.guestId) {
      throw new Error('This room is already full or in progress.');
    }
    await rtdbUpdate(roomRef, {
      guestId: user.uid,
      guestProfile: participant,
      updatedAt: Date.now(),
    });
    void onDisconnect(rtdbRef(rtdb, `rooms/${roomCode}/guestProfile/connected`)).set(false);
    return {
      room: { ...snap, guestId: user.uid, guestProfile: participant },
      slot: 'p2',
    };
  }

  if (!db) throw new Error('Firestore is not configured.');
  const roomRef = doc(db, 'rooms', roomCode);
  const path = `rooms/${roomCode}`;

  const attemptJoinTransaction = async (): Promise<{
    result?: { room: RoomState; slot: PlayerSlot };
    op: OperationType;
    error?: unknown;
  }> => {
    let op: OperationType = OperationType.GET;
    try {
      const result = await runTransaction(db!, async (tx) => {
        op = OperationType.GET;
        const snap = await tx.get(roomRef);
        if (!snap.exists()) {
          throw new Error(`Room "${roomCode}" was not found.`);
        }
        const data = snap.data() as RoomState;

        // Reconnection check (sanitize full participant payload so every rule-required field is present)
        if (data.hostId === user.uid) {
          const updatedHost = sanitizeExistingParticipant(data.hostProfile, user.uid, {
            connected: true,
          });
          op = OperationType.UPDATE;
          tx.update(roomRef, { hostProfile: updatedHost, updatedAt: serverTimestamp() });
          return { room: { ...data, hostProfile: updatedHost }, slot: 'p1' as PlayerSlot };
        }

        if (data.guestId === user.uid && data.guestProfile) {
          const updatedGuest = sanitizeExistingParticipant(data.guestProfile, user.uid, {
            connected: true,
          });
          op = OperationType.UPDATE;
          tx.update(roomRef, { guestProfile: updatedGuest, updatedAt: serverTimestamp() });
          return { room: { ...data, guestProfile: updatedGuest }, slot: 'p2' as PlayerSlot };
        }

        if (data.status !== 'waiting' || data.guestId !== '') {
          throw new Error('This room is already full or in progress.');
        }

        op = OperationType.UPDATE;
        tx.update(roomRef, {
          guestId: user.uid,
          guestProfile: participant,
          updatedAt: serverTimestamp(),
        });

        return {
          room: { ...data, guestId: user.uid, guestProfile: participant },
          slot: 'p2' as PlayerSlot,
        };
      });
      return { result, op };
    } catch (error) {
      return { op, error };
    }
  };

  let attempt = await attemptJoinTransaction();
  if (attempt.result) return attempt.result;

  const firstCode = (attempt.error as { code?: string })?.code;
  if (firstCode === 'permission-denied') {
    // Refresh Auth ID token once in case email_verified / session token was stale
    try {
      await user.getIdToken(true);
    } catch {
      // ignore token refresh failure and fall through to error handling
    }
    attempt = await attemptJoinTransaction();
    if (attempt.result) return attempt.result;
  }

  const finalError = attempt.error;
  if (
    finalError instanceof Error &&
    (finalError.message.includes('not found') || finalError.message.includes('already full'))
  ) {
    throw finalError;
  }

  // If allow get was denied even after token refresh, the room already has 2 players or started
  const finalCode = (finalError as { code?: string })?.code;
  if (attempt.op === OperationType.GET && finalCode === 'permission-denied') {
    throw new Error('This room is already full or in progress.');
  }

  handleFirestoreError(finalError, attempt.op, path);
}

export function subscribeToRoom(
  roomCode: string,
  onData: (room: RoomState | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (hasRealtimeDatabaseUrl && rtdb) {
    const r = rtdbRef(rtdb, `rooms/${roomCode}`);
    return onValue(
      r,
      (snap) => onData(snap.exists() ? (snap.val() as RoomState) : null),
      (err) => onError?.(err)
    );
  }

  if (!db) {
    onData(null);
    return () => {};
  }
  const path = `rooms/${roomCode}`;
  return onSnapshot(
    doc(db, 'rooms', roomCode),
    (snap) => {
      onData(snap.exists() ? (snap.data() as RoomState) : null);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.GET, path);
      }
    }
  );
}

export async function updateParticipantReady(
  room: RoomState,
  slot: PlayerSlot,
  ready: boolean
): Promise<void> {
  const current = slot === 'p1' ? room.hostProfile : room.guestProfile;
  const expectedUid = slot === 'p1' ? room.hostId : room.guestId;
  if (!current || !expectedUid) return;
  const updated = sanitizeExistingParticipant(current, expectedUid, { ready, connected: true });
  const field = slot === 'p1' ? 'hostProfile' : 'guestProfile';

  if (hasRealtimeDatabaseUrl && rtdb) {
    await rtdbUpdate(rtdbRef(rtdb, `rooms/${room.roomCode}`), {
      [field]: updated,
      updatedAt: Date.now(),
    });
    return;
  }

  if (!db) return;
  const path = `rooms/${room.roomCode}`;
  try {
    await updateDoc(doc(db, 'rooms', room.roomCode), {
      [field]: updated,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if ((error as { code?: string })?.code === 'permission-denied' && auth?.currentUser) {
      try {
        await auth.currentUser.getIdToken(true);
        await updateDoc(doc(db, 'rooms', room.roomCode), {
          [field]: updated,
          updatedAt: serverTimestamp(),
        });
        return;
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.UPDATE, path);
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function sendPresenceHeartbeat(
  room: RoomState,
  slot: PlayerSlot,
  connected = true
): Promise<void> {
  const current = slot === 'p1' ? room.hostProfile : room.guestProfile;
  const expectedUid = slot === 'p1' ? room.hostId : room.guestId;
  if (!current || !expectedUid) return;
  const updated = sanitizeExistingParticipant(current, expectedUid, { connected });
  const field = slot === 'p1' ? 'hostProfile' : 'guestProfile';

  if (hasRealtimeDatabaseUrl && rtdb) {
    await rtdbUpdate(rtdbRef(rtdb, `rooms/${room.roomCode}`), {
      [field]: updated,
      updatedAt: Date.now(),
    });
    return;
  }

  if (!db) return;
  try {
    await updateDoc(doc(db, 'rooms', room.roomCode), {
      [field]: updated,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Heartbeat failures are non-fatal on unload/disconnect
  }
}

export async function startOnlineMatch(room: RoomState): Promise<void> {
  const rawInitialPens = getInitialPenStates();
  const initialPens = {
    p1: clampPenStateForRules(rawInitialPens.p1),
    p2: clampPenStateForRules(rawInitialPens.p2),
  };
  const payload = {
    status: 'playing',
    phase: 'aiming',
    turn: 'p1',
    turnSeq: 0,
    roundNumber: 1,
    penStates: initialPens,
    scores: { p1: 0, p2: 0 },
    lastShot: null,
    winner: null,
    rematchVotes: { p1: false, p2: false },
    stats: { totalShots: 0, collisions: 0, hardestFlick: 0 },
  };

  if (hasRealtimeDatabaseUrl && rtdb) {
    await rtdbUpdate(rtdbRef(rtdb, `rooms/${room.roomCode}`), {
      ...payload,
      updatedAt: Date.now(),
    });
    return;
  }

  if (!db) return;
  const path = `rooms/${room.roomCode}`;
  try {
    await updateDoc(doc(db, 'rooms', room.roomCode), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if ((error as { code?: string })?.code === 'permission-denied' && auth?.currentUser) {
      try {
        await auth.currentUser.getIdToken(true);
        await updateDoc(doc(db, 'rooms', room.roomCode), {
          ...payload,
          updatedAt: serverTimestamp(),
        });
        return;
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.UPDATE, path);
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitOnlineShot(
  room: RoomState,
  slot: PlayerSlot,
  impulse: FlickImpulse
): Promise<void> {
  const uid = auth?.currentUser?.uid ?? '';
  const check = validateOnlineTurnMove(room, uid, impulse);
  if (!check.valid) {
    throw new Error(check.reason ?? 'Invalid move');
  }

  const nextSeq = room.turnSeq + 1;
  const shot = { ...impulse, seq: nextSeq, by: slot };
  const nextStats: MatchStats = {
    ...room.stats,
    totalShots: room.stats.totalShots + 1,
    hardestFlick: Math.max(room.stats.hardestFlick, Math.round(impulse.power * 100)),
  };

  if (hasRealtimeDatabaseUrl && rtdb) {
    await rtdbUpdate(rtdbRef(rtdb, `rooms/${room.roomCode}`), {
      lastShot: shot,
      turnSeq: nextSeq,
      phase: 'resolving',
      stats: nextStats,
      updatedAt: Date.now(),
    });
    return;
  }

  if (!db) return;
  const path = `rooms/${room.roomCode}`;
  const writePromise = (async () => {
    try {
      await updateDoc(doc(db, 'rooms', room.roomCode), {
        lastShot: shot,
        turnSeq: nextSeq,
        phase: 'resolving',
        stats: nextStats,
        updatedAt: serverTimestamp(),
      });
      // Record immutable move audit entry in subcollection with unique ID (safe across rematches)
      await setDoc(doc(db, 'rooms', room.roomCode, 'moves', `m_${nextSeq}_${Date.now()}`), {
        roomId: room.roomCode,
        playerId: uid,
        slot,
        turnSeq: nextSeq,
        vx: impulse.vx,
        vy: impulse.vy,
        spin: impulse.spin,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  })();

  inFlightShotPromise = writePromise;
  try {
    await writePromise;
  } finally {
    if (inFlightShotPromise === writePromise) {
      inFlightShotPromise = null;
    }
  }
}

export async function commitOnlineTurnResult(
  room: RoomState,
  update: {
    penStates: { p1: PenPhysicsState; p2: PenPhysicsState };
    turn: PlayerSlot;
    phase: RoomState['phase'];
    scores: { p1: number; p2: number };
    roundNumber: number;
    status: RoomState['status'];
    winner: PlayerSlot | null;
    stats: MatchStats;
  }
): Promise<void> {
  if (inFlightShotPromise) {
    await inFlightShotPromise.catch(() => {});
  }

  const sanitizedUpdate = {
    ...update,
    penStates: {
      p1: clampPenStateForRules(update.penStates.p1),
      p2: clampPenStateForRules(update.penStates.p2),
    },
  };

  if (hasRealtimeDatabaseUrl && rtdb) {
    await rtdbUpdate(rtdbRef(rtdb, `rooms/${room.roomCode}`), {
      ...sanitizedUpdate,
      updatedAt: Date.now(),
    });
    return;
  }

  if (!db) return;
  const path = `rooms/${room.roomCode}`;
  try {
    await updateDoc(doc(db, 'rooms', room.roomCode), {
      ...sanitizedUpdate,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function advanceOnlineNextRound(room: RoomState): Promise<void> {
  const rawInitialPens = getInitialPenStates();
  const initialPens = {
    p1: clampPenStateForRules(rawInitialPens.p1),
    p2: clampPenStateForRules(rawInitialPens.p2),
  };
  const payload = {
    penStates: initialPens,
    turn: room.turn,
    phase: 'aiming',
    roundNumber: room.roundNumber + 1,
    lastShot: null,
  };

  if (hasRealtimeDatabaseUrl && rtdb) {
    await rtdbUpdate(rtdbRef(rtdb, `rooms/${room.roomCode}`), {
      ...payload,
      updatedAt: Date.now(),
    });
    return;
  }

  if (!db) return;
  const path = `rooms/${room.roomCode}`;
  try {
    await updateDoc(doc(db, 'rooms', room.roomCode), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function sendOnlineReaction(
  room: RoomState,
  slot: PlayerSlot,
  emoji: string
): Promise<void> {
  const nextSeq = (room.lastReaction?.seq ?? 0) + 1;
  const lastReaction = { by: slot, emoji: emoji.slice(0, 8), seq: nextSeq };

  if (hasRealtimeDatabaseUrl && rtdb) {
    await rtdbUpdate(rtdbRef(rtdb, `rooms/${room.roomCode}`), {
      lastReaction,
      updatedAt: Date.now(),
    });
    return;
  }

  if (!db) return;
  const path = `rooms/${room.roomCode}`;
  try {
    await updateDoc(doc(db, 'rooms', room.roomCode), {
      lastReaction,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function voteOnlineRematch(room: RoomState, slot: PlayerSlot): Promise<void> {
  const nextVotes = {
    ...room.rematchVotes,
    [slot]: true,
  };
  const bothReady = nextVotes.p1 && nextVotes.p2;

  if (bothReady) {
    const rawInitialPens = getInitialPenStates();
    const initialPens = {
      p1: clampPenStateForRules(rawInitialPens.p1),
      p2: clampPenStateForRules(rawInitialPens.p2),
    };
    const resetPayload = {
      status: 'playing',
      phase: 'aiming',
      matchNumber: (room.matchNumber || 1) + 1,
      turn: room.winner === 'p1' ? 'p2' : 'p1',
      turnSeq: 0,
      roundNumber: 1,
      scores: { p1: 0, p2: 0 },
      penStates: initialPens,
      lastShot: null,
      winner: null,
      rematchVotes: { p1: false, p2: false },
      stats: { totalShots: 0, collisions: 0, hardestFlick: 0 },
    };

    if (hasRealtimeDatabaseUrl && rtdb) {
      await rtdbUpdate(rtdbRef(rtdb, `rooms/${room.roomCode}`), {
        ...resetPayload,
        updatedAt: Date.now(),
      });
      return;
    }

    if (!db) return;
    const path = `rooms/${room.roomCode}`;
    try {
      await updateDoc(doc(db, 'rooms', room.roomCode), {
        ...resetPayload,
        updatedAt: serverTimestamp(),
      });
      return;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  if (hasRealtimeDatabaseUrl && rtdb) {
    await rtdbUpdate(rtdbRef(rtdb, `rooms/${room.roomCode}`), {
      rematchVotes: nextVotes,
      updatedAt: Date.now(),
    });
    return;
  }

  if (!db) return;
  const path = `rooms/${room.roomCode}`;
  try {
    await updateDoc(doc(db, 'rooms', room.roomCode), {
      rematchVotes: nextVotes,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function leaveOnlineRoom(room: RoomState, slot: PlayerSlot): Promise<void> {
  if (hasRealtimeDatabaseUrl && rtdb) {
    const r = rtdbRef(rtdb, `rooms/${room.roomCode}`);
    if (room.status === 'waiting') {
      if (slot === 'p1') {
        await rtdbRemove(r);
      } else {
        await rtdbUpdate(r, { guestId: '', guestProfile: null, updatedAt: Date.now() });
      }
    } else if (room.status === 'playing') {
      await rtdbUpdate(r, {
        status: 'finished',
        phase: 'match_over',
        winner: slot === 'p1' ? 'p2' : 'p1',
        updatedAt: Date.now(),
      });
    }
    return;
  }

  if (!db) return;
  const roomRef = doc(db, 'rooms', room.roomCode);
  const path = `rooms/${room.roomCode}`;
  try {
    if (room.status === 'waiting') {
      if (slot === 'p1') {
        await deleteDoc(roomRef);
      } else {
        await updateDoc(roomRef, {
          guestId: '',
          guestProfile: null,
          updatedAt: serverTimestamp(),
        });
      }
    } else if (room.status === 'playing') {
      await updateDoc(roomRef, {
        status: 'finished',
        phase: 'match_over',
        winner: slot === 'p1' ? 'p2' : 'p1',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
