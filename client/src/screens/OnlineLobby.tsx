import React, { useCallback, useEffect, useState } from 'react';
import { roomsApi, type CreateRoomOptions } from '../api/rooms.js';
import { teamForColor } from '../engine/offlineLudo.js';
import {
  DEFAULT_ONLINE_CREATE_SETTINGS,
  type OnlineCreateSettings,
  type OnlineLobbyTab,
} from '../router/routes.js';
import type {
  IUser,
  PublicRoomSummary,
  RealtimeConnectionStatus,
  RoomDocument,
  TokensToWin,
} from '../types.js';
import { soundFx } from '../audio/index.js';
import { COLOR_PALETTE } from '../constants/colors.js';

interface OnlineLobbyProps {
  user: IUser;
  room: RoomDocument | null;
  busy: boolean;
  error: string;
  initialTab?: OnlineLobbyTab;
  initialCreateSettings?: OnlineCreateSettings;
  initialJoinCode?: string;
  onTabChange?: (tab: OnlineLobbyTab) => void;
  onCreateSettingsChange?: (settings: OnlineCreateSettings) => void;
  onJoinCodeChange?: (code: string) => void;
  connectionStatus?: RealtimeConnectionStatus;
  onReconnect?: () => void;
  onCreateRoom: (options: CreateRoomOptions) => void;
  onJoinRoom: (code: string) => void;
  onStartRoom: () => void;
  onLeaveRoom: () => void;
  onBackHome: () => void;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
}

