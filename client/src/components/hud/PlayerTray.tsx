import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { createChatBubbleVariants } from '../../animations/index.js';
import { COLOR_PALETTE } from '../../constants/colors.js';
import { Dice3D } from '../../game/index.js';
import type {
  ChatNotificationBubble,
  GamePlayer,
  GameType,
  PlayerColor,
  TokensToWin,
} from '../../types.js';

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
  finishProgress: number;
  tokensToWin?: TokensToWin;
  teamMode?: boolean;
  isAssisting?: boolean;
  secondsLeft: number | null;
  showTimer: boolean;
  chatBubble?: ChatNotificationBubble | null;
  onChatBubbleClick?: () => void;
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
  finishProgress,
  tokensToWin = 4,
  teamMode = false,
  isAssisting = false,
  secondsLeft,
  showTimer,
  chatBubble = null,
  onChatBubbleClick,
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
        {isTurn && showTimer && secondsLeft !== null && (
          <span className={`tray-timer ${secondsLeft <= 8 ? 'low' : ''}`}>{secondsLeft}s</span>
        )}
      </div>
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
    </div>
  );

  return (
    <div
      className={`player-tray tray-${align} ${isTurn ? 'tray-active' : ''}`}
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
        </>
      ) : (
        <>
          {infoNode}
          {diceNode}
        </>
      )}
    </div>
  );
};
