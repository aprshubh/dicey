import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { authApi } from './api/auth.js';
import { ApiError } from './api/client.js';
import { realtimeClient } from './api/realtime.js';
import { HomeScreen, type AuthInitStatus } from './screens/HomeScreen.js';
import type { OfflineSetupConfig } from './engine/offlineLudo.js';
import { useOfflineGame } from './hooks/useOfflineGame.js';
import { useOnlineRoom } from './hooks/useOnlineRoom.js';
import {
  DEFAULT_OFFLINE_SETTINGS,
  DEFAULT_ONLINE_CREATE_SETTINGS,
  buildRouteUrl,
  getRouteTitle,
  isKnownRoute,
  parseRoute,
  sanitizeRoomCode,
  type AppRoute,
  type AuthRouteMode,
  type OfflineQuerySettings,
  type OnlineCreateSettings,
  type OnlineLobbyTab,
  type ProfileSection,
} from './router/routes.js';
import {
  SEO_PAGES,
  applySeoMeta,
  isSeoRoutePath,
  normalizePathname,
  type SeoPlayAction,
} from './seo/pages.js';
import type { IUser, OfflineMode, PlayerColor } from './types.js';
import {
  getAudioSettings,
  initAudioSystem,
  soundFx,
  subscribeAudioSettings,
  updateAudioSettings,
  type AudioSettings,
} from './audio/index.js';
import {
  getThemePreference,
  initTheme,
  setThemePreference,
  subscribeTheme,
  type ThemePreference,
} from './utils/theme.js';

const AuthModal = lazy(() =>
  import('./components/modals/AuthModal.js').then((mod) => ({ default: mod.AuthModal })),
);
const SettingsModal = lazy(() =>
  import('./components/modals/SettingsModal.js').then((mod) => ({ default: mod.SettingsModal })),
);
const GameTableScreen = lazy(() =>
  import('./screens/GameTableScreen.js').then((mod) => ({ default: mod.GameTableScreen })),
);
const OfflineSetupDialog = lazy(() =>
  import('./components/modals/OfflineSetupDialog.js').then((mod) => ({
    default: mod.OfflineSetupDialog,
  })),
);
const OnlineLobby = lazy(() =>
  import('./screens/OnlineLobby.js').then((mod) => ({ default: mod.OnlineLobby })),
);
const ProfileModal = lazy(() =>
  import('./components/modals/ProfileModal.js').then((mod) => ({ default: mod.ProfileModal })),
);
const SeoLandingPage = lazy(() =>
  import('./screens/SeoLandingPage.js').then((mod) => ({ default: mod.SeoLandingPage })),
);
const MotionModal = lazy(() =>
  import('./components/ui/Modal.js').then((mod) => ({ default: mod.Modal })),
);

export type { AuthInitStatus };
type Screen = 'home' | 'offline-game' | 'online-lobby' | 'online-game';

interface LocationState {
  pathname: string;
  search: string;
}

function readBrowserLocation(): LocationState {
  if (typeof window === 'undefined') {
    return { pathname: '/', search: '' };
  }
  return {
    pathname: normalizePathname(window.location.pathname),
    search: window.location.search || '',
  };
}

function splitUrl(url: string): LocationState {
  const qIdx = url.indexOf('?');
  if (qIdx === -1) {
    return { pathname: normalizePathname(url), search: '' };
  }
  return {
    pathname: normalizePathname(url.slice(0, qIdx)),
    search: url.slice(qIdx),
  };
}

