import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  OFFLINE_FINISH_PROGRESS,
  OFFLINE_TRACK_LENGTH,
  getOfflineLegalTokenIds,
  type OfflineSetupConfig,
} from '../engine/offlineLudo.js';
import { bannerVariants, victoryCardVariants } from '../animations/index.js';
import { soundFx } from '../audio/index.js';
import { HomeDice } from '../components/home/HomeDice.js';
import { PlayerTray, type PlayerTrayVoiceProps } from '../components/hud/PlayerTray.js';
import { RoomChatPanel } from '../components/hud/RoomChatPanel.js';
import { Modal } from '../components/ui/Modal.js';
import { COLOR_PALETTE } from '../constants/colors.js';
import { BOARD_PERSPECTIVE, LudoBoard, SNL_BOARD_SIZE, SnlBoard, legalMovesForOnline } from '../game/index.js';
import type { RoomChatState } from '../hooks/useRoomChat.js';
import type { OnlineDiceRoll } from '../hooks/useOnlineRoom.js';
import type { RoomVoiceState } from '../hooks/useRoomVoice.js';
import type {
  GamePlayer,
  GameState,
  IUser,
  PlayerColor,
  RealtimeConnectionStatus,
  RoomDocument,
} from '../types.js';

interface GameTableScreenProps {
  isOfflineScreen: boolean;
  activeGame: GameState | null;
  room: RoomDocument | null;
  user: IUser | null;
  lastOfflineConfig: OfflineSetupConfig | null;
  isRolling: boolean;
  onlineRoll?: OnlineDiceRoll | null;
  isAnimatingMove: boolean;
  onlineBusy: boolean;
  opponentRollingColor: PlayerColor | null;
  lastDiceByColor: Partial<Record<PlayerColor, number>>;
  secondsLeft: number | null;
  connectionStatus: RealtimeConnectionStatus;
  bannerText: string | null;
  soundOn: boolean;
  chat?: RoomChatState | null;
  voice?: RoomVoiceState | null;
  onBlockPlayer?: (player: { id: string; name: string }) => void;
  onToggleSound: () => void;
  onOpenSettings: () => void;
  onExit: () => void;
  onPlayAgainOffline: (config: OfflineSetupConfig) => void;
  onRematchOnline?: () => void;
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
  onlineRoll,
  isAnimatingMove,
  onlineBusy,
  opponentRollingColor,
  lastDiceByColor,
  secondsLeft,
  connectionStatus,
  bannerText,
  soundOn,
  chat = null,
  voice = null,
  onBlockPlayer,
  onToggleSound,
  onOpenSettings,
  onExit,
  onPlayAgainOffline,
  onRematchOnline,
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
      chat &&
      room &&
      room.status !== 'finished' &&
      activeGame?.phase !== 'finished',
  );

  const isVoiceAvailable = Boolean(
    !isOfflineScreen &&
      voice &&
      room &&
      user &&
      room.status !== 'finished' &&
      activeGame?.phase !== 'finished',
  );

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const gameType = activeGame?.gameType ?? room?.gameType ?? lastOfflineConfig?.gameType ?? 'ludo';
  const isSnl = gameType === 'snakes_and_ladders';
  const trackLength = OFFLINE_TRACK_LENGTH;
  const finishProgress = isSnl ? SNL_BOARD_SIZE : OFFLINE_FINISH_PROGRESS;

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

  const renderTraySlot = (color: PlayerColor, align: 'left' | 'right', rowPosition: 'top' | 'bottom') => {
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
    const ownOnlineRoll = onlineRoll?.color === color ? onlineRoll : undefined;
    const rolling = (isOfflineScreen ? isTurn && isRolling : !!ownOnlineRoll) ||
      (!isOfflineScreen && opponentRollingColor === color);

    const trayVoice: PlayerTrayVoiceProps | null =
      isVoiceAvailable && voice && player && user && !voice.isBlocked(player.id)
        ? (() => {
            const isSelf = player.id === user.id;
            return {
              isSelf,
              micOn: isSelf ? voice.micOn : Boolean(voice.remoteMicByUserId[player.id]),
              micBusy: isSelf ? voice.micBusy : false,
              speakerOn: isSelf
                ? voice.speakerOn
                : voice.speakerOn && !voice.mutedPeers[player.id],
              isSpeaking: Boolean(voice.speakingByUserId[player.id]),
              onToggleMic: isSelf ? () => void voice.toggleMic() : undefined,
              onToggleSpeaker: isSelf
                ? voice.toggleSpeaker
                : () => voice.togglePeerMute(player.id),
            };
          })()
        : null;

    return (
      <PlayerTray
        gameType={gameType}
        color={color}
        align={align}
        rowPosition={rowPosition}
        player={player}
        isTurn={isTurn}
        canRoll={canRollForColor(color)}
        rolling={rolling}
        diceValue={diceValue}
        landingMs={ownOnlineRoll?.landingMs}
        finishProgress={finishProgress}
        tokensToWin={activeGame?.tokensToWin ?? 4}
        teamMode={Boolean(activeGame?.teamMode)}
        isAssisting={isAssisting}
        secondsLeft={secondsLeft}
        showTimer={!isOfflineScreen}
        chatBubble={
          isChatAvailable && chat && player ? chat.bubblesByPlayerId[player.id] ?? null : null
        }
        onChatBubbleClick={chat?.openChat}
        voice={trayVoice}
        onRoll={onRoll}
      />
    );
  };

  const isMatchFinished = activeGame?.phase === 'finished';

  const winnerPlayer = useMemo(() => {
    if (!activeGame || !isMatchFinished) return null;
    if (activeGame.winnerId) {
      const byId = activeGame.players.find((p) => p.id === activeGame.winnerId);
      if (byId) return byId;
    }
    if (activeGame.teamMode && activeGame.winnerTeamId) {
      const byTeam = activeGame.players.find((p) => p.teamId === activeGame.winnerTeamId);
      if (byTeam) return byTeam;
    }
    return (
      activeGame.players.find((p) => p.finishRank === 1) ??
      activeGame.players[0] ??
      null
    );
  }, [activeGame, isMatchFinished]);

  const winningTeamPlayers =
    isMatchFinished && activeGame?.teamMode && activeGame.winnerTeamId
      ? activeGame.players.filter((p) => p.teamId === activeGame.winnerTeamId)
      : [];

  const standings = useMemo(() => {
    if (!activeGame || !isMatchFinished) return [];
    return [...activeGame.players].sort((a, b) => {
      const aWon = activeGame.teamMode && activeGame.winnerTeamId
        ? a.teamId === activeGame.winnerTeamId
        : a.id === winnerPlayer?.id;
      const bWon = activeGame.teamMode && activeGame.winnerTeamId
        ? b.teamId === activeGame.winnerTeamId
        : b.id === winnerPlayer?.id;
      if (aWon !== bWon) return aWon ? -1 : 1;

      const aRank = a.finishRank ?? 50;
      const bRank = b.finishRank ?? 50;
      if (aRank !== bRank) return aRank - bRank;

      const aHome = a.tokens.filter((t) => t.progress >= finishProgress).length;
      const bHome = b.tokens.filter((t) => t.progress >= finishProgress).length;
      if (aHome !== bHome) return bHome - aHome;

      const aProg = a.tokens.reduce((sum, t) => sum + Math.max(0, t.progress), 0);
      const bProg = b.tokens.reduce((sum, t) => sum + Math.max(0, t.progress), 0);
      return bProg - aProg;
    });
  }, [activeGame, isMatchFinished, winnerPlayer?.id, finishProgress]);

  const showWinnerModal = Boolean(
    isMatchFinished && winnerPlayer && !isAnimatingMove && !isRolling,
  );

  const celebratedGameIdRef = useRef<string | null>(null);
  useEffect(() => {
    const gameId = activeGame?.id ?? null;
    if (showWinnerModal && gameId && celebratedGameIdRef.current !== gameId) {
      celebratedGameIdRef.current = gameId;
      soundFx.win();
    } else if (!isMatchFinished) {
      celebratedGameIdRef.current = null;
    }
  }, [showWinnerModal, isMatchFinished, activeGame?.id]);

  const confettiPieces = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => ({
        id: i,
        left: `${(i * 3.7 + (i % 3) * 2.1) % 98}%`,
        delay: `${(i % 7) * 0.14}s`,
        duration: `${2.2 + (i % 5) * 0.35}s`,
        color: ['#c8ff00', '#ff5c6c', '#22a7f2', '#ffc933', '#2ec971'][i % 5],
        rot: `${(i * 37) % 360}deg`,
        size: i % 3 === 0 ? 10 : 7,
      })),
    [],
  );

  const modeSummary = isSnl
    ? [
        'SNAKES & LADDERS',
        activeGame?.snlEntryRule === 'open_on_six' ? 'OPEN ON 6' : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : [
        activeGame?.teamMode ? '2v2' : null,
        activeGame?.tokensToWin === 1 ? '1 GOTI' : null,
      ]
        .filter(Boolean)
        .join(' · ');

  return (
    <MotionConfig reducedMotion="user">
    <main className="screen-shell game-shell">
      <div className="game-bg-decor" aria-hidden="true">
        <span className="game-bg-blob" />
        <div className="home-landscape game-landscape">
          <div className="home-landscape-art">
            <span className="game-wave-spark" />
            <span className="home-rays" />
            <HomeDice />
          </div>
        </div>
      </div>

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
          {isChatAvailable && chat && (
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

          {isVoiceAvailable && voice?.playbackBlocked && voice.speakerOn && (
            <button
              type="button"
              className="top-pill-btn lobby-voice-status is-blocked"
              onClick={() => {
                soundFx.click();
                voice.unlockAudio();
              }}
            >
              Tap to Enable Audio
            </button>
          )}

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
          {renderTraySlot(boardCorners.topLeft, 'left', 'top')}
          {renderTraySlot(boardCorners.topRight, 'right', 'top')}
        </div>

        {/* Center Board + Floating Banner */}
        <div className="board-stage">
          {activeGame && (
            isSnl ? (
              <SnlBoard
                game={activeGame}
                isDiceRolling={isRolling || (!isOfflineScreen && opponentRollingColor !== null)}
                onAnimatingChange={onAnimatingChange}
              />
            ) : (
              <LudoBoard
                game={activeGame}
                legal={legalMoves}
                disabled={isRolling || isAnimatingMove || (!isOfflineScreen && onlineBusy)}
                trackLength={trackLength}
                perspectiveColor={perspectiveColor}
                onMove={onMove}
                onAnimatingChange={onAnimatingChange}
              />
            )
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
          {renderTraySlot(boardCorners.bottomLeft, 'left', 'bottom')}
          {renderTraySlot(boardCorners.bottomRight, 'right', 'bottom')}
        </div>
      </section>

      {/* Ephemeral Room Chat Panel (online active matches only) */}
      {isChatAvailable && chat && (
        <RoomChatPanel
          open={chat.isOpen}
          roomId={room?.id ?? null}
          messages={chat.messages}
          currentUserId={user?.id ?? null}
          error={chat.chatError}
          disabled={connectionStatus !== 'connected'}
          draft={chat.draft}
          onDraftChange={chat.setDraft}
          sending={chat.sending}
          onClose={chat.closeChat}
          onSend={chat.sendMessage}
          onBlockPlayer={onBlockPlayer}
        />
      )}

      {/* Winner Celebration Overlay */}
      <Modal
        open={showWinnerModal}
        dismissible={false}
        ariaLabel="Match finished"
        className="winner-card"
        backdropClassName="winner-backdrop"
        cardVariants={victoryCardVariants}
      >
        {winnerPlayer && (
          <>
            <div className="confetti-layer" aria-hidden="true">
              {confettiPieces.map((piece) => (
                <span
                  key={piece.id}
                  className="confetti-piece"
                  style={
                    {
                      left: piece.left,
                      animationDelay: piece.delay,
                      animationDuration: piece.duration,
                      '--confetti-color': piece.color,
                      '--confetti-rot': piece.rot,
                      '--confetti-size': `${piece.size}px`,
                    } as React.CSSProperties
                  }
                />
              ))}
            </div>

            <div
              className="winner-crown"
              style={{ '--win-accent': COLOR_PALETTE[winnerPlayer.color].main } as React.CSSProperties}
              aria-hidden="true"
            >
              <svg width="42" height="42" viewBox="0 0 24 24" fill="#c8ff00" stroke="#111114" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14" />
              </svg>
            </div>
            <p className="winner-kicker">
              {activeGame?.teamMode && activeGame.winnerTeamId ? 'TEAM VICTORY' : 'CHAMPION'}
            </p>
            <h2
              className="winner-name"
              style={{ '--win-accent': COLOR_PALETTE[winnerPlayer.color].main } as React.CSSProperties}
            >
              {activeGame?.teamMode && activeGame.winnerTeamId
                ? `${activeGame.winnerTeamId === 1 ? 'Team A' : 'Team B'} Won!`
                : `${winnerPlayer.name} Won!`}
            </h2>
            {winningTeamPlayers.length > 0 ? (
              <p className="winner-subtitle">
                {winningTeamPlayers.map((p) => p.name).join(' & ')}
              </p>
            ) : (
              <p className="winner-subtitle">
                {COLOR_PALETTE[winnerPlayer.color].label} takes the crown!
              </p>
            )}

            {standings.length > 0 && (
              <ol className="winner-standings" aria-label="Final standings">
                {standings.map((player, idx) => {
                  const homeCount = player.tokens.filter((t) => t.progress >= finishProgress).length;
                  const targetCount = activeGame?.tokensToWin ?? 4;
                  const isWinnerRow = idx === 0 || (
                    Boolean(activeGame?.teamMode && activeGame.winnerTeamId) &&
                    player.teamId === activeGame?.winnerTeamId
                  );
                  return (
                    <li
                      key={player.id}
                      className={`winner-standing-row ${isWinnerRow ? 'is-winner' : ''}`}
                    >
                      <span className="standing-rank">#{idx + 1}</span>
                      <span
                        className="standing-dot"
                        style={{ background: COLOR_PALETTE[player.color].main }}
                        aria-hidden="true"
                      />
                      <span className="standing-name">{player.name}</span>
                      <span className="standing-score">
                        {isWinnerRow
                          ? 'WINNER'
                          : isSnl
                            ? `Sq ${Math.max(0, player.tokens[0]?.progress ?? 0)}/100`
                            : `${homeCount}/${targetCount} Home`}
                      </span>
                    </li>
                  );
                })}
              </ol>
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
              {!isOfflineScreen && room && onRematchOnline && (() => {
                const forfeitedIds = new Set(
                  (room.game?.players ?? []).filter((p) => p.finishRank === 99).map((p) => p.id),
                );
                const eligiblePlayers = room.players.filter((p) => !forfeitedIds.has(p.id));
                const requiredCount = room.teamMode ? 4 : 2;
                if (eligiblePlayers.length < requiredCount || (user && forfeitedIds.has(user.id))) {
                  return null;
                }
                const votes = (room.rematchVotes ?? []).filter((id) =>
                  eligiblePlayers.some((p) => p.id === id),
                );
                const hasVoted = Boolean(user && votes.includes(user.id));
                return (
                  <button
                    type="button"
                    className="btn-gold btn-full"
                    disabled={onlineBusy || hasVoted}
                    onClick={onRematchOnline}
                  >
                    {hasVoted
                      ? `Waiting for Rematch (${votes.length}/${eligiblePlayers.length})`
                      : votes.length > 0
                        ? `Accept Rematch (${votes.length}/${eligiblePlayers.length})`
                        : 'Rematch'}
                  </button>
                );
              })()}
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
