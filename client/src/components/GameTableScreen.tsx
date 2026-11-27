import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  OFFLINE_FINISH_PROGRESS,
  OFFLINE_TRACK_LENGTH,
  getOfflineLegalTokenIds,
  type OfflineSetupConfig,
} from '../engine/offlineLudo.js';
import { Modal, bannerVariants, victoryCardVariants } from '../motion/index.js';
import { useRoomChat } from '../hooks/useRoomChat.js';
import type {
  GamePlayer,
  GameState,
  IUser,
  PlayerColor,
  RealtimeConnectionStatus,
  RoomDocument,
} from '../types.js';
import { soundFx } from '../utils/sound.js';
import {
  BOARD_PERSPECTIVE,
  COLOR_PALETTE,
  LudoBoard,
  legalMovesForOnline,
} from './LudoBoard.js';
import { PlayerTray } from './PlayerTray.js';
import { RoomChatPanel } from './RoomChatPanel.js';

interface GameTableScreenProps {
  isOfflineScreen: boolean;
  activeGame: GameState | null;
  room: RoomDocument | null;
  user: IUser | null;
  lastOfflineConfig: OfflineSetupConfig | null;
  isRolling: boolean;
  isAnimatingMove: boolean;
  onlineBusy: boolean;
  opponentRollingColor: PlayerColor | null;
  lastDiceByColor: Partial<Record<PlayerColor, number>>;
  secondsLeft: number | null;
  connectionStatus: RealtimeConnectionStatus;
  bannerText: string | null;
  soundOn: boolean;
  onToggleSound: () => void;
  onOpenSettings: () => void;
  onExit: () => void;
  onPlayAgainOffline: (config: OfflineSetupConfig) => void;
  onRoll: () => void;
  onMove: (tokenId: string) => void;
  onAnimatingChange: (animating: boolean) => void;
  onReconnect: () => void;
  onFlashBanner: (msg: string) => void;
}