function App() {
  const [locationState, setLocationState] = useState<LocationState>(readBrowserLocation);
  const [modalReturnUrl, setModalReturnUrl] = useState<string>('/');
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(getAudioSettings);
  const [themePref, setThemePref] = useState<ThemePreference>(getThemePreference);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsMounted, setSettingsMounted] = useState(false);

  const soundOn = audioSettings.master;

  useEffect(() => {
    initTheme();
    initAudioSystem();
    const unsubTheme = subscribeTheme((pref) => setThemePref(pref));
    const unsubAudio = subscribeAudioSettings((next) => setAudioSettings(next));
    return () => {
      unsubTheme();
      unsubAudio();
    };
  }, []);

  const handleOpenSettings = useCallback(() => {
    setSettingsMounted(true);
    setSettingsOpen(true);
  }, []);

  const handleCloseSettings = useCallback(() => {
    setSettingsOpen(false);
  }, []);

  const handleChangeTheme = useCallback((pref: ThemePreference) => {
    setThemePreference(pref);
  }, []);

  const handleUpdateAudio = useCallback((partial: Partial<AudioSettings>) => {
    updateAudioSettings(partial);
  }, []);

  // Auth & profile state
  const [user, setUser] = useState<IUser | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthInitStatus>('initializing');
  const [authMounted, setAuthMounted] = useState(false);
  const [profileMounted, setProfileMounted] = useState(false);
  const [setupMounted, setSetupMounted] = useState(false);

  // Remember last setup/lobby preferences so modal transitions keep smooth defaults
  const [lastSetupMode, setLastSetupMode] = useState<OfflineMode>('vs-computer');
  const [lastSetupSettings, setLastSetupSettings] =
    useState<OfflineQuerySettings>(DEFAULT_OFFLINE_SETTINGS);
  const [lastOnlineCreateSettings, setLastOnlineCreateSettings] =
    useState<OnlineCreateSettings>(DEFAULT_ONLINE_CREATE_SETTINGS);

  // Shared game table visual state
  const [isAnimatingMove, setIsAnimatingMove] = useState(false);
  const [lastDiceByColor, setLastDiceByColor] = useState<Partial<Record<PlayerColor, number>>>({});
  const [bannerText, setBannerText] = useState<string | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const attemptedJoinCodeRef = useRef<string | null>(null);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const pendingLeaveTargetRef = useRef<string | null>(null);
  const liveGameGuardRef = useRef<{
    active: boolean;
    currentUrl: string;
    kind: 'offline' | 'online' | null;
  }>({ active: false, currentUrl: '/', kind: null });

  const route: AppRoute = useMemo(
    () => parseRoute(locationState.pathname, locationState.search),
    [locationState.pathname, locationState.search],
  );

  const currentFullUrl = `${locationState.pathname}${locationState.search}`;

  const pushUrl = useCallback((nextUrl: string, options?: { scrollTop?: boolean }) => {
    const next = splitUrl(nextUrl);
    const full = `${next.pathname}${next.search}`;
    if (typeof window !== 'undefined') {
      const current = `${normalizePathname(window.location.pathname)}${window.location.search || ''}`;
      if (current !== full) {
        window.history.pushState({}, '', full);
      }
      if (options?.scrollTop) {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    }
    setLocationState(next);
  }, []);

  const replaceUrl = useCallback((nextUrl: string) => {
    const next = splitUrl(nextUrl);
    const full = `${next.pathname}${next.search}`;
    if (typeof window !== 'undefined') {
      const current = `${normalizePathname(window.location.pathname)}${window.location.search || ''}`;
      if (current !== full) {
        window.history.replaceState({}, '', full);
      }
    }
    setLocationState(next);
  }, []);

  const navigateTo = useCallback(
    (nextPath: string) => {
      pushUrl(nextPath, { scrollTop: true });
    },
    [pushUrl],
  );

  // Normalize unknown paths to '/' on mount or navigation
  useEffect(() => {
    if (!isKnownRoute(locationState.pathname)) {
      replaceUrl('/');
    }
  }, [locationState.pathname, replaceUrl]);

  // Apply SEO metadata & document title for every route
  useEffect(() => {
    applySeoMeta(locationState.pathname, getRouteTitle(route));
  }, [locationState.pathname, route]);

  // Lazily mount modals when their URL becomes active
  useEffect(() => {
    if (route.kind === 'offline-setup') {
      setSetupMounted(true);
      setLastSetupMode(route.mode);
      setLastSetupSettings(route.settings);
    } else if (route.kind === 'auth') {
      setAuthMounted(true);
    } else if (route.kind === 'profile') {
      setProfileMounted(true);
    } else if (route.kind === 'online-lobby' && route.tab === 'create') {
      setLastOnlineCreateSettings(route.settings);
    }
  }, [route]);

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
    const next = !audioSettings.master;
    updateAudioSettings({ master: next });
    if (next) soundFx.click();
  }, [audioSettings.master]);

  // Derive active screen from current route + runtime game/room state
  const isOfflineScreen = route.kind === 'offline-game';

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

  // Track room ref so screen-sync callbacks can read latest room code cleanly
  const roomCodeRef = useRef<string | null>(null);

  const handleOnlineScreenChange = useCallback(
    (nextScreen: Screen) => {
      if (nextScreen === 'home') {
        pushUrl('/');
        return;
      }
      if (nextScreen === 'online-game' && roomCodeRef.current) {
        replaceUrl(buildRouteUrl({ kind: 'online-room', code: roomCodeRef.current, playing: true }));
        return;
      }
      if (nextScreen === 'online-lobby') {
        if (roomCodeRef.current) {
          replaceUrl(
            buildRouteUrl({ kind: 'online-room', code: roomCodeRef.current, playing: false }),
          );
        } else {
          pushUrl(
            buildRouteUrl({
              kind: 'online-lobby',
              tab: 'create',
              settings: lastOnlineCreateSettings,
            }),
          );
        }
      }
    },
    [pushUrl, replaceUrl, lastOnlineCreateSettings],
  );

  // Determine whether profile modal was opened over online lobby
  const isProfileOverOnline =
    route.kind === 'profile' && Boolean(user) && modalReturnUrl.startsWith('/online');

  const onlineScreenForHook: Screen =
    route.kind === 'online-room' && route.playing
      ? 'online-game'
      : route.kind === 'online-lobby' || route.kind === 'online-room' || isProfileOverOnline
        ? 'online-lobby'
        : 'home';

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
    screen: onlineScreenForHook,
    setScreen: handleOnlineScreenChange,
    user,
    isAnimatingMove,
    setLastDiceByColor,
    flashBanner,
  });

  roomCodeRef.current = room?.code ?? null;

  const isLiveOfflineGame =
    route.kind === 'offline-game' && Boolean(offlineGame) && offlineGame?.phase !== 'finished';
  const isLiveOnlineGame =
    route.kind === 'online-room' &&
    route.playing &&
    Boolean(room?.game) &&
    room?.game?.phase !== 'finished';

  liveGameGuardRef.current = {
    active: isLiveOfflineGame || isLiveOnlineGame,
    currentUrl: currentFullUrl,
    kind: isLiveOfflineGame ? 'offline' : isLiveOnlineGame ? 'online' : null,
  };

  // Sync browser Back / Forward (popstate) with route; guard active matches against accidental Back-swipe
  useEffect(() => {
    const handlePopState = () => {
      const nextLoc = readBrowserLocation();
      const nextFullUrl = `${nextLoc.pathname}${nextLoc.search}`;
      const guard = liveGameGuardRef.current;

      if (guard.active && nextFullUrl !== guard.currentUrl) {
        window.history.pushState({}, '', guard.currentUrl);
        pendingLeaveTargetRef.current = nextFullUrl;
        setLeaveConfirmOpen(true);
        return;
      }

      const nextRoute = parseRoute(nextLoc.pathname, nextLoc.search);
      setLocationState(nextLoc);
      if (
        roomCodeRef.current &&
        nextRoute.kind !== 'online-room' &&
        nextRoute.kind !== 'profile'
      ) {
        void teardownOnlineSession();
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [teardownOnlineSession]);

  const handleConfirmLeaveMatch = useCallback(() => {
    const target = pendingLeaveTargetRef.current || '/';
    const kind = liveGameGuardRef.current.kind;
    pendingLeaveTargetRef.current = null;
    setLeaveConfirmOpen(false);
    if (kind === 'offline') {
      exitOfflineMatch();
    } else if (kind === 'online') {
      void teardownOnlineSession();
    }
    replaceUrl(target);
  }, [exitOfflineMatch, teardownOnlineSession, replaceUrl]);

  const handleCancelLeaveMatch = useCallback(() => {
    pendingLeaveTargetRef.current = null;
    setLeaveConfirmOpen(false);
  }, []);

  // If user navigated away from offline-game (e.g. Browser Back), clean up offline match state
  useEffect(() => {
    if (route.kind !== 'offline-game' && offlineGame) {
      exitOfflineMatch();
    }
  }, [route.kind, offlineGame, exitOfflineMatch]);

  // If user directly opened or refreshed /play/<mode>/game without an active offline game,
  // redirect cleanly to setup dialog with the exact same URL settings preserved
  useEffect(() => {
    if (route.kind === 'offline-game' && !offlineGame) {
      replaceUrl(
        buildRouteUrl({
          kind: 'offline-setup',
          mode: route.mode,
          settings: route.settings,
        }),
      );
    }
  }, [route, offlineGame, replaceUrl]);

  // Sync URL when an online room is created, joined, or transitions to playing
  useEffect(() => {
    if (!room || !user) return;
    const isPlaying = room.status === 'playing' && Boolean(room.game);
    const targetUrl = buildRouteUrl({
      kind: 'online-room',
      code: room.code,
      playing: isPlaying,
    });
    if (route.kind === 'online-lobby') {
      pushUrl(targetUrl);
    } else if (route.kind === 'online-room') {
      if (route.code !== room.code || route.playing !== isPlaying) {
        replaceUrl(targetUrl);
      }
    }
  }, [room, user, route, pushUrl, replaceUrl]);

  // Auth guard for protected routes (/online/*, /profile/*)
  useEffect(() => {
    if (authStatus === 'initializing') return;
    const requiresAuth =
      route.kind === 'online-lobby' ||
      route.kind === 'online-room' ||
      route.kind === 'profile';
    if (requiresAuth && !user) {
      replaceUrl(
        buildRouteUrl({
          kind: 'auth',
          mode: 'login',
          token: '',
          next: currentFullUrl,
        }),
      );
    }
  }, [authStatus, route.kind, user, currentFullUrl, replaceUrl]);

  // Auto-join room when visiting a shareable /online/room/:code URL while signed in
  useEffect(() => {
    if (authStatus !== 'authenticated' || !user) return;
    if (route.kind !== 'online-room') {
      attemptedJoinCodeRef.current = null;
      return;
    }
    if (room && room.code === route.code) {
      attemptedJoinCodeRef.current = route.code;
      return;
    }
    if (!room && !onlineBusy && attemptedJoinCodeRef.current !== route.code) {
      attemptedJoinCodeRef.current = route.code;
      void handleOnlineJoin(route.code);
    }
  }, [authStatus, user, route, room, onlineBusy, handleOnlineJoin]);

  // Silently check existing online session on mount (returns 200 null when anonymous — no 401 console error)
  useEffect(() => {
    void authApi
      .getSession()
      .then(async (profile) => {
        if (profile) {
          setUser(profile);
          setAuthStatus('authenticated');
          const restored = await restoreSavedRoom();
          if (restored) {
            const currentRoute = parseRoute(
              window.location.pathname,
              window.location.search,
            );
            // If user landed on home, lobby, or this same room, sync URL to restored room
            if (
              currentRoute.kind === 'home' ||
              currentRoute.kind === 'online-lobby' ||
              (currentRoute.kind === 'online-room' && currentRoute.code === restored.code)
            ) {
              const target = buildRouteUrl({
                kind: 'online-room',
                code: restored.code,
                playing: restored.status === 'playing' && Boolean(restored.game),
              });
              replaceUrl(target);
            }
          }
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
  }, [restoreSavedRoom, replaceUrl]);

  const rememberBackgroundForModal = useCallback(() => {
    if (route.kind === 'home' || route.kind === 'seo' || route.kind === 'online-lobby' || route.kind === 'online-room') {
      setModalReturnUrl(currentFullUrl);
    }
  }, [route.kind, currentFullUrl]);

  const handleCloseModal = useCallback(() => {
    const returnTo = modalReturnUrl || '/';
    // If return target requires auth and user isn't logged in, fall back to '/'
    const parsedReturn = parseRoute(splitUrl(returnTo).pathname, splitUrl(returnTo).search);
    if (
      !user &&
      (parsedReturn.kind === 'online-lobby' ||
        parsedReturn.kind === 'online-room' ||
        parsedReturn.kind === 'profile')
    ) {
      pushUrl('/');
      return;
    }
    pushUrl(returnTo);
  }, [modalReturnUrl, user, pushUrl]);

  const handleOpenOfflineSetup = (mode: OfflineMode) => {
    soundFx.click();
    rememberBackgroundForModal();
    setSetupMounted(true);
    pushUrl(
      buildRouteUrl({
        kind: 'offline-setup',
        mode,
        settings: DEFAULT_OFFLINE_SETTINGS,
      }),
    );
  };

  const handleOfflineSettingsChange = useCallback(
    (mode: OfflineMode, settings: OfflineQuerySettings) => {
      setLastSetupSettings(settings);
      replaceUrl(buildRouteUrl({ kind: 'offline-setup', mode, settings }));
    },
    [replaceUrl],
  );

  const handleStartOfflineMatch = (config: OfflineSetupConfig) => {
    const settings: OfflineQuerySettings = {
      teamMode: Boolean(config.teamMode),
      tokensToWin: config.tokensToWin ?? 4,
      playerCount: config.teamMode ? 4 : config.playerCount,
      humanColor: config.humanColor ?? 'red',
    };
    setLastSetupMode(config.mode);
    setLastSetupSettings(settings);
    startOfflineMatch(config);
    pushUrl(buildRouteUrl({ kind: 'offline-game', mode: config.mode, settings }));
  };

  const handleExitOfflineMatch = () => {
    exitOfflineMatch();
    pushUrl('/');
  };

  const handlePlayOnlineTap = () => {
    soundFx.click();
    setOnlineError('');
    if (authStatus === 'initializing') return;
    const onlineUrl = buildRouteUrl({
      kind: 'online-lobby',
      tab: 'create',
      settings: lastOnlineCreateSettings,
    });
    if (user) {
      pushUrl(onlineUrl);
    } else {
      rememberBackgroundForModal();
      setAuthMounted(true);
      pushUrl(
        buildRouteUrl({
          kind: 'auth',
          mode: 'login',
          token: '',
          next: onlineUrl,
        }),
      );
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
    rememberBackgroundForModal();
    setAuthMounted(true);
    pushUrl(
      buildRouteUrl({
        kind: 'auth',
        mode: 'login',
        token: '',
        next: null,
      }),
    );
  };

  const handleAuthModeChange = useCallback(
    (mode: AuthRouteMode) => {
      const next = route.kind === 'auth' ? route.next : null;
      const token = route.kind === 'auth' && (mode === 'verify' || mode === 'reset') ? route.token : '';
      replaceUrl(buildRouteUrl({ kind: 'auth', mode, token, next }));
    },
    [route, replaceUrl],
  );

  const handleOpenProfile = () => {
    rememberBackgroundForModal();
    setProfileMounted(true);
    pushUrl(buildRouteUrl({ kind: 'profile', section: 'overview' }));
  };

  const handleProfileSectionChange = useCallback(
    (section: ProfileSection) => {
      pushUrl(buildRouteUrl({ kind: 'profile', section }));
    },
    [pushUrl],
  );

  const handleAuthSuccess = (authedUser: IUser) => {
    setUser(authedUser);
    setAuthStatus('authenticated');
    setOnlineError('');
    const nextUrl = route.kind === 'auth' ? route.next : null;
    if (nextUrl) {
      replaceUrl(nextUrl);
    } else {
      handleCloseModal();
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
    setModalReturnUrl('/');
    pushUrl('/');
    if (serverLogoutFailed) {
      flashBanner('Signed out locally — server session revocation could not be confirmed');
    }
  };

  const handleOnlineTabChange = useCallback(
    (tab: OnlineLobbyTab) => {
      if (tab === 'create') {
        pushUrl(
          buildRouteUrl({
            kind: 'online-lobby',
            tab: 'create',
            settings: lastOnlineCreateSettings,
          }),
        );
      } else {
        pushUrl(buildRouteUrl({ kind: 'online-lobby', tab: 'join', code: '' }));
      }
    },
    [pushUrl, lastOnlineCreateSettings],
  );

  const handleOnlineCreateSettingsChange = useCallback(
    (settings: OnlineCreateSettings) => {
      setLastOnlineCreateSettings(settings);
      replaceUrl(buildRouteUrl({ kind: 'online-lobby', tab: 'create', settings }));
    },
    [replaceUrl],
  );

  const handleOnlineJoinCodeChange = useCallback(
    (rawCode: string) => {
      const code = sanitizeRoomCode(rawCode);
      replaceUrl(buildRouteUrl({ kind: 'online-lobby', tab: 'join', code }));
    },
    [replaceUrl],
  );

  const setupOpen = route.kind === 'offline-setup';
  const setupMode = route.kind === 'offline-setup' ? route.mode : lastSetupMode;
  const setupSettings = route.kind === 'offline-setup' ? route.settings : lastSetupSettings;

  const authOpen = route.kind === 'auth';
  const authInitialMode: AuthRouteMode = route.kind === 'auth' ? route.mode : 'login';
  const authInitialToken = route.kind === 'auth' ? route.token : '';

  const profileOpen = route.kind === 'profile' && Boolean(user);
  const profileSection: ProfileSection = route.kind === 'profile' ? route.section : 'overview';

  const sharedHomeModals = (
    <Suspense fallback={null}>
      {setupMounted && (
        <OfflineSetupDialog
          open={setupOpen}
          initialMode={setupMode}
          initialSettings={setupSettings}
          onSettingsChange={(settings) => handleOfflineSettingsChange(setupMode, settings)}
          onClose={handleCloseModal}
          onStartMatch={handleStartOfflineMatch}
        />
      )}

      {authMounted && (
        <AuthModal
          open={authOpen}
          initialMode={authInitialMode}
          initialToken={authInitialToken}
          onModeChange={handleAuthModeChange}
          onClose={handleCloseModal}
          onSuccess={handleAuthSuccess}
        />
      )}

      {profileMounted && (
        <ProfileModal
          open={profileOpen}
          user={user}
          section={profileSection}
          onSectionChange={handleProfileSectionChange}
          onClose={handleCloseModal}
          onUserUpdated={setUser}
          onLogout={() => void handleLogout()}
        />
      )}
    </Suspense>
  );

  const settingsModalNode = settingsMounted ? (
    <Suspense fallback={null}>
      <SettingsModal
        open={settingsOpen}
        onClose={handleCloseSettings}
        themePref={themePref}
        onChangeTheme={handleChangeTheme}
        audioSettings={audioSettings}
        onUpdateAudio={handleUpdateAudio}
      />
    </Suspense>
  ) : null;

  const leaveMatchConfirmModal = leaveConfirmOpen ? (
    <Suspense fallback={null}>
      <MotionModal
        open={leaveConfirmOpen}
        onClose={handleCancelLeaveMatch}
        labelledBy="leave-match-heading"
        className="setup-dialog"
      >
        <div className="dialog-head">
          <h2 id="leave-match-heading">Leave Active Match?</h2>
          <button
            type="button"
            className="icon-close-btn"
            onClick={handleCancelLeaveMatch}
            aria-label="Close"
          >
            ✕
          </button>
        </div>
        <p className="team-hint" style={{ marginBottom: 16 }}>
          {liveGameGuardRef.current.kind === 'online'
            ? 'Leaving now will disconnect you from the current online room.'
            : 'Your current offline match progress will be lost.'}
        </p>
        <div className="profile-inline-actions">
          <button
            type="button"
            className="btn-gold btn-compact-gold"
            onClick={handleCancelLeaveMatch}
          >
            Stay in Match
          </button>
          <button
            type="button"
            className="btn-danger-outline btn-compact-outline"
            onClick={handleConfirmLeaveMatch}
          >
            Leave Match
          </button>
        </div>
      </MotionModal>
    </Suspense>
  ) : null;

  // Active Offline Game Table
  if (route.kind === 'offline-game' && offlineGame) {
    return (
      <Suspense fallback={<div className="screen-shell game-shell" aria-busy="true" />}>
        <GameTableScreen
          isOfflineScreen={true}
          activeGame={offlineGame}
          room={null}
          user={user}
          lastOfflineConfig={lastOfflineConfig}
          isRolling={isOfflineRolling}
          isAnimatingMove={isAnimatingMove}
          onlineBusy={false}
          opponentRollingColor={null}
          lastDiceByColor={lastDiceByColor}
          secondsLeft={null}
          connectionStatus="disconnected"
          bannerText={bannerText}
          soundOn={soundOn}
          onToggleSound={toggleSound}
          onOpenSettings={handleOpenSettings}
          onExit={handleExitOfflineMatch}
          onPlayAgainOffline={handleStartOfflineMatch}
          onRoll={triggerOfflineRoll}
          onMove={executeOfflineMove}
          onAnimatingChange={setIsAnimatingMove}
          onReconnect={() => {}}
          onFlashBanner={flashBanner}
        />
        {leaveMatchConfirmModal}
        {settingsModalNode}
      </Suspense>
    );
  }

  // Active Online Game Table
  if (route.kind === 'online-room' && route.playing && room?.game && user) {
    return (
      <Suspense fallback={<div className="screen-shell game-shell" aria-busy="true" />}>
        <GameTableScreen
          isOfflineScreen={false}
          activeGame={room.game}
          room={room}
          user={user}
          lastOfflineConfig={lastOfflineConfig}
          isRolling={isOnlineRolling}
          isAnimatingMove={isAnimatingMove}
          onlineBusy={onlineBusy}
          opponentRollingColor={opponentRollingColor}
          lastDiceByColor={lastDiceByColor}
          secondsLeft={secondsLeft}
          connectionStatus={connectionStatus}
          bannerText={bannerText}
          soundOn={soundOn}
          onToggleSound={toggleSound}
          onOpenSettings={handleOpenSettings}
          onExit={() => void handleOnlineLeave()}
          onPlayAgainOffline={handleStartOfflineMatch}
          onRoll={() => void handleOnlineRoll()}
          onMove={(tokenId) => void handleOnlineMove(tokenId)}
          onAnimatingChange={setIsAnimatingMove}
          onReconnect={() => realtimeClient.reconnectNow()}
          onFlashBanner={flashBanner}
        />
        {leaveMatchConfirmModal}
        {settingsModalNode}
      </Suspense>
    );
  }

  // Online Lobby or Waiting Room (and Profile modal opened over Online Lobby)
  if (
    user &&
    (route.kind === 'online-lobby' || route.kind === 'online-room' || isProfileOverOnline)
  ) {
    const lobbyTab: OnlineLobbyTab =
      route.kind === 'online-lobby' ? route.tab : 'create';
    const lobbyCreateSettings: OnlineCreateSettings =
      route.kind === 'online-lobby' && route.tab === 'create'
        ? route.settings
        : lastOnlineCreateSettings;
    const lobbyJoinCode =
      route.kind === 'online-lobby' && route.tab === 'join' ? route.code : '';

    return (
      <Suspense fallback={<div className="screen-shell" aria-busy="true" />}>
        <OnlineLobby
          user={user}
          room={room}
          busy={onlineBusy}
          error={onlineError}
          initialTab={lobbyTab}
          initialCreateSettings={lobbyCreateSettings}
          initialJoinCode={lobbyJoinCode}
          onTabChange={handleOnlineTabChange}
          onCreateSettingsChange={handleOnlineCreateSettingsChange}
          onJoinCodeChange={handleOnlineJoinCodeChange}
          connectionStatus={connectionStatus}
          onReconnect={() => realtimeClient.reconnectNow()}
          onCreateRoom={(options) => void handleOnlineCreate(options)}
          onJoinRoom={(code) => void handleOnlineJoin(code)}
          onStartRoom={() => void handleOnlineStart()}
          onLeaveRoom={() => void handleOnlineLeave()}
          onBackHome={handleBackHomeFromLobby}
          onOpenProfile={handleOpenProfile}
          onOpenSettings={handleOpenSettings}
          onLogout={() => void handleLogout()}
        />
        {profileMounted && (
          <ProfileModal
            open={profileOpen}
            user={user}
            section={profileSection}
            onSectionChange={handleProfileSectionChange}
            onClose={handleCloseModal}
            onUserUpdated={setUser}
            onLogout={() => void handleLogout()}
          />
        )}
        {settingsModalNode}
      </Suspense>
    );
  }

  // SEO Landing Page (or modal opened on top of an SEO Landing Page)
  const backgroundPathname = splitUrl(modalReturnUrl).pathname;
  const activeSeoPath =
    route.kind === 'seo'
      ? route.path
      : (route.kind === 'offline-setup' || route.kind === 'auth' || route.kind === 'profile') &&
          isSeoRoutePath(backgroundPathname)
        ? backgroundPathname
        : null;

  if (activeSeoPath) {
    return (
      <Suspense fallback={<div className="screen-shell home-shell" aria-busy="true" />}>
        <SeoLandingPage
          page={SEO_PAGES[activeSeoPath]}
          onNavigate={navigateTo}
          onPlayAction={handleSeoPlayAction}
        >
          {sharedHomeModals}
          {settingsModalNode}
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
      onOpenSettings={handleOpenSettings}
      onOpenLogin={handleOpenLogin}
      onOpenProfile={handleOpenProfile}
      onLogout={() => void handleLogout()}
      onPlayOnline={handlePlayOnlineTap}
      onOpenOfflineSetup={handleOpenOfflineSetup}
      onNavigate={navigateTo}
    >
      {sharedHomeModals}
      {settingsModalNode}
    </HomeScreen>
  );
}

export default App;
