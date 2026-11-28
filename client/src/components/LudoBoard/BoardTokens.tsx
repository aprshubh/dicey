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
        const scale = isYard
          ? isInteractive
            ? 1.52
            : 1.42
          : isFinished
            ? groupSize >= 3
              ? 0.58
              : 0.66
            : groupSize >= 5
              ? isInteractive
                ? 0.64
                : 0.56
              : groupSize >= 3
                ? isInteractive
                  ? 0.74
                  : 0.66
                : groupSize === 2
                  ? isInteractive
                    ? 0.86
                    : 0.78
                  : isInteractive
                    ? 1.12
                    : 1.04;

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
            {/* Counter-rotated upright screen-space container */}
            <g transform={`rotate(${-rotation})`}>
              {/* Invisible generous tap hitbox covering base + head */}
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

              {/* 3D Neo-Brutalist Game Pawn */}
              <g transform={`scale(${scale})`}>
                {/* Two-layer ground contact shadow (soft cast + tight AO under pedestal) */}
                <g
                  key={isHopping ? `sh-${hoppingStep}` : 'sh-idle'}
                  className={isHopping ? 'pawn-shadow-hop' : 'pawn-shadow'}
                >
                  <ellipse cx="1.6" cy="7.2" rx="13.8" ry="6.2" fill="url(#pawn-shadow-grad)" />
                  <ellipse cx="0.3" cy="6.1" rx="10.4" ry="4.4" fill="#111114" opacity="0.34" />
                </g>

                {/* Arc hop + squash-and-stretch + legal idle breathe wrapper */}
                <g
                  key={isHopping ? `hop-${hoppingStep}` : 'body-idle'}
                  className={
                    isHopping
                      ? 'pawn-body-hop'
                      : isInteractive
                        ? 'pawn-body pawn-body-legal'
                        : 'pawn-body'
                  }
                >
                  {/* Separate hover/active layer so pointer transforms compose cleanly with animations */}
                  <g className="pawn-interact" filter="url(#pawn-shadow)">
                    {/* Clean borderless 3D pedestal base (smooth lower bevel + upper surface) */}
                    <ellipse
                      cx="0"
                      cy="4.4"
                      rx="11.2"
                      ry="4.5"
                      fill={`url(#pawn-base-${player.color})`}
                    />
                    <ellipse
                      cx="0"
                      cy="3.0"
                      rx="10.7"
                      ry="4.1"
                      fill={`url(#pawn-body-${player.color})`}
                    />
                    {/* Crisp white inner highlight arc on pedestal rim */}
                    <path
                      d="M -8.2 2.4 A 8.4 3.1 0 0 1 6.0 0.8"
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="1.2"
                      strokeLinecap="round"
                      opacity="0.62"
                    />

                    {/* Seamless tapered 3D conical body */}
                    <path
                      d="M -8.8 3.1 C -7.0 -1.0 -5.5 -4.8 -4.4 -8.6 L 4.4 -8.6 C 5.5 -4.8 7.0 -1.0 8.8 3.1 A 8.8 3.2 0 0 1 -8.8 3.1 Z"
                      fill={`url(#pawn-body-${player.color})`}
                    />
                    {/* Glossy vertical sheen along left curve */}
                    <path
                      d="M -5.8 2.2 C -4.6 -1.2 -3.6 -4.5 -2.8 -7.6 L -1.0 -7.6 C -1.7 -4.4 -2.5 -1.1 -3.3 2.5 Z"
                      fill="#ffffff"
                      opacity="0.38"
                    />
                    {/* Subtle right-side core shadow */}
                    <path
                      d="M 3.5 -7.6 C 4.5 -4.4 5.7 -1.1 7.2 2.4 A 8.8 3.2 0 0 1 4.1 3.1 C 3.2 -0.6 2.5 -4.1 2.0 -7.6 Z"
                      fill={pal.deep}
                      opacity="0.22"
                    />

                    {/* Soft sculpted neck collar */}
                    <ellipse cx="0" cy="-7.9" rx="5.2" ry="1.8" fill={pal.deep} opacity="0.26" />
                    <ellipse cx="0" cy="-8.7" rx="5.1" ry="1.75" fill={pal.light} />

                    {/* Glossy spherical pawn head */}
                    <circle cx="0" cy="-14.4" r="7.4" fill={`url(#pawn-head-${player.color})`} />
                    {/* Soft rim bounce-light on lower head */}
                    <path
                      d="M -4.2 -9.4 A 6.2 6.2 0 0 0 4.6 -9.8"
                      fill="none"
                      stroke={pal.highlight}
                      strokeWidth="1.15"
                      strokeLinecap="round"
                      opacity="0.6"
                    />
                    {/* Top-left glossy specular reflection */}
                    <ellipse
                      cx="-2.4"
                      cy="-17.0"
                      rx="2.7"
                      ry="1.5"
                      transform="rotate(-32 -2.4 -17.0)"
                      fill="#ffffff"
                      opacity="0.92"
                    />
                    {/* Secondary pinpoint glint */}
                    <circle cx="-4.2" cy="-14.2" r="0.95" fill="#ffffff" opacity="0.72" />
                  </g>
                </g>
              </g>
            </g>
          </g>
        );
      })}
    </>
  );
};
