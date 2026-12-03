import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { createChatBubbleVariants } from '../../animations/index.js';
import { COLOR_PALETTE } from '../../constants/colors.js';
import { Dice3D, PawnSvg } from '../../game/index.js';
import { VoiceControls } from './VoiceControls.js';
import type {
  ChatNotificationBubble,
  GamePlayer,
  GameType,
  PlayerColor,
  TokensToWin,
} from '../../types.js';

export interface PlayerTrayVoiceProps {
  isSelf: boolean;
  micOn: boolean;
  micBusy?: boolean;
  speakerOn: boolean;
  isSpeaking: boolean;
  onToggleMic?: () => void;
  onToggleSpeaker: () => void;
}

interface PlayerTrayProps {
  gameType?: GameType;
  color: PlayerColor;
  align: 'left' | 'right';
  rowPosition?: 'top' | 'bottom';
  player?: GamePlayer;
  isTurn: boolean;
  canRoll: boolean;
  rolling: boolean;
  diceValue: number | null;
  landingMs?: number | null;
  finishProgress: number;
  tokensToWin?: TokensToWin;
  teamMode?: boolean;
  isAssisting?: boolean;
  secondsLeft: number | null;
  showTimer: boolean;
  chatBubble?: ChatNotificationBubble | null;
  onChatBubbleClick?: () => void;
  voice?: PlayerTrayVoiceProps | null;
  onRoll: () => void;
}

export const PlayerTray: React.FC<PlayerTrayProps> = ({
  gameType = 'ludo',
  color,
  align,
  rowPosition = 'bottom',
  player,
  isTurn,
  canRoll,
  rolling,
  diceValue,
  landingMs,
  finishProgress,
  tokensToWin = 4,
  teamMode = false,
  isAssisting = false,
  secondsLeft,
  showTimer,
  chatBubble = null,
  onChatBubbleClick,
  voice = null,
  onRoll,
}) => {
  if (!player) {
    return <div className="player-tray player-tray-empty" aria-hidden="true" />;
  }

  const pal = COLOR_PALETTE[color];
  const isSnl = gameType === 'snakes_and_ladders';
  const snlSquare = isSnl ? Math.max(0, player.tokens[0]?.progress ?? 0) : 0;
  const homeCount = player.tokens.filter((t) => t.progress >= finishProgress).length;
  const dotIndices = Array.from({ length: tokensToWin }, (_, i) => i);

  const diceNode = (
    <Dice3D
      value={diceValue}
      rolling={rolling}
      landingMs={landingMs}
      canRoll={canRoll}
      active={isTurn}
      color={color}
      onRoll={onRoll}
    />
  );

  const infoNode = (
    <div className="tray-info">
      <div className="tray-name-row">
        <span className="tray-name">{player.name}</span>
        {teamMode && player.teamId && (
          <span className={`team-badge team-badge-${player.teamId}`}>
            {player.teamId === 1 ? 'T1' : 'T2'}
          </span>
        )}
        {isAssisting && <span className="assist-badge">ASSIST</span>}
        {isTurn && showTimer && secondsLeft !== null && (() => {
          const TURN_SECONDS = 30;
          const clamped = Math.max(0, Math.min(TURN_SECONDS, secondsLeft));
          const progress = clamped / TURN_SECONDS;
          const radius = 11;
          const circumference = 2 * Math.PI * radius;
          const dashOffset = circumference * (1 - progress);
          const isLow = secondsLeft <= 8;
          return (
            <span
              className={`tray-timer-ring ${isLow ? 'low' : ''}`}
              aria-label={`${secondsLeft} seconds left`}
            >
              <svg className="tray-timer-svg" viewBox="0 0 28 28" aria-hidden="true">
                <circle className="tray-timer-track" cx="14" cy="14" r={radius} />
                <circle
                  className="tray-timer-arc"
                  cx="14"
                  cy="14"
                  r={radius}
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                />
              </svg>
              <span className="tray-timer-value">{secondsLeft}</span>
            </span>
          );
        })()}
      </div>
      <div className="tray-sub-row">
        {isSnl ? (
          <div className="tray-snl-progress" aria-label={`Square ${snlSquare} of 100`}>
            <span className="snl-sq-pill">Sq {snlSquare}/100</span>
            <span className="snl-bar-track" aria-hidden="true">
              <span
                className="snl-bar-fill"
                style={{
                  width: `${Math.min(100, snlSquare)}%`,
                  backgroundColor: pal.main,
                }}
              />
            </span>
          </div>
        ) : (
          <div className="tray-home-dots" aria-label={`${homeCount} of ${tokensToWin} home`}>
            {dotIndices.map((i) => (
              <span
                key={i}
                className={`home-dot ${i < homeCount ? 'filled' : ''}`}
                style={{ '--dot-color': pal.main } as React.CSSProperties}
              />
            ))}
          </div>
        )}
        {voice && (
          <VoiceControls
            isSelf={voice.isSelf}
            playerName={player.name}
            micOn={voice.micOn}
            micBusy={voice.micBusy}
            speakerOn={voice.speakerOn}
            isSpeaking={voice.isSpeaking}
            accentColor={pal.main}
            size="tray"
            onToggleMic={voice.onToggleMic}
            onToggleSpeaker={voice.onToggleSpeaker}
          />
        )}
      </div>
    </div>
  );

  const snlDockNode = isSnl ? (
    <span
      className={`snl-tray-dock ${snlSquare === 0 ? 'is-docked' : 'is-deployed'}`}
      data-snl-dock={color}
      aria-label={snlSquare === 0 ? `${player.name} piece ready to enter` : undefined}
      aria-hidden={snlSquare > 0 ? true : undefined}
    >
      {snlSquare === 0 && (
        <svg className="snl-tray-pawn-svg" viewBox="-16 -24 32 34" aria-hidden="true">
          <PawnSvg color={color} scale={0.96} />
        </svg>
      )}
    </span>
  ) : null;

  return (
    <div
      className={`player-tray tray-${align} ${isTurn ? 'tray-active' : ''} ${voice?.isSpeaking ? 'tray-speaking' : ''}`}
      data-tray-color={color}
      style={{ '--tray-color': pal.main } as React.CSSProperties}
    >
      <AnimatePresence mode="wait">
        {chatBubble && (
          <motion.button
            key={chatBubble.id}
            type="button"
            className={`chat-player-bubble chat-bubble-${align} chat-bubble-row-${rowPosition}`}
            style={{ '--bubble-accent': pal.main } as React.CSSProperties}
            onClick={onChatBubbleClick}
            aria-label={`Message from ${player.name}: ${chatBubble.text}`}
            variants={createChatBubbleVariants(rowPosition)}
            initial="hidden"
            animate="visible"
            exit="exit"
          >
            <span className="chat-player-bubble-text">{chatBubble.text}</span>
          </motion.button>
        )}
      </AnimatePresence>
      {align === 'left' ? (
        <>
          {diceNode}
          {infoNode}
          {snlDockNode}
        </>
      ) : (
        <>
          {snlDockNode}
          {infoNode}
          {diceNode}
        </>
      )}
    </div>
  );
};
