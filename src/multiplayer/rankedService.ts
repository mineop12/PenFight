import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase/config';
import {
  buildRankedClaimId,
  calculateRankedMatchXp,
  getMatchmakingXpWindow,
  getRankProgress,
  selectBestRankedOpponent,
  type MatchmakingCandidate,
  type RankedMatchCalculation,
} from '../game/ranks';
import type {
  LeaderboardEntry,
  MatchFormat,
  MatchmakingTicket,
  PlayerProfileData,
  PlayerSlot,
  RoomState,
} from '../game/types';
import { PEN_CATALOG } from '../game/pens';
import {
  createPrivateRoom,
  joinPrivateRoom,
  leaveOnlineRoom,
  verifyActiveAuthUser,
} from './roomService';

const VALID_PEN_IDS = new Set<string>(PEN_CATALOG.map((p) => p.id));

function sanitizeDisplayName(name: string): string {
  const trimmed = name.trim().slice(0, 24);
  return trimmed.length > 0 ? trimmed : 'Student';
}

function sanitizeColor(color: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#2563EB';
}

function sanitizePenId(penId: unknown): LeaderboardEntry['selectedPenId'] {
  return typeof penId === 'string' && VALID_PEN_IDS.has(penId)
    ? (penId as LeaderboardEntry['selectedPenId'])
    : 'classic_blue';
}

/**
 * Ensures the signed-in user has a server-authoritative /leaderboard/{uid} document.
 * Initial documents are strictly created at 0 XP (Bronze I) as enforced by firestore.rules.
 */
