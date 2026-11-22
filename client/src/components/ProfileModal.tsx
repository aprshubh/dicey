import React, { useEffect, useId, useRef, useState } from 'react';
import { authApi } from '../api/auth.js';
import { roomsApi } from '../api/rooms.js';
import type { IUser, UserMatchStats } from '../types.js';

interface ProfileModalProps {
  open: boolean;
  user: IUser | null;
  onClose: () => void;
  onUserUpdated: (user: IUser) => void;
  onLogout: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  open,
  user,
  onClose,
  onUserUpdated,
  onLogout,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [stats, setStats] = useState<UserMatchStats | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const headingId = useId();
  const initializedForUserIdRef = useRef<string | null>(null);
  const userId = user?.id ?? null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && userId) {
      if (!dialog.open || initializedForUserIdRef.current !== userId) {
        initializedForUserIdRef.current = userId;
        setEditingName(false);
        setShowPasswordForm(false);
        setCurrentPassword('');
        setNewPassword('');
        setError('');
        setInfo('');
        if (!dialog.open) dialog.showModal();

        void roomsApi
          .getUserStats()
          .then(setStats)
          .catch(() => setStats(null));
      }
    } else {
      initializedForUserIdRef.current = null;
      if (dialog.open) {
        dialog.close();
      }
    }
  }, [open, userId]);

  useEffect(() => {
    if (user && !editingName) {
      setNameInput(user.name);
    }
  }, [user?.name, editingName]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => onClose();
    dialog.addEventListener('close', handleClose);

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      const onDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) dialog.close();
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      return () => {
        dialog.removeEventListener('close', handleClose);
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, [onClose]);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) return;
    setBusy(true);
    setError('');
    setInfo('');
    try {
      const updated = await authApi.updateProfile(nameInput.trim());
      onUserUpdated(updated);
      setEditingName(false);
      setInfo('Name updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update name.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setInfo('');
    try {
      await authApi.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setShowPasswordForm(false);
      setInfo('Password changed successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change password.');
    } finally {
      setBusy(false);
    }
  };

  if (!user) return null;

  return (
    <dialog
      ref={dialogRef}
      className="game-dialog profile-dialog"
      aria-labelledby={headingId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-head">
        <h2 id={headingId}>Profile</h2>
        <button
          type="button"
          className="icon-close-btn"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      {error && (
        <div className="form-alert form-alert-error" role="alert">
          {error}
        </div>
      )}

      {info && (
        <div className="form-alert form-alert-info" role="status" aria-live="polite">
          {info}
        </div>
      )}

      <div className="profile-hero">
        <span className="profile-avatar-lg">{user.name.charAt(0).toUpperCase()}</span>
        <div className="profile-meta">
          <div className="profile-name-row">
            <strong>{user.name}</strong>
            {user.isVerified && (
              <span className="profile-verified" title="Verified">
                ✓
              </span>
            )}
          </div>
          <span className="profile-email">{user.email}</span>
        </div>
      </div>

      {stats && (
        <div className="profile-stats-row">
          <div className="stat-box">
            <strong>{stats.gamesPlayed}</strong>
            <span>Played</span>
          </div>
          <div className="stat-box">
            <strong>{stats.wins}</strong>
            <span>Wins</span>
          </div>
          <div className="stat-box">
            <strong>{Math.round(stats.winRate)}%</strong>
            <span>Win Rate</span>
          </div>
        </div>
      )}

      {editingName ? (
        <form className="auth-form" onSubmit={(e) => void handleSaveName(e)}>
          <div className="field-block">
            <label htmlFor="profile-name-input">Display Name</label>
            <input
              id="profile-name-input"
              type="text"
              className="field-input field-compact"
              required
              minLength={2}
              maxLength={40}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              autoFocus
            />
          </div>
          <div className="profile-inline-actions">
            <button type="submit" className="btn-gold btn-compact-gold" disabled={busy}>
              {busy ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              className="btn-outline btn-compact-outline"
              onClick={() => setEditingName(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          className="profile-action-row"
          onClick={() => {
            setShowPasswordForm(false);
            setEditingName(true);
          }}
        >
          <span>Edit Name</span>
          <span aria-hidden="true">›</span>
        </button>
      )}

      {showPasswordForm ? (
        <form className="auth-form" onSubmit={(e) => void handleChangePassword(e)}>
          <div className="field-block">
            <label htmlFor="cur-pw">Current Password</label>
            <input
              id="cur-pw"
              type="password"
              className="field-input field-compact"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              autoFocus
            />
          </div>
          <div className="field-block">
            <label htmlFor="new-pw">New Password</label>
            <input
              id="new-pw"
              type="password"
              className="field-input field-compact"
              required
              minLength={8}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="8+ chars, upper, number & symbol"
            />
          </div>
          <div className="profile-inline-actions">
            <button type="submit" className="btn-gold btn-compact-gold" disabled={busy}>
              {busy ? 'Updating…' : 'Update'}
            </button>
            <button
              type="button"
              className="btn-outline btn-compact-outline"
              onClick={() => setShowPasswordForm(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          className="profile-action-row"
          onClick={() => {
            setEditingName(false);
            setShowPasswordForm(true);
          }}
        >
          <span>Change Password</span>
          <span aria-hidden="true">›</span>
        </button>
      )}

      <button
        type="button"
        className="btn-danger-outline btn-full"
        onClick={() => {
          dialogRef.current?.close();
          onLogout();
        }}
      >
        Logout
      </button>
    </dialog>
  );
};
