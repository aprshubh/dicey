import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { authApi } from './api/auth.js';
import { ApiError } from './api/client.js';
import { realtimeClient } from './api/realtime.js';
import { HomeScreen, type AuthInitStatus } from './components/HomeScreen.js';
import type { OfflineSetupConfig } from './engine/offlineLudo.js';
import { useOfflineGame } from './hooks/useOfflineGame.js';
import { useOnlineRoom } from './hooks/useOnlineRoom.js';
import {
  SEO_PAGES,
  applySeoMeta,
  isSeoRoutePath,
  normalizePathname,
  type SeoPlayAction,
} from './seo/pages.js';
import type { IUser, OfflineMode, PlayerColor } from './types.js';
import { isSoundEnabled, setSoundEnabled, soundFx } from './utils/sound.js';

const AuthModal = lazy(() =>
  import('./components/AuthModal.js').then((mod) => ({ default: mod.AuthModal })),
);
const GameTableScreen = lazy(() =>
  import('./components/GameTableScreen.js').then((mod) => ({ default: mod.GameTableScreen })),
);
const OfflineSetupDialog = lazy(() =>
  import('./components/OfflineSetupDialog.js').then((mod) => ({ default: mod.OfflineSetupDialog })),
);
const OnlineLobby = lazy(() =>
  import('./components/OnlineLobby.js').then((mod) => ({ default: mod.OnlineLobby })),
);
const ProfileModal = lazy(() =>
  import('./components/ProfileModal.js').then((mod) => ({ default: mod.ProfileModal })),
);
const SeoLandingPage = lazy(() =>
  import('./components/SeoLandingPage.js').then((mod) => ({ default: mod.SeoLandingPage })),
);

export type { AuthInitStatus };
type Screen = 'home' | 'offline-game' | 'online-lobby' | 'online-game';

