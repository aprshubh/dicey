import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { authApi } from './api/auth.js';
import { ApiError } from './api/client.js';
import { realtimeClient } from './api/realtime.js';
import { getServerNowMs, roomsApi } from './api/rooms.js';
import { AuthModal } from './components/AuthModal.js';
import { Dice3D } from './components/Dice3D.js';
import { BOARD_PERSPECTIVE, COLOR_PALETTE, LudoBoard, legalMovesForOnline } from './components/LudoBoard.js';
import { OnlineLobby } from './components/OnlineLobby.js';
import { ProfileModal } from './components/ProfileModal.js';
import {
  OFFLINE_FINISH_PROGRESS,
  OFFLINE_TRACK_LENGTH,
  chooseBotMove,
  createOfflineGame,
  getOfflineLegalTokenIds,
  moveOfflineToken,
  rollOfflineDice,
  type OfflineSetupConfig,
} from './engine/offlineLudo.js';
import type {
  GamePlayer,
  GameState,
  IUser,
  OfflineMode,
  PlayerColor,
  RealtimeConnectionStatus,
  RoomDocument,
} from './types.js';
import { isSoundEnabled, setSoundEnabled, soundFx } from './utils/sound.js';

type Screen = 'home' | 'offline-game' | 'online-lobby' | 'online-game';
export type AuthInitStatus = 'initializing' | 'authenticated' | 'unauthenticated' | 'failed';

const COLORS: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];
const ACTIVE_ROOM_STORAGE_KEY = 'dicey:active-room-id';

