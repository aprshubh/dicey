import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { inlineDrawerVariants } from '../animations/index.js';
import { roomsApi, type CreateRoomOptions } from '../api/rooms.js';
import { teamForColor } from '../engine/offlineLudo.js';
import {
  DEFAULT_ONLINE_CREATE_SETTINGS,
  type OnlineCreateSettings,
  type OnlineLobbyTab,
} from '../router/routes.js';
import type {
  GameType,
  IUser,
  PublicRoomSummary,
  RealtimeConnectionStatus,
  RoomDocument,
  SnlEntryRule,
  TokensToWin,
} from '../types.js';
import { soundFx } from '../audio/index.js';
import { RoomChatPanel } from '../components/hud/RoomChatPanel.js';
import { VoiceControls } from '../components/hud/VoiceControls.js';
import { COLOR_PALETTE } from '../constants/colors.js';
import type { BlockedPlayersState } from '../hooks/useBlockedPlayers.js';
import type { FriendsState } from '../hooks/useFriends.js';
import type { RoomChatState } from '../hooks/useRoomChat.js';
import type { RoomVoiceState } from '../hooks/useRoomVoice.js';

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
  chat?: RoomChatState | null;
  voice?: RoomVoiceState | null;
  blockedPlayersState?: BlockedPlayersState | null;
  friendsState?: FriendsState | null;
  onOpenFriends?: () => void;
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
  chat = null,
  voice = null,
  blockedPlayersState = null,
  friendsState = null,
  onOpenFriends,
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
  const [gameType, setGameType] = useState<GameType>(initialCreateSettings.gameType);
  const [seats, setSeats] = useState<2 | 3 | 4>(initialCreateSettings.seats);
  const [teamMode, setTeamMode] = useState<boolean>(initialCreateSettings.teamMode);
  const [tokensToWin, setTokensToWin] = useState<TokensToWin>(initialCreateSettings.tokensToWin);
  const [snlEntryRule, setSnlEntryRule] = useState<SnlEntryRule>(initialCreateSettings.snlEntryRule);
  const [isPrivate, setIsPrivate] = useState<boolean>(true);
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [loadingPublic, setLoadingPublic] = useState(false);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invitingFriendId, setInvitingFriendId] = useState<string | null>(null);
  const [inviteNotice, setInviteNotice] = useState<string | null>(null);

  const isSnl = gameType === 'snakes_and_ladders';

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
    setGameType(initialCreateSettings.gameType);
    setTeamMode(initialCreateSettings.teamMode);
    setSeats(initialCreateSettings.teamMode ? 4 : initialCreateSettings.seats);
    setTokensToWin(initialCreateSettings.tokensToWin);
    setSnlEntryRule(initialCreateSettings.snlEntryRule);
  }, [
    initialCreateSettings.gameType,
    initialCreateSettings.teamMode,
    initialCreateSettings.seats,
    initialCreateSettings.tokensToWin,
    initialCreateSettings.snlEntryRule,
  ]);

  useEffect(() => {
    if (initialJoinCode && initialJoinCode !== joinCode) {
      setJoinCode(initialJoinCode);
    }
  }, [initialJoinCode]);

  const emitCreateSettings = (next: Partial<OnlineCreateSettings>) => {
    const nextGame = next.gameType ?? gameType;
    const snl = nextGame === 'snakes_and_ladders';
    const nextTeam = snl ? false : (next.teamMode ?? teamMode);
    const nextSeats = nextTeam ? 4 : (next.seats ?? seats);
    const nextWin = snl ? 1 : (next.tokensToWin ?? tokensToWin);
    const nextEntry = next.snlEntryRule ?? snlEntryRule;
    onCreateSettingsChange?.({
      gameType: nextGame,
      teamMode: nextTeam,
      seats: nextSeats,
      tokensToWin: nextWin,
      snlEntryRule: nextEntry,
    });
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
        <span className="topbar-title">
          {(room ? room.gameType === 'snakes_and_ladders' : isSnl)
            ? 'ONLINE SNAKES & LADDERS'
            : 'ONLINE LUDO'}
        </span>
        <div className="header-icon-actions">
          {onOpenFriends && (
            <button
              type="button"
              className="icon-pill-btn chat-toggle-btn"
              onClick={() => {
                soundFx.click();
                onOpenFriends();
              }}
              aria-label="Open friends list"
              title="Friends & Invites"
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
              {(friendsState?.badgeCount ?? 0) > 0 && (
                <span className="chat-unread-badge">
                  {(friendsState?.badgeCount ?? 0) > 9 ? '9+' : friendsState?.badgeCount}
                </span>
              )}
            </button>
          )}
          {room && chat && room.status !== 'finished' && (
            <button
              type="button"
              className={`icon-pill-btn chat-toggle-btn ${chat.isOpen ? 'is-open' : ''}`}
              onClick={chat.toggleChat}
              aria-label={chat.isOpen ? 'Close lobby chat' : 'Open lobby chat'}
              aria-expanded={chat.isOpen}
              title="Room Chat"
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
              {chat.unreadCount > 0 && !chat.isOpen && (
                <span className="chat-unread-badge" aria-label={`${chat.unreadCount} unread messages`}>
                  {chat.unreadCount > 9 ? '9+' : chat.unreadCount}
                </span>
              )}
            </button>
          )}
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
                  <p className="setup-label">Game</p>
                  <div className="count-pills count-pills-2">
                    <button
                      type="button"
                      className={`count-pill ${!isSnl ? 'selected' : ''}`}
                      aria-pressed={!isSnl}
                      onClick={() => {
                        soundFx.click();
                        setGameType('ludo');
                        emitCreateSettings({ gameType: 'ludo' });
                      }}
                    >
                      Ludo
                    </button>
                    <button
                      type="button"
                      className={`count-pill ${isSnl ? 'selected' : ''}`}
                      aria-pressed={isSnl}
                      onClick={() => {
                        soundFx.click();
                        setGameType('snakes_and_ladders');
                        setTeamMode(false);
                        emitCreateSettings({ gameType: 'snakes_and_ladders', teamMode: false });
                      }}
                    >
                      Snakes &amp; Ladders
                    </button>
                  </div>
                </div>

                {isSnl ? (
                  <div>
                    <p className="setup-label">Entry Rule</p>
                    <div className="count-pills count-pills-2">
                      <button
                        type="button"
                        className={`count-pill ${snlEntryRule === 'classic' ? 'selected' : ''}`}
                        aria-pressed={snlEntryRule === 'classic'}
                        onClick={() => {
                          setSnlEntryRule('classic');
                          emitCreateSettings({ snlEntryRule: 'classic' });
                        }}
                      >
                        Classic Start
                      </button>
                      <button
                        type="button"
                        className={`count-pill ${snlEntryRule === 'open_on_six' ? 'selected' : ''}`}
                        aria-pressed={snlEntryRule === 'open_on_six'}
                        onClick={() => {
                          setSnlEntryRule('open_on_six');
                          emitCreateSettings({ snlEntryRule: 'open_on_six' });
                        }}
                      >
                        Open on 1 or 6
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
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
                  </>
                )}

                {(isSnl || !teamMode) && (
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
                      gameType,
                      maxPlayers: !isSnl && teamMode ? 4 : seats,
                      isPrivate,
                      teamMode: isSnl ? false : teamMode,
                      tokensToWin: isSnl ? 1 : tokensToWin,
                      ...(isSnl ? { snlEntryRule } : {}),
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
                              {item.gameType === 'snakes_and_ladders'
                                ? `Snakes & Ladders · ${item.playerCount}/${item.maxPlayers}P`
                                : `Ludo · ${item.playerCount}/${item.maxPlayers}P · ${item.teamMode ? '2v2' : 'Solo'} · ${item.tokensToWin === 1 ? '1 Goti' : '4 Gotis'}`}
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
          <section className="glass-card online-card lobby-room-card">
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

            <div className="lobby-invite-block">
              <div className="lobby-invite-head">
                <p className="setup-label" style={{ margin: 0 }}>Room Code</p>
                <div className="mode-badges lobby-mode-badges">
                  {room.gameType === 'snakes_and_ladders' ? (
                    <>
                      <span className="mode-badge">S&amp;L · {room.maxPlayers}P</span>
                      <span className="mode-badge">
                        {room.snlEntryRule === 'open_on_six' ? 'OPEN ON 1/6' : 'CLASSIC'}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="mode-badge">
                        {room.teamMode ? '2v2 TEAMS' : `SOLO · ${room.maxPlayers}P`}
                      </span>
                      <span className="mode-badge">
                        {room.tokensToWin === 1 ? '1 GOTI' : '4 GOTIS'}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="lobby-share-row">
                <button
                  type="button"
                  className="room-code-big lobby-code-btn"
                  onClick={() => void copyText(room.code, 'code')}
                  title="Tap to copy room code"
                >
                  <span>{room.code}</span>
                  <span className="copy-hint">{copied === 'code' ? 'Copied!' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  className="btn-outline lobby-link-btn"
                  onClick={() => {
                    const inviteUrl = `${window.location.origin}/online/room/${room.code}`;
                    void copyText(inviteUrl, 'link');
                  }}
                >
                  {copied === 'link' ? 'Link Copied!' : 'Invite Link'}
                </button>
              </div>
            </div>

            <div className="lobby-seats-section">
              <div className="lobby-seats-head">
                <span className="setup-label" style={{ margin: 0 }}>
                  Players ({room.players.length}/{room.maxPlayers})
                </span>
                <div className="lobby-seats-head-right">
                  {friendsState && room.players.length < room.maxPlayers && (
                    <button
                      type="button"
                      className={`top-pill-btn lobby-invite-toggle ${inviteOpen ? 'is-open' : ''}`}
                      aria-expanded={inviteOpen}
                      onClick={() => {
                        soundFx.click();
                        setInviteOpen((prev) => !prev);
                        setInviteNotice(null);
                      }}
                    >
                      {inviteOpen ? 'Hide Friends' : '+ Invite Friends'}
                    </button>
                  )}
                  {voice &&
                    (voice.playbackBlocked && voice.speakerOn ? (
                      <button
                        type="button"
                        className="top-pill-btn lobby-voice-status is-blocked"
                        onClick={() => {
                          soundFx.click();
                          voice.unlockAudio();
                        }}
                      >
                        Tap to Enable Audio
                      </button>
                    ) : (
                      <span
                        className={`lobby-voice-status ${voice.micOn ? 'is-live' : !voice.speakerOn ? 'is-muted' : ''}`}
                      >
                        {voice.micOn
                          ? 'Mic Live'
                          : !voice.speakerOn
                            ? 'Speaker Muted'
                            : 'Voice Ready'}
                      </span>
                    ))}
                </div>
              </div>

              <MotionConfig reducedMotion="user">
                <AnimatePresence initial={false}>
                  {inviteOpen && friendsState && (
                    <motion.div
                      key="lobby-invite-drawer"
                      className="lobby-invite-drawer-clip"
                      variants={inlineDrawerVariants}
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                    >
                      <div className="lobby-invite-drawer">
                        {inviteNotice && (
                          <p className="lobby-invite-notice" role="status">
                            {inviteNotice}
                          </p>
                        )}
                        {friendsState.friends.length === 0 ? (
                          <div className="lobby-invite-empty">
                            <span>No friends in your list yet.</span>
                            {onOpenFriends && (
                              <button
                                type="button"
                                className="top-pill-btn friend-invite-btn"
                                onClick={() => {
                                  soundFx.click();
                                  onOpenFriends();
                                }}
                              >
                                + Add Friends
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="lobby-invite-list">
                            {friendsState.friends.map((friend) => {
                              const inRoom = room.players.some((pl) => pl.id === friend.id);
                              const alreadyInvited = (friendsState.invitedByRoom[room.id] ?? []).includes(
                                friend.id,
                              );
                              const isSending = invitingFriendId === friend.id;
                              return (
                                <div key={friend.id} className="lobby-invite-item">
                                  <span className="user-avatar-dot friend-avatar-sm">
                                    {friend.name.charAt(0).toUpperCase()}
                                  </span>
                                  <div className="friend-meta">
                                    <span className="friend-name">{friend.name}</span>
                                    {friend.username && (
                                      <span className="friend-handle">@{friend.username}</span>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    className={`top-pill-btn ${inRoom || alreadyInvited ? 'top-pill-muted' : 'friend-invite-btn'}`}
                                    disabled={inRoom || alreadyInvited || isSending}
                                    onClick={async () => {
                                      soundFx.click();
                                      setInvitingFriendId(friend.id);
                                      setInviteNotice(null);
                                      try {
                                        await friendsState.inviteToRoom(room.id, friend.id);
                                        setInviteNotice(`Invited ${friend.name}!`);
                                      } catch (err) {
                                        setInviteNotice(
                                          err instanceof Error ? err.message : 'Could not send invite.',
                                        );
                                      } finally {
                                        setInvitingFriendId(null);
                                      }
                                    }}
                                  >
                                    {inRoom
                                      ? 'In Room'
                                      : alreadyInvited
                                        ? 'Invited ✓'
                                        : isSending
                                          ? 'Sending…'
                                          : 'Invite'}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </MotionConfig>

              {voice?.voiceError && (
                <div className="form-alert form-alert-error lobby-voice-error" role="alert">
                  <span>{voice.voiceError}</span>
                  <button
                    type="button"
                    className="icon-close-btn"
                    onClick={voice.clearVoiceError}
                    aria-label="Dismiss voice notice"
                  >
                    ✕
                  </button>
                </div>
              )}

              <div className="waiting-seats">
                {Array.from({ length: room.maxPlayers }, (_, idx) => {
                  const p = room.players[idx];
                  const slotColors: Array<'red' | 'green' | 'yellow' | 'blue'> = [
                    'red',
                    'green',
                    'yellow',
                    'blue',
                  ];
                  const seatColor = p?.color ?? slotColors[idx];
                  const teamId = room.teamMode && seatColor ? teamForColor(seatColor) : null;
                  const isSelf = Boolean(p && p.id === user.id);
                  const isSpeaking = Boolean(p && voice?.speakingByUserId[p.id]);
                  const accent = p ? COLOR_PALETTE[p.color].main : undefined;

                  return (
                    <div
                      key={idx}
                      className={`waiting-seat ${p ? 'filled' : ''} ${isSpeaking ? 'is-speaking' : ''}`}
                      style={accent ? ({ '--seat-accent': accent } as React.CSSProperties) : undefined}
                    >
                      <span
                        className="seat-dot"
                        style={{
                          background: accent ?? 'var(--surface-muted)',
                        }}
                      />
                      <span className="seat-name">
                        {p ? p.name : 'Waiting for player…'}
                        {isSelf && <span className="seat-you-tag"> (You)</span>}
                      </span>
                      {teamId && (
                        <span className={`team-badge team-badge-${teamId}`}>
                          {teamId === 1 ? 'T1' : 'T2'}
                        </span>
                      )}
                      {p && p.id === room.ownerId && <span className="host-tag">HOST</span>}
                      {p && !isSelf && blockedPlayersState && (
                        <button
                          type="button"
                          className="top-pill-btn top-pill-muted"
                          onClick={() => {
                            soundFx.click();
                            blockedPlayersState.toggleBlockedPlayer({ id: p.id, name: p.name });
                          }}
                          title={
                            blockedPlayersState.isBlocked(p.id)
                              ? `Unblock ${p.name}`
                              : `Block ${p.name} (hides chat and voice)`
                          }
                        >
                          {blockedPlayersState.isBlocked(p.id) ? 'Unblock' : 'Block'}
                        </button>
                      )}
                      {p && voice && !voice.isBlocked(p.id) && (
                        <VoiceControls
                          isSelf={isSelf}
                          playerName={p.name}
                          micOn={isSelf ? voice.micOn : Boolean(voice.remoteMicByUserId[p.id])}
                          micBusy={isSelf ? voice.micBusy : false}
                          speakerOn={
                            isSelf ? voice.speakerOn : voice.speakerOn && !voice.mutedPeers[p.id]
                          }
                          isSpeaking={isSpeaking}
                          accentColor={accent}
                          size="lobby"
                          onToggleMic={isSelf ? () => void voice.toggleMic() : undefined}
                          onToggleSpeaker={
                            isSelf ? voice.toggleSpeaker : () => voice.togglePeerMute(p.id)
                          }
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {chat && room.status !== 'finished' && (
              <button
                type="button"
                className="lobby-chat-bar"
                onClick={chat.openChat}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
                <span className="lobby-chat-bar-text">
                  {chat.messages.length > 0
                    ? `${chat.messages[chat.messages.length - 1].senderName}: ${chat.messages[chat.messages.length - 1].text}`
                    : 'Open Room Chat — say hi while waiting…'}
                </span>
                {chat.unreadCount > 0 && !chat.isOpen && (
                  <span className="lobby-chat-bar-badge">
                    {chat.unreadCount > 9 ? '9+' : chat.unreadCount}
                  </span>
                )}
              </button>
            )}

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

      {room && chat && room.status !== 'finished' && (
        <RoomChatPanel
          open={chat.isOpen}
          roomId={room.id}
          messages={chat.messages}
          currentUserId={user.id}
          error={chat.chatError}
          disabled={connectionStatus !== 'connected'}
          draft={chat.draft}
          onDraftChange={chat.setDraft}
          sending={chat.sending}
          onClose={chat.closeChat}
          onSend={chat.sendMessage}
          onBlockPlayer={blockedPlayersState?.toggleBlockedPlayer}
        />
      )}
    </div>
  );
};
