import React from 'react';
import type { RoomInviteEntry } from '../../api/friends.js';
import { soundFx } from '../../audio/index.js';

interface RoomInviteToastProps {
  invite: RoomInviteEntry | null;
  joiningInviteId?: string | null;
  onJoin: (invite: RoomInviteEntry) => void;
  onDismiss: (inviteId: string) => void;
}

export const RoomInviteToast: React.FC<RoomInviteToastProps> = ({
  invite,
  joiningInviteId = null,
  onJoin,
  onDismiss,
}) => {
  if (!invite) return null;

  const isJoining = Boolean(joiningInviteId);
  const isJoiningThis = joiningInviteId === invite.id;

  const gameLabel =
    invite.gameType === 'snakes_and_ladders'
      ? `Snakes & Ladders · ${invite.maxPlayers}P`
      : `Ludo · ${invite.teamMode ? '2v2 Teams' : `${invite.maxPlayers}P`}`;

  return (
    <div className="room-invite-toast" role="status" aria-live="polite">
      <div className="room-invite-toast-copy">
        <span className="room-invite-toast-kicker">Room Invite</span>
        <span className="room-invite-toast-title">
          <strong>{invite.fromName}</strong> invited you to {gameLabel}
        </span>
      </div>
      <div className="room-invite-toast-actions">
        <button
          type="button"
          className="top-pill-btn friend-invite-btn"
          disabled={isJoining}
          onClick={() => {
            soundFx.click();
            onJoin(invite);
          }}
        >
          {isJoiningThis ? 'Joining…' : 'Join'}
        </button>
        <button
          type="button"
          className="icon-close-btn"
          onClick={() => {
            soundFx.click();
            onDismiss(invite.id);
          }}
          aria-label="Dismiss room invite"
        >
          ✕
        </button>
      </div>
    </div>
  );
};