export async function ensureLeaderboardEntry(
  profile: PlayerProfileData
): Promise<LeaderboardEntry | null> {
  if (!db || !auth?.currentUser) return null;
  const isActive = await verifyActiveAuthUser(auth.currentUser);
  if (!isActive || !auth.currentUser) return null;
  const uid = auth.currentUser.uid;
  const ref = doc(db, 'leaderboard', uid);
  const path = `leaderboard/${uid}`;

  try {
    const snap = await getDoc(ref);
    const displayName = sanitizeDisplayName(profile.displayName);
    const profileColor = sanitizeColor(profile.profileColor);
    const selectedPenId = sanitizePenId(profile.selectedPenId);

    if (snap.exists()) {
      const existing = snap.data() as LeaderboardEntry;
      // Sync cosmetic fields only when changed (avoid no-op writes)
      if (
        existing.displayName !== displayName ||
        existing.profileColor !== profileColor ||
        existing.selectedPenId !== selectedPenId
      ) {
        await updateDoc(ref, {
          displayName,
          profileColor,
          selectedPenId,
          updatedAt: serverTimestamp(),
        });
        return {
          ...existing,
          displayName,
          profileColor,
          selectedPenId,
        };
      }
      return existing;
    }

    const fresh: LeaderboardEntry = {
      uid,
      displayName,
      profileColor,
      selectedPenId,
      rankXp: 0,
      rankTier: 'bronze',
      rankDivision: 1,
      rankedWins: 0,
      rankedLosses: 0,
      rankedKnockouts: 0,
      lastClaimId: '',
      isPublic: true,
    };

    await setDoc(ref, {
      ...fresh,
      updatedAt: serverTimestamp(),
    });
    return fresh;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncLeaderboardCosmetics(profile: PlayerProfileData): Promise<void> {
  if (!db || !auth?.currentUser) return;
  const uid = auth.currentUser.uid;
  const ref = doc(db, 'leaderboard', uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await ensureLeaderboardEntry(profile);
      return;
    }
    const existing = snap.data() as LeaderboardEntry;
    const displayName = sanitizeDisplayName(profile.displayName);
    const profileColor = sanitizeColor(profile.profileColor);
    const selectedPenId = sanitizePenId(profile.selectedPenId);
    if (
      existing.displayName === displayName &&
      existing.profileColor === profileColor &&
      existing.selectedPenId === selectedPenId
    ) {
      return;
    }
    await updateDoc(ref, {
      displayName,
      profileColor,
      selectedPenId,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal cosmetic sync failure
  }
}

export async function fetchPlayerLeaderboardPosition(rankXp: number): Promise<number | null> {
  if (!db || !auth?.currentUser) return null;
  const path = 'leaderboard';
  try {
    const q = query(collection(db, 'leaderboard'), where('rankXp', '>', Math.floor(rankXp)));
    const agg = await getCountFromServer(q);
    return agg.data().count + 1;
  } catch (error) {
    console.warn('Leaderboard rank count failed:', path, error);
    return null;
  }
}

export async function fetchGlobalLeaderboard(limitCount = 50): Promise<LeaderboardEntry[]> {
  if (!db || !auth?.currentUser) return [];
  const path = 'leaderboard';
  try {
    const q = query(
      collection(db, 'leaderboard'),
      where('rankXp', '>=', 0),
      orderBy('rankXp', 'desc'),
      limit(limitCount)
    );
    const snap = await getDocs(q);
    const entries = snap.docs
      .map((d) => d.data() as LeaderboardEntry)
      .filter(
        (entry) =>
          Boolean(entry) &&
          entry.isPublic !== false &&
          typeof entry.uid === 'string' &&
          typeof entry.displayName === 'string' &&
          entry.displayName.trim().length > 0
      );
    return entries.sort(
      (a, b) =>
        b.rankXp - a.rankXp ||
        b.rankedWins - a.rankedWins ||
        b.rankedKnockouts - a.rankedKnockouts
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchFriendIds(uid: string): Promise<string[]> {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== uid) return [];
  const path = `users/${uid}/friends`;
  try {
    const q = query(
      collection(db, 'users', uid, 'friends'),
      where('ownerUid', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchFriendsLeaderboard(
  myUid: string,
  myEntry: LeaderboardEntry | null
): Promise<{ entries: LeaderboardEntry[]; friendIds: string[] }> {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== myUid) {
    return { entries: myEntry ? [myEntry] : [], friendIds: [] };
  }
  const [friendIds, freshMySnap] = await Promise.all([
    fetchFriendIds(myUid),
    getDoc(doc(db, 'leaderboard', myUid)).catch(() => null),
  ]);
  const validFriendIds: string[] = [];
  const fetched = await Promise.all(
    friendIds.map(async (fid) => {
      try {
        const snap = await getDoc(doc(db!, 'leaderboard', fid));
        if (!snap.exists()) {
          // Prune dangling friend pointer whose leaderboard entry was deleted
          void deleteDoc(doc(db!, 'users', myUid, 'friends', fid)).catch(() => {});
          return null;
        }
        validFriendIds.push(fid);
        return snap.data() as LeaderboardEntry;
      } catch {
        validFriendIds.push(fid);
        return null;
      }
    })
  );

  const map = new Map<string, LeaderboardEntry>();
  const resolvedMyEntry =
    freshMySnap && freshMySnap.exists() ? (freshMySnap.data() as LeaderboardEntry) : null;
  if (resolvedMyEntry && resolvedMyEntry.isPublic !== false) {
    map.set(resolvedMyEntry.uid, resolvedMyEntry);
  } else if (freshMySnap === null && myEntry && myEntry.isPublic !== false) {
    map.set(myEntry.uid, myEntry);
  }
  for (const item of fetched) {
    if (item && item.isPublic !== false) map.set(item.uid, item);
  }

  const entries = Array.from(map.values()).sort(
    (a, b) =>
      b.rankXp - a.rankXp ||
      b.rankedWins - a.rankedWins ||
      b.rankedKnockouts - a.rankedKnockouts
  );
  return { entries, friendIds: validFriendIds };
}

export async function addFriendByUid(myUid: string, rawFriendUid: string): Promise<LeaderboardEntry> {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== myUid) {
    throw new Error('Sign in to add friends.');
  }
  const friendUid = rawFriendUid.trim();
  if (!/^[a-zA-Z0-9_-]{4,128}$/.test(friendUid)) {
    throw new Error('Enter a valid Friend ID.');
  }
  if (friendUid === myUid) {
    throw new Error('You cannot add yourself as a friend.');
  }

  const targetSnap = await getDoc(doc(db, 'leaderboard', friendUid));
  if (!targetSnap.exists()) {
    throw new Error('No ranked player found with that Friend ID.');
  }

  const path = `users/${myUid}/friends/${friendUid}`;
  try {
    await setDoc(doc(db, 'users', myUid, 'friends', friendUid), {
      ownerUid: myUid,
      friendUid,
      addedAt: serverTimestamp(),
    });
    return targetSnap.data() as LeaderboardEntry;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeFriendByUid(myUid: string, friendUid: string): Promise<void> {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== myUid) return;
  const path = `users/${myUid}/friends/${friendUid}`;
  try {
    await deleteDoc(doc(db, 'users', myUid, 'friends', friendUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface RankedSettlementOutcome {
  entry: LeaderboardEntry;
  calculation: RankedMatchCalculation;
  alreadyClaimed: boolean;
}

/**
 * Atomically claims a finished online ranked match and updates /leaderboard/{uid}.
 * Firestore Security Rules validate room.isRanked, room.status, room.winner, scores,
 * one-time claim uniqueness, and the exact XP formula server-side.
 */
export async function settleRankedMatch(
  room: RoomState,
  slot: PlayerSlot,
  profile: PlayerProfileData
): Promise<RankedSettlementOutcome | null> {
  if (!db || !auth?.currentUser) return null;
  if (!room.isRanked || room.status !== 'finished' || !room.winner) return null;

  const uid = auth.currentUser.uid;
  const matchNumber = room.matchNumber || 1;
  const claimId = buildRankedClaimId(room.roomCode, matchNumber, uid);
  const claimRef = doc(db, 'rankedClaims', claimId);
  const lbRef = doc(db, 'leaderboard', uid);

  // Ensure leaderboard doc exists before batch update
  const currentEntry = await ensureLeaderboardEntry(profile);
  if (!currentEntry) return null;

  // Guard against duplicate settlement on reconnect/re-render
  const existingClaim = await getDoc(claimRef);
  if (existingClaim.exists()) {
    const claimData = existingClaim.data() as {
      won: boolean;
      knockouts: number;
      xpBefore: number;
    };
    const calculation = calculateRankedMatchXp(claimData.xpBefore, claimData.won, claimData.knockouts);
    return {
      entry: currentEntry,
      calculation,
      alreadyClaimed: true,
    };
  }

  const won = room.winner === slot;
  const knockouts = Math.max(0, Math.min(4, Math.floor(room.scores[slot] ?? 0)));
  const calculation = calculateRankedMatchXp(currentEntry.rankXp, won, knockouts);

  const nextEntry: LeaderboardEntry = {
    ...currentEntry,
    rankXp: calculation.after.xp,
    rankTier: calculation.after.tier.id,
    rankDivision: calculation.after.division,
    rankedWins: currentEntry.rankedWins + (won ? 1 : 0),
    rankedLosses: currentEntry.rankedLosses + (won ? 0 : 1),
    rankedKnockouts: currentEntry.rankedKnockouts + knockouts,
    lastClaimId: claimId,
  };

  const batch = writeBatch(db);
  batch.set(claimRef, {
    claimId,
    uid,
    roomCode: room.roomCode,
    matchNumber,
    slot,
    won,
    knockouts,
    xpBefore: calculation.before.xp,
    xpAfter: calculation.after.xp,
    createdAt: serverTimestamp(),
  });
  batch.update(lbRef, {
    rankXp: nextEntry.rankXp,
    rankTier: nextEntry.rankTier,
    rankDivision: nextEntry.rankDivision,
    rankedWins: nextEntry.rankedWins,
    rankedLosses: nextEntry.rankedLosses,
    rankedKnockouts: nextEntry.rankedKnockouts,
    lastClaimId: claimId,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      entry: nextEntry,
      calculation,
      alreadyClaimed: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `rankedClaims/${claimId}`);
  }
}

export interface MatchmakingStatusUpdate {
  elapsedSeconds: number;
  xpWindow: number | null;
  statusText: string;
}

export interface RankedMatchmakingHandle {
  cancel: () => Promise<void>;
}

/**
 * Real-time skill-based ranked matchmaking via Firestore /matchmakingQueue.
 * Prioritizes players within a tight XP range (±250 XP) and expands gradually if needed.
 */
export async function startRankedMatchmaking(options: {
  profile: PlayerProfileData;
  format: MatchFormat;
  onStatus: (update: MatchmakingStatusUpdate) => void;
  onMatched: (room: RoomState, slot: PlayerSlot) => void;
  onError: (message: string) => void;
}): Promise<RankedMatchmakingHandle> {
  const user = auth?.currentUser;
  if (!db || !user) {
    throw new Error('Sign in with Google before entering Ranked Matchmaking.');
  }

  const uid = user.uid;
  const entry = await ensureLeaderboardEntry(options.profile);
  const myRankXp = entry?.rankXp ?? 0;
  const myProgress = getRankProgress(myRankXp);
  const ticketRef = doc(db, 'matchmakingQueue', uid);

  let stopped = false;
  let matchingInFlight = false;
  let pendingMatchedRoomCode: string | null = null;
  let ticketUnsub: Unsubscribe | null = null;
  let searchInterval: number | null = null;
  let tickInterval: number | null = null;
  const startedAt = Date.now();

  const cleanupLocalTimers = () => {
    stopped = true;
    if (ticketUnsub) {
      ticketUnsub();
      ticketUnsub = null;
    }
    if (searchInterval !== null) {
      window.clearInterval(searchInterval);
      searchInterval = null;
    }
    if (tickInterval !== null) {
      window.clearInterval(tickInterval);
      tickInterval = null;
    }
  };

  const removeMyTicket = async () => {
    try {
      await deleteDoc(ticketRef);
    } catch {
      // ignore if already removed
    }
  };

  // Clear any leftover stale ticket before creating fresh ticket
  await removeMyTicket();

  const profileWithVerifiedRank: PlayerProfileData = {
    ...options.profile,
    uid,
    rankXp: myRankXp,
  };

  const joinMatchedRoom = async (roomCode: string) => {
    matchingInFlight = true;
    cleanupLocalTimers();
    try {
      const { room, slot } = await joinPrivateRoom(roomCode, profileWithVerifiedRank);
      await removeMyTicket();
      options.onMatched(room, slot);
    } catch (err) {
      await removeMyTicket();
      options.onError(
        err instanceof Error ? err.message : 'Failed to join matched ranked room.'
      );
    }
  };

  await setDoc(ticketRef, {
    uid,
    displayName: sanitizeDisplayName(options.profile.displayName),
    profileColor: sanitizeColor(options.profile.profileColor),
    penId: sanitizePenId(options.profile.selectedPenId),
    rankXp: myRankXp,
    rankTier: myProgress.tier.id,
    rankDivision: myProgress.division,
    format: options.format,
    status: 'searching',
    matchedRoomCode: '',
    matchedBy: '',
    heartbeatMs: Date.now(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Listen to our own ticket in case another player matches with us first
  ticketUnsub = onSnapshot(
    ticketRef,
    (snap) => {
      if (stopped || !snap.exists()) return;
      const ticket = snap.data() as MatchmakingTicket;
      if (ticket.status === 'matched' && ticket.matchedRoomCode) {
        pendingMatchedRoomCode = ticket.matchedRoomCode;
        if (!matchingInFlight) {
          void joinMatchedRoom(ticket.matchedRoomCode);
        }
      }
    },
    (err) => {
      if (!stopped) {
        cleanupLocalTimers();
        options.onError(err.message);
      }
    }
  );

  const attemptMatchScan = async () => {
    if (stopped || matchingInFlight || !db) return;
    if (pendingMatchedRoomCode) {
      await joinMatchedRoom(pendingMatchedRoomCode);
      return;
    }

    const elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
    const xpWindow = getMatchmakingXpWindow(elapsedSec);

    try {
      // Refresh our heartbeat so opponents know we are live
      await updateDoc(ticketRef, {
        heartbeatMs: Date.now(),
        updatedAt: serverTimestamp(),
      });

      const q = query(
        collection(db, 'matchmakingQueue'),
        where('status', '==', 'searching'),
        limit(30)
      );
      const snap = await getDocs(q);
      if (stopped || matchingInFlight) return;
      if (pendingMatchedRoomCode) {
        await joinMatchedRoom(pendingMatchedRoomCode);
        return;
      }

      const candidates: MatchmakingCandidate[] = snap.docs.map((d) => {
        const data = d.data() as MatchmakingTicket;
        return {
          uid: data.uid,
          displayName: data.displayName,
          rankXp: data.rankXp,
          format: data.format,
          heartbeatMs: data.heartbeatMs,
          status: data.status,
        };
      });

      const opponent = selectBestRankedOpponent(
        uid,
        myRankXp,
        options.format,
        candidates,
        elapsedSec,
        Date.now()
      );

      if (!opponent) return;

      matchingInFlight = true;
      // Create a fresh ranked room and atomically claim the opponent's searching ticket
      const createdRoom = await createPrivateRoom(profileWithVerifiedRank, options.format, true);
      const oppRef = doc(db, 'matchmakingQueue', opponent.uid);

      try {
        const outcome = await runTransaction(db, async (tx) => {
          const [mySnap, oppSnap] = await Promise.all([tx.get(ticketRef), tx.get(oppRef)]);
          if (mySnap.exists()) {
            const myData = mySnap.data() as MatchmakingTicket;
            if (myData.status === 'matched' && myData.matchedRoomCode) {
              return { claimed: false, matchedRoomCode: myData.matchedRoomCode };
            }
          }
          if (!oppSnap.exists()) return { claimed: false, matchedRoomCode: null };
          const oppData = oppSnap.data() as MatchmakingTicket;
          if (oppData.status !== 'searching') return { claimed: false, matchedRoomCode: null };

          tx.update(oppRef, {
            status: 'matched',
            matchedRoomCode: createdRoom.roomCode,
            matchedBy: uid,
            updatedAt: serverTimestamp(),
          });
          if (mySnap.exists()) {
            tx.delete(ticketRef);
          }
          return { claimed: true, matchedRoomCode: null };
        });

        if (outcome.claimed) {
          cleanupLocalTimers();
          options.onMatched(createdRoom, 'p1');
        } else {
          await leaveOnlineRoom(createdRoom, 'p1').catch(() => {});
          const fallbackRoom = outcome.matchedRoomCode || pendingMatchedRoomCode;
          if (fallbackRoom) {
            await joinMatchedRoom(fallbackRoom);
            return;
          }
          matchingInFlight = false;
        }
      } catch {
        await leaveOnlineRoom(createdRoom, 'p1').catch(() => {});
        if (pendingMatchedRoomCode) {
          await joinMatchedRoom(pendingMatchedRoomCode);
          return;
        }
        matchingInFlight = false;
      }
    } catch {
      // Non-fatal transient scan error — retry on next cycle
      matchingInFlight = false;
    }

    if (!stopped) {
      options.onStatus({
        elapsedSeconds: elapsedSec,
        xpWindow,
        statusText:
          xpWindow !== null
            ? `Searching ${myProgress.fullLabel} (±${xpWindow} XP)…`
            : 'Expanding search to all ranks…',
      });
    }
  };

  // Live 1-second UI ticker
  tickInterval = window.setInterval(() => {
    if (stopped) return;
    const elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
    const xpWindow = getMatchmakingXpWindow(elapsedSec);
    options.onStatus({
      elapsedSeconds: elapsedSec,
      xpWindow,
      statusText:
        xpWindow !== null
          ? `Searching near ${myProgress.fullLabel} (±${xpWindow} XP)…`
          : 'Expanding search to all competitive ranks…',
    });
  }, 1000);

  // Initial status & scan immediately, then every 3.5s
  options.onStatus({
    elapsedSeconds: 0,
    xpWindow: 250,
    statusText: `Searching near ${myProgress.fullLabel} (±250 XP)…`,
  });
  void attemptMatchScan();
  searchInterval = window.setInterval(() => {
    void attemptMatchScan();
  }, 3500);

  return {
    cancel: async () => {
      cleanupLocalTimers();
      await removeMyTicket();
    },
  };
}
