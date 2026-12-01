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
  onAccountDeleted: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  open,
  user,
  section = 'overview',
  onSectionChange,
  onClose,
  onUserUpdated,
  onLogout,
  onAccountDeleted,
}) => {
  const [stats, setStats] = useState<UserMatchStats | null>(null);
  const [editingName, setEditingName] = useState(section === 'edit-name');
  const [nameInput, setNameInput] = useState('');
  const [usernameInput, setUsernameInput] = useState('');
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const [showPasswordForm, setShowPasswordForm] = useState(section === 'change-password');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showDeleteForm, setShowDeleteForm] = useState(section === 'delete-account');
  const [deleteOtpSent, setDeleteOtpSent] = useState(false);
  const [deleteOtp, setDeleteOtp] = useState('');
  const [deleteRemainingToday, setDeleteRemainingToday] = useState<number | null>(null);
  const [deleteDailyLimit, setDeleteDailyLimit] = useState<number>(3);
  const [deleteCooldownLeft, setDeleteCooldownLeft] = useState(0);
  const [deleteDevToken, setDeleteDevToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const headingId = useId();
  const initializedForUserIdRef = useRef<string | null>(null);
  const userId = user?.id ?? null;

  const updateSection = (next: ProfileSection) => {
    setEditingName(next === 'edit-name');
    setShowPasswordForm(next === 'change-password');
    setShowDeleteForm(next === 'delete-account');
    setError('');
    setInfo('');
    if (next !== 'delete-account') {
      setDeleteOtp('');
      setDeleteDevToken('');
    }
    onSectionChange?.(next);
  };

  useEffect(() => {
    if (open) {
      setEditingName(section === 'edit-name');
      setShowPasswordForm(section === 'change-password');
      setShowDeleteForm(section === 'delete-account');
    }
  }, [open, section]);

  useEffect(() => {
    if (deleteCooldownLeft <= 0) return;
    const timer = window.setInterval(() => {
      setDeleteCooldownLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [deleteCooldownLeft]);

  useEffect(() => {
    if (open && userId) {
      if (initializedForUserIdRef.current !== userId) {
        initializedForUserIdRef.current = userId;
        setCurrentPassword('');
        setNewPassword('');
        setDeleteOtpSent(false);
        setDeleteOtp('');
        setDeleteRemainingToday(null);
        setDeleteCooldownLeft(0);
        setDeleteDevToken('');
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

  const handleRequestDeleteOtp = async () => {
    setBusy(true);
    setError('');
    setInfo('');
    try {
      const res = await authApi.requestDeleteAccountOtp();
      setDeleteOtpSent(true);
      setDeleteRemainingToday(res.data.remainingToday);
      setDeleteDailyLimit(res.data.dailyLimit);
      setDeleteCooldownLeft(res.data.cooldownSeconds || 60);
      setDeleteDevToken(res.data.deleteToken ?? '');
      setInfo(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send deletion code.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOtp = deleteOtp.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setError('Please enter the 6-digit OTP sent to your email.');
      return;
    }
    setBusy(true);
    setError('');
    setInfo('');
    try {
      await authApi.confirmDeleteAccount(cleanOtp);
      setDeleteOtp('');
      setDeleteOtpSent(false);
      setDeleteDevToken('');
      onAccountDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete account.');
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

      {showDeleteForm ? (
        <div className="delete-account-panel">
          <p className="delete-account-warning">
            Deleting your account is <strong>permanent</strong> and cannot be undone. Your profile,
            friends list, and active sessions will be removed.
          </p>

          {!deleteOtpSent ? (
            <>
              <p className="delete-otp-meta">
                We will send a 6-digit confirmation OTP to <strong>{user.email}</strong> (limit:{' '}
                {deleteDailyLimit} requests per 24 hours).
              </p>
              <div className="profile-inline-actions">
                <button
                  type="button"
                  className="btn-danger-solid"
                  disabled={busy}
                  onClick={() => void handleRequestDeleteOtp()}
                >
                  {busy ? 'Sending…' : 'Send Delete OTP'}
                </button>
                <button
                  type="button"
                  className="btn-outline btn-compact-outline"
                  disabled={busy}
                  onClick={() => updateSection('overview')}
                >
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <form className="auth-form" onSubmit={(e) => void handleConfirmDeleteAccount(e)}>
              <div className="field-block">
                <label htmlFor="delete-account-otp">6-Digit Delete OTP</label>
                <input
                  id="delete-account-otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  className="field-input field-compact"
                  required
                  maxLength={6}
                  pattern="\d{6}"
                  placeholder="Enter 6-digit code"
                  value={deleteOtp}
                  onChange={(e) => setDeleteOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  autoFocus
                />
                <span className="delete-otp-meta">
                  Sent to {user.email}. Expires in 10 minutes.
                  {deleteRemainingToday !== null &&
                    ` (${deleteRemainingToday} of ${deleteDailyLimit} daily OTPs left)`}
                </span>
                {deleteDevToken && (
                  <span className="delete-otp-meta">
                    Dev OTP: <strong>{deleteDevToken}</strong>
                  </span>
                )}
              </div>

              <div className="profile-inline-actions">
                <button
                  type="submit"
                  className="btn-danger-solid"
                  disabled={busy || deleteOtp.length !== 6}
                >
                  {busy ? 'Deleting…' : 'Delete Forever'}
                </button>
                <button
                  type="button"
                  className="btn-outline btn-compact-outline"
                  disabled={busy}
                  onClick={() => updateSection('overview')}
                >
                  Cancel
                </button>
              </div>

              <button
                type="button"
                className="btn-outline btn-compact-outline btn-full"
                disabled={busy || deleteCooldownLeft > 0 || deleteRemainingToday === 0}
                onClick={() => void handleRequestDeleteOtp()}
              >
                {deleteRemainingToday === 0
                  ? 'Daily OTP limit reached'
                  : deleteCooldownLeft > 0
                    ? `Resend OTP in ${deleteCooldownLeft}s`
                    : 'Resend Delete OTP'}
              </button>
            </form>
          )}
        </div>
      ) : (
        <button
          type="button"
          className="profile-action-row profile-action-row-danger"
          onClick={() => updateSection('delete-account')}
        >
          <span>Delete Account</span>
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
