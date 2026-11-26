import React, { useState } from 'react';
import type { CreateRoomOptions } from '../api/rooms.js';
import { teamForColor } from '../engine/offlineLudo.js';
import type { IUser, RealtimeConnectionStatus, RoomDocument, TokensToWin } from '../types.js';
import { COLOR_PALETTE } from './LudoBoard.js';

interface OnlineLobbyProps {
  user: IUser;
  room: RoomDocument | null;
  busy: boolean;
  error: string;
  connectionStatus?: RealtimeConnectionStatus;
  onReconnect?: () => void;
  onCreateRoom: (options: CreateRoomOptions) => void;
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
  const [teamMode, setTeamMode] = useState<boolean>(false);
  const [tokensToWin, setTokensToWin] = useState<TokensToWin>(4);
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
                <div>
                  <p className="setup-label">Match Format</p>
                  <div className="count-pills count-pills-2">
                    <button
                      type="button"
                      className={`count-pill ${!teamMode ? 'selected' : ''}`}
                      aria-pressed={!teamMode}
                      onClick={() => setTeamMode(false)}
                    >
                      Solo
                    </button>
                    <button
                      type="button"
                      className={`count-pill ${teamMode ? 'selected' : ''}`}
                      aria-pressed={teamMode}
                      onClick={() => {
                        setTeamMode(true);
                        setSeats(4);
                      }}
                    >
                      2v2 Teams
                    </button>
                  </div>
                  {teamMode && (
                    <p className="team-hint">Red+Yellow vs Green+Blue (4 players)</p>
                  )}
                </div>

                <div>
                  <p className="setup-label">Win Rule</p>
                  <div className="count-pills count-pills-2">
                    <button
                      type="button"
                      className={`count-pill ${tokensToWin === 4 ? 'selected' : ''}`}
                      aria-pressed={tokensToWin === 4}
                      onClick={() => setTokensToWin(4)}
                    >
                      4 Gotis (Classic)
                    </button>
                    <button
                      type="button"
                      className={`count-pill ${tokensToWin === 1 ? 'selected' : ''}`}
                      aria-pressed={tokensToWin === 1}
                      onClick={() => setTokensToWin(1)}
                    >
                      1 Goti (Quick)
                    </button>
                  </div>
                </div>

                {!teamMode && (
                  <div>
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
                  </div>
                )}

                <button
                  type="button"
                  className="btn-gold btn-full"
                  disabled={busy}
                  onClick={() =>
                    onCreateRoom({
                      maxPlayers: teamMode ? 4 : seats,
                      teamMode,
                      tokensToWin,
                    })
                  }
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

            <div className="mode-badges">
              <span className="mode-badge">
                {room.teamMode ? '2v2 TEAMS' : `SOLO · ${room.maxPlayers}P`}
              </span>
              <span className="mode-badge">
                {room.tokensToWin === 1 ? '1 GOTI QUICK' : '4 GOTIS CLASSIC'}
              </span>
            </div>

            <div className="waiting-seats">
              {Array.from({ length: room.maxPlayers }, (_, idx) => {
                const p = room.players[idx];
                const slotColors: Array<'red' | 'green' | 'yellow' | 'blue'> = ['red', 'green', 'yellow', 'blue'];
                const seatColor = p?.color ?? slotColors[idx];
                const teamId = room.teamMode && seatColor ? teamForColor(seatColor) : null;
                return (
                  <div key={idx} className={`waiting-seat ${p ? 'filled' : ''}`}>
                    <span
                      className="seat-dot"
                      style={{
                        background: p ? COLOR_PALETTE[p.color].main : 'rgba(255,255,255,0.16)',
                      }}
                    />
                    <span className="seat-name">{p ? p.name : 'Waiting…'}</span>
                    {teamId && (
                      <span className={`team-badge team-badge-${teamId}`}>
                        {teamId === 1 ? 'TEAM A' : 'TEAM B'}
                      </span>
                    )}
                    {p && p.id === room.ownerId && <span className="host-tag">HOST</span>}
                  </div>
                );
              })}
            </div>

            {room.ownerId === user.id ? (
              <button
                type="button"
                className="btn-gold btn-full"
                disabled={busy || (room.teamMode ? room.players.length !== 4 : room.players.length < 2)}
                onClick={onStartRoom}
              >
                {room.teamMode && room.players.length < 4
                  ? `Waiting for ${4 - room.players.length} more…`
                  : room.players.length < 2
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
