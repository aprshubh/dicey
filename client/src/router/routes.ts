import {
  isLegalRoutePath,
  LEGAL_PAGES,
  type LegalRoutePath,
} from '../legal/pages.js';
import { isSeoRoutePath, normalizePathname, type SeoRoutePath } from '../seo/pages.js';
import type { GameType, OfflineMode, PlayerColor, SnlEntryRule, TokensToWin } from '../types.js';

export type AuthRouteMode = 'login' | 'register' | 'verify' | 'forgot' | 'reset';
export type ProfileSection = 'overview' | 'edit-name' | 'change-password' | 'delete-account';
export type OnlineLobbyTab = 'create' | 'join';
export type MatchFormat = 'solo' | '2v2';

export interface OfflineQuerySettings {
  gameType: GameType;
  teamMode: boolean;
  tokensToWin: TokensToWin;
  playerCount: 2 | 3 | 4;
  humanColor: PlayerColor;
  snlEntryRule: SnlEntryRule;
}

export interface OnlineCreateSettings {
  gameType: GameType;
  teamMode: boolean;
  tokensToWin: TokensToWin;
  seats: 2 | 3 | 4;
  snlEntryRule: SnlEntryRule;
}

export type AppRoute =
  | { kind: 'home' }
  | { kind: 'seo'; path: SeoRoutePath }
  | { kind: 'legal'; path: LegalRoutePath }
  | { kind: 'offline-setup'; mode: OfflineMode; settings: OfflineQuerySettings }
  | { kind: 'offline-game'; mode: OfflineMode; settings: OfflineQuerySettings }
  | { kind: 'online-lobby'; tab: 'create'; settings: OnlineCreateSettings }
  | { kind: 'online-lobby'; tab: 'join'; code: string }
  | { kind: 'online-room'; code: string; playing: boolean }
  | { kind: 'auth'; mode: AuthRouteMode; token: string; next: string | null }
  | { kind: 'profile'; section: ProfileSection };

const VALID_COLORS: ReadonlySet<PlayerColor> = new Set(['red', 'green', 'yellow', 'blue']);
const ROOM_CODE_RE = /^[A-Z0-9]{6}$/;

export const DEFAULT_OFFLINE_SETTINGS: OfflineQuerySettings = {
  gameType: 'ludo',
  teamMode: false,
  tokensToWin: 4,
  playerCount: 2,
  humanColor: 'red',
  snlEntryRule: 'classic',
};

export const DEFAULT_ONLINE_CREATE_SETTINGS: OnlineCreateSettings = {
  gameType: 'ludo',
  teamMode: false,
  tokensToWin: 4,
  seats: 4,
  snlEntryRule: 'classic',
};

function parseGameType(raw: string | null): GameType {
  if (raw === 'snakes-and-ladders' || raw === 'snakes_and_ladders' || raw === 'snl') {
    return 'snakes_and_ladders';
  }
  return 'ludo';
}

function parseSnlEntryRule(raw: string | null): SnlEntryRule {
  return raw === 'open-on-six' || raw === 'open_on_six' ? 'open_on_six' : 'classic';
}

function parsePlayerCount(raw: string | null, fallback: 2 | 3 | 4): 2 | 3 | 4 {
  if (raw === '2') return 2;
  if (raw === '3') return 3;
  if (raw === '4') return 4;
  return fallback;
}

function parseTokensToWin(raw: string | null): TokensToWin {
  return raw === '1' ? 1 : 4;
}

function parseTeamMode(raw: string | null): boolean {
  return raw === '2v2' || raw === 'team' || raw === 'teams' || raw === 'true';
}

function parseColor(raw: string | null): PlayerColor {
  if (raw && VALID_COLORS.has(raw as PlayerColor)) {
    return raw as PlayerColor;
  }
  return 'red';
}

export function sanitizeNextPath(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  return trimmed;
}

