import React, { useEffect, useId, useRef, useState } from 'react';
import { friendsApi, type RoomInviteEntry, type UserSearchResult } from '../../api/friends.js';
import { soundFx } from '../../audio/index.js';
import type { FriendsState } from '../../hooks/useFriends.js';
import type { RoomDocument } from '../../types.js';
import { Modal } from '../ui/Modal.js';

interface FriendsModalProps {
  open: boolean;
  onClose: () => void;
  friendsState: FriendsState;
  activeRoom?: RoomDocument | null;
  joiningInviteId?: string | null;
  onAcceptInvite: (invite: RoomInviteEntry) => void | Promise<boolean | void>;
}

type FriendsTab = 'friends' | 'requests' | 'add';

export const FriendsModal: React.FC<FriendsModalProps> = ({
  open,
  onClose,
  friendsState,
  activeRoom = null,
  joiningInviteId = null,
  onAcceptInvite,
}) => {
  const headingId = useId();
  const [tab, setTab] = useState<FriendsTab>('friends');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<UserSearchResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);

  const canInviteToActiveRoom = Boolean(
    activeRoom && activeRoom.status === 'waiting' && activeRoom.players.length < activeRoom.maxPlayers,
  );
  const activeRoomMemberIds = new Set((activeRoom?.players ?? []).map((p) => p.id));
  const invitedForActiveRoom = activeRoom
    ? new Set(friendsState.invitedByRoom[activeRoom.id] ?? [])
    : new Set<string>();

  const latestInboxCountRef = useRef(0);
  latestInboxCountRef.current =
    friendsState.incomingRequests.length + friendsState.roomInvites.length;
  const refreshRef = useRef(friendsState.refresh);
  refreshRef.current = friendsState.refresh;

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    setSearchError(null);
    setTab(latestInboxCountRef.current > 0 ? 'requests' : 'friends');
    void refreshRef.current();
  }, [open]);

  useEffect(() => {
    if (!open || tab !== 'add') return;
    const clean = searchQuery.trim().replace(/^@+/, '');
    if (clean.length < 2) {
      setSearchResults([]);
      setSearchError(null);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearchError(null);
    setSearching(true);
    const timer = window.setTimeout(() => {
      void friendsApi
        .searchUsers(clean)
        .then((users) => {
          if (!cancelled) {
            setSearchResults(users);
            setSearchError(null);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setSearchResults([]);
            setSearchError(
              err instanceof Error ? err.message : 'Could not search players. Please try again.',
            );
          }
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 260);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, tab, searchQuery]);

  const runAction = async (
    id: string,
    action: () => Promise<string | void>,
    successText?: string,
  ) => {
    setBusyId(id);
    setFeedback(null);
    try {
      const dynamicMessage = await action();
      const message = typeof dynamicMessage === 'string' ? dynamicMessage : successText;
      if (message) setFeedback({ kind: 'info', text: message });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Something went wrong.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const requestsCount = friendsState.incomingRequests.length + friendsState.roomInvites.length;

  return (
    <Modal open={open} onClose={onClose} labelledBy={headingId} className="friends-dialog">
      <div className="dialog-head">
        <h2 id={headingId}>Friends</h2>
        <button
          type="button"
          className="icon-close-btn"
          onClick={() => {
            soundFx.click();
            onClose();
          }}
          aria-label="Close friends"
        >
          ✕
        </button>
      </div>

      <div className="segmented-tabs segmented-tabs-3" role="tablist" aria-label="Friends sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'friends'}
          className={`seg-tab ${tab === 'friends' ? 'active' : ''}`}
          onClick={() => {
            soundFx.click();
            setTab('friends');
            setFeedback(null);
          }}
        >
          Friends ({friendsState.friends.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'requests'}
          className={`seg-tab ${tab === 'requests' ? 'active' : ''}`}
          onClick={() => {
            soundFx.click();
            setTab('requests');
            setFeedback(null);
          }}
        >
          Inbox{requestsCount > 0 ? ` (${requestsCount})` : ''}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'add'}
          className={`seg-tab ${tab === 'add' ? 'active' : ''}`}
          onClick={() => {
            soundFx.click();
            setTab('add');
            setFeedback(null);
          }}
        >
          + Add
        </button>
      </div>

      {feedback && (
        <div
          className={`form-alert ${feedback.kind === 'error' ? 'form-alert-error' : 'form-alert-info'}`}
          role="status"
          style={{ marginTop: 10 }}
        >
          {feedback.text}
        </div>
      )}

      <div className="friends-body">
        {tab === 'friends' && (
          <>
            {friendsState.friends.length === 0 ? (
              <div className="friends-empty">
                <p>No friends added yet.</p>
                <button
                  type="button"
                  className="btn-gold btn-compact-gold"
                  onClick={() => setTab('add')}
                >
                  Find Friends
                </button>
              </div>
            ) : (
              <div className="friends-list">
                {friendsState.friends.map((friend) => {
                  const inRoom = activeRoomMemberIds.has(friend.id);
                  const alreadyInvited = invitedForActiveRoom.has(friend.id);
                  return (
                    <div key={friend.id} className="friend-row">
                      <span className="user-avatar-dot friend-avatar">
                        {friend.name.charAt(0).toUpperCase()}
                      </span>
                      <div className="friend-meta">
                        <span className="friend-name">{friend.name}</span>
                        {friend.username && (
                          <span className="friend-handle">@{friend.username}</span>
                        )}
                      </div>
                      <div className="friend-actions">
                        {canInviteToActiveRoom && activeRoom && (
                          <button
                            type="button"
                            className={`top-pill-btn ${alreadyInvited || inRoom ? 'top-pill-muted' : 'friend-invite-btn'}`}
                            disabled={inRoom || alreadyInvited || busyId === `inv:${friend.id}`}
                            onClick={() =>
                              void runAction(
                                `inv:${friend.id}`,
                                () => friendsState.inviteToRoom(activeRoom.id, friend.id),
                                `Invited ${friend.name} to Room ${activeRoom.code}!`,
                              )
                            }
                          >
                            {inRoom
                              ? 'In Room'
                              : alreadyInvited
                                ? 'Invited ✓'
                                : busyId === `inv:${friend.id}`
                                  ? 'Sending…'
                                  : 'Invite'}
                          </button>
                        )}
                        <button
                          type="button"
                          className="top-pill-btn top-pill-muted"
                          disabled={busyId === `rem:${friend.id}`}
                          onClick={() =>
                            void runAction(
                              `rem:${friend.id}`,
                              () => friendsState.removeFriend(friend.id),
                              `Removed ${friend.name} from friends.`,
                            )
                          }
                          title="Remove friend"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {tab === 'requests' && (
          <div className="friends-requests-stack">
            {friendsState.roomInvites.length > 0 && (
              <div className="friends-subsection">
                <p className="setup-label">Game Invites</p>
                <div className="friends-list">
                  {friendsState.roomInvites.map((invite) => (
                    <div key={invite.id} className="friend-row friend-invite-row">
                      <span className="user-avatar-dot friend-avatar">
                        {invite.fromName.charAt(0).toUpperCase()}
                      </span>
                      <div className="friend-meta">
                        <span className="friend-name">{invite.fromName}</span>
                        <span className="friend-handle">
                          {invite.gameType === 'snakes_and_ladders'
                            ? `Snakes & Ladders · ${invite.maxPlayers}P`
                            : `Ludo · ${invite.teamMode ? '2v2' : `${invite.maxPlayers}P`}`}{' '}
                          · {invite.roomCode}
                        </span>
                      </div>
                      <div className="friend-actions">
                        <button
                          type="button"
                          className="top-pill-btn friend-invite-btn"
                          disabled={Boolean(joiningInviteId)}
                          onClick={() => {
                            soundFx.click();
                            void Promise.resolve(onAcceptInvite(invite)).then((joined) => {
                              if (joined !== false) onClose();
                            });
                          }}
                        >
                          {joiningInviteId === invite.id ? 'Joining…' : 'Join'}
                        </button>
                        <button
                          type="button"
                          className="top-pill-btn top-pill-muted"
                          onClick={() => void friendsState.dismissInvite(invite.id)}
                          aria-label="Dismiss invite"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="friends-subsection">
              <p className="setup-label">Incoming Requests</p>
              {friendsState.incomingRequests.length === 0 ? (
                <p className="public-rooms-empty">No incoming friend requests.</p>
              ) : (
                <div className="friends-list">
                  {friendsState.incomingRequests.map((req) => (
                    <div key={req.id} className="friend-row">
                      <span className="user-avatar-dot friend-avatar">
                        {req.user.name.charAt(0).toUpperCase()}
                      </span>
                      <div className="friend-meta">
                        <span className="friend-name">{req.user.name}</span>
                        {req.user.username && (
                          <span className="friend-handle">@{req.user.username}</span>
                        )}
                      </div>
                      <div className="friend-actions">
                        <button
                          type="button"
                          className="top-pill-btn friend-invite-btn"
                          disabled={busyId === `acc:${req.id}`}
                          onClick={() =>
                            void runAction(
                              `acc:${req.id}`,
                              () => friendsState.acceptRequest(req.id),
                              `You and ${req.user.name} are now friends!`,
                            )
                          }
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          className="top-pill-btn top-pill-muted"
                          disabled={busyId === `dec:${req.id}`}
                          onClick={() =>
                            void runAction(`dec:${req.id}`, () =>
                              friendsState.deleteRequest(req.id),
                            )
                          }
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {friendsState.outgoingRequests.length > 0 && (
              <div className="friends-subsection">
                <p className="setup-label">Sent Requests</p>
                <div className="friends-list">
                  {friendsState.outgoingRequests.map((req) => (
                    <div key={req.id} className="friend-row">
                      <span className="user-avatar-dot friend-avatar">
                        {req.user.name.charAt(0).toUpperCase()}
                      </span>
                      <div className="friend-meta">
                        <span className="friend-name">{req.user.name}</span>
                        {req.user.username && (
                          <span className="friend-handle">@{req.user.username}</span>
                        )}
                      </div>
                      <div className="friend-actions">
                        <button
                          type="button"
                          className="top-pill-btn top-pill-muted"
                          disabled={busyId === `can:${req.id}`}
                          onClick={() =>
                            void runAction(`can:${req.id}`, () =>
                              friendsState.deleteRequest(req.id),
                            )
                          }
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'add' && (
          <div className="friends-add-box">
            <input
              type="search"
              className="field-input field-compact friends-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by @username or name…"
              autoComplete="off"
              aria-label="Search players by username or name"
            />
            {searchQuery.trim().replace(/^@+/, '').length < 2 ? (
              <p className="public-rooms-empty">Type at least 2 characters to search players.</p>
            ) : searching ? (
              <p className="public-rooms-empty">Searching players…</p>
            ) : searchError ? (
              <div className="form-alert form-alert-error" role="alert">
                {searchError}
              </div>
            ) : searchResults.length === 0 ? (
              <p className="public-rooms-empty">No players found matching "{searchQuery.trim()}".</p>
            ) : (
              <div className="friends-list">
                {searchResults.map((person) => (
                  <div key={person.id} className="friend-row">
                    <span className="user-avatar-dot friend-avatar">
                      {person.name.charAt(0).toUpperCase()}
                    </span>
                    <div className="friend-meta">
                      <span className="friend-name">{person.name}</span>
                      {person.username && (
                        <span className="friend-handle">@{person.username}</span>
                      )}
                    </div>
                    <div className="friend-actions">
                      {person.relation === 'friends' ? (
                        <span className="friend-status-pill">Friends ✓</span>
                      ) : person.relation === 'outgoing' ? (
                        <span className="friend-status-pill">Sent</span>
                      ) : person.relation === 'incoming' && person.requestId ? (
                        <button
                          type="button"
                          className="top-pill-btn friend-invite-btn"
                          disabled={busyId === `acc:${person.requestId}`}
                          onClick={() =>
                            void runAction(
                              `acc:${person.requestId!}`,
                              async () => {
                                await friendsState.acceptRequest(person.requestId!);
                                setSearchResults((prev) =>
                                  prev.map((u) =>
                                    u.id === person.id ? { ...u, relation: 'friends' } : u,
                                  ),
                                );
                              },
                              `You and ${person.name} are now friends!`,
                            )
                          }
                        >
                          Accept
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="top-pill-btn friend-invite-btn"
                          disabled={busyId === `add:${person.id}`}
                          onClick={() =>
                            void runAction(
                              `add:${person.id}`,
                              async () => {
                                const res = await friendsState.sendRequest({
                                  targetUserId: person.id,
                                });
                                setSearchResults((prev) =>
                                  prev.map((u) =>
                                    u.id === person.id
                                      ? {
                                          ...u,
                                          relation:
                                            res.status === 'accepted' ? 'friends' : 'outgoing',
                                        }
                                      : u,
                                  ),
                                );
                                  return res.status === 'accepted'
                                    ? `You and ${person.name} are now friends!`
                                    : `Friend request sent to ${person.name}!`;
                                },
                              )
                          }
                        >
                          {busyId === `add:${person.id}` ? 'Sending…' : '+ Add'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
