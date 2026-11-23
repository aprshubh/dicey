import React, { useEffect, useId, useRef, useState } from 'react';
import { authApi } from '../api/auth.js';
import { ApiError } from '../api/client.js';
import type { IUser } from '../types.js';

type AuthMode = 'login' | 'register' | 'verify' | 'forgot' | 'reset';

interface AuthModalProps {
  open: boolean;
  initialMode?: AuthMode;
  initialToken?: string;
  onClose: () => void;
  onSuccess: (user: IUser) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  initialMode = 'login',
  initialToken = '',
  onClose,
  onSuccess,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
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
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setMode(initialMode);
      setCode(initialToken || '');
      setPassword('');
      setShowPassword(false);
      setNeedsVerify(false);
      setError('');
      setInfo('');
      if (!dialog.open) {
        dialog.showModal();
      }
    } else {
      setPassword('');
      setCode('');
      setShowPassword(false);
      setNeedsVerify(false);
      if (dialog.open) {
        dialog.close();
      }
    }
  }, [open, initialMode, initialToken]);

  // Light-dismiss fallback for browsers without native dialog.closedBy
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      setPassword('');
      setCode('');
      setShowPassword(false);
      setNeedsVerify(false);
      onClose();
    };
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

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError('');
    setInfo('');
    setNeedsVerify(false);
    setShowPassword(false);
    if (next !== 'verify' && next !== 'reset') setCode('');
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
        const res = await authApi.register(name.trim(), email.trim(), password);
        const devCode = res.verificationToken ?? '';
        setCode(devCode);
        setMode('verify');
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
    <dialog
      ref={dialogRef}
      className="game-dialog auth-dialog"
      aria-labelledby={headingId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-head">
        <h2 id={headingId}>{titles[mode]}</h2>
        <button
          type="button"
          className="icon-close-btn"
          onClick={() => dialogRef.current?.close()}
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

        <button type="submit" className="btn-gold btn-full" disabled={loading}>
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
    </dialog>
  );
};