export const GameTableScreen: React.FC<GameTableScreenProps> = ({
  isOfflineScreen,
  activeGame,
  room,
  user,
  lastOfflineConfig,
  isRolling,
  isAnimatingMove,
  onlineBusy,
  opponentRollingColor,
  lastDiceByColor,
  secondsLeft,
  connectionStatus,
  bannerText,
  soundOn,
  onToggleSound,
  onOpenSettings,
  onExit,
  onPlayAgainOffline,
  onRoll,
  onMove,
  onAnimatingChange,
  onReconnect,
  onFlashBanner,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);

  const isChatAvailable = Boolean(
    !isOfflineScreen &&
      room &&
      room.status !== 'finished' &&
      activeGame?.phase !== 'finished',
  );

  const chat = useRoomChat({
    room,
    user,
    enabled: isChatAvailable,
  });

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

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
      if (
        currentPlayer?.isBot ||
        activeGame.phase !== 'awaiting_move' ||
        activeGame.diceValue === null
      ) {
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

  const renderTraySlot = (color: PlayerColor, align: 'left' | 'right') => {
    const player: GamePlayer | undefined = activeGame?.players.find((p) => p.color === color);
    const isTurn = Boolean(
      player && currentPlayer?.id === player.id && activeGame?.phase !== 'finished',
    );
    const isAssisting = Boolean(
      activeGame?.teamMode && player && player.finishRank === 1 && activeGame.phase !== 'finished',
    );
    const diceValue =
      isTurn && activeGame && activeGame.diceValue !== null
        ? activeGame.diceValue
        : lastDiceByColor[color] ?? null;
    const rolling = (isTurn && isRolling) || (!isOfflineScreen && opponentRollingColor === color);

    return (
      <PlayerTray
        color={color}
        align={align}
        player={player}
        isTurn={isTurn}
        canRoll={canRollForColor(color)}
        rolling={rolling}
        diceValue={diceValue}
        finishProgress={finishProgress}
        tokensToWin={activeGame?.tokensToWin ?? 4}
        teamMode={Boolean(activeGame?.teamMode)}
        isAssisting={isAssisting}
        secondsLeft={secondsLeft}
        showTimer={!isOfflineScreen}
        chatBubble={
          isChatAvailable && player ? chat.bubblesByPlayerId[player.id] ?? null : null
        }
        onChatBubbleClick={chat.openChat}
        onRoll={onRoll}
      />
    );
  };

  const winnerPlayer =
    activeGame?.phase === 'finished' && activeGame.winnerId
      ? activeGame.players.find((p) => p.id === activeGame.winnerId) ?? null
      : null;

  const winningTeamPlayers =
    activeGame?.phase === 'finished' && activeGame.teamMode && activeGame.winnerTeamId
      ? activeGame.players.filter((p) => p.teamId === activeGame.winnerTeamId)
      : [];

  const modeSummary = [
    activeGame?.teamMode ? '2v2' : null,
    activeGame?.tokensToWin === 1 ? '1 GOTI' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <MotionConfig reducedMotion="user">
    <main className="screen-shell game-shell">
      {/* Compact Top Bar */}
      <header className="compact-topbar">
        <button
          type="button"
          className="top-pill-btn"
          onClick={() => {
            soundFx.click();
            onExit();
          }}
        >
          ← Exit
        </button>

        {isOfflineScreen ? (
          <span className="topbar-title">
            {lastOfflineConfig?.mode === 'vs-computer' ? 'VS COMPUTER' : 'PASS & PLAY'}
            {modeSummary ? ` · ${modeSummary}` : ''}
          </span>
        ) : (
          room && (
            <button
              type="button"
              className="top-pill-btn room-pill-code"
              onClick={async () => {
                if (connectionStatus === 'reconnecting') {
                  onReconnect();
                  return;
                }
                if (!navigator.clipboard?.writeText) {
                  onFlashBanner('Could not copy room code');
                  return;
                }
                try {
                  await navigator.clipboard.writeText(room.code);
                  setCopiedCode(true);
                  if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
                  copiedTimerRef.current = window.setTimeout(() => setCopiedCode(false), 1500);
                } catch {
                  setCopiedCode(false);
                  onFlashBanner('Could not copy room code');
                }
              }}
            >
              {connectionStatus === 'reconnecting'
                ? 'Reconnecting… (Tap to retry)'
                : copiedCode
                  ? 'Copied!'
                  : `Room ${room.code}${modeSummary ? ` · ${modeSummary}` : ''}`}
            </button>
          )
        )}

        <div className="topbar-right-actions">
          {isChatAvailable && (
            <button
              type="button"
              className={`icon-pill-btn chat-toggle-btn ${chat.isOpen ? 'is-open' : ''}`}
              onClick={chat.toggleChat}
              aria-label={chat.isOpen ? 'Close room chat' : 'Open room chat'}
              aria-expanded={chat.isOpen}
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
              {chat.unreadCount > 0 && !chat.isOpen && (
                <span className="chat-unread-badge" aria-label={`${chat.unreadCount} unread messages`}>
                  {chat.unreadCount > 9 ? '9+' : chat.unreadCount}
                </span>
              )}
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

      {/* Main Board Arena */}
      <section className="arena-layout">
        {/* Top Row: Rotated Top-Left & Top-Right */}
        <div className="trays-row">
          {renderTraySlot(boardCorners.topLeft, 'left')}
          {renderTraySlot(boardCorners.topRight, 'right')}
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
              onMove={onMove}
              onAnimatingChange={onAnimatingChange}
            />
          )}

          <AnimatePresence mode="wait">
            {bannerText && (
              <motion.div
                key={bannerText}
                className="event-banner"
                role="status"
                aria-live="polite"
                variants={bannerVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
              >
                {bannerText}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Bottom Row: Rotated Bottom-Left (Your Color!) & Bottom-Right */}
        <div className="trays-row">
          {renderTraySlot(boardCorners.bottomLeft, 'left')}
          {renderTraySlot(boardCorners.bottomRight, 'right')}
        </div>
      </section>

      {/* Ephemeral Room Chat Panel (online active matches only) */}
      {isChatAvailable && (
        <RoomChatPanel
          open={chat.isOpen}
          messages={chat.messages}
          currentUserId={user?.id ?? null}
          error={chat.chatError}
          disabled={connectionStatus !== 'connected'}
          onClose={chat.closeChat}
          onSend={chat.sendMessage}
        />
      )}

      {/* Winner Celebration Overlay */}
      <Modal
        open={Boolean(winnerPlayer)}
        dismissible={false}
        ariaLabel="Match finished"
        className="winner-card"
        cardVariants={victoryCardVariants}
      >
        {winnerPlayer && (
          <>
            <div className="winner-crown" aria-hidden="true">
              <svg width="44" height="44" viewBox="0 0 24 24" fill="#c8ff00" stroke="#111114" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14" />
              </svg>
            </div>
            <p className="winner-kicker">
              {activeGame?.teamMode && activeGame.winnerTeamId ? 'TEAM VICTORY' : 'VICTORY'}
            </p>
            <h2
              className="winner-name"
              style={{ '--win-accent': COLOR_PALETTE[winnerPlayer.color].main } as React.CSSProperties}
            >
              {activeGame?.teamMode && activeGame.winnerTeamId
                ? `${activeGame.winnerTeamId === 1 ? 'Team A' : 'Team B'} Wins!`
                : `${winnerPlayer.name} Wins!`}
            </h2>
            {winningTeamPlayers.length > 0 && (
              <p className="winner-subtitle">
                {winningTeamPlayers.map((p) => p.name).join(' & ')}
              </p>
            )}
            <div className="winner-actions">
              {isOfflineScreen && lastOfflineConfig && (
                <button
                  type="button"
                  className="btn-gold btn-full"
                  onClick={() => onPlayAgainOffline(lastOfflineConfig)}
                >
                  Play Again
                </button>
              )}
              <button
                type="button"
                className="btn-outline btn-full"
                onClick={() => {
                  soundFx.click();
                  onExit();
                }}
              >
                Home
              </button>
            </div>
          </>
        )}
      </Modal>
    </main>
    </MotionConfig>
  );
};
