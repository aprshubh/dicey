import React, { useEffect, useId, useState } from 'react';
import { authApi } from '../../api/auth.js';
import { ApiError } from '../../api/client.js';
import type { IUser } from '../../types.js';
import { Modal } from '../ui/Modal.js';

export type AuthMode = 'login' | 'register' | 'verify' | 'forgot' | 'reset';

interface AuthModalProps {
  open: boolean;
  initialMode?: AuthMode;
  initialToken?: string;
  onModeChange?: (mode: AuthMode) => void;
  onClose: () => void;
  onSuccess: (user: IUser) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  initialMode = 'login',
  initialToken = '',
  onModeChange,
  onClose,
  onSuccess,
}) => {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState(initialToken);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [needsVerify, setNeedsVerify] = useState(false);

  const headingId = useId();
  const pwHelpId = useId();
  const pwWarnId = useId();

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setCode(initialToken || '');
      setPassword('');
      setShowPassword(false);
      setNeedsVerify(false);
      setError('');
      setInfo('');
    } else {
      setPassword('');
      setCode('');
      setShowPassword(false);
      setNeedsVerify(false);
      setUsernameStatus('idle');
    }
  }, [open, initialMode, initialToken]);

  useEffect(() => {
    if (!open || mode !== 'register') {
      setUsernameStatus('idle');
      return;
    }
    const clean = username.trim().toLowerCase();
    if (!clean) {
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
  }, [open, mode, username]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError('');
    setInfo('');
    setNeedsVerify(false);
    setShowPassword(false);
    if (next !== 'verify' && next !== 'reset') setCode('');
    onModeChange?.(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await authApi.login(email.trim(), password);
        setPassword('');
        setCode('');
        setShowPassword(false);
        onSuccess(res.user);
      } else if (mode === 'register') {
        const cleanUsername = username.trim().toLowerCase();
        if (!/^[a-z0-9_]{3,20}$/.test(cleanUsername)) {
          setError('Username must be 3–20 characters (lowercase letters, numbers, underscores).');
          setLoading(false);
          return;
        }
        const res = await authApi.register(name.trim(), email.trim(), password, cleanUsername);
        const devCode = res.verificationToken ?? '';
        setCode(devCode);
        setMode('verify');
        onModeChange?.('verify');
        if (devCode) {
          setInfo(`Development mode: verification OTP ${devCode} pre-filled.`);
        } else if (res.emailSent === false) {
          setInfo('Account created, but verification email could not be delivered. Tap Resend code to try again.');
        } else {
          setInfo('We sent a verification code to your email.');
        }
      } else if (mode === 'verify') {
        await authApi.verifyEmail(code.trim(), email.trim());
        setCode('');
        if (email && password) {
          const res = await authApi.login(email.trim(), password);
          setPassword('');
          setShowPassword(false);
          onSuccess(res.user);
        } else {
          try {
            const profile = await authApi.getProfile();
            setPassword('');
            setShowPassword(false);
            onSuccess(profile);
          } catch {
            setPassword('');
            setMode('login');
            setInfo('Email verified! Sign in to play online.');
          }
        }
      } else if (mode === 'forgot') {
        const res = await authApi.forgotPassword(email.trim());
        const devCode = res.data?.resetToken ?? '';
        setCode(devCode);
        setMode('reset');
        onModeChange?.('reset');
        setInfo(
          devCode
            ? `Development mode: password reset OTP ${devCode} pre-filled.`
            : res.message || 'If an active account exists with that email, a password reset code has been sent.'
        );
      } else if (mode === 'reset') {
        await authApi.resetPassword(code.trim(), password, email.trim());
        setPassword('');
        setCode('');
        setShowPassword(false);
        setMode('login');
        setInfo('Password updated. Sign in with your new password.');
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'EMAIL_NOT_VERIFIED') setNeedsVerify(true);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to complete request.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (!email.trim()) return;
    setLoading(true);
    setError('');
    try {
      const res = await authApi.resendVerification(email.trim());
      const devCode = res.data?.verificationToken ?? '';
      setCode(devCode);
      setMode('verify');
      setInfo(
        devCode
          ? `Development mode: verification OTP ${devCode} pre-filled.`
          : res.message || 'If an unverified account exists with that email, a verification code has been sent.'
      );
      setNeedsVerify(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend code.');
    } finally {
      setLoading(false);
    }
  };

  const titles: Record<AuthMode, string> = {
    login: 'Sign in to Play Online',
    register: 'Create Account',
    verify: 'Verify Email',
    forgot: 'Forgot Password',
    reset: 'Reset Password',
  };

  const requiresStrongPw = mode === 'register' || mode === 'reset';

  return (
    <Modal open={open} onClose={onClose} labelledBy={headingId} className="auth-dialog">
      <div className="dialog-head">
        <h2 id={headingId}>{titles[mode]}</h2>
        <button
          type="button"
          className="icon-close-btn"
          onClick={onClose}
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      {(mode === 'login' || mode === 'register') && (
        <div className="segmented-tabs" role="group" aria-label="Account mode">
          <button
            type="button"
            className={`seg-tab ${mode === 'login' ? 'active' : ''}`}
            aria-pressed={mode === 'login'}
            onClick={() => switchMode('login')}
          >
            Login
          </button>
          <button
            type="button"
            className={`seg-tab ${mode === 'register' ? 'active' : ''}`}
            aria-pressed={mode === 'register'}
            onClick={() => switchMode('register')}
          >
            Register
          </button>
        </div>
      )}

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

      {needsVerify && (
        <div className="verify-inline-row">
          <button
            type="button"
            className="btn-ghost-sm"
            onClick={() => void handleResend()}
            disabled={loading}
          >
            Resend Code
          </button>
          <button
            type="button"
            className="btn-ghost-sm"
            onClick={() => switchMode('verify')}
          >
            Enter Code
          </button>
        </div>
      )}

      <form
        className="auth-form"
        method="POST"
        aria-labelledby={headingId}
        onSubmit={(e) => void handleSubmit(e)}
      >
        {mode === 'register' && (
          <>
            <div className="field-block">
              <label htmlFor="modal-name">Player Name</label>
              <input
                id="modal-name"
                name="name"
                type="text"
                className="field-input"
                required
                minLength={2}
                maxLength={40}
                autoComplete="name"
                enterKeyHint="next"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                autoFocus
              />
            </div>
            <div className="field-block">
              <label htmlFor="modal-username">Unique Username</label>
              <div className="username-input-wrap">
                <span className="username-prefix" aria-hidden="true">@</span>
                <input
                  id="modal-username"
                  name="username"
                  type="text"
                  className="field-input username-field-input"
                  required
                  minLength={3}
                  maxLength={20}
                  pattern="[a-z0-9_]{3,20}"
                  autoComplete="username"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="next"
                  value={username}
                  onChange={(e) =>
                    setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20))
                  }
                  placeholder="ludo_king"
                />
              </div>
              {usernameStatus === 'checking' && (
                <span className="username-status username-status-checking">Checking availability…</span>
              )}
              {usernameStatus === 'available' && (
                <span className="username-status username-status-ok">@{username} is available!</span>
              )}
              {usernameStatus === 'taken' && (
                <span className="username-status username-status-taken">@{username} is already taken.</span>
              )}
              {usernameStatus === 'invalid' && (
                <span className="field-hint">3–20 chars: lowercase letters, numbers &amp; underscores.</span>
              )}
            </div>
          </>
        )}

        <div className="field-block">
          <label htmlFor="modal-email">Email</label>
          <input
            id="modal-email"
            name="email"
            type="email"
            className="field-input"
            required
            autoComplete="email"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint={mode === 'forgot' ? 'send' : 'next'}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoFocus={mode !== 'register' && mode !== 'verify' && mode !== 'reset'}
          />
        </div>

        {(mode === 'verify' || mode === 'reset') && (
          <div className="field-block">
            <label htmlFor="modal-otp">
              {mode === 'verify' ? '6-Digit Verification OTP' : '6-Digit Reset OTP'}
            </label>
            <input
              id="modal-otp"
              name="otp"
              type="text"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              className="field-input code-field"
              required
              autoComplete="one-time-code"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint={mode === 'reset' ? 'next' : 'done'}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              autoFocus
            />
          </div>
        )}

        {(mode === 'login' || mode === 'register' || mode === 'reset') && (
          <div className="field-block">
            <div className="field-label-row">
              <label htmlFor="modal-password">
                {mode === 'reset' ? 'New Password' : 'Password'}
              </label>
              <button
                type="button"
                className="pw-toggle"
                aria-pressed={showPassword}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-describedby={pwWarnId}
                onClick={() => setShowPassword((p) => !p)}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
              <span id={pwWarnId} className="visually-hidden">
                Warning: this displays your password on screen.
              </span>
            </div>
            <input
              id="modal-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              className="field-input"
              required
              minLength={mode === 'login' ? 1 : 8}
              maxLength={72}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              aria-describedby={requiresStrongPw ? pwHelpId : undefined}
              enterKeyHint="done"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'login' ? 'Enter password' : '8+ chars with upper, number & symbol'}
            />
            {requiresStrongPw && (
              <span id={pwHelpId} className="field-hint">
                Min 8 chars: uppercase, lowercase, number &amp; symbol.
              </span>
            )}
          </div>
        )}

        <button
          type="submit"
          className="btn-gold btn-full"
          disabled={
            loading ||
            (mode === 'register' && (usernameStatus === 'taken' || usernameStatus === 'invalid'))
          }
        >
          {loading
            ? 'Please wait…'
            : mode === 'login'
              ? 'Login'
              : mode === 'register'
                ? 'Create Account'
                : mode === 'verify'
                  ? 'Verify & Play'
                  : mode === 'forgot'
                    ? 'Send Reset Code'
                    : 'Update Password'}
        </button>
      </form>

      <div className="auth-footer-links">
        {mode === 'login' && (
          <>
            <button type="button" className="link-btn" onClick={() => switchMode('forgot')}>
              Forgot password?
            </button>
            <button type="button" className="link-btn" onClick={() => switchMode('verify')}>
              Have OTP?
            </button>
          </>
        )}
        {mode === 'verify' && email && (
          <button
            type="button"
            className="link-btn"
            onClick={() => void handleResend()}
            disabled={loading}
          >
            Resend code
          </button>
        )}
        {(mode === 'forgot' || mode === 'reset' || mode === 'verify') && (
          <button type="button" className="link-btn" onClick={() => switchMode('login')}>
            Back to Login
          </button>
        )}
      </div>
    </Modal>
  );
};
