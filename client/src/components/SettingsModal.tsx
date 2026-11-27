import React, { useId } from 'react';
import { Modal } from '../motion/index.js';
import {
  soundFx,
  type AudioSettings,
} from '../utils/sound.js';
import {
  getSystemTheme,
  type ThemePreference,
} from '../utils/theme.js';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  themePref: ThemePreference;
  onChangeTheme: (pref: ThemePreference) => void;
  audioSettings: AudioSettings;
  onUpdateAudio: (partial: Partial<AudioSettings>) => void;
}

interface SwitchRowProps {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

const SwitchRow: React.FC<SwitchRowProps> = ({
  id,
  title,
  description,
  checked,
  disabled = false,
  onChange,
}) => (
  <label
    htmlFor={id}
    className={`settings-switch-row ${disabled ? 'is-disabled' : ''}`}
  >
    <span className="settings-switch-copy">
      <span className="settings-switch-title">{title}</span>
      <span className="settings-switch-desc">{description}</span>
    </span>
    <input
      id={id}
      type="checkbox"
      role="switch"
      className="dicey-switch"
      checked={checked}
      disabled={disabled}
      onChange={(e) => onChange(e.target.checked)}
    />
  </label>
);

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  themePref,
  onChangeTheme,
  audioSettings,
  onUpdateAudio,
}) => {
  const headingId = useId();
  const baseId = useId();
  const systemLabel = getSystemTheme() === 'dark' ? 'Dark' : 'Light';

  const handleThemePick = (pref: ThemePreference) => {
    soundFx.click();
    onChangeTheme(pref);
  };

  const handleToggle = (key: keyof AudioSettings, next: boolean) => {
    onUpdateAudio({ [key]: next });
    if (!next) return;
    if (key === 'master' || key === 'touch') {
      soundFx.click();
    } else if (key === 'dice') {
      soundFx.diceRoll();
    } else if (key === 'pieceMove') {
      soundFx.step(2);
    } else if (key === 'chat') {
      soundFx.chatMessage();
    }
  };

  return (
    <Modal open={open} onClose={onClose} labelledBy={headingId} className="settings-dialog">
      <div className="dialog-head">
        <h2 id={headingId}>Settings</h2>
        <button
          type="button"
          className="icon-close-btn"
          onClick={() => {
            soundFx.click();
            onClose();
          }}
          aria-label="Close settings"
        >
          ✕
        </button>
      </div>

      <section className="settings-section" aria-label="Appearance">
        <p className="setup-label">Theme</p>
        <div className="segmented-tabs segmented-tabs-3" role="group" aria-label="Color theme">
          <button
            type="button"
            className={`seg-tab ${themePref === 'system' ? 'active' : ''}`}
            aria-pressed={themePref === 'system'}
            onClick={() => handleThemePick('system')}
            title={`Follow system (${systemLabel})`}
          >
            Auto ({systemLabel})
          </button>
          <button
            type="button"
            className={`seg-tab ${themePref === 'light' ? 'active' : ''}`}
            aria-pressed={themePref === 'light'}
            onClick={() => handleThemePick('light')}
          >
            Light
          </button>
          <button
            type="button"
            className={`seg-tab ${themePref === 'dark' ? 'active' : ''}`}
            aria-pressed={themePref === 'dark'}
            onClick={() => handleThemePick('dark')}
          >
            Dark
          </button>
        </div>
      </section>

      <section className="settings-section" aria-label="Audio and music">
        <p className="setup-label">Audio &amp; Music</p>
        <div className="settings-list">
          <SwitchRow
            id={`${baseId}-master`}
            title="All Sound"
            description="Master switch for music and all effects"
            checked={audioSettings.master}
            onChange={(checked) => handleToggle('master', checked)}
          />
          <SwitchRow
            id={`${baseId}-music`}
            title="Background Music"
            description="Calm ambient board-game loop"
            checked={audioSettings.music}
            disabled={!audioSettings.master}
            onChange={(checked) => handleToggle('music', checked)}
          />
          <SwitchRow
            id={`${baseId}-dice`}
            title="Dice Sound"
            description="Dice roll rattle, 6 chime & turn cues"
            checked={audioSettings.dice}
            disabled={!audioSettings.master}
            onChange={(checked) => handleToggle('dice', checked)}
          />
          <SwitchRow
            id={`${baseId}-piece`}
            title="Piece Movement"
            description="Token hops, captures, safe star & win"
            checked={audioSettings.pieceMove}
            disabled={!audioSettings.master}
            onChange={(checked) => handleToggle('pieceMove', checked)}
          />
          <SwitchRow
            id={`${baseId}-touch`}
            title="Touch & UI"
            description="Button taps and menu clicks"
            checked={audioSettings.touch}
            disabled={!audioSettings.master}
            onChange={(checked) => handleToggle('touch', checked)}
          />
          <SwitchRow
            id={`${baseId}-chat`}
            title="Chat Alerts"
            description="Notification pop for room messages"
            checked={audioSettings.chat}
            disabled={!audioSettings.master}
            onChange={(checked) => handleToggle('chat', checked)}
          />
        </div>
      </section>
    </Modal>
  );
};