const saveActiveRoomId = (roomId: string | null) => {
  try {
    if (roomId) sessionStorage.setItem(ACTIVE_ROOM_STORAGE_KEY, roomId);
    else sessionStorage.removeItem(ACTIVE_ROOM_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
};

const loadActiveRoomId = (): string | null => {
  try {
    return sessionStorage.getItem(ACTIVE_ROOM_STORAGE_KEY);
  } catch {
    return null;
  }
};

function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [soundOn, setSoundOn] = useState<boolean>(isSoundEnabled());

  // Auth & profile state
  const [user, setUser] = useState<IUser | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthInitStatus>('initializing');
  const [authOpen, setAuthOpen] = useState(false);
  const [authRedirectToOnline, setAuthRedirectToOnline] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'verify' | 'reset'>('login');
  const [authInitialToken, setAuthInitialToken] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);

  // Offline setup dialog
  const setupDialogRef = useRef<HTMLDialogElement | null>(null);
  const [setupMode, setSetupMode] = useState<OfflineMode>('vs-computer');
  const [setupCount, setSetupCount] = useState<2 | 3 | 4>(2);
  const [setupColor, setSetupColor] = useState<PlayerColor>('red');
  const [setupNames, setSetupNames] = useState<string[]>(['Player 1', 'Player 2', 'Player 3', 'Player 4']);
  const [lastOfflineConfig, setLastOfflineConfig] = useState<OfflineSetupConfig | null>(null);

  // Offline game state
  const [offlineGame, setOfflineGame] = useState<GameState | null>(null);
  const [isRolling, setIsRolling] = useState(false);
  const [isAnimatingMove, setIsAnimatingMove] = useState(false);
  const [lastDiceByColor, setLastDiceByColor] = useState<Partial<Record<PlayerColor, number>>>({});
  const [bannerText, setBannerText] = useState<string | null>(null);

  // Online state
  const [room, setRoom] = useState<RoomDocument | null>(null);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState('');
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<RealtimeConnectionStatus>('disconnected');
  const [opponentRollingColor, setOpponentRollingColor] = useState<PlayerColor | null>(null);

  const setupHeadingId = useId();
  const bannerTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const offlineRollTimerRef = useRef<number | null>(null);
  const opponentRollTimerRef = useRef<number | null>(null);
  const lastSeenRollIdRef = useRef<number>(0);
  const offlineGameIdRef = useRef<string | null>(null);
  const activeRoomIdRef = useRef<string | null>(null);
  const roomRef = useRef<RoomDocument | null>(null);
  const isRollingRef = useRef<boolean>(false);
  const pendingWsRoomRef = useRef<RoomDocument | null>(null);
  const onlineSessionGenRef = useRef<number>(0);
  const wasReconnectingRef = useRef<boolean>(false);

  roomRef.current = room;

  const flashBanner = useCallback((msg: string) => {
    setBannerText(msg);
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => setBannerText(null), 1600);
  }, []);

  const cancelOfflinePendingRoll = useCallback(() => {
    if (offlineRollTimerRef.current !== null) {
      window.clearTimeout(offlineRollTimerRef.current);
      offlineRollTimerRef.current = null;
    }
    setIsRolling(false);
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

  useEffect(() => {
    return () => {
      if (offlineRollTimerRef.current !== null) window.clearTimeout(offlineRollTimerRef.current);
      if (opponentRollTimerRef.current !== null) window.clearTimeout(opponentRollTimerRef.current);
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    if (next) soundFx.click();
  };

  // Silently check existing online session on mount (never blocks offline play)
  useEffect(() => {
    const path = window.location.pathname;
    const token = new URLSearchParams(window.location.search).get('token') ?? '';
    if (path === '/verify-email' && token) {
      setAuthInitialMode('verify');
      setAuthInitialToken(token);
      setAuthOpen(true);
      window.history.replaceState({}, '', '/');
    } else if (path === '/reset-password' && token) {
      setAuthInitialMode('reset');
      setAuthInitialToken(token);
      setAuthOpen(true);
      window.history.replaceState({}, '', '/');
    }

    void authApi
      .getProfile()
      .then((profile) => {
        setUser(profile);
        setAuthStatus('authenticated');
        // M9: Restore active online room after a browser refresh
        const savedRoomId = loadActiveRoomId();
        if (savedRoomId) {
          void roomsApi
            .getRoom(savedRoomId)
            .then((restored) => {
              if (restored.status === 'finished') {
                saveActiveRoomId(null);
                return;
              }
              activeRoomIdRef.current = restored.id;
              setRoom(restored);
              setScreen(restored.status === 'playing' && restored.game ? 'online-game' : 'online-lobby');
            })
            .catch(() => {
              saveActiveRoomId(null);
            });
        }
      })
      .catch((err) => {
        setUser(null);
        if (err instanceof ApiError && err.statusCode === 401) {
          setAuthStatus('unauthenticated');
        } else {
          setAuthStatus('failed');
        }
      });
  }, []);

  // Light-dismiss fallback for setup <dialog>
  useEffect(() => {
    const dialog = setupDialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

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
              if (activeRoomIdRef.current === subscribedRoomId && fresh.status === 'playing' && fresh.game) {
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
        if (activeRoomIdRef.current === subscribedRoomId && event.room.status === 'playing' && event.room.game) {
          setScreen('online-game');
        }
      }
    });

    void realtimeClient.connect(subscribedRoomId);

    return () => {
      unsub();
      realtimeClient.disconnect();
    };
  }, [room?.id, user?.id, isOnlineScreen, applyRoomUpdate]);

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
    setOpponentRollingColor(roll.color);
    soundFx.diceRoll();
    opponentRollTimerRef.current = window.setTimeout(() => {
      opponentRollTimerRef.current = null;
      setOpponentRollingColor(null);
      setLastDiceByColor((prev) => ({ ...prev, [roll.color]: roll.value }));
      if (roll.value === 6) soundFx.six();
    }, 520);
  }, [screen, room?.game?.lastRoll, user]);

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

  // Open Offline Setup dialog
  const openOfflineSetup = (mode: OfflineMode) => {
    soundFx.click();
    setSetupMode(mode);
    setSetupCount(2);
    setupDialogRef.current?.showModal();
  };

  const startOfflineMatch = (config: OfflineSetupConfig) => {
    soundFx.click();
    setupDialogRef.current?.close();
    cancelOfflinePendingRoll();
    const newGame = createOfflineGame(config);
    offlineGameIdRef.current = newGame.id;
    setLastOfflineConfig(config);
    setOfflineGame(newGame);
    setLastDiceByColor({});
    setIsAnimatingMove(false);
    setBannerText(null);
    setScreen('offline-game');
  };

  const exitOfflineMatch = useCallback(() => {
    cancelOfflinePendingRoll();
    offlineGameIdRef.current = null;
    setOfflineGame(null);
    setIsAnimatingMove(false);
    setBannerText(null);
    setScreen('home');
  }, [cancelOfflinePendingRoll]);

  // Offline move execution
  const executeOfflineMove = useCallback(
    (tokenId: string) => {
      setOfflineGame((current) => {
        if (!current || current.phase !== 'awaiting_move') return current;
        const outcome = moveOfflineToken(current, tokenId);
        if (outcome.winner) {
          window.setTimeout(() => soundFx.win(), 350);
        } else if (outcome.finishedToken) {
          window.setTimeout(() => soundFx.home(), 260);
          flashBanner('HOME! BONUS ROLL');
        } else if (outcome.captured) {
          flashBanner('CAPTURED! BONUS ROLL');
        } else if (outcome.landedSafe) {
          window.setTimeout(() => soundFx.safe(), 260);
        } else if (outcome.extraTurn) {
          flashBanner('ROLLED 6! BONUS ROLL');
        }
        return outcome.state;
      });
    },
    [flashBanner]
  );

  // Offline dice roll
  const triggerOfflineRoll = useCallback(() => {
    if (!offlineGame || offlineGame.phase !== 'awaiting_roll' || isRolling || isAnimatingMove) return;
    const gameSnapshot = offlineGame;
    const expectedGameId = gameSnapshot.id;
    const activePlayer = gameSnapshot.players[gameSnapshot.currentPlayerIndex];
    setIsRolling(true);
    soundFx.diceRoll();

    if (offlineRollTimerRef.current !== null) {
      window.clearTimeout(offlineRollTimerRef.current);
    }
    offlineRollTimerRef.current = window.setTimeout(() => {
      offlineRollTimerRef.current = null;
      if (offlineGameIdRef.current !== expectedGameId) return;

      const result = rollOfflineDice(gameSnapshot);
      setLastDiceByColor((prev) => ({ ...prev, [activePlayer.color]: result.rolledValue }));
      setIsRolling(false);

      if (result.rolledValue === 6 && !result.threeSixesForfeit) {
        soundFx.six();
      }
      if (result.threeSixesForfeit) {
        soundFx.forfeit();
        flashBanner('THREE 6s — TURN LOST');
      } else if (result.noLegalMoves && result.bonusRoll) {
        flashBanner('NO MOVES — ROLL AGAIN');
      } else if (result.noLegalMoves) {
        soundFx.noMoves();
        flashBanner('NO MOVES');
      }

      setOfflineGame(result.state);
    }, 620);
  }, [offlineGame, isRolling, isAnimatingMove, flashBanner]);

  // Offline Bot turn & Human single-move auto-play
  useEffect(() => {
    if (screen !== 'offline-game' || !offlineGame || offlineGame.phase === 'finished') return;
    if (isRolling || isAnimatingMove) return;

    const current = offlineGame.players[offlineGame.currentPlayerIndex];
    if (!current) return;

    if (current.isBot) {
      if (offlineGame.phase === 'awaiting_roll') {
        const tid = window.setTimeout(() => triggerOfflineRoll(), 760);
        return () => window.clearTimeout(tid);
      }
      if (offlineGame.phase === 'awaiting_move') {
        const chosen = chooseBotMove(offlineGame);
        if (chosen) {
          const tid = window.setTimeout(() => executeOfflineMove(chosen), 650);
          return () => window.clearTimeout(tid);
        }
      }
      return;
    }

    // For human players: if only 1 legal move (or all legal tokens are in the yard on a 6), auto-move smoothly
    if (offlineGame.phase === 'awaiting_move' && offlineGame.diceValue !== null) {
      const legalIds = getOfflineLegalTokenIds(offlineGame, offlineGame.diceValue);
      const legalTokens = current.tokens.filter((t) => legalIds.includes(t.id));
      const allInYard = legalTokens.length > 0 && legalTokens.every((t) => t.progress === -1);
      if (legalIds.length === 1 || allInYard) {
        const tid = window.setTimeout(() => executeOfflineMove(legalIds[0]), 520);
        return () => window.clearTimeout(tid);
      }
    }
  }, [screen, offlineGame, isRolling, isAnimatingMove, triggerOfflineRoll, executeOfflineMove]);

  // Online handlers
  const handlePlayOnlineTap = () => {
    soundFx.click();
    setOnlineError('');
    if (authStatus === 'initializing') return;
    if (user) {
      setScreen('online-lobby');
    } else {
      setAuthRedirectToOnline(true);
      setAuthInitialMode('login');
      setAuthInitialToken('');
      setAuthOpen(true);
    }
  };

  const handleOpenLogin = () => {
    soundFx.click();
    setAuthRedirectToOnline(false);
    setAuthInitialMode('login');
    setAuthInitialToken('');
    setAuthOpen(true);
  };

  const handleAuthSuccess = (authedUser: IUser) => {
    setUser(authedUser);
    setAuthStatus('authenticated');
    setAuthOpen(false);
    setOnlineError('');
    if (authRedirectToOnline) {
      setScreen('online-lobby');
    }
  };

  const handleOnlineCreate = async (maxPlayers: number) => {
    const gen = onlineSessionGenRef.current;
    setOnlineBusy(true);
    setOnlineError('');
    try {
      const created = await roomsApi.createRoom({ maxPlayers, isPrivate: true });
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
  };

  const handleOnlineJoin = async (code: string) => {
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
  };

  const handleOnlineStart = async () => {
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
  };

  const handleOnlineLeave = async () => {
    const leavingRoomId = activeRoomIdRef.current ?? room?.id ?? null;
    activeRoomIdRef.current = null;
    saveActiveRoomId(null);
    onlineSessionGenRef.current += 1;
    lastSeenRollIdRef.current = 0;
    setOpponentRollingColor(null);
    setLastDiceByColor({});
    realtimeClient.disconnect();
    setRoom(null);
    setIsRolling(false);
    setOnlineBusy(false);
    setScreen('home');

    if (leavingRoomId) {
      try {
        await roomsApi.leaveRoom(leavingRoomId);
      } catch {
        // ignore leave errors
      }
    }
  };

  const takeBufferedWsRoom = (): RoomDocument | null => {
    const r = pendingWsRoomRef.current;
    pendingWsRoomRef.current = null;
    return r;
  };

  const handleOnlineRoll = async () => {
    const currentRoom = roomRef.current;
    if (!currentRoom?.game || isRollingRef.current || onlineBusy) return;
    const targetRoomId = currentRoom.id;
    const prevConsecutiveSixes = currentRoom.game.consecutiveSixes;
    const active = currentRoom.game.players[currentRoom.game.currentPlayerIndex];
    isRollingRef.current = true;
    pendingWsRoomRef.current = null;
    setIsRolling(true);
    setOnlineBusy(true);
    soundFx.diceRoll();
    try {
      // Ensure a crisp visible dice tumble (~600ms) even on fast connections
      const [updated] = await Promise.all([
        roomsApi.rollDice(targetRoomId, currentRoom.revision),
        new Promise<void>((resolve) => window.setTimeout(resolve, 600)),
      ]);
      if (activeRoomIdRef.current !== targetRoomId) return;
      const rolled = updated.game?.lastRoll?.value ?? updated.game?.diceValue ?? null;
      if (updated.game?.lastRoll?.rollId) {
        lastSeenRollIdRef.current = Math.max(lastSeenRollIdRef.current, updated.game.lastRoll.rollId);
      }
      if (rolled && active) {
        setLastDiceByColor((prev) => ({ ...prev, [active.color]: rolled }));
        const threeSixes = rolled === 6 && prevConsecutiveSixes >= 2 && updated.game?.phase === 'awaiting_roll' &&
          updated.game.players[updated.game.currentPlayerIndex]?.id !== active.id;
        if (threeSixes) {
          soundFx.forfeit();
          flashBanner('THREE 6s — TURN LOST');
        } else if (updated.game?.phase === 'awaiting_roll') {
          const keptTurn = updated.game.players[updated.game.currentPlayerIndex]?.id === active.id;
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
      const latest = buffered && buffered.id === updated.id && buffered.revision > updated.revision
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
      setIsRolling(false);
      setOnlineBusy(false);
    }
  };

  const handleOnlineMove = async (tokenId: string) => {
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
  };

  const handleLogout = async () => {
    const leavingRoomId = activeRoomIdRef.current ?? room?.id ?? null;
    activeRoomIdRef.current = null;
    saveActiveRoomId(null);
    onlineSessionGenRef.current += 1;
    lastSeenRollIdRef.current = 0;
    setOpponentRollingColor(null);
    setLastDiceByColor({});
    realtimeClient.disconnect();

    if (leavingRoomId) {
      try {
        await roomsApi.leaveRoom(leavingRoomId);
      } catch {
        // ignore leave errors if room already expired/dissolved
      }
    }

    let serverLogoutFailed = false;
    try {
      await authApi.logout();
    } catch {
      serverLogoutFailed = true;
    }
    setRoom(null);
    setUser(null);
    setAuthStatus('unauthenticated');
    setIsRolling(false);
    setOnlineBusy(false);
    setScreen('home');
    if (serverLogoutFailed) {
      flashBanner('Signed out locally — server session revocation could not be confirmed');
    }
  };

  // Active game context (unified for Offline & Online Table — BUG-06)
  const isOfflineScreen = screen === 'offline-game';
  const activeGame = isOfflineScreen ? offlineGame : room?.game ?? null;
  const trackLength = OFFLINE_TRACK_LENGTH;
  const finishProgress = OFFLINE_FINISH_PROGRESS;

  // Rotate board & corner trays so the local player's color is always at bottom-left
  const perspectiveColor: PlayerColor = useMemo(() => {
    if (!activeGame) return 'blue';
    if (!isOfflineScreen && user) {
      return activeGame.players.find((p) => p.id === user.id)?.color ?? 'blue';
    }
    if (isOfflineScreen && lastOfflineConfig?.mode === 'vs-computer') {
      return lastOfflineConfig.humanColor;
    }
    return 'blue';
  }, [activeGame, isOfflineScreen, user, lastOfflineConfig]);
  const boardCorners = BOARD_PERSPECTIVE[perspectiveColor];

  const currentPlayer = activeGame ? activeGame.players[activeGame.currentPlayerIndex] : null;

  const legalMoves = useMemo(() => {
    if (!activeGame) return new Set<string>();
    if (isOfflineScreen) {
      if (currentPlayer?.isBot || activeGame.phase !== 'awaiting_move' || activeGame.diceValue === null) {
        return new Set<string>();
      }
      return new Set(getOfflineLegalTokenIds(activeGame, activeGame.diceValue));
    }
    return user ? legalMovesForOnline(activeGame, user.id) : new Set<string>();
  }, [activeGame, isOfflineScreen, currentPlayer?.isBot, user]);

  const canRollForColor = (color: PlayerColor): boolean => {
    if (!activeGame || activeGame.phase !== 'awaiting_roll' || isRolling || isAnimatingMove) {
      return false;
    }
    if (!isOfflineScreen && opponentRollingColor !== null) return false;
    if (!currentPlayer || currentPlayer.color !== color) return false;
    if (isOfflineScreen) {
      return !currentPlayer.isBot;
    }
    return Boolean(user && currentPlayer.id === user.id && !onlineBusy);
  };

  const renderPlayerTray = (color: PlayerColor, align: 'left' | 'right') => {
    const player: GamePlayer | undefined = activeGame?.players.find((p) => p.color === color);
    if (!player) {
      return <div className="player-tray player-tray-empty" aria-hidden="true" />;
    }

    const isTurn = currentPlayer?.id === player.id && activeGame?.phase !== 'finished';
    const canRoll = canRollForColor(color);
    const pal = COLOR_PALETTE[color];
    const homeCount = player.tokens.filter((t) => t.progress >= finishProgress).length;
    const diceVal =
      isTurn && activeGame && activeGame.diceValue !== null
        ? activeGame.diceValue
        : lastDiceByColor[color] ?? null;

    const diceNode = (
      <Dice3D
        value={diceVal}
        rolling={(isTurn && isRolling) || (!isOfflineScreen && opponentRollingColor === color)}
        canRoll={canRoll}
        active={isTurn}
        color={color}
        onRoll={() => (isOfflineScreen ? triggerOfflineRoll() : void handleOnlineRoll())}
      />
    );

    const infoNode = (
      <div className="tray-info">
        <div className="tray-name-row">
          <span className="tray-name">{player.name}</span>
          {isTurn && !isOfflineScreen && secondsLeft !== null && (
            <span className={`tray-timer ${secondsLeft <= 8 ? 'low' : ''}`}>{secondsLeft}s</span>
          )}
        </div>
        <div className="tray-home-dots" aria-label={`${homeCount} of 4 home`}>
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`home-dot ${i < homeCount ? 'filled' : ''}`}
              style={{ '--dot-color': pal.main } as React.CSSProperties}
            />
          ))}
        </div>
      </div>
    );

    return (
      <div
        className={`player-tray tray-${align} ${isTurn ? 'tray-active' : ''}`}
        style={{ '--tray-color': pal.main } as React.CSSProperties}
      >
        {align === 'left' ? (
          <>
            {diceNode}
            {infoNode}
          </>
        ) : (
          <>
            {infoNode}
            {diceNode}
          </>
        )}
      </div>
    );
  };

  // 1. HOME SCREEN
  if (screen === 'home') {
    const authInitializing = authStatus === 'initializing';
    return (
      <main className="screen-shell home-shell">
        <header className="home-header">
          <div className="home-account-slot" data-auth-status={authStatus}>
            {authInitializing ? (
              <span className="top-pill-btn top-pill-muted" role="status" aria-live="polite">
                Checking session…
              </span>
            ) : user ? (
              <div className="account-actions-row">
                <button
                  type="button"
                  className="top-pill-btn profile-pill-btn"
                  onClick={() => {
                    soundFx.click();
                    setProfileOpen(true);
                  }}
                >
                  <span className="mini-avatar">{user.name.charAt(0).toUpperCase()}</span>
                  <span className="pill-name">{user.name}</span>
                </button>
                <button
                  type="button"
                  className="top-pill-btn top-pill-muted"
                  onClick={() => {
                    soundFx.click();
                    void handleLogout();
                  }}
                >
                  Logout
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="top-pill-btn login-pill-btn"
                onClick={handleOpenLogin}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
                <span>{authStatus === 'failed' ? 'LOGIN (RETRY)' : 'LOGIN'}</span>
              </button>
            )}
          </div>
          <button
            type="button"
            className="icon-pill-btn"
            onClick={toggleSound}
            aria-label={soundOn ? 'Mute sound' : 'Unmute sound'}
          >
            {soundOn ? (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              </svg>
            ) : (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <line x1="22" y1="9" x2="16" y2="15" />
                <line x1="16" y1="9" x2="22" y2="15" />
              </svg>
            )}
          </button>
        </header>

        <section className="home-hero">
          <div className="brand-lockup">
            <div className="brand-emblem" aria-hidden="true">
              <span className="emblem-q q-red" />
              <span className="emblem-q q-green" />
              <span className="emblem-q q-blue" />
              <span className="emblem-q q-yellow" />
            </div>
            <div className="brand-wordmark">
              <div className="brand-title-row">
                <h1 className="brand-title">DICEY</h1>
                <span className="brand-badge">ARCADE</span>
              </div>
              <p className="brand-sub">DROP A 6 OR CRY.</p>
            </div>
          </div>
        </section>

        <nav className="mode-bento" aria-label="Game modes">
          <button
            type="button"
            className="bento-hero mode-online"
            onClick={handlePlayOnlineTap}
            disabled={authInitializing}
          >
            <div className="bento-hero-top">
              <span className="sticker-tag">
                <span className="live-dot" aria-hidden="true" />
                LIVE ROOMS
              </span>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mode-arrow">
                <path d="M7 17 17 7" />
                <path d="M7 7h10v10" />
              </svg>
            </div>
            <div className="bento-hero-copy">
              <strong>PLAY ONLINE</strong>
              <span>
                {authInitializing
                  ? 'Restoring session…'
                  : user
                    ? '6-char room code · 2 to 4 friends'
                    : authStatus === 'failed'
                      ? 'Session check failed · Tap to sign in'
                      : 'Login to host or join friends'}
              </span>
            </div>
          </button>

          <div className="bento-row">
            <button
              type="button"
              className="bento-tile mode-computer"
              onClick={() => openOfflineSetup('vs-computer')}
            >
              <span className="mode-icon" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="11" width="18" height="10" rx="2" />
                  <circle cx="12" cy="5" r="2" />
                  <path d="M12 7v4" />
                  <line x1="8" y1="16" x2="8.01" y2="16" />
                  <line x1="16" y1="16" x2="16.01" y2="16" />
                </svg>
              </span>
              <span className="bento-tile-copy">
                <strong>VS BOT</strong>
                <span>Smart offline AI</span>
              </span>
            </button>

            <button
              type="button"
              className="bento-tile mode-local"
              onClick={() => openOfflineSetup('pass-and-play')}
            >
              <span className="mode-icon" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
              </span>
              <span className="bento-tile-copy">
                <strong>HOT SEAT</strong>
                <span>Pass the phone</span>
              </span>
            </button>
          </div>
        </nav>

        {/* Offline Setup Modal */}
        <dialog
          ref={setupDialogRef}
          className="game-dialog setup-dialog"
          aria-labelledby={setupHeadingId}
          {...({ closedby: 'any' } as Record<string, string>)}
        >
          <div className="dialog-head">
            <h2 id={setupHeadingId}>
              {setupMode === 'vs-computer' ? 'Play vs Computer' : 'Pass & Play'}
            </h2>
            <button
              type="button"
              className="icon-close-btn"
              onClick={() => setupDialogRef.current?.close()}
              aria-label="Close"
            >
              ✕
            </button>
          </div>

          <form
            className="setup-form"
            onSubmit={(e) => {
              e.preventDefault();
              startOfflineMatch({
                mode: setupMode,
                playerCount: setupCount,
                humanColor: setupColor,
                playerNames: setupNames,
              });
            }}
          >
            <div>
              <p className="setup-label">Players</p>
              <div className="count-pills">
                {([2, 3, 4] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`count-pill ${setupCount === n ? 'selected' : ''}`}
                    onClick={() => {
                      soundFx.click();
                      setSetupCount(n);
                    }}
                  >
                    {n} Players
                  </button>
                ))}
              </div>
            </div>

            {setupMode === 'vs-computer' ? (
              <div>
                <p className="setup-label">Your Color</p>
                <div className="color-picker-row">
                  {COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`color-swatch ${setupColor === c ? 'selected' : ''}`}
                      style={{ '--swatch': COLOR_PALETTE[c].main } as React.CSSProperties}
                      onClick={() => {
                        soundFx.click();
                        setSetupColor(c);
                      }}
                      aria-label={COLOR_PALETTE[c].label}
                      aria-pressed={setupColor === c}
                    >
                      {setupColor === c ? '✓' : ''}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="names-grid">
                {Array.from({ length: setupCount }, (_, idx) => (
                  <input
                    key={idx}
                    type="text"
                    className="field-input field-compact"
                    maxLength={14}
                    aria-label={`Player ${idx + 1} name`}
                    value={setupNames[idx] ?? ''}
                    onChange={(e) => {
                      const next = [...setupNames];
                      next[idx] = e.target.value;
                      setSetupNames(next);
                    }}
                    placeholder={`Player ${idx + 1}`}
                  />
                ))}
              </div>
            )}

            <button type="submit" className="btn-gold btn-full">
              PLAY NOW
            </button>
          </form>
        </dialog>

        {/* Online Auth Modal */}
        <AuthModal
          open={authOpen}
          initialMode={authInitialMode}
          initialToken={authInitialToken}
          onClose={() => setAuthOpen(false)}
          onSuccess={handleAuthSuccess}
        />

        {/* Profile Modal */}
        <ProfileModal
          open={profileOpen}
          user={user}
          onClose={() => setProfileOpen(false)}
          onUserUpdated={setUser}
          onLogout={() => void handleLogout()}
        />
      </main>
    );
  }

  // 2. ONLINE LOBBY
  if (screen === 'online-lobby' && user) {
    return (
      <>
        <OnlineLobby
          user={user}
          room={room}
          busy={onlineBusy}
          error={onlineError}
          connectionStatus={connectionStatus}
          onReconnect={() => realtimeClient.reconnectNow()}
          onCreateRoom={(seats) => void handleOnlineCreate(seats)}
          onJoinRoom={(code) => void handleOnlineJoin(code)}
          onStartRoom={() => void handleOnlineStart()}
          onLeaveRoom={() => void handleOnlineLeave()}
          onBackHome={() => {
            onlineSessionGenRef.current += 1;
            setScreen('home');
          }}
          onOpenProfile={() => setProfileOpen(true)}
          onLogout={() => void handleLogout()}
        />
        <ProfileModal
          open={profileOpen}
          user={user}
          onClose={() => setProfileOpen(false)}
          onUserUpdated={setUser}
          onLogout={() => void handleLogout()}
        />
      </>
    );
  }

  // 3. GAME TABLE (OFFLINE & ONLINE — ZERO SCROLL 100DVH)
  const winnerPlayer =
    activeGame?.phase === 'finished' && activeGame.winnerId
      ? activeGame.players.find((p) => p.id === activeGame.winnerId) ?? null
      : null;

  return (
    <main className="screen-shell game-shell">
      {/* Compact Top Bar */}
      <header className="compact-topbar">
        <button
          type="button"
          className="top-pill-btn"
          onClick={() => {
            soundFx.click();
            if (isOfflineScreen) {
              exitOfflineMatch();
            } else {
              void handleOnlineLeave();
            }
          }}
        >
          ← Exit
        </button>

        {isOfflineScreen ? (
          <span className="topbar-title">
            {lastOfflineConfig?.mode === 'vs-computer' ? 'VS COMPUTER' : 'PASS & PLAY'}
          </span>
        ) : (
          room && (
            <button
              type="button"
              className="top-pill-btn room-pill-code"
              onClick={async () => {
                if (connectionStatus === 'reconnecting') {
                  realtimeClient.reconnectNow();
                  return;
                }
                if (!navigator.clipboard?.writeText) {
                  flashBanner('Could not copy room code');
                  return;
                }
                try {
                  await navigator.clipboard.writeText(room.code);
                  setCopiedCode(true);
                  if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
                  copiedTimerRef.current = window.setTimeout(() => setCopiedCode(false), 1500);
                } catch {
                  setCopiedCode(false);
                  flashBanner('Could not copy room code');
                }
              }}
            >
              {connectionStatus === 'reconnecting'
                ? 'Reconnecting… (Tap to retry)'
                : copiedCode
                  ? 'Copied!'
                  : `Room ${room.code}`}
            </button>
          )
        )}

        <button
          type="button"
          className="icon-pill-btn"
          onClick={toggleSound}
          aria-label={soundOn ? 'Mute sound' : 'Unmute sound'}
        >
          {soundOn ? (
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
          ) : (
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <line x1="22" y1="9" x2="16" y2="15" />
              <line x1="16" y1="9" x2="22" y2="15" />
            </svg>
          )}
        </button>
      </header>

      {/* Main Board Arena */}
      <section className="arena-layout">
        {/* Top Row: Rotated Top-Left & Top-Right */}
        <div className="trays-row">
          {renderPlayerTray(boardCorners.topLeft, 'left')}
          {renderPlayerTray(boardCorners.topRight, 'right')}
        </div>

        {/* Center Board + Floating Banner */}
        <div className="board-stage">
          {activeGame && (
            <LudoBoard
              game={activeGame}
              legal={legalMoves}
              disabled={isRolling || isAnimatingMove || (!isOfflineScreen && onlineBusy)}
              trackLength={trackLength}
              perspectiveColor={perspectiveColor}
              onMove={(tokenId) =>
                isOfflineScreen ? executeOfflineMove(tokenId) : void handleOnlineMove(tokenId)
              }
              onAnimatingChange={setIsAnimatingMove}
            />
          )}

          {bannerText && (
            <div className="event-banner" role="status" aria-live="polite">
              {bannerText}
            </div>
          )}
        </div>

        {/* Bottom Row: Rotated Bottom-Left (Your Color!) & Bottom-Right */}
        <div className="trays-row">
          {renderPlayerTray(boardCorners.bottomLeft, 'left')}
          {renderPlayerTray(boardCorners.bottomRight, 'right')}
        </div>
      </section>

      {/* Winner Celebration Overlay */}
      {winnerPlayer && (
        <div className="winner-backdrop" role="dialog" aria-modal="true" aria-label="Match finished">
          <div className="winner-card">
            <div className="winner-crown" aria-hidden="true">
              <svg width="44" height="44" viewBox="0 0 24 24" fill="#c8ff00" stroke="#111114" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14" />
              </svg>
            </div>
            <p className="winner-kicker">VICTORY</p>
            <h2
              className="winner-name"
              style={{ '--win-accent': COLOR_PALETTE[winnerPlayer.color].main } as React.CSSProperties}
            >
              {winnerPlayer.name} Wins!
            </h2>
            <div className="winner-actions">
              {isOfflineScreen && lastOfflineConfig && (
                <button
                  type="button"
                  className="btn-gold btn-full"
                  onClick={() => startOfflineMatch(lastOfflineConfig)}
                >
                  Play Again
                </button>
              )}
              <button
                type="button"
                className="btn-outline btn-full"
                onClick={() => {
                  soundFx.click();
                  if (isOfflineScreen) {
                    exitOfflineMatch();
                  } else {
                    void handleOnlineLeave();
                  }
                }}
              >
                Home
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default App;
