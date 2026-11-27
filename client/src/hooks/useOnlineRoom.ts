import { useCallback, useEffect, useRef, useState } from 'react';
import { realtimeClient } from '../api/realtime.js';
import { getServerNowMs, roomsApi, type CreateRoomOptions } from '../api/rooms.js';
import type {
  IUser,
  PlayerColor,
  RealtimeConnectionStatus,
  RoomDocument,
} from '../types.js';
import { soundFx } from '../utils/sound.js';

const ACTIVE_ROOM_STORAGE_KEY = 'dicey:active-room-id';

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
  setLastDiceByColor: React.Dispatch<React.SetStateAction<Partial<Record<PlayerColor, number>>>>;
  flashBanner: (msg: string) => void;
}

export function useOnlineRoom({
  screen,
  setScreen,
  user,
  setLastDiceByColor,
  flashBanner,
}: UseOnlineRoomOptions) {
  const [room, setRoom] = useState<RoomDocument | null>(null);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState('');
  const [isOnlineRolling, setIsOnlineRolling] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [connectionStatus, setConnectionStatus] =
    useState<RealtimeConnectionStatus>('disconnected');
  const [opponentRollingColor, setOpponentRollingColor] = useState<PlayerColor | null>(null);

  const opponentRollTimerRef = useRef<number | null>(null);
  const lastSeenRollIdRef = useRef<number>(0);
  const activeRoomIdRef = useRef<string | null>(null);
  const roomRef = useRef<RoomDocument | null>(null);
  const isRollingRef = useRef<boolean>(false);
  const pendingWsRoomRef = useRef<RoomDocument | null>(null);
  const onlineSessionGenRef = useRef<number>(0);
  const wasReconnectingRef = useRef<boolean>(false);

  roomRef.current = room;

  useEffect(() => {
    return () => {
      if (opponentRollTimerRef.current !== null) {
        window.clearTimeout(opponentRollTimerRef.current);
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
      if (prev?.game?.phase !== 'finished' && updated.game?.phase === 'finished') {
        window.setTimeout(() => soundFx.win(), 350);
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
          // Recover any missed state after a transient disconnect
          void roomsApi
            .getRoom(subscribedRoomId)
            .then((fresh) => {
              applyRoomUpdate(fresh, subscribedRoomId);
              if (
                activeRoomIdRef.current === subscribedRoomId &&
                fresh.status === 'playing' &&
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
        // Don't spoil/interrupt our own 600ms dice tumble with an early WS broadcast
        if (isRollingRef.current) {
          const buffered = pendingWsRoomRef.current;
          if (!buffered || event.room.revision >= buffered.revision) {
            pendingWsRoomRef.current = event.room;
          }
          return;
        }
        applyRoomUpdate(event.room, subscribedRoomId);
        if (
          activeRoomIdRef.current === subscribedRoomId &&
          event.room.status === 'playing' &&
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
    };
  }, [room?.id, user?.id, isOnlineScreen, applyRoomUpdate, setScreen]);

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
    // Set target face immediately so opponent's 3D cube spins directly onto their rolled value
    setLastDiceByColor((prev) => ({ ...prev, [roll.color]: roll.value }));
    setOpponentRollingColor(roll.color);
    soundFx.diceRoll();
    opponentRollTimerRef.current = window.setTimeout(() => {
      opponentRollTimerRef.current = null;
      setOpponentRollingColor(null);
      if (roll.value === 6) soundFx.six();
    }, 640);
  }, [screen, room?.game?.lastRoll, user, setLastDiceByColor]);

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
      const created = await roomsApi.createRoom({ ...options, isPrivate: true });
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
    setOpponentRollingColor(null);
    setLastDiceByColor({});
    realtimeClient.disconnect();
    setRoom(null);
    setIsOnlineRolling(false);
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
    onlineSessionGenRef.current += 1;
    setScreen('home');
  }, [setScreen]);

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
    isRollingRef.current = true;
    pendingWsRoomRef.current = null;
    setIsOnlineRolling(true);
    setOnlineBusy(true);
    soundFx.diceRoll();
    try {
      // Feed the rolled value to the 3D die as soon as the server responds,
      // while letting the roll deceleration finish cleanly (~640ms total)
      const minRollDelay = new Promise<void>((resolve) => window.setTimeout(resolve, 640));
      const updated = await roomsApi.rollDice(targetRoomId, currentRoom.revision);
      if (activeRoomIdRef.current !== targetRoomId) return;
      const rolled = updated.game?.lastRoll?.value ?? updated.game?.diceValue ?? null;
      if (rolled && active) {
        setLastDiceByColor((prev) => ({ ...prev, [active.color]: rolled }));
      }
      await minRollDelay;
      if (activeRoomIdRef.current !== targetRoomId) return;
      if (updated.game?.lastRoll?.rollId) {
        lastSeenRollIdRef.current = Math.max(
          lastSeenRollIdRef.current,
          updated.game.lastRoll.rollId,
        );
      }
      if (rolled && active) {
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
      const buffered = takeBufferedWsRoom();
      const latest =
        buffered && buffered.id === updated.id && buffered.revision > updated.revision
          ? buffered
          : updated;
      applyRoomUpdate(latest, targetRoomId);
    } catch (err) {
      if (activeRoomIdRef.current !== targetRoomId) return;
      const msg = err instanceof Error ? err.message : 'Roll failed';
      if (!msg.toLowerCase().includes('stale')) {
        flashBanner(msg);
      }
      void roomsApi
        .getRoom(targetRoomId)
        .then((fresh) => applyRoomUpdate(fresh, targetRoomId))
        .catch(() => {});
    } finally {
      isRollingRef.current = false;
      const leftover = takeBufferedWsRoom();
      if (leftover) applyRoomUpdate(leftover, targetRoomId);
      setIsOnlineRolling(false);
      setOnlineBusy(false);
    }
  }, [onlineBusy, setLastDiceByColor, flashBanner, applyRoomUpdate]);

  const handleOnlineMove = useCallback(
    async (tokenId: string) => {
      const currentRoom = roomRef.current;
      if (!currentRoom?.game || onlineBusy) return;
      const targetRoomId = currentRoom.id;
      const activeBefore = currentRoom.game.players[currentRoom.game.currentPlayerIndex];
      const rolledBefore = currentRoom.game.diceValue;
      setOnlineBusy(true);
      try {
        const updated = await roomsApi.moveToken(targetRoomId, tokenId, currentRoom.revision);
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
        const msg = err instanceof Error ? err.message : 'Move failed';
        if (!msg.toLowerCase().includes('stale')) {
          flashBanner(msg);
        }
        void roomsApi
          .getRoom(targetRoomId)
          .then((fresh) => applyRoomUpdate(fresh, targetRoomId))
          .catch(() => {});
      } finally {
        setOnlineBusy(false);
      }
    },
    [onlineBusy, flashBanner, applyRoomUpdate],
  );

  return {
    room,
    onlineBusy,
    onlineError,
    setOnlineError,
    isOnlineRolling,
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
  };
}
