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

  const gameEffectsOn = audioSettings.dice || audioSettings.pieceMove;
  const uiChatOn = audioSettings.touch || audioSettings.chat;

  const handleThemePick = (pref: ThemePreference) => {
    soundFx.click();
    onChangeTheme(pref);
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
          <button
            type="button"
            className={`seg-tab ${themePref === 'system' ? 'active' : ''}`}
            aria-pressed={themePref === 'system'}
            onClick={() => handleThemePick('system')}
            title={`Follow system (${systemLabel})`}
          >
            Auto
          </button>
        </div>
      </section>

      <section className="settings-section" aria-label="Sound and music">
        <p className="setup-label">Sound</p>
        <div className="settings-card">
          <SwitchRow
            id={`${baseId}-master`}
            title="All Sound"
            description="Master switch for music and effects"
            checked={audioSettings.master}
            onChange={(checked) => {
              onUpdateAudio({ master: checked });
              if (checked) soundFx.click();
            }}
          />
          <SwitchRow
            id={`${baseId}-music`}
            title="Background Music"
            description="Ambient board-game soundtrack"
            checked={audioSettings.music}
            disabled={!audioSettings.master}
            onChange={(checked) => {
              onUpdateAudio({ music: checked, musicTrack: 'royal' });
            }}
          />
          <SwitchRow
            id={`${baseId}-sfx`}
            title="Game Effects"
            description="Dice rolls, token hops, captures & win"
            checked={gameEffectsOn}
            disabled={!audioSettings.master}
            onChange={(checked) => {
              onUpdateAudio({ dice: checked, pieceMove: checked, soundPack: 'royal' });
              if (checked) soundFx.step(2);
            }}
          />
          <SwitchRow
            id={`${baseId}-ui`}
            title="UI & Chat"
            description="Button taps and chat notifications"
            checked={uiChatOn}
            disabled={!audioSettings.master}
            onChange={(checked) => {
              onUpdateAudio({ touch: checked, chat: checked });
              if (checked) soundFx.click();
            }}
          />
        </div>
      </section>
    </Modal>
  );
};
