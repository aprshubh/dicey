import React from 'react';
import { SEO_ROUTE_LIST } from '../seo/pages.js';
import type { GameType, IUser, OfflineMode } from '../types.js';
import { soundFx } from '../audio/index.js';

export type AuthInitStatus = 'initializing' | 'authenticated' | 'unauthenticated' | 'failed';

interface HomeScreenProps {
  user: IUser | null;
  authStatus: AuthInitStatus;
  selectedGame: GameType;
  onSelectGame: (game: GameType) => void;
  soundOn: boolean;
  onToggleSound: () => void;
  onOpenSettings: () => void;
  onOpenLogin: () => void;
  onOpenProfile: () => void;
  onLogout: () => void;
  onPlayOnline: () => void;
  onOpenOfflineSetup: (mode: OfflineMode) => void;
  onNavigate: (path: string) => void;
  children?: React.ReactNode;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  user,
  authStatus,
  selectedGame,
  onSelectGame,
  soundOn,
  onToggleSound,
  onOpenSettings,
  onOpenLogin,
  onOpenProfile,
  onLogout,
  onPlayOnline,
  onOpenOfflineSetup,
  onNavigate,
  children,
}) => {
  const authInitializing = authStatus === 'initializing';

  const handleSeoLinkClick = (event: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    onNavigate(path);
  };

  return (
    <main className="screen-shell home-shell">
      <div className="home-fold">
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
                  onOpenProfile();
                }}
              >
                <span className="mini-avatar">{user.name.charAt(0).toUpperCase()}</span>
                <span className="pill-name">{user.username ? `@${user.username}` : user.name}</span>
              </button>
              <button
                type="button"
                className="top-pill-btn top-pill-muted"
                onClick={() => {
                  soundFx.click();
                  onLogout();
                }}
              >
                Logout
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="top-pill-btn login-pill-btn"
              onClick={onOpenLogin}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
              <span>{authStatus === 'failed' ? 'LOGIN (RETRY)' : 'LOGIN'}</span>
            </button>
          )}
        </div>
        <div className="header-icon-actions">
          <button
            type="button"
            className="icon-pill-btn"
            onClick={() => {
              soundFx.click();
              onOpenSettings();
            }}
            aria-label="Open theme and audio settings"
            title="Theme & Sound Settings"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
          <button
            type="button"
            className="icon-pill-btn"
            onClick={onToggleSound}
            aria-label={soundOn ? 'Mute all audio' : 'Unmute all audio'}
            title={soundOn ? 'Mute all audio' : 'Unmute all audio'}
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
        </div>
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
            <p className="brand-sub">
              {selectedGame === 'snakes_and_ladders'
                ? 'CLIMB HIGH. DODGE THE BITE.'
                : 'DROP A 6 OR CRY.'}
            </p>
          </div>
        </div>

        <div className="game-switcher" role="group" aria-label="Select game">
          <button
            type="button"
            className={`game-switch-btn ${selectedGame === 'ludo' ? 'active' : ''}`}
            aria-pressed={selectedGame === 'ludo'}
            onClick={() => {
              soundFx.click();
              onSelectGame('ludo');
            }}
          >
            <span className="game-switch-title">LUDO</span>
            <span className="game-switch-sub">Classic · 2v2</span>
          </button>
          <button
            type="button"
            className={`game-switch-btn ${selectedGame === 'snakes_and_ladders' ? 'active' : ''}`}
            aria-pressed={selectedGame === 'snakes_and_ladders'}
            onClick={() => {
              soundFx.click();
              onSelectGame('snakes_and_ladders');
            }}
          >
            <span className="game-switch-title">SNAKES &amp; LADDERS</span>
            <span className="game-switch-sub">1–100 · Saamp Seedhi</span>
          </button>
        </div>
      </section>

      <nav className="mode-bento" aria-label="Game modes">
        <button
          type="button"
          className="bento-hero mode-online"
          onClick={onPlayOnline}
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
            onClick={() => onOpenOfflineSetup('vs-computer')}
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
            onClick={() => onOpenOfflineSetup('pass-and-play')}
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
      </div>

      <section className="home-seo" aria-labelledby="about-dicey-heading">
        <div className="seo-card">
          <h2 id="about-dicey-heading" className="seo-heading">
            Play Ludo Online Free on Dicey
          </h2>
          <p className="seo-copy">
            Dicey is a fast, free browser Ludo game with zero downloads. Host a private online
            room with a 6-character invite code for 2 to 4 friends, practice offline against smart
            AI bots, or share one device in Hot Seat (Pass &amp; Play) mode.
          </p>
        </div>

        <div className="seo-grid">
          <article className="seo-mini-card">
            <h3>Online Private Rooms</h3>
            <p>
              Create or join real-time multiplayer Ludo rooms with friends on mobile or desktop.
            </p>
          </article>
          <article className="seo-mini-card">
            <h3>Play vs Computer</h3>
            <p>
              Jump into instant offline Ludo matches against AI bots with no sign-up required.
            </p>
          </article>
          <article className="seo-mini-card">
            <h3>Pass &amp; Play (Hot Seat)</h3>
            <p>
              Play classic 2 to 4 player Ludo together on a single phone, tablet, or laptop.
            </p>
          </article>
        </div>

        <div className="seo-card">
          <h2 className="seo-heading">Quick Ludo Rules &amp; FAQ</h2>
          <div className="seo-faq-list">
            <details className="seo-faq-item">
              <summary>Can I play Ludo online without downloading an app?</summary>
              <p>
                Yes. Dicey runs straight in your browser on Android, iOS, and desktop with no
                installation needed.
              </p>
            </details>
            <details className="seo-faq-item">
              <summary>How do I invite friends to a private Ludo room?</summary>
              <p>
                Tap Play Online, sign in, and create a room to get a 6-character room code. Share
                the code with up to 3 friends to start playing immediately.
              </p>
            </details>
            <details className="seo-faq-item">
              <summary>How do you win a match of Ludo?</summary>
              <p>
                Roll a 6 to bring a token out of your yard, move clockwise around the board while
                using star safe tiles for protection, and be the first player to get all 4 tokens
                into the center home triangle.
              </p>
            </details>
          </div>
        </div>
        <div className="seo-card">
          <h2 className="seo-heading">Guides &amp; Dedicated Modes</h2>
          <nav className="seo-guide-links" aria-label="Dicey Ludo guides and modes">
            {SEO_ROUTE_LIST.map((page) => (
              <a
                key={page.path}
                href={page.path}
                className="seo-guide-chip"
                onClick={(event) => handleSeoLinkClick(event, page.path)}
              >
                {page.navLabel}
              </a>
            ))}
          </nav>
        </div>
      </section>

      {children}
    </main>
  );
};
