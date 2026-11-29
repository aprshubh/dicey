import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { COLOR_PALETTE } from '../../constants/colors.js';
import { PawnSvg } from './PawnSvg.js';
import { getPieceScale, type GamePieceProps } from './piece.types.js';

export { getPieceScale };

export const GamePiece: React.FC<GamePieceProps> = ({
  entry,
  finishProgress,
  disabled,
  isMoving,
  rotation,
  onMove,
  onRegisterNodes,
}) => {
  const {
    player,
    token,
    shownProgress,
    tokenIndex,
    row,
    col,
    selectable,
    groupSize,
    offset,
    finishPixelPos,
  } = entry;

  const groupRef = useRef<SVGGElement | null>(null);
  const scaleRef = useRef<SVGGElement | null>(null);
  const bodyRef = useRef<SVGGElement | null>(null);
  const shadowRef = useRef<SVGGElement | null>(null);
  const handledPointerDownRef = useRef(false);
  const pointerResetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (pointerResetTimerRef.current !== null) {
        window.clearTimeout(pointerResetTimerRef.current);
      }
    };
  }, []);

  useLayoutEffect(() => {
    if (!onRegisterNodes) return;
    if (groupRef.current && scaleRef.current && bodyRef.current && shadowRef.current) {
      onRegisterNodes(token.id, {
        groupEl: groupRef.current,
        scaleEl: scaleRef.current,
        bodyEl: bodyRef.current,
        shadowEl: shadowRef.current,
      });
    }
    return () => {
      onRegisterNodes(token.id, null);
    };
  }, [token.id, onRegisterNodes]);

  const isYard = shownProgress < 0;
  const isFinished = shownProgress >= finishProgress;
  const [dx, dy] = isYard || isFinished ? [0, 0] : offset;
  const baseX = finishPixelPos ? finishPixelPos[0] : isYard ? col * 40 : col * 40 + 20;
  const baseY = finishPixelPos ? finishPixelPos[1] : isYard ? row * 40 : row * 40 + 20;
  const x = baseX + dx;
  const y = baseY + dy;
  const isInteractive = selectable && !disabled && !isMoving;
  const pal = COLOR_PALETTE[player.color];
  const scale = getPieceScale(isYard, isFinished, groupSize, isInteractive);

  return (
    <g
      ref={groupRef}
      role={isInteractive ? 'button' : undefined}
      tabIndex={isInteractive ? 0 : -1}
      aria-label={`${player.name} pawn ${tokenIndex + 1}${isInteractive ? ', tap to move' : ''}`}
      className={[
        'pawn-group',
        isInteractive ? 'pawn-selectable' : '',
        isMoving ? 'pawn-moving' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ transform: `translate(${x}px, ${y}px)` }}
      onPointerDown={(e) => {
        if (!isInteractive) return;
        if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
        e.preventDefault();
        handledPointerDownRef.current = true;
        if (pointerResetTimerRef.current !== null) {
          window.clearTimeout(pointerResetTimerRef.current);
        }
        pointerResetTimerRef.current = window.setTimeout(() => {
          handledPointerDownRef.current = false;
          pointerResetTimerRef.current = null;
        }, 400);
        (e.currentTarget as unknown as HTMLElement).blur?.();
        onMove(token.id);
      }}
      onPointerCancel={() => {
        handledPointerDownRef.current = false;
        if (pointerResetTimerRef.current !== null) {
          window.clearTimeout(pointerResetTimerRef.current);
          pointerResetTimerRef.current = null;
        }
      }}
      onClick={(e) => {
        if (handledPointerDownRef.current) {
          handledPointerDownRef.current = false;
          if (pointerResetTimerRef.current !== null) {
            window.clearTimeout(pointerResetTimerRef.current);
            pointerResetTimerRef.current = null;
          }
          return;
        }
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
      <g transform={rotation ? `rotate(${-rotation})` : undefined}>
        {isInteractive && (
          <ellipse
            cx="0"
            cy="-4"
            rx={groupSize > 1 ? 15 : 23}
            ry={groupSize > 1 ? 18 : 27}
            fill="transparent"
          />
        )}

        {/* Animated ground-plane aura for playable / legal tokens */}
        {isInteractive && (
          <g
            className="pawn-aura"
            style={{
              transform: `scale(${groupSize > 1 ? scale * 0.88 : Math.max(0.84, scale)})`,
            }}
          >
            <ellipse
              cx="0"
              cy="5.5"
              rx="16.5"
              ry="7.8"
              fill="none"
              stroke={pal.main}
              strokeWidth="2.2"
              className="pawn-aura-ripple"
            />
            <ellipse
              cx="0"
              cy="5.5"
              rx="16"
              ry="7.5"
              fill={pal.main}
              opacity="0.2"
              className="pawn-aura-glow"
            />
            <ellipse
              cx="0"
              cy="5.5"
              rx="15.4"
              ry="7.1"
              fill="none"
              stroke="var(--pawn-ring-stroke, #111114)"
              strokeWidth="2.2"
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
              strokeWidth="2.6"
              className="pawn-focus-ring"
            />
          </g>
        )}

        {/* 3D Neo-Brutalist Game Pawn (Shared) */}
        <PawnSvg
          color={player.color}
          scale={scale}
          isMoving={isMoving}
          isInteractive={isInteractive}
          scaleRef={scaleRef}
          bodyRef={bodyRef}
          shadowRef={shadowRef}
        />
      </g>
    </g>
  );
};
