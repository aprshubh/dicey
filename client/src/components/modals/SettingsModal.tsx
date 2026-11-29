import React, { useId } from 'react';
import { soundFx, type AudioSettings } from '../../audio/index.js';
import { getSystemTheme, type ThemePreference } from '../../utils/theme.js';
import { Modal } from '../ui/Modal.js';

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

interface VolumeSliderRowProps {
  id: string;
  title: string;
  value: number; // 0..1
  disabled?: boolean;
  onChange: (value: number) => void;
  onCommit?: () => void;
}

const VolumeSliderRow: React.FC<VolumeSliderRowProps> = ({
  id,
  title,
  value,
  disabled = false,
  onChange,
  onCommit,
}) => {
  const pct = Math.round(value * 100);
  return (
    <div className={`settings-slider-row ${disabled ? 'is-disabled' : ''}`}>
      <div className="settings-slider-head">
        <label htmlFor={id} className="settings-slider-title">
          {title}
        </label>
        <span className="settings-slider-value">{pct}%</span>
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={100}
        step={1}
        value={pct}
        disabled={disabled}
        className="dicey-slider"
        style={{ '--slider-pct': `${pct}%` } as React.CSSProperties}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        onPointerUp={() => onCommit?.()}
        onKeyUp={() => onCommit?.()}
      />
    </div>
  );
};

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
        <p className="setup-label">Sound & Volume</p>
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
          <VolumeSliderRow
            id={`${baseId}-master-vol`}
            title="Master Volume"
            value={audioSettings.masterVolume}
            disabled={!audioSettings.master}
            onChange={(val) => onUpdateAudio({ masterVolume: val })}
            onCommit={() => soundFx.click()}
          />
          <VolumeSliderRow
            id={`${baseId}-sfx-vol`}
            title="Game Effects Volume"
            value={audioSettings.sfxVolume}
            disabled={!audioSettings.master || (!gameEffectsOn && !uiChatOn)}
            onChange={(val) => onUpdateAudio({ sfxVolume: val })}
            onCommit={() => soundFx.step(2)}
          />
          <VolumeSliderRow
            id={`${baseId}-music-vol`}
            title="Music Volume"
            value={audioSettings.musicVolume}
            disabled={!audioSettings.master || !audioSettings.music}
            onChange={(val) => onUpdateAudio({ musicVolume: val })}
          />
          <VolumeSliderRow
            id={`${baseId}-voice-vol`}
            title="Voice Chat Volume"
            value={audioSettings.voiceVolume}
            onChange={(val) => onUpdateAudio({ voiceVolume: val })}
          />
          <SwitchRow
            id={`${baseId}-music`}
            title="Background Music"
            description="Ambient board-game soundtrack"
            checked={audioSettings.music}
            disabled={!audioSettings.master}
            onChange={(checked) => {
              onUpdateAudio({ music: checked });
            }}
          />
          <SwitchRow
            id={`${baseId}-sfx`}
            title="Game Effects"
            description="Dice rolls, token hops, captures & win"
            checked={gameEffectsOn}
            disabled={!audioSettings.master}
            onChange={(checked) => {
              onUpdateAudio({ dice: checked, pieceMove: checked });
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
