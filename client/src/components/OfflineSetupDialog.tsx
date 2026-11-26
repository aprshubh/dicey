import React, { useEffect, useId, useRef, useState } from 'react';
import type { OfflineSetupConfig } from '../engine/offlineLudo.js';
import type { OfflineMode, PlayerColor, TokensToWin } from '../types.js';
import { soundFx } from '../utils/sound.js';
import { COLOR_PALETTE } from './LudoBoard.js';

const COLORS: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];

interface OfflineSetupDialogProps {
  open: boolean;
  initialMode: OfflineMode;
  onClose: () => void;
  onStartMatch: (config: OfflineSetupConfig) => void;
}

export const OfflineSetupDialog: React.FC<OfflineSetupDialogProps> = ({
  open,
  initialMode,
  onClose,
  onStartMatch,
}) => {
  const setupDialogRef = useRef<HTMLDialogElement | null>(null);
  const setupHeadingId = useId();
  const [setupMode, setSetupMode] = useState<OfflineMode>(initialMode);
  const [setupCount, setSetupCount] = useState<2 | 3 | 4>(2);
  const [setupTeamMode, setSetupTeamMode] = useState<boolean>(false);
  const [setupTokensToWin, setSetupTokensToWin] = useState<TokensToWin>(4);
  const [setupColor, setSetupColor] = useState<PlayerColor>('red');
  const [setupNames, setSetupNames] = useState<string[]>([
    'Player 1',
    'Player 2',
    'Player 3',
    'Player 4',
  ]);

  useEffect(() => {
    const dialog = setupDialogRef.current;
    if (!dialog) return;
    if (open) {
      setSetupMode(initialMode);
      setSetupCount(2);
      setSetupTeamMode(false);
      setSetupTokensToWin(4);
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, initialMode]);

  // Light-dismiss fallback & close listener
  useEffect(() => {
    const dialog = setupDialogRef.current;
    if (!dialog) return;
    const handleClose = () => onClose();
    dialog.addEventListener('close', handleClose);

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      const onDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) dialog.close();
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      return () => {
        dialog.removeEventListener('close', handleClose);
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, [onClose]);

  return (
    <dialog
      ref={setupDialogRef}
      className="game-dialog setup-dialog"
      aria-labelledby={setupHeadingId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-head">
        <h2 id={setupHeadingId}>
          {setupMode === 'vs-computer' ? 'Play vs Computer' : 'Pass & Play'}
        </h2>
        <button
          type="button"
          className="icon-close-btn"
          onClick={() => setupDialogRef.current?.close()}
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      <form
        className="setup-form"
        onSubmit={(e) => {
          e.preventDefault();
          setupDialogRef.current?.close();
          onStartMatch({
            mode: setupMode,
            playerCount: setupTeamMode ? 4 : setupCount,
            humanColor: setupColor,
            playerNames: setupNames,
            teamMode: setupTeamMode,
            tokensToWin: setupTokensToWin,
          });
        }}
      >
        <div>
          <p className="setup-label">Match Format</p>
          <div className="count-pills count-pills-2">
            <button
              type="button"
              className={`count-pill ${!setupTeamMode ? 'selected' : ''}`}
              aria-pressed={!setupTeamMode}
              onClick={() => {
                soundFx.click();
                setSetupTeamMode(false);
              }}
            >
              Solo
            </button>
            <button
              type="button"
              className={`count-pill ${setupTeamMode ? 'selected' : ''}`}
              aria-pressed={setupTeamMode}
              onClick={() => {
                soundFx.click();
                setSetupTeamMode(true);
                setSetupCount(4);
              }}
            >
              2v2 Teams
            </button>
          </div>
          {setupTeamMode && (
            <p className="team-hint">
              Opposite corners team up (Red+Yellow vs Green+Blue)
            </p>
          )}
        </div>

        <div>
          <p className="setup-label">Win Rule</p>
          <div className="count-pills count-pills-2">
            <button
              type="button"
              className={`count-pill ${setupTokensToWin === 4 ? 'selected' : ''}`}
              aria-pressed={setupTokensToWin === 4}
              onClick={() => {
                soundFx.click();
                setSetupTokensToWin(4);
              }}
            >
              4 Gotis (Classic)
            </button>
            <button
              type="button"
              className={`count-pill ${setupTokensToWin === 1 ? 'selected' : ''}`}
              aria-pressed={setupTokensToWin === 1}
              onClick={() => {
                soundFx.click();
                setSetupTokensToWin(1);
              }}
            >
              1 Goti (Quick)
            </button>
          </div>
        </div>

        {!setupTeamMode && (
          <div>
            <p className="setup-label">Players</p>
            <div className="count-pills">
              {([2, 3, 4] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`count-pill ${setupCount === n ? 'selected' : ''}`}
                  onClick={() => {
                    soundFx.click();
                    setSetupCount(n);
                  }}
                >
                  {n} Players
                </button>
              ))}
            </div>
          </div>
        )}

        {setupMode === 'vs-computer' ? (
          <div>
            <p className="setup-label">Your Color</p>
            <div className="color-picker-row">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`color-swatch ${setupColor === c ? 'selected' : ''}`}
                  style={{ '--swatch': COLOR_PALETTE[c].main } as React.CSSProperties}
                  onClick={() => {
                    soundFx.click();
                    setSetupColor(c);
                  }}
                  aria-label={COLOR_PALETTE[c].label}
                  aria-pressed={setupColor === c}
                >
                  {setupColor === c ? '✓' : ''}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="names-grid">
            {Array.from({ length: setupCount }, (_, idx) => (
              <input
                key={idx}
                type="text"
                className="field-input field-compact"
                maxLength={14}
                aria-label={`Player ${idx + 1} name`}
                value={setupNames[idx] ?? ''}
                onChange={(e) => {
                  const next = [...setupNames];
                  next[idx] = e.target.value;
                  setSetupNames(next);
                }}
                placeholder={`Player ${idx + 1}`}
              />
            ))}
          </div>
        )}

        <button type="submit" className="btn-gold btn-full">
          PLAY NOW
        </button>
      </form>
    </dialog>
  );
};
