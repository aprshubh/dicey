import React from 'react';
import type { GamePlayer, PlayerColor } from '../types.js';
import { Dice3D } from './Dice3D.js';
import { COLOR_PALETTE } from './LudoBoard.js';

interface PlayerTrayProps {
  color: PlayerColor;
  align: 'left' | 'right';
  player?: GamePlayer;
  isTurn: boolean;
  canRoll: boolean;
  rolling: boolean;
  diceValue: number | null;
  finishProgress: number;
  secondsLeft: number | null;
  showTimer: boolean;
  onRoll: () => void;
}

export const PlayerTray: React.FC<PlayerTrayProps> = ({
  color,
  align,
  player,
  isTurn,
  canRoll,
  rolling,
  diceValue,
  finishProgress,
  secondsLeft,
  showTimer,
  onRoll,
}) => {
  if (!player) {
    return <div className="player-tray player-tray-empty" aria-hidden="true" />;
  }

  const pal = COLOR_PALETTE[color];
  const homeCount = player.tokens.filter((t) => t.progress >= finishProgress).length;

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
        {isTurn && showTimer && secondsLeft !== null && (
          <span className={`tray-timer ${secondsLeft <= 8 ? 'low' : ''}`}>{secondsLeft}s</span>
        )}
      </div>
      <div className="tray-home-dots" aria-label={`${homeCount} of 4 home`}>
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className={`home-dot ${i < homeCount ? 'filled' : ''}`}
            style={{ '--dot-color': pal.main } as React.CSSProperties}
          />
        ))}
      </div>
    </div>
  );

  return (
    <div
      className={`player-tray tray-${align} ${isTurn ? 'tray-active' : ''}`}
      style={{ '--tray-color': pal.main } as React.CSSProperties}
    >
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
