import React from 'react';
import { GamePiece } from './GamePiece.js';
import type { PieceLayerProps } from './piece.types.js';

export const PieceLayer: React.FC<PieceLayerProps> = ({
  tokens,
  finishProgress,
  disabled,
  movingTokenIds,
  rotation,
  onMove,
  onRegisterNodes,
}) => {
  return (
    <>
      {tokens.map((entry) => (
        <GamePiece
          key={entry.token.id}
          entry={entry}
          finishProgress={finishProgress}
          disabled={disabled}
          isMoving={movingTokenIds.has(entry.token.id)}
          rotation={rotation}
          onMove={onMove}
          onRegisterNodes={onRegisterNodes}
        />
      ))}
    </>
  );
};
