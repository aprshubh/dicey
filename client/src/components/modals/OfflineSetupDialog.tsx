import React, { useEffect, useId, useState } from 'react';
import { soundFx } from '../../audio/index.js';
import { COLOR_PALETTE } from '../../constants/colors.js';
import type { OfflineSetupConfig } from '../../engine/offlineLudo.js';
import {
  DEFAULT_OFFLINE_SETTINGS,
  type OfflineQuerySettings,
} from '../../router/routes.js';
import type { OfflineMode, PlayerColor, TokensToWin } from '../../types.js';
import { Modal } from '../ui/Modal.js';

const COLORS: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];

interface OfflineSetupDialogProps {
  open: boolean;
  initialMode: OfflineMode;
  initialSettings?: OfflineQuerySettings;
  onSettingsChange?: (settings: OfflineQuerySettings) => void;
  onClose: () => void;
  onStartMatch: (config: OfflineSetupConfig) => void;
}

export const OfflineSetupDialog: React.FC<OfflineSetupDialogProps> = ({
  open,
  initialMode,
  initialSettings = DEFAULT_OFFLINE_SETTINGS,
  onSettingsChange,
  onClose,
  onStartMatch,
}) => {
  const setupHeadingId = useId();
  const [setupMode, setSetupMode] = useState<OfflineMode>(initialMode);
  const [setupCount, setSetupCount] = useState<2 | 3 | 4>(initialSettings.playerCount);
  const [setupTeamMode, setSetupTeamMode] = useState<boolean>(initialSettings.teamMode);
  const [setupTokensToWin, setSetupTokensToWin] = useState<TokensToWin>(initialSettings.tokensToWin);
  const [setupColor, setSetupColor] = useState<PlayerColor>(initialSettings.humanColor);
  const [setupNames, setSetupNames] = useState<string[]>([
    'Player 1',
    'Player 2',
    'Player 3',
    'Player 4',
  ]);

  useEffect(() => {
    if (open) {
      setSetupMode(initialMode);
      setSetupCount(initialSettings.teamMode ? 4 : initialSettings.playerCount);
      setSetupTeamMode(initialSettings.teamMode);
      setSetupTokensToWin(initialSettings.tokensToWin);
      setSetupColor(initialSettings.humanColor);
    }
  }, [
    open,
    initialMode,
    initialSettings.teamMode,
    initialSettings.playerCount,
    initialSettings.tokensToWin,
    initialSettings.humanColor,
  ]);

  const emitSettings = (next: Partial<OfflineQuerySettings>) => {
    const teamMode = next.teamMode ?? setupTeamMode;
    const playerCount = teamMode ? 4 : (next.playerCount ?? setupCount);
    const tokensToWin = next.tokensToWin ?? setupTokensToWin;
    const humanColor = next.humanColor ?? setupColor;
    onSettingsChange?.({ teamMode, playerCount, tokensToWin, humanColor });
  };

  return (
    <Modal open={open} onClose={onClose} labelledBy={setupHeadingId} className="setup-dialog">
      <div className="dialog-head">
        <h2 id={setupHeadingId}>
          {setupMode === 'vs-computer' ? 'Play vs Computer' : 'Pass & Play'}
        </h2>
        <button
          type="button"
          className="icon-close-btn"
          onClick={onClose}
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      <form
        className="setup-form"
        onSubmit={(e) => {
          e.preventDefault();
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
                emitSettings({ teamMode: false });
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
                emitSettings({ teamMode: true, playerCount: 4 });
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
                emitSettings({ tokensToWin: 4 });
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
                emitSettings({ tokensToWin: 1 });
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
                    emitSettings({ playerCount: n });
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
                    emitSettings({ humanColor: c });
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
    </Modal>
  );
};
