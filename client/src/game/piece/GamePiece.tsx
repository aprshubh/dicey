import React from 'react';
import { COLOR_PALETTE } from '../../constants/colors.js';
import { PawnSvg } from './PawnSvg.js';
import type { GamePieceProps } from './piece.types.js';

const getPieceScale = (
  isYard: boolean,
  isFinished: boolean,
  groupSize: number,
  isInteractive: boolean,
): number => {
  if (isYard) return isInteractive ? 1.88 : 1.76;
  if (isFinished) return groupSize >= 3 ? 0.76 : 0.86;
  if (groupSize >= 5) return isInteractive ? 0.84 : 0.74;
  if (groupSize >= 3) return isInteractive ? 0.96 : 0.86;
  if (groupSize === 2) return isInteractive ? 1.12 : 1.02;
  return isInteractive ? 1.45 : 1.35;
};

export const GamePiece: React.FC<GamePieceProps> = ({
  entry,
  finishProgress,
  disabled,
  isHopping,
  hoppingStep,
  isCaptured,
  rotation,
  onMove,
}) => {
  const { player, token, shownProgress, tokenIndex, row, col, selectable, groupSize, offset, finishPixelPos, slidePixelPos } = entry;
  const isYard = shownProgress < 0;
  const isFinished = shownProgress >= finishProgress;
  const [dx, dy] = slidePixelPos || isYard || isFinished ? [0, 0] : offset;
  const baseX = slidePixelPos
    ? slidePixelPos[0]
    : finishPixelPos
      ? finishPixelPos[0]
      : isYard
        ? col * 40
        : col * 40 + 20;
  const baseY = slidePixelPos
    ? slidePixelPos[1]
    : finishPixelPos
      ? finishPixelPos[1]
      : isYard
        ? row * 40
        : row * 40 + 20;
  const x = baseX + dx;
  const y = baseY + dy;
  const isInteractive = selectable && !disabled;
  const pal = COLOR_PALETTE[player.color];
  const scale = getPieceScale(isYard, isFinished, groupSize, isInteractive);

  return (
    <g
      role={isInteractive ? 'button' : undefined}
      tabIndex={isInteractive ? 0 : -1}
      aria-label={`${player.name} pawn ${tokenIndex + 1}${isInteractive ? ', tap to move' : ''}`}
      className={[
        'pawn-group',
        isInteractive ? 'pawn-selectable' : '',
        isHopping ? 'pawn-hopping' : '',
        isCaptured ? 'pawn-captured' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      transform={`translate(${x}, ${y})`}
      onPointerDown={(e) => {
        if (isInteractive) e.preventDefault();
      }}
      onClick={(e) => {
        if (!isInteractive) return;
        (e.currentTarget as unknown as HTMLElement).blur?.();
        onMove(token.id);
      }}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && isInteractive) {
          e.preventDefault();
          onMove(token.id);
        }
      }}
    >
      {/* Counter-rotated upright screen-space container */}
      <g transform={`rotate(${-rotation})`}>
        {isInteractive && <ellipse cx="0" cy="-4" rx="22" ry="26" fill="transparent" />}

        {/* Animated ground-plane aura for playable / legal tokens */}
        {isInteractive && (
          <g
            className="pawn-aura"
            transform={`scale(${groupSize > 1 ? scale * 0.88 : Math.max(0.84, scale)})`}
          >
            <ellipse
              cx="0"
              cy="5.5"
              rx="16.5"
              ry="7.8"
              fill="none"
              stroke={pal.main}
              strokeWidth="2.4"
              className="pawn-aura-ripple"
            />
            <ellipse
              cx="0"
              cy="5.5"
              rx="16"
              ry="7.5"
              fill={pal.main}
              opacity="0.22"
              className="pawn-aura-glow"
            />
            <ellipse
              cx="0"
              cy="5.5"
              rx="15.4"
              ry="7.1"
              fill="none"
              stroke="var(--pawn-ring-stroke, #111114)"
              strokeWidth="2.4"
              strokeDasharray="5 3.5"
              className="pawn-pulse-ring"
            />
            <ellipse
              cx="0"
              cy="5.5"
              rx="18.2"
              ry="8.6"
              fill="none"
              stroke="#c8ff00"
              strokeWidth="2.8"
              className="pawn-focus-ring"
            />
          </g>
        )}

        {/* 3D Neo-Brutalist Game Pawn (Shared) */}
        <PawnSvg
          color={player.color}
          scale={scale}
          isHopping={isHopping}
          hoppingStep={hoppingStep}
          isInteractive={isInteractive}
        />
      </g>
    </g>
  );
};
