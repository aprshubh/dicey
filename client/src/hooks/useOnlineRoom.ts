import { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { DICE_SETTLE_MS, diceLandingMs } from '../animations/index.js';
import { realtimeClient } from '../api/realtime.js';
import { getServerNowMs, roomsApi, type CreateRoomOptions } from '../api/rooms.js';
import {
  getControllablePlayer,
  getLegalTokenIdsForGame,
  moveOfflineToken,
} from '../engine/offlineLudo.js';
import type {
  IUser,
  PlayerColor,
  RealtimeConnectionStatus,
  RoomDocument,
} from '../types.js';
import { soundFx } from '../audio/index.js';

const ACTIVE_ROOM_STORAGE_KEY = 'dicey:active-room-id';

export type OnlineDiceRoll = { color: PlayerColor; landingMs: number | null };

export const saveActiveRoomId = (roomId: string | null) => {
  try {
    if (roomId) sessionStorage.setItem(ACTIVE_ROOM_STORAGE_KEY, roomId);
    else sessionStorage.removeItem(ACTIVE_ROOM_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
};

export const loadActiveRoomId = (): string | null => {
  try {
    return sessionStorage.getItem(ACTIVE_ROOM_STORAGE_KEY);
  } catch {
    return null;
  }
};

type Screen = 'home' | 'offline-game' | 'online-lobby' | 'online-game';

interface UseOnlineRoomOptions {
  screen: Screen;
  setScreen: (screen: Screen) => void;
  user: IUser | null;
  isAnimatingMove: boolean;
  setLastDiceByColor: React.Dispatch<React.SetStateAction<Partial<Record<PlayerColor, number>>>>;
  flashBanner: (msg: string) => void;
}

export function useOnlineRoom({
  screen,
  setScreen,
  user,
  isAnimatingMove,
  setLastDiceByColor,
  flashBanner,
}: UseOnlineRoomOptions) {
  const [room, setRoom] = useState<RoomDocument | null>(null);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState('');
  const [onlineRoll, setOnlineRoll] = useState<OnlineDiceRoll | null>(null);
  const isOnlineRolling = onlineRoll !== null;
  const reduced = useReducedMotion();
  const diceSettleMs = reduced ? 0 : DICE_SETTLE_MS;
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [connectionStatus, setConnectionStatus] =
    useState<RealtimeConnectionStatus>('disconnected');
  const [opponentRollingColor, setOpponentRollingColor] = useState<PlayerColor | null>(null);

  const opponentRollTimerRef = useRef<number | null>(null);
  const safeSoundTimerRef = useRef<number | null>(null);
  const lastSeenRollIdRef = useRef<number>(0);
  const activeRoomIdRef = useRef<string | null>(null);
  const roomRef = useRef<RoomDocument | null>(null);
  const isRollingRef = useRef<boolean>(false);
  const pendingWsRoomRef = useRef<RoomDocument | null>(null);
  const isOpponentSnlRollingRef = useRef<boolean>(false);
  const pendingOpponentRoomRef = useRef<RoomDocument | null>(null);
  const onlineSessionGenRef = useRef<number>(0);
  const wasReconnectingRef = useRef<boolean>(false);
  const autoMovedRevisionRef = useRef<number | null>(null);

  roomRef.current = room;

  useEffect(() => {
    return () => {
      if (opponentRollTimerRef.current !== null) {
        window.clearTimeout(opponentRollTimerRef.current);
        opponentRollTimerRef.current = null;
      }
      if (safeSoundTimerRef.current !== null) {
        window.clearTimeout(safeSoundTimerRef.current);
        safeSoundTimerRef.current = null;
      }
    };
  }, []);

  // Centralized revision-safe & room-guarded state updater (BUG-03 & BUG-09)
  const applyRoomUpdate = useCallback((updated: RoomDocument, expectedRoomId?: string) => {
    if (activeRoomIdRef.current !== updated.id) return;
    if (expectedRoomId && expectedRoomId !== updated.id) return;
    if (updated.status === 'finished' || updated.game?.phase === 'finished') {
      saveActiveRoomId(null);
    }
    setRoom((prev) => {
      if (prev && prev.id === updated.id && updated.revision < prev.revision) {
        return prev;
      }
      if (prev?.status === 'finished' && updated.status === 'playing') {
        lastSeenRollIdRef.current = 0;
        autoMovedRevisionRef.current = null;
      }
      return updated;
    });
  }, []);

  const restoreSavedRoom = useCallback(async (): Promise<RoomDocument | null> => {
    const savedRoomId = loadActiveRoomId();
    if (!savedRoomId) return null;
    try {
      const restored = await roomsApi.getRoom(savedRoomId);
      if (restored.status === 'finished') {
        saveActiveRoomId(null);
        return null;
      }
      activeRoomIdRef.current = restored.id;
      lastSeenRollIdRef.current = restored.game?.lastRoll?.rollId ?? 0;
      setRoom(restored);
      setScreen(restored.status === 'playing' && restored.game ? 'online-game' : 'online-lobby');
      return restored;
    } catch {
      saveActiveRoomId(null);
      return null;
    }
  }, [setScreen]);

  // Online WebSocket sync — depend on isOnlineScreen so lobby -> game does NOT reconnect (M6)
  const isOnlineScreen = screen === 'online-lobby' || screen === 'online-game';
  useEffect(() => {
    if (!room || !user || !isOnlineScreen) {
      realtimeClient.disconnect();
      setConnectionStatus('disconnected');
      wasReconnectingRef.current = false;
      return;
    }

    const subscribedRoomId = room.id;
    wasReconnectingRef.current = false;

    const unsub = realtimeClient.addListener((event) => {
      if (event.type === 'connection:status' && event.connectionStatus) {
        setConnectionStatus(event.connectionStatus);
        if (event.connectionStatus === 'reconnecting') {
          wasReconnectingRef.current = true;
        } else if (event.connectionStatus === 'connected' && wasReconnectingRef.current) {
          wasReconnectingRef.current = false;
          void roomsApi
            .getRoom(subscribedRoomId)
            .then((fresh) => {
              applyRoomUpdate(fresh, subscribedRoomId);
              if (
                activeRoomIdRef.current === subscribedRoomId &&
                (fresh.status === 'playing' || fresh.status === 'finished') &&
                fresh.game
              ) {
                setScreen('online-game');
              }
            })
            .catch(() => {});
        }
        return;
      }

      if (event.room?.id === subscribedRoomId) {
        // Don't spoil/interrupt our own dice tumble with an early WS broadcast
        if (isRollingRef.current) {
          const buffered = pendingWsRoomRef.current;
          if (!buffered || event.room.revision >= buffered.revision) {
            pendingWsRoomRef.current = event.room;
          }
          return;
        }
        // If an opponent's S&L dice roll is currently tumbling, buffer newer WS updates until it settles
        if (isOpponentSnlRollingRef.current) {
          const buffered = pendingOpponentRoomRef.current;
          if (!buffered || event.room.revision >= buffered.revision) {
            pendingOpponentRoomRef.current = event.room;
          }
          return;
        }
        // For opponent S&L rolls, animate the dice tumble first and apply the piece move only after dice settles
        const incomingRoll = event.room.game?.lastRoll;
        if (
          event.room.game?.gameType === 'snakes_and_ladders' &&
          incomingRoll &&
          incomingRoll.rollId > lastSeenRollIdRef.current &&
          (!user || incomingRoll.playerId !== user.id)
        ) {
          lastSeenRollIdRef.current = incomingRoll.rollId;
          isOpponentSnlRollingRef.current = true;
          pendingOpponentRoomRef.current = event.room;
          if (opponentRollTimerRef.current !== null) {
            window.clearTimeout(opponentRollTimerRef.current);
          }
          setLastDiceByColor((prev) => ({ ...prev, [incomingRoll.color]: incomingRoll.value }));
          setOpponentRollingColor(incomingRoll.color);
          soundFx.diceRoll();
          opponentRollTimerRef.current = window.setTimeout(() => {
            opponentRollTimerRef.current = null;
            isOpponentSnlRollingRef.current = false;
            setOpponentRollingColor(null);
            if (incomingRoll.value === 6) soundFx.six();
            const delayed = pendingOpponentRoomRef.current;
            pendingOpponentRoomRef.current = null;
            if (delayed && activeRoomIdRef.current === subscribedRoomId) {
              applyRoomUpdate(delayed, subscribedRoomId);
              if ((delayed.status === 'playing' || delayed.status === 'finished') && delayed.game) {
                setScreen('online-game');
              }
            }
          }, diceSettleMs);
          return;
        }
        applyRoomUpdate(event.room, subscribedRoomId);
        if (
          activeRoomIdRef.current === subscribedRoomId &&
          (event.room.status === 'playing' || event.room.status === 'finished') &&
          event.room.game
        ) {
          setScreen('online-game');
        }
      }
    });

    void realtimeClient.connect(subscribedRoomId);

    return () => {
      unsub();
      realtimeClient.disconnect();
      if (opponentRollTimerRef.current !== null) {
        window.clearTimeout(opponentRollTimerRef.current);
        opponentRollTimerRef.current = null;
      }
      isOpponentSnlRollingRef.current = false;
      pendingOpponentRoomRef.current = null;
      pendingWsRoomRef.current = null;
    };
  }, [room?.id, user?.id, isOnlineScreen, applyRoomUpdate, setScreen, setLastDiceByColor, diceSettleMs]);

  // Sync opponents' dice rolls online so everyone sees the die tumble and land on their rolled number
  useEffect(() => {
    if (screen !== 'online-game' || !room?.game?.lastRoll) return;
    const roll = room.game.lastRoll;
    if (roll.rollId <= lastSeenRollIdRef.current) return;
    lastSeenRollIdRef.current = roll.rollId;

    // Own roll is already animated by handleOnlineRoll
    if (user && roll.playerId === user.id) {
      setLastDiceByColor((prev) => ({ ...prev, [roll.color]: roll.value }));
      return;
    }

    if (opponentRollTimerRef.current !== null) {
      window.clearTimeout(opponentRollTimerRef.current);
    }
    setLastDiceByColor((prev) => ({ ...prev, [roll.color]: roll.value }));
    setOpponentRollingColor(roll.color);
    soundFx.diceRoll();
    opponentRollTimerRef.current = window.setTimeout(() => {
      opponentRollTimerRef.current = null;
      setOpponentRollingColor(null);
      if (roll.value === 6) soundFx.six();
    }, diceSettleMs);
  }, [screen, room?.game?.lastRoll, user, setLastDiceByColor, diceSettleMs]);

  // Online turn countdown (clock-skew-corrected via serverTime — M8)
  useEffect(() => {
    if (screen !== 'online-game' || !room?.game?.turnExpiresAt) {
      setSecondsLeft(null);
      return;
    }
    const tick = () => {
      const exp = room.game?.turnExpiresAt;
      setSecondsLeft(exp ? Math.max(0, Math.ceil((Date.parse(exp) - getServerNowMs()) / 1000)) : null);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [screen, room?.game?.turnExpiresAt]);

  const handleOnlineCreate = useCallback(async (options: CreateRoomOptions) => {
    const gen = onlineSessionGenRef.current;
    setOnlineBusy(true);
    setOnlineError('');
    try {
      const created = await roomsApi.createRoom({ isPrivate: true, ...options });
      if (onlineSessionGenRef.current !== gen) return;
      activeRoomIdRef.current = created.id;
      saveActiveRoomId(created.id);
      setRoom(created);
    } catch (err) {
      if (onlineSessionGenRef.current === gen) {
        setOnlineError(err instanceof Error ? err.message : 'Could not create room.');
      }
    } finally {
      setOnlineBusy(false);
    }
  }, []);

  const handleOnlineJoin = useCallback(
    async (code: string) => {
      const gen = onlineSessionGenRef.current;
      setOnlineBusy(true);
      setOnlineError('');
      try {
        const joined = await roomsApi.joinRoom(code);
        if (onlineSessionGenRef.current !== gen) return;
        activeRoomIdRef.current = joined.id;
        saveActiveRoomId(joined.id);
        setRoom(joined);
        if (joined.status === 'playing' && joined.game) {
          setScreen('online-game');
        }
      } catch (err) {
        if (onlineSessionGenRef.current === gen) {
          setOnlineError(err instanceof Error ? err.message : 'Could not join room.');
        }
      } finally {
        setOnlineBusy(false);
      }
    },
    [setScreen],
  );

  const handleOnlineStart = useCallback(async () => {
    if (!room) return;
    const targetRoomId = room.id;
    setOnlineBusy(true);
    setOnlineError('');
    try {
      const started = await roomsApi.startRoom(targetRoomId);
      if (activeRoomIdRef.current !== targetRoomId) return;
      applyRoomUpdate(started, targetRoomId);
      if (started.game) setScreen('online-game');
    } catch (err) {
      if (activeRoomIdRef.current === targetRoomId) {
        setOnlineError(err instanceof Error ? err.message : 'Could not start match.');
      }
    } finally {
      setOnlineBusy(false);
    }
  }, [room, applyRoomUpdate, setScreen]);

  const teardownOnlineSession = useCallback(async () => {
    const leavingRoomId = activeRoomIdRef.current ?? roomRef.current?.id ?? null;
    activeRoomIdRef.current = null;
    saveActiveRoomId(null);
    onlineSessionGenRef.current += 1;
    lastSeenRollIdRef.current = 0;
    autoMovedRevisionRef.current = null;
    isOpponentSnlRollingRef.current = false;
    pendingOpponentRoomRef.current = null;
    if (opponentRollTimerRef.current !== null) {
      window.clearTimeout(opponentRollTimerRef.current);
      opponentRollTimerRef.current = null;
    }
    if (safeSoundTimerRef.current !== null) {
      window.clearTimeout(safeSoundTimerRef.current);
      safeSoundTimerRef.current = null;
    }
    setOpponentRollingColor(null);
    setLastDiceByColor({});
    realtimeClient.disconnect();
    setRoom(null);
    setOnlineRoll(null);
    setOnlineBusy(false);

    if (leavingRoomId) {
      try {
        await roomsApi.leaveRoom(leavingRoomId);
      } catch {
        // ignore leave errors if room already expired/dissolved
      }
    }
  }, [setLastDiceByColor]);

  const handleOnlineLeave = useCallback(async () => {
    setScreen('home');
    await teardownOnlineSession();
  }, [setScreen, teardownOnlineSession]);

  const handleBackHomeFromLobby = useCallback(() => {
    setScreen('home');
    void teardownOnlineSession();
  }, [setScreen, teardownOnlineSession]);

  const takeBufferedWsRoom = (): RoomDocument | null => {
    const r = pendingWsRoomRef.current;
    pendingWsRoomRef.current = null;
    return r;
  };

  const handleOnlineRoll = useCallback(async () => {
    const currentRoom = roomRef.current;
    if (!currentRoom?.game || isRollingRef.current || onlineBusy) return;
    const targetRoomId = currentRoom.id;
    const prevConsecutiveSixes = currentRoom.game.consecutiveSixes;
    const active = currentRoom.game.players[currentRoom.game.currentPlayerIndex];
    if (!active) return;
    const startedAt = performance.now();
    const session = onlineSessionGenRef.current;
    isRollingRef.current = true;
    pendingWsRoomRef.current = null;
    setOnlineRoll({ color: active.color, landingMs: null });
    setOnlineBusy(true);
    soundFx.diceRoll();
    try {
      const updated = await roomsApi.rollDice(targetRoomId, currentRoom.revision);
      if (activeRoomIdRef.current !== targetRoomId || onlineSessionGenRef.current !== session) return;
      const rolled = updated.game?.lastRoll?.value ?? updated.game?.diceValue ?? null;
      if (rolled) {
        const landingMs = reduced ? 0 : diceLandingMs(performance.now() - startedAt);
        setLastDiceByColor((prev) => ({ ...prev, [active.color]: rolled }));
        setOnlineRoll({ color: active.color, landingMs });
        if (landingMs) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, landingMs));
        }
      }
      if (activeRoomIdRef.current !== targetRoomId || onlineSessionGenRef.current !== session) return;
      if (updated.game?.lastRoll?.rollId) {
        lastSeenRollIdRef.current = Math.max(
          lastSeenRollIdRef.current,
          updated.game.lastRoll.rollId,
        );
      }
      if (rolled && active) {
        if (updated.game?.gameType === 'snakes_and_ladders') {
          const snlMove = updated.game.lastSnlMove;
          if (snlMove?.trigger === 'forfeit') {
            soundFx.forfeit();
            flashBanner('THREE 6s — TURN LOST');
          } else if (snlMove?.trigger === 'ladder') {
            if (rolled === 6) soundFx.six();
            flashBanner(`LADDER! ${snlMove.steppedTo} → ${snlMove.finalTo}`);
          } else if (snlMove?.trigger === 'snake') {
            if (rolled === 6) soundFx.six();
            flashBanner(`SNAKE BITE! ${snlMove.steppedTo} → ${snlMove.finalTo}`);
          } else if (snlMove?.trigger === 'overshoot') {
            flashBanner(`NEED EXACT ${100 - snlMove.from} TO WIN`);
          } else if (snlMove?.trigger === 'locked') {
            flashBanner('NEED 1 OR 6 TO ENTER');
          } else if (rolled === 6 && updated.game.phase !== 'finished') {
            soundFx.six();
            flashBanner('ROLLED 6! BONUS ROLL');
          }
        } else {
          const threeSixes =
            rolled === 6 &&
            prevConsecutiveSixes >= 2 &&
            updated.game?.phase === 'awaiting_roll' &&
            updated.game.players[updated.game.currentPlayerIndex]?.id !== active.id;
          if (threeSixes) {
            soundFx.forfeit();
            flashBanner('THREE 6s — TURN LOST');
          } else if (updated.game?.phase === 'awaiting_roll') {
            const keptTurn =
              updated.game.players[updated.game.currentPlayerIndex]?.id === active.id;
            if (rolled === 6 && keptTurn) {
              soundFx.six();
              flashBanner('NO MOVES — ROLL AGAIN');
            } else {
              soundFx.noMoves();
              flashBanner('NO MOVES');
            }
          } else if (rolled === 6) {
            soundFx.six();
          }
        }
      }
      const buffered = takeBufferedWsRoom();
      const latest =
        buffered && buffered.id === updated.id && buffered.revision > updated.revision
          ? buffered
          : updated;
      applyRoomUpdate(latest, targetRoomId);
    } catch (err) {
      if (activeRoomIdRef.current !== targetRoomId || onlineSessionGenRef.current !== session) return;
      const msg = err instanceof Error ? err.message : 'Roll failed';
      if (!msg.toLowerCase().includes('stale')) {
        flashBanner(msg);
      }
      void roomsApi
        .getRoom(targetRoomId)
        .then((fresh) => applyRoomUpdate(fresh, targetRoomId))
        .catch(() => {});
    } finally {
      if (onlineSessionGenRef.current === session) {
        isRollingRef.current = false;
        const leftover = takeBufferedWsRoom();
        if (leftover) applyRoomUpdate(leftover, targetRoomId);
        setOnlineRoll(null);
        setOnlineBusy(false);
      }
    }
  }, [onlineBusy, setLastDiceByColor, flashBanner, applyRoomUpdate, reduced]);

  const handleOnlineMove = useCallback(
    async (tokenId: string) => {
      const currentRoom = roomRef.current;
      if (!currentRoom?.game || onlineBusy) return;
      const targetRoomId = currentRoom.id;
      const baseRevision = currentRoom.revision;
      const previousRoom = currentRoom;
      const activeBefore = currentRoom.game.players[currentRoom.game.currentPlayerIndex];
      const rolledBefore = currentRoom.game.diceValue;
      setOnlineBusy(true);

      // Optimistic 0ms token glide so online taps respond instantly without waiting on HTTP RTT
      if (currentRoom.game.gameType !== 'snakes_and_ladders') {
        const prevToken = currentRoom.game.players
          .flatMap((p) => p.tokens)
          .find((t) => t.id === tokenId);
        const stepCount = prevToken ? (prevToken.progress < 0 ? 1 : rolledBefore ?? 1) : 1;
        const moveDurationMs = stepCount === 1 ? 260 : stepCount * 212;
        const optimistic = moveOfflineToken(currentRoom.game, tokenId);
        if (optimistic.state !== currentRoom.game) {
          if (optimistic.landedSafe && !optimistic.winner) {
            if (safeSoundTimerRef.current !== null) {
              window.clearTimeout(safeSoundTimerRef.current);
            }
            safeSoundTimerRef.current = window.setTimeout(() => {
              safeSoundTimerRef.current = null;
              soundFx.safe();
            }, Math.max(180, moveDurationMs - 30));
          }
          setRoom((prev) => {
            if (!prev || prev.id !== targetRoomId || prev.revision !== baseRevision) return prev;
            return {
              ...prev,
              game: {
                ...optimistic.state,
                revision: prev.game?.revision ?? baseRevision,
                turnExpiresAt: prev.game?.turnExpiresAt ?? null,
                lastRoll: prev.game?.lastRoll,
              },
            };
          });
        }
      }

      try {
        const updated = await roomsApi.moveToken(targetRoomId, tokenId, baseRevision);
        if (activeRoomIdRef.current !== targetRoomId) return;
        if (updated.game && activeBefore && updated.game.phase !== 'finished') {
          const activeAfter = updated.game.players[updated.game.currentPlayerIndex];
          if (activeAfter?.id === activeBefore.id) {
            if (rolledBefore === 6) {
              flashBanner('ROLLED 6! BONUS ROLL');
            } else {
              flashBanner('BONUS ROLL!');
            }
          }
        }
        applyRoomUpdate(updated, targetRoomId);
      } catch (err) {
        if (activeRoomIdRef.current !== targetRoomId) return;
        if (safeSoundTimerRef.current !== null) {
          window.clearTimeout(safeSoundTimerRef.current);
          safeSoundTimerRef.current = null;
        }
        const msg = err instanceof Error ? err.message : 'Move failed';
        if (!msg.toLowerCase().includes('stale')) {
          flashBanner(msg);
        }
        void roomsApi
          .getRoom(targetRoomId)
          .then((fresh) => applyRoomUpdate(fresh, targetRoomId))
          .catch(() => {
            if (activeRoomIdRef.current !== targetRoomId) return;
            setRoom((prev) =>
              prev && prev.id === targetRoomId && prev.revision === baseRevision
                ? previousRoom
                : prev,
            );
          });
      } finally {
        setOnlineBusy(false);
      }
    },
    [onlineBusy, flashBanner, applyRoomUpdate],
  );

  // Auto-move online when the local player has only 1 legal move (or all legal tokens are in the yard on a 6)
  useEffect(() => {
    if (screen !== 'online-game' || !room?.game || !user) return;
    if (isOnlineRolling || onlineBusy || isAnimatingMove || opponentRollingColor !== null) return;

    const game = room.game;
    if (game.phase !== 'awaiting_move' || game.diceValue === null || game.winnerId !== null) return;

    const current = game.players[game.currentPlayerIndex];
    if (!current || current.id !== user.id) return;

    if (autoMovedRevisionRef.current === room.revision) return;

    const legalIds = getLegalTokenIdsForGame(game, user.id, game.diceValue);
    if (legalIds.length === 0) return;

    const controllable = getControllablePlayer(game, current);
    const legalTokens = (controllable?.tokens ?? []).filter((t) => legalIds.includes(t.id));
    const allInYard = legalTokens.length > 0 && legalTokens.every((t) => t.progress === -1);

    if (legalIds.length === 1 || allInYard) {
      const targetTokenId = legalIds[0];
      const targetRevision = room.revision;
      const tid = window.setTimeout(() => {
        autoMovedRevisionRef.current = targetRevision;
        void handleOnlineMove(targetTokenId);
      }, 280);
      return () => window.clearTimeout(tid);
    }
  }, [
    screen,
    room,
    user,
    isOnlineRolling,
    onlineBusy,
    isAnimatingMove,
    opponentRollingColor,
    handleOnlineMove,
  ]);

  const handleOnlineRematch = useCallback(async () => {
    const currentRoom = roomRef.current;
    if (!currentRoom || onlineBusy) return;
    soundFx.click();
    setOnlineBusy(true);
    setOnlineError('');
    try {
      const updated = await roomsApi.requestRematch(currentRoom.id);
      if (updated.status === 'playing') {
        lastSeenRollIdRef.current = 0;
        autoMovedRevisionRef.current = null;
        setLastDiceByColor({});
      }
      applyRoomUpdate(updated, currentRoom.id);
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Could not request rematch');
    } finally {
      setOnlineBusy(false);
    }
  }, [onlineBusy, applyRoomUpdate, setLastDiceByColor]);

  return {
    room,
    onlineBusy,
    onlineError,
    setOnlineError,
    isOnlineRolling,
    onlineRoll,
    secondsLeft,
    connectionStatus,
    opponentRollingColor,
    restoreSavedRoom,
    teardownOnlineSession,
    handleOnlineCreate,
    handleOnlineJoin,
    handleOnlineStart,
    handleOnlineLeave,
    handleBackHomeFromLobby,
    handleOnlineRoll,
    handleOnlineMove,
    handleOnlineRematch,
  };
}
