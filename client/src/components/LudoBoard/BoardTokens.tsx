import React from 'react';
import type { GamePlayer, GameToken } from '../../types.js';
import { COLOR_PALETTE } from './board.constants.js';

export interface TokenRenderEntry {
  player: GamePlayer;
  token: GameToken;
  shownProgress: number;
  tokenIndex: number;
  row: number;
  col: number;
  cellKey: string;
  selectable: boolean;
  groupSize: number;
  offset: [number, number];
  finishPixelPos?: [number, number];
}

interface BoardTokensProps {
  tokens: TokenRenderEntry[];
  finishProgress: number;
  disabled: boolean;
  hoppingTokenId: string | null;
  hoppingStep: number;
  capturedTokenIds: Set<string>;
  rotation: number;
  onMove: (tokenId: string) => void;
}

export const BoardTokens: React.FC<BoardTokensProps> = ({
  tokens,
  finishProgress,
  disabled,
  hoppingTokenId,
  hoppingStep,
  capturedTokenIds,
  rotation,
  onMove,
}) => {
  return (
    <>
      {tokens.map(({ player, token, shownProgress, tokenIndex, row, col, selectable, groupSize, offset, finishPixelPos }) => {
        const isYard = shownProgress < 0;
        const isFinished = shownProgress >= finishProgress;
        const [dx, dy] = isYard || isFinished ? [0, 0] : offset;
        const baseX = finishPixelPos ? finishPixelPos[0] : isYard ? col * 40 : col * 40 + 20;
        const baseY = finishPixelPos ? finishPixelPos[1] : isYard ? row * 40 : row * 40 + 20;
        const x = baseX + dx;
        const y = baseY + dy;
        const isInteractive = selectable && !disabled;
        const isHopping = hoppingTokenId === token.id;
        const isCaptured = capturedTokenIds.has(token.id);
        const pal = COLOR_PALETTE[player.color];
        const scale = isFinished
          ? groupSize >= 3
            ? 0.58
            : 0.66
          : groupSize > 1 && !isInteractive
            ? 0.8
            : isInteractive
              ? 1.08
              : 0.96;

        return (
          <g
            key={token.id}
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
              // Prevent pointer tap/click from assigning browser focus box to SVG <g>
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
            {/* Invisible generous tap hitbox on mobile */}
            {isInteractive && <circle cx="0" cy="0" r="24" fill="transparent" />}

            {/* Pulsing selection halo */}
            {isInteractive && (
              <circle
                cx="0"
                cy="0"
                r="19.5"
                fill="none"
                stroke="var(--pawn-ring-stroke, #111114)"
                strokeWidth="3.2"
                strokeDasharray="6 4"
                className="pawn-pulse-ring"
              />
            )}

            {/* Crisp Neo-Brutalist Ludo Pawn Pin (counter-rotated to stay upright) */}
            <g transform={`rotate(${-rotation}) scale(${scale})`}>
              {/* Ground shadow shrinks & softens while pawn hops through the air */}
              <circle
                key={isHopping ? `sh-${hoppingStep}` : 'sh-idle'}
                cx="2"
                cy="2.5"
                r="14.2"
                fill="#111114"
                opacity="0.28"
                className={isHopping ? 'pawn-shadow-hop' : undefined}
              />
              {/* Arc hop + squash-and-stretch body */}
              <g
                key={isHopping ? `hop-${hoppingStep}` : 'body-idle'}
                className={isHopping ? 'pawn-body-hop' : 'pawn-body'}
              >
                {/* Outer ink rim */}
                <circle cx="0" cy="0" r="14.5" fill="#111114" />
                {/* Crisp white ring */}
                <circle cx="0" cy="0" r="12.2" fill="#ffffff" />
                {/* Bold sticker body */}
                <circle cx="0" cy="0" r="10.2" fill={pal.main} />
                {/* Inner jewel dot */}
                <circle cx="0" cy="0" r="4.8" fill="#ffffff" />
                <circle cx="0" cy="0" r="2.6" fill="#111114" />
              </g>
            </g>
          </g>
        );
      })}
    </>
  );
};
