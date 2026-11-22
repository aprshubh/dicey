import React, { useState } from 'react';
import type { IUser, RealtimeConnectionStatus, RoomDocument } from '../types.js';
import { COLOR_PALETTE } from './LudoBoard.js';

interface OnlineLobbyProps {
  user: IUser;
  room: RoomDocument | null;
  busy: boolean;
  error: string;
  connectionStatus?: RealtimeConnectionStatus;
  onReconnect?: () => void;
  onCreateRoom: (maxPlayers: number) => void;
  onJoinRoom: (code: string) => void;
  onStartRoom: () => void;
  onLeaveRoom: () => void;
  onBackHome: () => void;
  onOpenProfile: () => void;
  onLogout: () => void;
}

export const OnlineLobby: React.FC<OnlineLobbyProps> = ({
  user,
  room,
  busy,
  error,
  connectionStatus,
  onReconnect,
  onCreateRoom,
  onJoinRoom,
  onStartRoom,
  onLeaveRoom,
  onBackHome,
  onOpenProfile,
  onLogout,
}) => {
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [seats, setSeats] = useState<2 | 3 | 4>(4);
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);

  const copyCode = async (code: string) => {
    if (!navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="screen-shell online-shell">
      <header className="compact-topbar">
        <button
          type="button"
          className="top-pill-btn"
          onClick={room ? onLeaveRoom : onBackHome}
          aria-label="Back"
        >
          ← Back
        </button>
        <span className="topbar-title">ONLINE LUDO</span>
        <button type="button" className="top-pill-btn top-pill-muted" onClick={onLogout}>
          Logout
        </button>
      </header>

      <div className="online-center">
        {error && (
          <div className="form-alert form-alert-error" role="alert">
            {error}
          </div>
        )}

        {!room ? (
          <section className="glass-card online-card">
            <button type="button" className="online-user-row online-user-btn" onClick={onOpenProfile}>
              <span className="user-avatar-dot">{user.name.charAt(0).toUpperCase()}</span>
              <span className="online-user-name">{user.name}</span>
              <span className="profile-chevron" aria-hidden="true">
                Profile ›
              </span>
            </button>

            <div className="segmented-tabs" role="group" aria-label="Room action">
              <button
                type="button"
                className={`seg-tab ${tab === 'create' ? 'active' : ''}`}
                aria-pressed={tab === 'create'}
                onClick={() => setTab('create')}
              >
                Create Room
              </button>
              <button
                type="button"
                className={`seg-tab ${tab === 'join' ? 'active' : ''}`}
                aria-pressed={tab === 'join'}
                onClick={() => setTab('join')}
              >
                Join Room
              </button>
            </div>

            {tab === 'create' ? (
              <div className="online-panel-body">
                <p className="setup-label">Select Players</p>
                <div className="count-pills">
                  {([2, 3, 4] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`count-pill ${seats === n ? 'selected' : ''}`}
                      onClick={() => setSeats(n)}
                    >
                      {n}P
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn-gold btn-full"
                  disabled={busy}
                  onClick={() => onCreateRoom(seats)}
                >
                  {busy ? 'Creating…' : 'Create Private Room'}
                </button>
              </div>
            ) : (
              <form
                className="online-panel-body"
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = joinCode.trim().toUpperCase();
                  if (trimmed.length === 6) onJoinRoom(trimmed);
                }}
              >
                <label htmlFor="join-room-code" className="setup-label">
                  Room Code
                </label>
                <input
                  id="join-room-code"
                  name="roomCode"
                  type="text"
                  className="field-input code-field"
                  minLength={6}
                  maxLength={6}
                  required
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  placeholder="A1B2C3"
                />
                <button
                  type="submit"
                  className="btn-gold btn-full"
                  disabled={busy || joinCode.trim().length !== 6}
                >
                  {busy ? 'Joining…' : 'Join Room'}
                </button>
              </form>
            )}
          </section>
        ) : (
          <section className="glass-card online-card">
            {connectionStatus === 'reconnecting' && (
              <div className="form-alert form-alert-info" role="status" aria-live="polite">
                Reconnecting to room…{' '}
                {onReconnect && (
                  <button
                    type="button"
                    className="top-pill-btn"
                    onClick={onReconnect}
                    style={{ marginLeft: 8 }}
                  >
                    Retry
                  </button>
                )}
              </div>
            )}
            <p className="setup-label">Share Room Code</p>
            <button
              type="button"
              className="room-code-big"
              onClick={() => void copyCode(room.code)}
              title="Tap to copy room code"
            >
              <span>{room.code}</span>
              <span className="copy-hint">{copied ? 'Copied!' : 'Tap to copy'}</span>
            </button>

            <div className="waiting-seats">
              {Array.from({ length: room.maxPlayers }, (_, idx) => {
                const p = room.players[idx];
                return (
                  <div key={idx} className={`waiting-seat ${p ? 'filled' : ''}`}>
                    <span
                      className="seat-dot"
                      style={{
                        background: p ? COLOR_PALETTE[p.color].main : 'rgba(255,255,255,0.16)',
                      }}
                    />
                    <span className="seat-name">{p ? p.name : 'Waiting…'}</span>
                    {p && p.id === room.ownerId && <span className="host-tag">HOST</span>}
                  </div>
                );
              })}
            </div>

            {room.ownerId === user.id ? (
              <button
                type="button"
                className="btn-gold btn-full"
                disabled={busy || room.players.length < 2}
                onClick={onStartRoom}
              >
                {room.players.length < 2
                  ? 'Waiting for 1+ player…'
                  : busy
                    ? 'Starting…'
                    : 'Start Match'}
              </button>
            ) : (
              <p className="waiting-host-note">Waiting for host to start…</p>
            )}
          </section>
        )}
      </div>
    </div>
  );
};