export const OnlineLobby: React.FC<OnlineLobbyProps> = ({
  user,
  room,
  busy,
  error,
  initialTab = 'create',
  initialCreateSettings = DEFAULT_ONLINE_CREATE_SETTINGS,
  initialJoinCode = '',
  onTabChange,
  onCreateSettingsChange,
  onJoinCodeChange,
  connectionStatus,
  onReconnect,
  onCreateRoom,
  onJoinRoom,
  onStartRoom,
  onLeaveRoom,
  onBackHome,
  onOpenProfile,
  onOpenSettings,
  onLogout,
}) => {
  const [tab, setTab] = useState<OnlineLobbyTab>(initialTab);
  const [seats, setSeats] = useState<2 | 3 | 4>(initialCreateSettings.seats);
  const [teamMode, setTeamMode] = useState<boolean>(initialCreateSettings.teamMode);
  const [tokensToWin, setTokensToWin] = useState<TokensToWin>(initialCreateSettings.tokensToWin);
  const [isPrivate, setIsPrivate] = useState<boolean>(true);
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [loadingPublic, setLoadingPublic] = useState(false);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  const refreshPublicRooms = useCallback(async () => {
    setLoadingPublic(true);
    try {
      const list = await roomsApi.listPublicRooms();
      setPublicRooms(list);
    } catch {
      // Keep previous list on transient fetch error
    } finally {
      setLoadingPublic(false);
    }
  }, []);

  useEffect(() => {
    if (!room && tab === 'join') {
      void refreshPublicRooms();
    }
  }, [room, tab, refreshPublicRooms]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setTeamMode(initialCreateSettings.teamMode);
    setSeats(initialCreateSettings.teamMode ? 4 : initialCreateSettings.seats);
    setTokensToWin(initialCreateSettings.tokensToWin);
  }, [
    initialCreateSettings.teamMode,
    initialCreateSettings.seats,
    initialCreateSettings.tokensToWin,
  ]);

  useEffect(() => {
    if (initialJoinCode && initialJoinCode !== joinCode) {
      setJoinCode(initialJoinCode);
    }
  }, [initialJoinCode]);

  const emitCreateSettings = (next: Partial<OnlineCreateSettings>) => {
    const nextTeam = next.teamMode ?? teamMode;
    const nextSeats = nextTeam ? 4 : (next.seats ?? seats);
    const nextWin = next.tokensToWin ?? tokensToWin;
    onCreateSettingsChange?.({ teamMode: nextTeam, seats: nextSeats, tokensToWin: nextWin });
  };

  const copyText = async (text: string, kind: 'code' | 'link') => {
    if (!navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      setCopied(null);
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
        <div className="header-icon-actions">
          <button
            type="button"
            className="icon-pill-btn"
            onClick={() => {
              soundFx.click();
              onOpenSettings();
            }}
            aria-label="Open theme and audio settings"
            title="Theme & Sound Settings"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
          <button type="button" className="top-pill-btn top-pill-muted" onClick={onLogout}>
            Logout
          </button>
        </div>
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
              <span className="online-user-name">
                {user.name}
                {user.username ? ` (@${user.username})` : ''}
              </span>
              <span className="profile-chevron" aria-hidden="true">
                Profile ›
              </span>
            </button>

            <div className="segmented-tabs" role="group" aria-label="Room action">
              <button
                type="button"
                className={`seg-tab ${tab === 'create' ? 'active' : ''}`}
                aria-pressed={tab === 'create'}
                onClick={() => {
                  setTab('create');
                  onTabChange?.('create');
                }}
              >
                Create Room
              </button>
              <button
                type="button"
                className={`seg-tab ${tab === 'join' ? 'active' : ''}`}
                aria-pressed={tab === 'join'}
                onClick={() => {
                  setTab('join');
                  onTabChange?.('join');
                }}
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
                      onClick={() => {
                        setTeamMode(false);
                        emitCreateSettings({ teamMode: false });
                      }}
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
                        emitCreateSettings({ teamMode: true, seats: 4 });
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
                      onClick={() => {
                        setTokensToWin(4);
                        emitCreateSettings({ tokensToWin: 4 });
                      }}
                    >
                      4 Gotis (Classic)
                    </button>
                    <button
                      type="button"
                      className={`count-pill ${tokensToWin === 1 ? 'selected' : ''}`}
                      aria-pressed={tokensToWin === 1}
                      onClick={() => {
                        setTokensToWin(1);
                        emitCreateSettings({ tokensToWin: 1 });
                      }}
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
                          onClick={() => {
                            setSeats(n);
                            emitCreateSettings({ seats: n });
                          }}
                        >
                          {n}P
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <p className="setup-label">Room Privacy</p>
                  <div className="count-pills count-pills-2">
                    <button
                      type="button"
                      className={`count-pill ${isPrivate ? 'selected' : ''}`}
                      aria-pressed={isPrivate}
                      onClick={() => setIsPrivate(true)}
                    >
                      Private (Code)
                    </button>
                    <button
                      type="button"
                      className={`count-pill ${!isPrivate ? 'selected' : ''}`}
                      aria-pressed={!isPrivate}
                      onClick={() => setIsPrivate(false)}
                    >
                      Public (Open)
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  className="btn-gold btn-full"
                  disabled={busy}
                  onClick={() =>
                    onCreateRoom({
                      maxPlayers: teamMode ? 4 : seats,
                      isPrivate,
                      teamMode,
                      tokensToWin,
                    })
                  }
                >
                  {busy ? 'Creating…' : isPrivate ? 'Create Private Room' : 'Create Public Room'}
                </button>
              </div>
            ) : (
              <div className="online-panel-body">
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
                    onChange={(e) => {
                      const nextCode = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
                      setJoinCode(nextCode);
                      onJoinCodeChange?.(nextCode);
                    }}
                    placeholder="A1B2C3"
                  />
                  <button
                    type="submit"
                    className="btn-gold btn-full"
                    disabled={busy || joinCode.trim().length !== 6}
                  >
                    {busy ? 'Joining…' : 'Join by Code'}
                  </button>
                </form>

                <div className="public-rooms-box">
                  <div className="public-rooms-head">
                    <span className="setup-label">Open Public Rooms</span>
                    <button
                      type="button"
                      className="top-pill-btn"
                      disabled={loadingPublic}
                      onClick={() => void refreshPublicRooms()}
                    >
                      {loadingPublic ? 'Refreshing…' : 'Refresh'}
                    </button>
                  </div>
                  {publicRooms.length === 0 ? (
                    <p className="public-rooms-empty">
                      {loadingPublic ? 'Looking for open rooms…' : 'No public rooms waiting right now.'}
                    </p>
                  ) : (
                    <div className="public-rooms-list">
                      {publicRooms.map((item) => (
                        <div key={item.id} className="public-room-row">
                          <div className="public-room-meta">
                            <span className="public-room-host">{item.ownerName}</span>
                            <span className="public-room-tags">
                              {item.playerCount}/{item.maxPlayers}P ·{' '}
                              {item.teamMode ? '2v2' : 'Solo'} ·{' '}
                              {item.tokensToWin === 1 ? '1 Goti' : '4 Gotis'}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="top-pill-btn"
                            disabled={busy}
                            onClick={() => onJoinRoom(item.code)}
                          >
                            Join
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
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
              onClick={() => void copyText(room.code, 'code')}
              title="Tap to copy room code"
            >
              <span>{room.code}</span>
              <span className="copy-hint">{copied === 'code' ? 'Copied!' : 'Tap to copy'}</span>
            </button>
            <button
              type="button"
              className="btn-outline btn-full"
              onClick={() => {
                const inviteUrl = `${window.location.origin}/online/room/${room.code}`;
                void copyText(inviteUrl, 'link');
              }}
            >
              {copied === 'link' ? 'Invite Link Copied!' : 'Copy Invite Link'}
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