function App() {
  const [routePath, setRoutePath] = useState<string>(() =>
    normalizePathname(typeof window !== 'undefined' ? window.location.pathname : '/'),
  );
  const [screen, setScreen] = useState<Screen>('home');
  const [soundOn, setSoundOn] = useState<boolean>(isSoundEnabled());

  // Auth & profile state
  const [user, setUser] = useState<IUser | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthInitStatus>('initializing');
  const [authOpen, setAuthOpen] = useState(false);
  const [authMounted, setAuthMounted] = useState(false);
  const [authRedirectToOnline, setAuthRedirectToOnline] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'verify' | 'reset'>('login');
  const [authInitialToken, setAuthInitialToken] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileMounted, setProfileMounted] = useState(false);

  // Offline setup dialog state
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupMounted, setSetupMounted] = useState(false);
  const [setupMode, setSetupMode] = useState<OfflineMode>('vs-computer');

  // Shared game table visual state
  const [isAnimatingMove, setIsAnimatingMove] = useState(false);
  const [lastDiceByColor, setLastDiceByColor] = useState<Partial<Record<PlayerColor, number>>>({});
  const [bannerText, setBannerText] = useState<string | null>(null);
  const bannerTimerRef = useRef<number | null>(null);

  const navigateTo = useCallback((nextPath: string) => {
    const normalized = normalizePathname(nextPath);
    if (window.location.pathname !== normalized) {
      window.history.pushState({}, '', normalized);
    }
    setRoutePath(normalized);
    setScreen('home');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    applySeoMeta(routePath);
  }, [routePath]);

  useEffect(() => {
    const handlePopState = () => {
      setRoutePath(normalizePathname(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const clearBanner = useCallback(() => {
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
    setBannerText(null);
  }, []);

  const flashBanner = useCallback((msg: string) => {
    if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
    setBannerText(msg);
    bannerTimerRef.current = window.setTimeout(() => {
      bannerTimerRef.current = null;
      setBannerText(null);
    }, 1550);
  }, []);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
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

  // Silently check existing online session on mount (returns 200 null when anonymous — no 401 console error)
  useEffect(() => {
    const path = window.location.pathname;
    const token = new URLSearchParams(window.location.search).get('token') ?? '';
    if (path === '/verify-email' && token) {
      setAuthInitialMode('verify');
      setAuthInitialToken(token);
      setAuthMounted(true);
      setAuthOpen(true);
      window.history.replaceState({}, '', '/');
      setRoutePath('/');
    } else if (path === '/reset-password' && token) {
      setAuthInitialMode('reset');
      setAuthInitialToken(token);
      setAuthMounted(true);
      setAuthOpen(true);
      window.history.replaceState({}, '', '/');
      setRoutePath('/');
    }

    void authApi
      .getSession()
      .then((profile) => {
        if (profile) {
          setUser(profile);
          setAuthStatus('authenticated');
          void restoreSavedRoom();
        } else {
          setUser(null);
          setAuthStatus('unauthenticated');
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
  }, [restoreSavedRoom]);

  const handleOpenOfflineSetup = (mode: OfflineMode) => {
    soundFx.click();
    setSetupMode(mode);
    setSetupMounted(true);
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
      setAuthMounted(true);
      setAuthOpen(true);
    }
  };

  const handleSeoPlayAction = (action: SeoPlayAction) => {
    if (action === 'online') {
      handlePlayOnlineTap();
    } else {
      handleOpenOfflineSetup(action);
    }
  };

  const handleOpenLogin = () => {
    soundFx.click();
    setAuthRedirectToOnline(false);
    setAuthInitialMode('login');
    setAuthInitialToken('');
    setAuthMounted(true);
    setAuthOpen(true);
  };

  const handleOpenProfile = () => {
    setProfileMounted(true);
    setProfileOpen(true);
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

  const sharedHomeModals = (
    <Suspense fallback={null}>
      {setupMounted && (
        <OfflineSetupDialog
          open={setupOpen}
          initialMode={setupMode}
          onClose={() => setSetupOpen(false)}
          onStartMatch={handleStartOfflineMatch}
        />
      )}

      {authMounted && (
        <AuthModal
          open={authOpen}
          initialMode={authInitialMode}
          initialToken={authInitialToken}
          onClose={() => setAuthOpen(false)}
          onSuccess={handleAuthSuccess}
        />
      )}

      {profileMounted && (
        <ProfileModal
          open={profileOpen}
          user={user}
          onClose={() => setProfileOpen(false)}
          onUserUpdated={setUser}
          onLogout={() => void handleLogout()}
        />
      )}
    </Suspense>
  );

  if (screen === 'home') {
    if (isSeoRoutePath(routePath)) {
      return (
        <Suspense fallback={<div className="screen-shell home-shell" aria-busy="true" />}>
          <SeoLandingPage
            page={SEO_PAGES[routePath]}
            onNavigate={navigateTo}
            onPlayAction={handleSeoPlayAction}
          >
            {sharedHomeModals}
          </SeoLandingPage>
        </Suspense>
      );
    }

    return (
      <HomeScreen
        user={user}
        authStatus={authStatus}
        soundOn={soundOn}
        onToggleSound={toggleSound}
        onOpenLogin={handleOpenLogin}
        onOpenProfile={handleOpenProfile}
        onLogout={() => void handleLogout()}
        onPlayOnline={handlePlayOnlineTap}
        onOpenOfflineSetup={handleOpenOfflineSetup}
        onNavigate={navigateTo}
      >
        {sharedHomeModals}
      </HomeScreen>
    );
  }

  if (screen === 'online-lobby' && user) {
    return (
      <Suspense fallback={<div className="screen-shell" aria-busy="true" />}>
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
          onOpenProfile={handleOpenProfile}
          onLogout={() => void handleLogout()}
        />
        {profileMounted && (
          <ProfileModal
            open={profileOpen}
            user={user}
            onClose={() => setProfileOpen(false)}
            onUserUpdated={setUser}
            onLogout={() => void handleLogout()}
          />
        )}
      </Suspense>
    );
  }

  const activeGame = isOfflineScreen ? offlineGame : (room?.game ?? null);
  const isRolling = isOfflineScreen ? isOfflineRolling : isOnlineRolling;

  return (
    <Suspense fallback={<div className="screen-shell game-shell" aria-busy="true" />}>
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
    </Suspense>
  );
}

export default App;
