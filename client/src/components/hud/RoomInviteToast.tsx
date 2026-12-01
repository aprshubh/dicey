import React from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { toastVariants } from '../../animations/index.js';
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
  const isJoining = Boolean(joiningInviteId);
  const isJoiningThis = Boolean(invite && joiningInviteId === invite.id);

  const gameLabel = invite
    ? invite.gameType === 'snakes_and_ladders'
      ? `Snakes & Ladders · ${invite.maxPlayers}P`
      : `Ludo · ${invite.teamMode ? '2v2 Teams' : `${invite.maxPlayers}P`}`
    : '';

  return (
    <MotionConfig reducedMotion="user">
      <div className="room-invite-toast-anchor" aria-live="polite" aria-atomic="true">
        <AnimatePresence mode="wait">
          {invite && (
            <motion.div
              key={invite.id}
              className="room-invite-toast"
              role="status"
              variants={toastVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
            >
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
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
};
