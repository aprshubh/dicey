import React, { useCallback, useEffect, useRef, useState } from 'react';
import { HOME_FAQS, SEO_ROUTE_LIST } from '../seo/pages.js';
import type { GameType, IUser, OfflineMode } from '../types.js';
import { soundFx } from '../audio/index.js';
import { HomeDice } from '../components/home/HomeDice.js';

export type AuthInitStatus = 'initializing' | 'authenticated' | 'unauthenticated' | 'failed';
type RulesTab = 'ludo' | 'snl' | 'info';

let supportsDisplayTransitionCache: boolean | undefined;

/**
 * Reliably probes discrete `display` transition support (Firefox 129+ parses
 * `transition-behavior: allow-discrete` without actually transitioning `display`).
 */
function canTransitionDisplay(): boolean {
  if (supportsDisplayTransitionCache !== undefined) return supportsDisplayTransitionCache;
  if (
    typeof window === 'undefined' ||
    !window.CSS?.supports?.('transition-behavior', 'allow-discrete') ||
    !document.body
  ) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  const initialDisplay = window.getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransitionCache =
    initialDisplay === 'block' && window.getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransitionCache;
}

function supportsTopLayerExit(): boolean {
  return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
}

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
  onOpenFriends?: () => void;
  friendsBadgeCount?: number;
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
  onOpenFriends,
  friendsBadgeCount = 0,
  onLogout,
  onPlayOnline,
  onOpenOfflineSetup,
  onNavigate,
  children,
}) => {
  const authInitializing = authStatus === 'initializing';
  const rulesDialogRef = useRef<HTMLDialogElement | null>(null);
  const [rulesTab, setRulesTab] = useState<RulesTab>(
    selectedGame === 'snakes_and_ladders' ? 'snl' : 'ludo',
  );

  const closeRulesDialog = useCallback(async (playClick = true) => {
    const dialog = rulesDialogRef.current;
    if (!dialog?.open || dialog.hasAttribute('data-closing')) return;
    if (playClick) soundFx.click();

    if (!supportsTopLayerExit()) {
      dialog.setAttribute('data-closing', '');
      const animations = dialog.getAnimations({ subtree: true });
      if (animations.length > 0) {
        await Promise.race([
          Promise.allSettled(animations.map((a) => a.finished)),
          new Promise<void>((resolve) => window.setTimeout(resolve, 2000)),
        ]);
      }
      if (!dialog.hasAttribute('data-closing')) return;
      dialog.removeAttribute('data-closing');
    }

    if (dialog.open) {
      dialog.close();
    }
  }, []);

  // Route native cancel (Esc / closedby light dismiss) and Safari light-dismiss fallback
  // through closeRulesDialog so exit animations run smoothly across all browsers.
  useEffect(() => {
    const dialog = rulesDialogRef.current;
    if (!dialog) return;

    const onCancel = (event: Event) => {
      if (!supportsTopLayerExit()) {
        event.preventDefault();
        void closeRulesDialog(false);
      }
    };
    dialog.addEventListener('cancel', onCancel);

    if ('closedBy' in HTMLDialogElement.prototype) {
      return () => {
        dialog.removeEventListener('cancel', onCancel);
      };
    }

    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        void closeRulesDialog(false);
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('cancel', onCancel);
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [closeRulesDialog]);

  const openRulesDialog = () => {
    soundFx.click();
    setRulesTab(selectedGame === 'snakes_and_ladders' ? 'snl' : 'ludo');
    const dialog = rulesDialogRef.current;
    if (dialog) {
      dialog.removeAttribute('data-closing');
      if (!dialog.open) {
        dialog.showModal();
      }
    }
  };

  const handleSeoLinkClick = (event: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    rulesDialogRef.current?.removeAttribute('data-closing');
    rulesDialogRef.current?.close();
    onNavigate(path);
  };

  const isSnl = selectedGame === 'snakes_and_ladders';

  return (
    <main className="screen-shell home-shell dicey-home">
      <div className="home-fold">
        <div className="home-landscape" aria-hidden="true">
          <div className="home-landscape-art">
            <span className="home-rays" />
            <HomeDice />
          </div>
        </div>
        <header className="home-header">
          <div className="brand-lockup">
            <img className="brand-emblem" src="/home/brand.png" alt="" width="96" height="96" />
            <h1 className="brand-title">Dicey<span className="home-rays" aria-hidden="true" /></h1>
          </div>

          <div className="header-icon-actions">
            {user && (
              <button
                type="button"
                className="top-pill-btn top-pill-muted home-logout-pill"
                onClick={() => {
                  soundFx.click();
                  onLogout();
                }}
              >
                Logout
              </button>
            )}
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

        <div className="home-stage">
          <section className="home-picker-section" aria-labelledby="pick-game-heading">
            <div className="home-section-head">
              <h2 id="pick-game-heading" className="home-section-title">
                Pick a game<span className="home-rays" aria-hidden="true" />
              </h2>
            </div>

            <div className="game-switcher" role="radiogroup" aria-label="Select game">
              <button
                type="button"
                role="radio"
                aria-checked={selectedGame === 'ludo'}
                className={`game-switch-btn ${selectedGame === 'ludo' ? 'active' : ''}`}
                onClick={() => {
                  soundFx.click();
                  onSelectGame('ludo');
                }}
              >
                <span className="game-switch-copy">
                  <span className="game-switch-title">Ludo</span>
                  <span className="game-switch-sub">Race your pawns</span>
                </span>
                <svg className="game-switch-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={selectedGame === 'snakes_and_ladders'}
                className={`game-switch-btn ${selectedGame === 'snakes_and_ladders' ? 'active' : ''}`}
                onClick={() => {
                  soundFx.click();
                  onSelectGame('snakes_and_ladders');
                }}
              >
                <span className="game-switch-copy">
                  <span className="game-switch-title">Snakes &amp; Ladders</span>
                  <span className="game-switch-sub">Climb to 100</span>
                </span>
                <svg className="game-switch-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m9 18 6-6-6-6" />
                </svg>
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
              <div className="bento-hero-main">
                <div className="bento-hero-top">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mode-arrow">
                    <path d="M5 19 19 5M5 5h14v14" />
                  </svg>
                </div>
                <div className="bento-hero-copy">
                  <strong>Play online</strong>
                  <span>
                    {authInitializing
                      ? 'Restoring session…'
                      : authStatus === 'failed'
                        ? 'Session check failed · Tap to sign in'
                        : 'Create or join a room'}
                  </span>
                </div>
              </div>
              <div className="bento-hero-art" aria-hidden="true">
                <img
                  src={isSnl ? '/home/preview-snl.png' : '/home/preview-ludo.png'}
                  alt=""
                  width="520"
                  height="390"
                />
                <span className="home-rays" />
                <span className="hero-spark hero-spark-top" />
                <span className="hero-spark hero-spark-bottom" />
              </div>
            </button>

            <section className="home-offline-section" aria-labelledby="play-offline-heading">
              <div className="home-section-head">
                <h2 id="play-offline-heading" className="home-section-title">
                  Play offline<span className="home-rays" aria-hidden="true" />
                </h2>
              </div>
              <div className="bento-row">
                <button
                  type="button"
                  className="bento-tile mode-computer"
                  onClick={() => onOpenOfflineSetup('vs-computer')}
                >
                  <span className="mode-icon" aria-hidden="true">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="11" width="18" height="10" rx="2" fill="#ffca41" />
                      <circle cx="12" cy="5" r="2" />
                      <path d="M12 7v4" />
                      <line x1="8" y1="16" x2="8.01" y2="16" />
                      <line x1="16" y1="16" x2="16.01" y2="16" />
                    </svg>
                  </span>
                  <svg className="mode-watermark" viewBox="0 0 48 48" aria-hidden="true">
                    <path fillRule="evenodd" d="M9 11c-4 2-6 7-7 17-1 8 3 12 8 10 3-1 6-5 8-6h12c2 1 5 5 8 6 5 2 9-2 8-10-1-10-3-15-7-17-5-3-25-3-30 0Zm5 6a2 2 0 0 1 2 2v2h2a2 2 0 0 1 0 4h-2v2a2 2 0 0 1-4 0v-2h-2a2 2 0 0 1 0-4h2v-2a2 2 0 0 1 2-2Zm20 0a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6Zm0 9a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6Zm-4.5-4.5a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6Zm9 0a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6Z" />
                  </svg>
                  <span className="bento-tile-footer">
                    <span className="bento-tile-copy">
                      <strong>Vs. computer</strong>
                      <span>Play against bots</span>
                    </span>
                    <span className="bento-tile-chevron" aria-hidden="true">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="m9 18 6-6-6-6" />
                      </svg>
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  className="bento-tile mode-local"
                  onClick={() => onOpenOfflineSetup('pass-and-play')}
                >
                  <span className="mode-icon" aria-hidden="true">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                      <circle cx="9" cy="7" r="4" />
                      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                    </svg>
                  </span>
                  <svg className="mode-watermark" viewBox="0 0 48 48" aria-hidden="true">
                    <circle cx="16" cy="15" r="8" />
                    <circle cx="35" cy="12" r="7" />
                    <path d="M2 41v-3a14 14 0 0 1 28 0v3H2Zm31-7a17 17 0 0 0-6-10 12 12 0 0 1 20 9v1H33Z" />
                  </svg>
                  <span className="bento-tile-footer">
                    <span className="bento-tile-copy">
                      <strong>Pass &amp; play</strong>
                      <span>Share this device</span>
                    </span>
                    <span className="bento-tile-chevron" aria-hidden="true">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="m9 18 6-6-6-6" />
                      </svg>
                    </span>
                  </span>
                </button>
              </div>
            </section>
          </nav>

          <div className="home-utility-dock">
            {authInitializing ? (
              <span className="utility-dock-btn utility-dock-muted" role="status" aria-live="polite">
                <span className="utility-dock-label">Session…</span>
              </span>
            ) : user ? (
              <button
                type="button"
                className="utility-dock-btn"
                onClick={() => {
                  soundFx.click();
                  onOpenProfile();
                }}
              >
                <span className="mini-avatar">{user.name.charAt(0).toUpperCase()}</span>
                <span className="utility-dock-label">{user.name}</span>
              </button>
            ) : (
              <button
                type="button"
                className="utility-dock-btn utility-dock-accent"
                onClick={onOpenLogin}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
                <span className="utility-dock-label">
                  {authStatus === 'failed' ? 'Retry Login' : 'Sign in'}
                </span>
              </button>
            )}

            {onOpenFriends && (
              <button
                type="button"
                className="utility-dock-btn"
                onClick={() => {
                  soundFx.click();
                  if (user) {
                    onOpenFriends();
                  } else {
                    onOpenLogin();
                  }
                }}
                aria-label="Open friends list"
              >
                <span className="utility-icon-wrap" aria-hidden="true">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
                  {friendsBadgeCount > 0 && (
                    <span className="chat-unread-badge">
                      {friendsBadgeCount > 9 ? '9+' : friendsBadgeCount}
                    </span>
                  )}
                </span>
                <span className="utility-dock-label">Friends</span>
              </button>
            )}

            <button
              type="button"
              className="utility-dock-btn"
              onClick={openRulesDialog}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
              </svg>
              <span className="utility-dock-label">Rules</span>
            </button>
          </div>
        </div>
      </div>

      <dialog
        ref={rulesDialogRef}
        className="rules-dialog"
        aria-labelledby="rules-dialog-title"
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div className="dialog-head">
          <h1 id="rules-dialog-title" className="rules-dialog-title">
            Rules &amp; Game Guide
          </h1>
          <button
            type="button"
            className="icon-close-btn"
            onClick={() => void closeRulesDialog(true)}
            aria-label="Close rules dialog"
          >
            ✕
          </button>
        </div>

        <div className="segmented-tabs segmented-tabs-3" role="tablist" aria-label="Rules sections">
          <button
            type="button"
            role="tab"
            aria-selected={rulesTab === 'ludo'}
            className={`seg-tab ${rulesTab === 'ludo' ? 'active' : ''}`}
            onClick={() => {
              soundFx.click();
              setRulesTab('ludo');
            }}
          >
            Ludo
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rulesTab === 'snl'}
            className={`seg-tab ${rulesTab === 'snl' ? 'active' : ''}`}
            onClick={() => {
              soundFx.click();
              setRulesTab('snl');
            }}
          >
            Snakes
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rulesTab === 'info'}
            className={`seg-tab ${rulesTab === 'info' ? 'active' : ''}`}
            onClick={() => {
              soundFx.click();
              setRulesTab('info');
            }}
          >
            FAQ
          </button>
        </div>

        <div className="rules-dialog-body">
          {rulesTab === 'ludo' && (
            <div className="rules-list-card">
              <h2 className="seo-heading">Ludo Rules</h2>
              <ul className="seo-bullet-list">
                <li><strong>Roll a 6 to Enter:</strong> Roll a 6 to bring a token out of your home yard onto your starting square.</li>
                <li><strong>Bonus Rolls:</strong> Earn an extra roll on a 6, when you capture an opponent&apos;s token, or when your token reaches the center Home.</li>
                <li><strong>Three 6s Forfeit:</strong> Rolling three 6s in a row forfeits the third move and passes the turn.</li>
                <li><strong>Safe Star Squares:</strong> Tokens on starred squares and colored start tiles cannot be captured.</li>
                <li><strong>Win Condition:</strong> Race all 4 tokens (or 1 token in Quick 1-Goti mode) into the center triangle. In 2v2 Teams, both teammates must finish.</li>
              </ul>
            </div>
          )}

          {rulesTab === 'snl' && (
            <div className="rules-list-card">
              <h2 className="seo-heading">Snakes &amp; Ladders (Saamp Seedhi)</h2>
              <ul className="seo-bullet-list">
                <li><strong>Race 1 to 100:</strong> Roll the die to climb from square 1 to 100 along the numbered zig-zag path.</li>
                <li><strong>Ladders &amp; Snakes:</strong> Land at the base of a ladder to climb straight up; land on a snake&apos;s head to slide down to its tail.</li>
                <li><strong>Entry Rules:</strong> In Classic mode you enter on any roll; in Open-on-6 mode you need a 1 or 6 to enter the board.</li>
                <li><strong>Bonus Roll on 6:</strong> Rolling a 6 grants another turn, but three consecutive 6s forfeit your turn.</li>
                <li><strong>Exact Finish:</strong> You must roll the exact number needed to land on square 100 to win.</li>
              </ul>
            </div>
          )}

          {rulesTab === 'info' && (
            <div className="rules-info-stack">
              <div className="seo-card">
                <h2 className="seo-heading">About Dicey</h2>
                <p className="seo-copy">
                  Dicey is a fast, free browser board-game arcade with zero downloads and no coin
                  paywalls. Play online multiplayer Ludo or Snakes &amp; Ladders with live room chat,
                  challenge smart offline AI bots, or share one device in Hot Seat.
                </p>
              </div>

              <div className="seo-card">
                <h2 className="seo-heading">Frequently Asked Questions</h2>
                <div className="seo-faq-list">
                  {HOME_FAQS.map((faq) => (
                    <details key={faq.question} className="seo-faq-item">
                      <summary>{faq.question}</summary>
                      <p>{faq.answer}</p>
                    </details>
                  ))}
                </div>
              </div>

              <div className="seo-card">
                <h2 className="seo-heading">Explore Modes &amp; Guides</h2>
                <nav className="seo-guide-links" aria-label="Dicey Ludo and Snakes and Ladders guides">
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
            </div>
          )}
        </div>
      </dialog>

      {children}
    </main>
  );
};
