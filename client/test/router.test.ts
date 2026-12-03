import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRouteUrl,
  getRouteTitle,
  isKnownRoute,
  parseRoute,
  sanitizeNextPath,
  sanitizeRoomCode,
} from '../src/router/routes.js';

test('parses home and SEO routes accurately', () => {
  assert.deepEqual(parseRoute('/'), { kind: 'home' });
  assert.deepEqual(parseRoute('/ludo-online-multiplayer'), {
    kind: 'seo',
    path: '/ludo-online-multiplayer',
  });
  assert.deepEqual(parseRoute('/ludo-game-with-chat/'), {
    kind: 'seo',
    path: '/ludo-game-with-chat',
  });
  assert.deepEqual(parseRoute('/ludo-rules/'), { kind: 'seo', path: '/ludo-rules' });
  assert.deepEqual(parseRoute('/ludo-rules-in-hindi'), {
    kind: 'seo',
    path: '/ludo-rules-in-hindi',
  });
  assert.equal(isKnownRoute('/ludo-online-multiplayer'), true);
  assert.equal(isKnownRoute('/ludo-game-with-chat'), true);
  assert.equal(isKnownRoute('/play-ludo-with-friends'), true);
  assert.deepEqual(parseRoute('/snakes-and-ladders-online'), {
    kind: 'seo',
    path: '/snakes-and-ladders-online',
  });
  assert.deepEqual(parseRoute('/saamp-seedhi-game-online/'), {
    kind: 'seo',
    path: '/saamp-seedhi-game-online',
  });
  assert.deepEqual(parseRoute('/chutes-and-ladders-online'), {
    kind: 'seo',
    path: '/chutes-and-ladders-online',
  });
  assert.equal(isKnownRoute('/snakes-and-ladders-online'), true);
  assert.equal(isKnownRoute('/saamp-seedhi-game-online'), true);
  assert.equal(isKnownRoute('/chutes-and-ladders-online'), true);
  assert.equal(isKnownRoute('/does-not-exist'), false);
  assert.deepEqual(parseRoute('/does-not-exist'), { kind: 'home' });
});

test('parses and serializes offline setup and game routes with clean non-default settings', () => {
  const defaultVsComputer = parseRoute('/play/vs-computer');
  assert.deepEqual(defaultVsComputer, {
    kind: 'offline-setup',
    mode: 'vs-computer',
    settings: {
      gameType: 'ludo',
      teamMode: false,
      tokensToWin: 4,
      playerCount: 2,
      humanColor: 'red',
      snlEntryRule: 'classic',
    },
  });
  // Default settings produce a clean URL with no noisy query params
  assert.equal(buildRouteUrl(defaultVsComputer), '/play/vs-computer');

  const parsed = parseRoute('/play/vs-computer', '?format=2v2&win=1&players=2&color=green');
  assert.deepEqual(parsed, {
    kind: 'offline-setup',
    mode: 'vs-computer',
    settings: {
      gameType: 'ludo',
      teamMode: true,
      tokensToWin: 1,
      playerCount: 4, // forced to 4 in 2v2 mode
      humanColor: 'green',
      snlEntryRule: 'classic',
    },
  });
  assert.equal(buildRouteUrl(parsed), '/play/vs-computer?format=2v2&win=1&color=green');

  const passAndPlay = parseRoute('/play/pass-and-play/game', '?format=solo&win=4&players=3');
  assert.deepEqual(passAndPlay, {
    kind: 'offline-game',
    mode: 'pass-and-play',
    settings: {
      gameType: 'ludo',
      teamMode: false,
      tokensToWin: 4,
      playerCount: 3,
      humanColor: 'red',
      snlEntryRule: 'classic',
    },
  });
  assert.equal(buildRouteUrl(passAndPlay), '/play/pass-and-play/game?players=3');

  const snlOffline = parseRoute(
    '/play/vs-computer',
    '?game=snakes-and-ladders&entry=open-on-six&players=3&color=blue',
  );
  assert.deepEqual(snlOffline, {
    kind: 'offline-setup',
    mode: 'vs-computer',
    settings: {
      gameType: 'snakes_and_ladders',
      teamMode: false,
      tokensToWin: 1,
      playerCount: 3,
      humanColor: 'blue',
      snlEntryRule: 'open_on_six',
    },
  });
  assert.equal(
    buildRouteUrl(snlOffline),
    '/play/vs-computer?game=snakes-and-ladders&entry=open-on-six&players=3&color=blue',
  );
});

