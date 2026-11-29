import React from 'react';
import { soundFx } from '../../audio/index.js';

export interface VoiceControlsProps {
  isSelf: boolean;
  playerName: string;
  micOn: boolean;
  micBusy?: boolean;
  speakerOn: boolean;
  isSpeaking?: boolean;
  accentColor?: string;
  size?: 'tray' | 'lobby';
  onToggleMic?: () => void;
  onToggleSpeaker: () => void;
}

const MicIcon: React.FC<{ on: boolean }> = ({ on }) =>
  on ? (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" y1="19" x2="12" y2="22" />
    </svg>
  ) : (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="2" y1="2" x2="22" y2="22" />
      <path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2" />
      <path d="M5 10v2a7 7 0 0 0 12 5" />
      <path d="M15 9.34V5a3 3 0 0 0-5.68-1.33" />
      <path d="M9 9v3a3 3 0 0 0 5.12 2.12" />
      <line x1="12" y1="19" x2="12" y2="22" />
    </svg>
  );

const SpeakerIcon: React.FC<{ on: boolean }> = ({ on }) =>
  on ? (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
    </svg>
  ) : (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <line x1="22" y1="9" x2="16" y2="15" />
      <line x1="16" y1="9" x2="22" y2="15" />
    </svg>
  );

export const VoiceControls: React.FC<VoiceControlsProps> = ({
  isSelf,
  playerName,
  micOn,
  micBusy = false,
  speakerOn,
  isSpeaking = false,
  accentColor,
  size = 'tray',
  onToggleMic,
  onToggleSpeaker,
}) => {
  const accentStyle = accentColor
    ? ({ '--voice-accent': accentColor } as React.CSSProperties)
    : undefined;

  return (
    <div
      className={`voice-controls voice-controls-${size}`}
      style={accentStyle}
      onClick={(e) => e.stopPropagation()}
    >
      {isSelf ? (
        <button
          type="button"
          className={`voice-btn voice-mic-btn ${micOn ? 'is-on' : 'is-off'} ${isSpeaking ? 'is-speaking' : ''}`}
          disabled={micBusy}
          aria-pressed={micOn}
          aria-label={micOn ? 'Turn off your microphone' : 'Turn on your microphone'}
          title={micOn ? 'Mic ON — tap to mute' : 'Mic OFF — tap to speak'}
          onClick={() => {
            soundFx.click();
            onToggleMic?.();
          }}
        >
          <MicIcon on={micOn} />
        </button>
      ) : (
        <span
          className={`voice-btn voice-mic-indicator ${micOn ? 'is-on' : 'is-off'} ${isSpeaking ? 'is-speaking' : ''}`}
          role="img"
          aria-label={micOn ? `${playerName}'s microphone is on` : `${playerName}'s microphone is off`}
          title={micOn ? `${playerName}'s mic is ON` : `${playerName}'s mic is OFF`}
        >
          <MicIcon on={micOn} />
        </span>
      )}

      <button
        type="button"
        className={`voice-btn voice-spk-btn ${speakerOn ? 'is-on' : 'is-off'}`}
        aria-pressed={speakerOn}
        aria-label={
          isSelf
            ? speakerOn
              ? 'Mute all player voices'
              : 'Unmute all player voices'
            : speakerOn
              ? `Mute ${playerName}`
              : `Unmute ${playerName}`
        }
        title={
          isSelf
            ? speakerOn
              ? 'Speaker ON — tap to deafen all'
              : 'Speaker OFF — tap to hear players'
            : speakerOn
              ? `Hearing ${playerName} — tap to mute`
              : `${playerName} muted — tap to unmute`
        }
        onClick={() => {
          soundFx.click();
          onToggleSpeaker();
        }}
      >
        <SpeakerIcon on={speakerOn} />
      </button>
    </div>
  );
};