export function sanitizeRoomCode(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function parseOfflineSettings(params: URLSearchParams): OfflineQuerySettings {
  const gameType = parseGameType(params.get('game'));
  const isSnl = gameType === 'snakes_and_ladders';
  const teamMode = isSnl ? false : parseTeamMode(params.get('format'));
  const tokensToWin = isSnl ? 1 : parseTokensToWin(params.get('win'));
  const playerCount = teamMode ? 4 : parsePlayerCount(params.get('players'), 2);
  const humanColor = parseColor(params.get('color'));
  const snlEntryRule = parseSnlEntryRule(params.get('entry'));
  return { gameType, teamMode, tokensToWin, playerCount, humanColor, snlEntryRule };
}

function parseOnlineCreateSettings(params: URLSearchParams): OnlineCreateSettings {
  const gameType = parseGameType(params.get('game'));
  const isSnl = gameType === 'snakes_and_ladders';
  const teamMode = isSnl ? false : parseTeamMode(params.get('format'));
  const tokensToWin = isSnl ? 1 : parseTokensToWin(params.get('win'));
  const seats = teamMode ? 4 : parsePlayerCount(params.get('players'), 4);
  const snlEntryRule = parseSnlEntryRule(params.get('entry'));
  return { gameType, teamMode, tokensToWin, seats, snlEntryRule };
}

export function parseRoute(pathname: string, search = ''): AppRoute {
  const normalized = normalizePathname(pathname);
  const params = new URLSearchParams(search);

  if (normalized === '/') {
    return { kind: 'home' };
  }

  if (isSeoRoutePath(normalized)) {
    return { kind: 'seo', path: normalized };
  }

  if (isLegalRoutePath(normalized)) {
    return { kind: 'legal', path: normalized };
  }

  // Offline setup & active game routes
  if (normalized === '/play/vs-computer') {
    return {
      kind: 'offline-setup',
      mode: 'vs-computer',
      settings: parseOfflineSettings(params),
    };
  }
  if (normalized === '/play/pass-and-play') {
    return {
      kind: 'offline-setup',
      mode: 'pass-and-play',
      settings: parseOfflineSettings(params),
    };
  }
  if (normalized === '/play/vs-computer/game') {
    return {
      kind: 'offline-game',
      mode: 'vs-computer',
      settings: parseOfflineSettings(params),
    };
  }
  if (normalized === '/play/pass-and-play/game') {
    return {
      kind: 'offline-game',
      mode: 'pass-and-play',
      settings: parseOfflineSettings(params),
    };
  }

  // Online lobby & room routes
  if (normalized === '/online' || normalized === '/online/create') {
    if (normalized === '/online' && params.get('tab') === 'join') {
      return {
        kind: 'online-lobby',
        tab: 'join',
        code: sanitizeRoomCode(params.get('code')),
      };
    }
    return {
      kind: 'online-lobby',
      tab: 'create',
      settings: parseOnlineCreateSettings(params),
    };
  }
  if (normalized === '/online/join') {
    return {
      kind: 'online-lobby',
      tab: 'join',
      code: sanitizeRoomCode(params.get('code')),
    };
  }

  const roomMatch = /^\/online\/room\/([a-zA-Z0-9]+)(\/play)?$/.exec(normalized);
  if (roomMatch) {
    const code = sanitizeRoomCode(roomMatch[1]);
    if (ROOM_CODE_RE.test(code)) {
      return {
        kind: 'online-room',
        code,
        playing: Boolean(roomMatch[2]),
      };
    }
  }

  const mobileJoinMatch = /^\/join\/([a-zA-Z0-9]+)$/.exec(normalized);
  if (mobileJoinMatch) {
    const code = sanitizeRoomCode(mobileJoinMatch[1]);
    if (ROOM_CODE_RE.test(code)) {
      return {
        kind: 'online-room',
        code,
        playing: false,
      };
    }
  }

  // Auth routes
  if (normalized === '/login') {
    return { kind: 'auth', mode: 'login', token: '', next: sanitizeNextPath(params.get('next')) };
  }
  if (normalized === '/register') {
    return { kind: 'auth', mode: 'register', token: '', next: sanitizeNextPath(params.get('next')) };
  }
  if (normalized === '/forgot-password') {
    return { kind: 'auth', mode: 'forgot', token: '', next: sanitizeNextPath(params.get('next')) };
  }
  if (normalized === '/verify-email') {
    return {
      kind: 'auth',
      mode: 'verify',
      token: params.get('token') ?? '',
      next: sanitizeNextPath(params.get('next')),
    };
  }
  if (normalized === '/reset-password') {
    return {
      kind: 'auth',
      mode: 'reset',
      token: params.get('token') ?? '',
      next: sanitizeNextPath(params.get('next')),
    };
  }

  // Profile routes
  if (normalized === '/profile') {
    return { kind: 'profile', section: 'overview' };
  }
  if (normalized === '/profile/edit-name') {
    return { kind: 'profile', section: 'edit-name' };
  }
  if (normalized === '/profile/change-password') {
    return { kind: 'profile', section: 'change-password' };
  }
  if (normalized === '/profile/delete-account') {
    return { kind: 'profile', section: 'delete-account' };
  }

  // Fallback for unknown paths
  return { kind: 'home' };
}

export function isKnownRoute(pathname: string): boolean {
  const normalized = normalizePathname(pathname);
  if (normalized === '/' || isSeoRoutePath(normalized) || isLegalRoutePath(normalized)) return true;
  if (
    normalized === '/play/vs-computer' ||
    normalized === '/play/pass-and-play' ||
    normalized === '/play/vs-computer/game' ||
    normalized === '/play/pass-and-play/game' ||
    normalized === '/online' ||
    normalized === '/online/create' ||
    normalized === '/online/join' ||
    normalized === '/login' ||
    normalized === '/register' ||
    normalized === '/forgot-password' ||
    normalized === '/verify-email' ||
    normalized === '/reset-password' ||
    normalized === '/profile' ||
    normalized === '/profile/edit-name' ||
    normalized === '/profile/change-password' ||
    normalized === '/profile/delete-account'
  ) {
    return true;
  }
  const roomMatch = /^\/online\/room\/([a-zA-Z0-9]+)(\/play)?$/.exec(normalized);
  if (roomMatch && ROOM_CODE_RE.test(sanitizeRoomCode(roomMatch[1]))) return true;
  const mobileJoinMatch = /^\/join\/([a-zA-Z0-9]+)$/.exec(normalized);
  return Boolean(mobileJoinMatch && ROOM_CODE_RE.test(sanitizeRoomCode(mobileJoinMatch[1])));
}

function buildOfflineQuery(mode: OfflineMode, settings: OfflineQuerySettings): string {
  const params = new URLSearchParams();
  if (settings.gameType === 'snakes_and_ladders') {
    params.set('game', 'snakes-and-ladders');
    if (settings.snlEntryRule === 'open_on_six') {
      params.set('entry', 'open-on-six');
    }
  } else {
    if (settings.teamMode) {
      params.set('format', '2v2');
    }
    if (settings.tokensToWin !== DEFAULT_OFFLINE_SETTINGS.tokensToWin) {
      params.set('win', String(settings.tokensToWin));
    }
  }
  if (!settings.teamMode && settings.playerCount !== DEFAULT_OFFLINE_SETTINGS.playerCount) {
    params.set('players', String(settings.playerCount));
  }
  if (mode === 'vs-computer' && settings.humanColor !== DEFAULT_OFFLINE_SETTINGS.humanColor) {
    params.set('color', settings.humanColor);
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

function buildOnlineCreateQuery(settings: OnlineCreateSettings): string {
  const params = new URLSearchParams();
  if (settings.gameType === 'snakes_and_ladders') {
    params.set('game', 'snakes-and-ladders');
    if (settings.snlEntryRule === 'open_on_six') {
      params.set('entry', 'open-on-six');
    }
  } else {
    if (settings.teamMode) {
      params.set('format', '2v2');
    }
    if (settings.tokensToWin !== DEFAULT_ONLINE_CREATE_SETTINGS.tokensToWin) {
      params.set('win', String(settings.tokensToWin));
    }
  }
  if (!settings.teamMode && settings.seats !== DEFAULT_ONLINE_CREATE_SETTINGS.seats) {
    params.set('players', String(settings.seats));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function buildRouteUrl(route: AppRoute): string {
  switch (route.kind) {
    case 'home':
      return '/';
    case 'seo':
      return route.path;
    case 'legal':
      return route.path;
    case 'offline-setup':
      return `/play/${route.mode}${buildOfflineQuery(route.mode, route.settings)}`;
    case 'offline-game':
      return `/play/${route.mode}/game${buildOfflineQuery(route.mode, route.settings)}`;
    case 'online-lobby':
      if (route.tab === 'create') {
        return `/online/create${buildOnlineCreateQuery(route.settings)}`;
      }
      return route.code ? `/online/join?code=${encodeURIComponent(route.code)}` : '/online/join';
    case 'online-room': {
      const code = sanitizeRoomCode(route.code);
      return route.playing ? `/online/room/${code}/play` : `/online/room/${code}`;
    }
    case 'auth': {
      const pathByMode: Record<AuthRouteMode, string> = {
        login: '/login',
        register: '/register',
        forgot: '/forgot-password',
        verify: '/verify-email',
        reset: '/reset-password',
      };
      const params = new URLSearchParams();
      if (route.token && (route.mode === 'verify' || route.mode === 'reset')) {
        params.set('token', route.token);
      }
      if (route.next) {
        params.set('next', route.next);
      }
      const qs = params.toString();
      return qs ? `${pathByMode[route.mode]}?${qs}` : pathByMode[route.mode];
    }
    case 'profile':
      if (route.section === 'edit-name') return '/profile/edit-name';
      if (route.section === 'change-password') return '/profile/change-password';
      if (route.section === 'delete-account') return '/profile/delete-account';
      return '/profile';
  }
}

export function getRouteTitle(route: AppRoute): string | null {
  switch (route.kind) {
    case 'home':
    case 'seo':
      return null; // handled by applySeoMeta
    case 'legal':
      return LEGAL_PAGES[route.path].title;
    case 'offline-setup':
      return route.mode === 'vs-computer'
        ? 'Setup: Play vs Computer | Dicey'
        : 'Setup: Pass & Play | Dicey';
    case 'offline-game':
      return route.mode === 'vs-computer'
        ? 'Playing vs Computer | Dicey'
        : 'Pass & Play Match | Dicey';
    case 'online-lobby':
      return route.tab === 'join' ? 'Join Online Room | Dicey' : 'Create Online Room | Dicey';
    case 'online-room':
      return route.playing
        ? `Playing Room ${route.code} | Dicey`
        : `Room ${route.code} Lobby | Dicey`;
    case 'auth': {
      const labels: Record<AuthRouteMode, string> = {
        login: 'Sign In | Dicey',
        register: 'Create Account | Dicey',
        forgot: 'Forgot Password | Dicey',
        verify: 'Verify Email | Dicey',
        reset: 'Reset Password | Dicey',
      };
      return labels[route.mode];
    }
    case 'profile': {
      if (route.section === 'edit-name') return 'Edit Name — Profile | Dicey';
      if (route.section === 'change-password') return 'Change Password — Profile | Dicey';
      if (route.section === 'delete-account') return 'Delete Account — Profile | Dicey';
      return 'Profile | Dicey';
    }
  }
}