test('parses and serializes online lobby and shareable room routes', () => {
  const defaultCreate = parseRoute('/online/create');
  assert.equal(buildRouteUrl(defaultCreate), '/online/create');

  const create = parseRoute('/online/create', '?format=2v2&win=1');
  assert.deepEqual(create, {
    kind: 'online-lobby',
    tab: 'create',
    settings: {
      gameType: 'ludo',
      teamMode: true,
      tokensToWin: 1,
      seats: 4,
      snlEntryRule: 'classic',
    },
  });
  assert.equal(buildRouteUrl(create), '/online/create?format=2v2&win=1');

  const createSnl = parseRoute('/online/create', '?game=snakes-and-ladders&entry=open-on-six&players=2');
  assert.deepEqual(createSnl, {
    kind: 'online-lobby',
    tab: 'create',
    settings: {
      gameType: 'snakes_and_ladders',
      teamMode: false,
      tokensToWin: 1,
      seats: 2,
      snlEntryRule: 'open_on_six',
    },
  });
  assert.equal(
    buildRouteUrl(createSnl),
    '/online/create?game=snakes-and-ladders&entry=open-on-six&players=2',
  );

  const join = parseRoute('/online/join', '?code=a1b2c3');
  assert.deepEqual(join, {
    kind: 'online-lobby',
    tab: 'join',
    code: 'A1B2C3',
  });
  assert.equal(buildRouteUrl(join), '/online/join?code=A1B2C3');

  const roomLobby = parseRoute('/online/room/ab12cd');
  assert.deepEqual(roomLobby, {
    kind: 'online-room',
    code: 'AB12CD',
    playing: false,
  });
  assert.equal(buildRouteUrl(roomLobby), '/online/room/AB12CD');

  const roomPlay = parseRoute('/online/room/AB12CD/play');
  assert.deepEqual(roomPlay, {
    kind: 'online-room',
    code: 'AB12CD',
    playing: true,
  });
  assert.equal(buildRouteUrl(roomPlay), '/online/room/AB12CD/play');

  // Invalid room codes fall back to home
  assert.equal(isKnownRoute('/online/room/SHORT'), false);
  assert.deepEqual(parseRoute('/online/room/SHORT'), { kind: 'home' });
});

test('parses and serializes auth and profile routes safely', () => {
  const login = parseRoute('/login', '?next=%2Fonline%2Froom%2FA1B2C3');
  assert.deepEqual(login, {
    kind: 'auth',
    mode: 'login',
    token: '',
    next: '/online/room/A1B2C3',
  });
  assert.equal(buildRouteUrl(login), '/login?next=%2Fonline%2Froom%2FA1B2C3');

  // Prevent open-redirect next parameter
  assert.equal(sanitizeNextPath('https://evil.com'), null);
  assert.equal(sanitizeNextPath('//evil.com'), null);
  assert.equal(sanitizeNextPath('/profile'), '/profile');

  const verify = parseRoute('/verify-email', '?token=123456');
  assert.deepEqual(verify, {
    kind: 'auth',
    mode: 'verify',
    token: '123456',
    next: null,
  });
  assert.equal(buildRouteUrl(verify), '/verify-email?token=123456');

  assert.deepEqual(parseRoute('/profile'), { kind: 'profile', section: 'overview' });
  assert.deepEqual(parseRoute('/profile/edit-name'), { kind: 'profile', section: 'edit-name' });
  assert.deepEqual(parseRoute('/profile/change-password'), {
    kind: 'profile',
    section: 'change-password',
  });
  assert.equal(buildRouteUrl({ kind: 'profile', section: 'edit-name' }), '/profile/edit-name');
});

test('generates appropriate titles and sanitizes room codes', () => {
  assert.equal(getRouteTitle({ kind: 'home' }), null);
  assert.equal(getRouteTitle({ kind: 'seo', path: '/ludo-rules' }), null);
  assert.equal(
    getRouteTitle({ kind: 'online-room', code: 'A1B2C3', playing: true }),
    'Playing Room A1B2C3 | Dicey',
  );
  assert.equal(
    getRouteTitle({ kind: 'profile', section: 'change-password' }),
    'Change Password — Profile | Dicey',
  );
  assert.equal(sanitizeRoomCode('a1-b2 c3!'), 'A1B2C3');
});

test('parses legal pages and mobile /join/:code invite links', () => {
  assert.deepEqual(parseRoute('/privacy'), { kind: 'legal', path: '/privacy' });
  assert.deepEqual(parseRoute('/terms/'), { kind: 'legal', path: '/terms' });
  assert.deepEqual(parseRoute('/delete-account'), { kind: 'legal', path: '/delete-account' });
  assert.equal(isKnownRoute('/privacy'), true);
  assert.equal(isKnownRoute('/terms'), true);
  assert.equal(isKnownRoute('/delete-account'), true);
  assert.equal(buildRouteUrl({ kind: 'legal', path: '/privacy' }), '/privacy');
  assert.equal(getRouteTitle({ kind: 'legal', path: '/privacy' }), 'Privacy Policy | Dicey');

  assert.deepEqual(parseRoute('/join/ab12cd'), {
    kind: 'online-room',
    code: 'AB12CD',
    playing: false,
  });
  assert.equal(isKnownRoute('/join/AB12CD'), true);
  assert.equal(isKnownRoute('/join/SHORT'), false);
});
