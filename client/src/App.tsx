import { useCallback, useEffect, useRef, useState } from 'react';
import { authApi } from './api/auth.js';
import { ApiError } from './api/client.js';
import { realtimeClient } from './api/realtime.js';
import { AuthModal } from './components/AuthModal.js';
import { GameTableScreen } from './components/GameTableScreen.js';
import { HomeScreen, type AuthInitStatus } from './components/HomeScreen.js';
import { OfflineSetupDialog } from './components/OfflineSetupDialog.js';
import { OnlineLobby } from './components/OnlineLobby.js';
import { ProfileModal } from './components/ProfileModal.js';
import type { OfflineSetupConfig } from './engine/offlineLudo.js';
import { useOfflineGame } from './hooks/useOfflineGame.js';
import { useOnlineRoom } from './hooks/useOnlineRoom.js';
import type { IUser, OfflineMode, PlayerColor } from './types.js';
import { isSoundEnabled, setSoundEnabled, soundFx } from './utils/sound.js';

export type { AuthInitStatus };
type Screen = 'home' | 'offline-game' | 'online-lobby' | 'online-game';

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

  // Offline setup dialog state
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupMode, setSetupMode] = useState<OfflineMode>('vs-computer');

  // Shared game table visual state
  const [isAnimatingMove, setIsAnimatingMove] = useState(false);
  const [lastDiceByColor, setLastDiceByColor] = useState<Partial<Record<PlayerColor, number>>>({});
  const [bannerText, setBannerText] = useState<string | null>(null);
  const [bannerLeaving, setBannerLeaving] = useState(false);
  const bannerTimerRef = useRef<number | null>(null);
  const bannerExitTimerRef = useRef<number | null>(null);

  const clearBanner = useCallback(() => {
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
    if (bannerExitTimerRef.current !== null) {
      window.clearTimeout(bannerExitTimerRef.current);
      bannerExitTimerRef.current = null;
    }
    setBannerLeaving(false);
    setBannerText(null);
  }, []);

  const flashBanner = useCallback((msg: string) => {
    if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
    if (bannerExitTimerRef.current !== null) window.clearTimeout(bannerExitTimerRef.current);
    setBannerLeaving(false);
    setBannerText(msg);
    bannerTimerRef.current = window.setTimeout(() => {
      bannerTimerRef.current = null;
      setBannerLeaving(true);
      bannerExitTimerRef.current = window.setTimeout(() => {
        bannerExitTimerRef.current = null;
        setBannerLeaving(false);
        setBannerText(null);
      }, 210);
    }, 1450);
  }, []);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
      if (bannerExitTimerRef.current !== null) window.clearTimeout(bannerExitTimerRef.current);
    };
  }, []);

  const toggleSound = useCallback(() => {
    setSoundOn((prev) => {
      const next = !prev;
      setSoundEnabled(next);
      if (next) soundFx.click();
      return next;
    });
  }, []);

  const isOfflineScreen = screen === 'offline-game';

  const {
    offlineGame,
    lastOfflineConfig,
    isOfflineRolling,
    startOfflineMatch,
    exitOfflineMatch,
    triggerOfflineRoll,
    executeOfflineMove,
  } = useOfflineGame({
    isActiveScreen: isOfflineScreen,
    isAnimatingMove,
    setIsAnimatingMove,
    setLastDiceByColor,
    flashBanner,
    clearBanner,
  });

  const {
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
  } = useOnlineRoom({
    screen,
    setScreen,
    user,
    setLastDiceByColor,
    flashBanner,
  });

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
        void restoreSavedRoom();
      })
      .catch((err) => {
        setUser(null);
        if (err instanceof ApiError && err.statusCode === 401) {
          setAuthStatus('unauthenticated');
        } else {
          setAuthStatus('failed');
        }
      });
  }, [restoreSavedRoom]);

  const handleOpenOfflineSetup = (mode: OfflineMode) => {
    soundFx.click();
    setSetupMode(mode);
    setSetupOpen(true);
  };

  const handleStartOfflineMatch = (config: OfflineSetupConfig) => {
    setSetupOpen(false);
    startOfflineMatch(config);
    setScreen('offline-game');
  };

  const handleExitOfflineMatch = () => {
    exitOfflineMatch();
    setScreen('home');
  };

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

  const handleLogout = async () => {
    await teardownOnlineSession();

    let serverLogoutFailed = false;
    try {
      await authApi.logout();
    } catch {
      serverLogoutFailed = true;
    }
    setUser(null);
    setAuthStatus('unauthenticated');
    setScreen('home');
    if (serverLogoutFailed) {
      flashBanner('Signed out locally — server session revocation could not be confirmed');
    }
  };

  if (screen === 'home') {
    return (
      <HomeScreen
        user={user}
        authStatus={authStatus}
        soundOn={soundOn}
        onToggleSound={toggleSound}
        onOpenLogin={handleOpenLogin}
        onOpenProfile={() => setProfileOpen(true)}
        onLogout={() => void handleLogout()}
        onPlayOnline={handlePlayOnlineTap}
        onOpenOfflineSetup={handleOpenOfflineSetup}
      >
        <OfflineSetupDialog
          open={setupOpen}
          initialMode={setupMode}
          onClose={() => setSetupOpen(false)}
          onStartMatch={handleStartOfflineMatch}
        />

        <AuthModal
          open={authOpen}
          initialMode={authInitialMode}
          initialToken={authInitialToken}
          onClose={() => setAuthOpen(false)}
          onSuccess={handleAuthSuccess}
        />

        <ProfileModal
          open={profileOpen}
          user={user}
          onClose={() => setProfileOpen(false)}
          onUserUpdated={setUser}
          onLogout={() => void handleLogout()}
        />
      </HomeScreen>
    );
  }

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
          onCreateRoom={(options) => void handleOnlineCreate(options)}
          onJoinRoom={(code) => void handleOnlineJoin(code)}
          onStartRoom={() => void handleOnlineStart()}
          onLeaveRoom={() => void handleOnlineLeave()}
          onBackHome={handleBackHomeFromLobby}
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

  const activeGame = isOfflineScreen ? offlineGame : (room?.game ?? null);
  const isRolling = isOfflineScreen ? isOfflineRolling : isOnlineRolling;

  return (
    <GameTableScreen
      isOfflineScreen={isOfflineScreen}
      activeGame={activeGame}
      room={room}
      user={user}
      lastOfflineConfig={lastOfflineConfig}
      isRolling={isRolling}
      isAnimatingMove={isAnimatingMove}
      onlineBusy={onlineBusy}
      opponentRollingColor={opponentRollingColor}
      lastDiceByColor={lastDiceByColor}
      secondsLeft={secondsLeft}
      connectionStatus={connectionStatus}
      bannerText={bannerText}
      bannerLeaving={bannerLeaving}
      soundOn={soundOn}
      onToggleSound={toggleSound}
      onExit={() => (isOfflineScreen ? handleExitOfflineMatch() : void handleOnlineLeave())}
      onPlayAgainOffline={handleStartOfflineMatch}
      onRoll={() => (isOfflineScreen ? triggerOfflineRoll() : void handleOnlineRoll())}
      onMove={(tokenId) =>
        isOfflineScreen ? executeOfflineMove(tokenId) : void handleOnlineMove(tokenId)
      }
      onAnimatingChange={setIsAnimatingMove}
      onReconnect={() => realtimeClient.reconnectNow()}
      onFlashBanner={flashBanner}
    />
  );
}

export default App;
