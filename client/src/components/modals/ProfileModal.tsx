import React, { useEffect, useId, useRef, useState } from 'react';
import { authApi } from '../../api/auth.js';
import { roomsApi } from '../../api/rooms.js';
import type { ProfileSection } from '../../router/routes.js';
import type { IUser, UserMatchStats } from '../../types.js';
import { Modal } from '../ui/Modal.js';

interface ProfileModalProps {
  open: boolean;
  user: IUser | null;
  section?: ProfileSection;
  onSectionChange?: (section: ProfileSection) => void;
  onClose: () => void;
  onUserUpdated: (user: IUser) => void;
  onLogout: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  open,
  user,
  section = 'overview',
  onSectionChange,
  onClose,
  onUserUpdated,
  onLogout,
}) => {
  const [stats, setStats] = useState<UserMatchStats | null>(null);
  const [editingName, setEditingName] = useState(section === 'edit-name');
  const [nameInput, setNameInput] = useState('');
  const [usernameInput, setUsernameInput] = useState('');
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const [showPasswordForm, setShowPasswordForm] = useState(section === 'change-password');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const headingId = useId();
  const initializedForUserIdRef = useRef<string | null>(null);
  const userId = user?.id ?? null;

  const updateSection = (next: ProfileSection) => {
    setEditingName(next === 'edit-name');
    setShowPasswordForm(next === 'change-password');
    onSectionChange?.(next);
  };

  useEffect(() => {
    if (open) {
      setEditingName(section === 'edit-name');
      setShowPasswordForm(section === 'change-password');
    }
  }, [open, section]);

  useEffect(() => {
    if (open && userId) {
      if (initializedForUserIdRef.current !== userId) {
        initializedForUserIdRef.current = userId;
        setCurrentPassword('');
        setNewPassword('');
        setError('');
        setInfo('');

        void roomsApi
          .getUserStats()
          .then(setStats)
          .catch(() => setStats(null));
      }
    } else {
      initializedForUserIdRef.current = null;
    }
  }, [open, userId]);

  useEffect(() => {
    if (user && !editingName) {
      setNameInput(user.name);
      setUsernameInput(user.username ?? '');
      setUsernameStatus('idle');
    }
  }, [user?.name, user?.username, editingName]);

  useEffect(() => {
    if (!open || !editingName) {
      setUsernameStatus('idle');
      return;
    }
    const clean = usernameInput.trim().toLowerCase();
    if (!clean || clean === (user?.username ?? '')) {
      setUsernameStatus('idle');
      return;
    }
    if (!/^[a-z0-9_]{3,20}$/.test(clean)) {
      setUsernameStatus('invalid');
      return;
    }
    let cancelled = false;
    setUsernameStatus('checking');
    const timer = window.setTimeout(() => {
      void authApi
        .checkUsername(clean)
        .then((res) => {
          if (!cancelled) setUsernameStatus(res.available ? 'available' : 'taken');
        })
        .catch(() => {
          if (!cancelled) setUsernameStatus('idle');
        });
    }, 320);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, editingName, usernameInput, user?.username]);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) return;
    const cleanUsername = usernameInput.trim().toLowerCase();
    if (cleanUsername && !/^[a-z0-9_]{3,20}$/.test(cleanUsername)) {
      setError('Username must be 3–20 characters (lowercase letters, numbers, underscores).');
      return;
    }
    setBusy(true);
    setError('');
    setInfo('');
    try {
      const updated = await authApi.updateProfile({
        name: nameInput.trim(),
        ...(cleanUsername ? { username: cleanUsername } : {}),
      });
      onUserUpdated(updated);
      updateSection('overview');
      setInfo('Profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update profile.');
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
      updateSection('overview');
      setInfo('Password changed successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open && Boolean(user)} onClose={onClose} labelledBy={headingId} className="profile-dialog">
      {user && (
        <>
          <div className="dialog-head">
            <h2 id={headingId}>Profile</h2>
            <button
              type="button"
              className="icon-close-btn"
              onClick={onClose}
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
          {user.username ? (
            <span className="profile-username-badge">@{user.username}</span>
          ) : (
            <span className="profile-username-missing">No username set yet</span>
          )}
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
          <div className="field-block">
            <label htmlFor="profile-username-input">Unique Username</label>
            <div className="username-input-wrap">
              <span className="username-prefix" aria-hidden="true">@</span>
              <input
                id="profile-username-input"
                type="text"
                className="field-input field-compact username-field-input"
                minLength={3}
                maxLength={20}
                pattern="[a-z0-9_]{3,20}"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={usernameInput}
                onChange={(e) =>
                  setUsernameInput(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20))
                }
                placeholder="your_unique_handle"
              />
            </div>
            {usernameStatus === 'checking' && (
              <span className="username-status username-status-checking">Checking availability…</span>
            )}
            {usernameStatus === 'available' && (
              <span className="username-status username-status-ok">@{usernameInput} is available!</span>
            )}
            {usernameStatus === 'taken' && (
              <span className="username-status username-status-taken">@{usernameInput} is already taken.</span>
            )}
            {usernameStatus === 'invalid' && (
              <span className="field-hint">3–20 chars: lowercase letters, numbers &amp; underscores.</span>
            )}
          </div>
          <div className="profile-inline-actions">
            <button
              type="submit"
              className="btn-gold btn-compact-gold"
              disabled={busy || usernameStatus === 'taken' || usernameStatus === 'invalid'}
            >
              {busy ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              className="btn-outline btn-compact-outline"
              onClick={() => updateSection('overview')}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          className="profile-action-row"
          onClick={() => updateSection('edit-name')}
        >
          <span>Edit Name &amp; Username</span>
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
              onClick={() => updateSection('overview')}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          className="profile-action-row"
          onClick={() => updateSection('change-password')}
        >
          <span>Change Password</span>
          <span aria-hidden="true">›</span>
        </button>
      )}

      <button
        type="button"
        className="btn-danger-outline btn-full"
        onClick={() => {
          onClose();
          onLogout();
        }}
      >
        Logout
      </button>
        </>
      )}
    </Modal>
  );
};
