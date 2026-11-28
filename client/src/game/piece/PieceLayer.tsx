import React from 'react';
import { GamePiece } from './GamePiece.js';
import type { PieceLayerProps } from './piece.types.js';

export const PieceLayer: React.FC<PieceLayerProps> = ({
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
      {tokens.map((entry) => (
        <GamePiece
          key={entry.token.id}
          entry={entry}
          finishProgress={finishProgress}
          disabled={disabled}
          isHopping={hoppingTokenId === entry.token.id}
          hoppingStep={hoppingStep}
          isCaptured={capturedTokenIds.has(entry.token.id)}
          rotation={rotation}
          onMove={onMove}
        />
      ))}
    </>
  );
};
