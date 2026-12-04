import React, { useEffect, useRef, useState } from 'react';
import { X, Mail, Lock, Eye, EyeOff, Zap, ShieldCheck, Loader2 } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { ErrorBanner } from '../ErrorBanner';
import './AuthModal.css';
import { OtpVerification } from './OtpVerification';

export interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  initialEmail?: string;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialEmail = '',
}) => {
  const { login, register, challenge, pendingApproval, cancelChallenge, error, clearError } = useAuth();
  const dialogRef = useRef<HTMLDivElement>(null);

  const [mode, setMode] = useState<'login' | 'register' | 'pending'>('login');
  const [displayName, setDisplayName] = useState('');
  const [siteId, setSiteId] = useState('');
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});

  useEffect(() => {
    if (isOpen) {
      setEmail(initialEmail || '');
      setPassword('');
      setMode('login');
      setShowPassword(false);
      setFieldErrors({});
      setIsClosing(false);
    }
  }, [initialEmail, isOpen]);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const closeTimerRef = useRef<number | null>(null);
  const hasFocusedRef = useRef(false);
  const triggerElementRef = useRef<HTMLElement | null>(null);

  const requestClose = React.useCallback(() => {
    if (isClosing || isSubmitting) return;
    void cancelChallenge();
    const reduced =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ||
        document.documentElement.getAttribute('data-motion') === 'reduce');
    if (reduced) {
      onCloseRef.current();
      return;
    }
    setIsClosing(true);
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setIsClosing(false);
      onCloseRef.current();
    }, 220);
  }, [isClosing, isSubmitting, cancelChallenge]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      clearError();
      hasFocusedRef.current = false;
      if (triggerElementRef.current && typeof triggerElementRef.current.focus === 'function') {
        triggerElementRef.current.focus();
        triggerElementRef.current = null;
      }
      return;
    }

    if (!triggerElementRef.current && typeof document !== 'undefined') {
      triggerElementRef.current = document.activeElement as HTMLElement | null;
    }

    if (!hasFocusedRef.current) {
      const emailInput = dialogRef.current?.querySelector<HTMLInputElement>('#signin-email');
      emailInput?.focus();
      hasFocusedRef.current = true;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        requestClose();
      } else if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetWidth > 0 || el.offsetHeight > 0);

        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (!first || !last) return;

        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, clearError, requestClose]);

  if (!isOpen) return null;

  const validateFields = (): boolean => {
    const nextErrors: { email?: string; password?: string } = {};
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      nextErrors.email = 'Enter your work email address.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextErrors.email = 'Enter a valid work email address.';
    }

    if (!password) {
      nextErrors.password = 'Enter your password.';
    }

    setFieldErrors(nextErrors);
    return !nextErrors.email && !nextErrors.password;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    clearError();

    if (!validateFields()) {
      return;
    }

    if (mode === 'register' && (!displayName.trim() || !/^[a-f0-9-]{36}$/i.test(siteId.trim()) || password.length < 12)) {
      setFieldErrors({ password: 'Use at least 12 characters and enter your name and valid organization ID.' }); return;
    }
    setIsSubmitting(true);
    const ok = mode === 'register'
      ? await register({ email:email.trim().toLowerCase(),password,displayName:displayName.trim(),siteId:siteId.trim() })
      : await login(email.trim(), password);
    setPassword('');
    setIsSubmitting(false);
    if (ok) {
      onClose();
      if (onSuccess) onSuccess();
    }
  };

  return (
    <div
      className={`auth-glass-backdrop ${isClosing ? 'is-closing' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      aria-describedby="auth-modal-description"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      {/* Warm champagne & burgundy ambient reflections behind the frosted glass card */}
      <div className="auth-ambient-shadow" aria-hidden="true" />
      <div className="auth-ambient-olive" aria-hidden="true" />

      <div
        ref={dialogRef}
        className={`auth-glass-card ${isClosing ? 'is-closing' : ''}`}
      >
        {/* Top-Right Frosted Glass Close Button */}
        <button
          type="button"
          onClick={requestClose}
          className="auth-close-btn"
          aria-label="Close authentication modal"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>

        {challenge ? <OtpVerification
          onSuccess={() => { onClose(); onSuccess?.(); }}
          onPending={() => setMode('pending')}
          onBack={() => { void cancelChallenge(); setPassword(''); setMode('login'); window.setTimeout(() => dialogRef.current?.querySelector<HTMLInputElement>('#signin-email')?.focus(), 0); }}
        /> : pendingApproval || mode === 'pending' ? <div className="auth-otp-stage auth-pending-state" role="status">
          <div className="auth-brand-kicker">MIN-SAKTHI</div>
          <ShieldCheck className="auth-security-icon" size={40} aria-hidden="true" />
          <h2 id="auth-modal-title" className="auth-main-heading">Email verified.</h2>
          <p id="auth-modal-description" className="auth-sub-text">Your account is awaiting organization approval. Your administrator must approve access before you can sign in.</p>
          <button type="button" className="auth-text-btn" onClick={() => { void cancelChallenge(); setMode('login'); }}>Back to Sign In</button>
        </div> : <>
        {/* Modal Header with MIN-SAKTHI Editorial Serif Typography */}
        <div className="auth-header-wrapper">
          <div className="auth-brand-kicker">MIN-SAKTHI</div>

          <div className="auth-brand-badge">
            <Zap className="w-3.5 h-3.5 auth-badge-icon" aria-hidden="true" />
            <span>SECURE ACCESS</span>
          </div>

          <h2 id="auth-modal-title" className="auth-main-heading">
            {mode === 'register' ? 'Join your' : 'Welcome to'}
            <span className="auth-heading-accent">{mode === 'register' ? 'workspace.' : 'Min-Sakthi.'}</span>
          </h2>

          <p id="auth-modal-description" className="auth-sub-text">
            {mode === 'register' ? 'Verify your work email, then request organization approval.' : 'Sign in to your energy intelligence workspace.'}
          </p>
        </div>

        {/* Inline Server Auth Error Banner */}
        {error && (
          <ErrorBanner
            title="Unable to Sign In"
            message={error}
            onDismiss={clearError}
            className="mb-4 auth-error-banner"
          />
        )}

        {/* Form Controls */}
        <form onSubmit={handleSubmit} noValidate>
          {mode === 'register' && <>
            <div className="auth-input-group"><label htmlFor="signup-name" className="auth-input-label">Full name</label><input id="signup-name" className="auth-input-field auth-registration-input" autoComplete="name" value={displayName} required maxLength={120} onChange={e => setDisplayName(e.target.value)} /></div>
            <div className="auth-input-group"><label htmlFor="signup-site" className="auth-input-label">Organization ID</label><input id="signup-site" className="auth-input-field auth-registration-input" value={siteId} required placeholder="Provided by your administrator" onChange={e => setSiteId(e.target.value)} /><p className="auth-registration-hint">Ask your administrator for your organization ID.</p></div>
          </>}
          {/* Work Email */}
          <div className="auth-input-group">
            <label htmlFor="signin-email" className="auth-input-label">
              Work Email
            </label>
            <div className="auth-input-container">
              <Mail className="auth-input-icon" aria-hidden="true" />
              <input
                id="signin-email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
                  if (error) clearError();
                }}
                placeholder="name@company.com"
                required
                autoComplete="email"
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? 'signin-email-error' : undefined}
                className={`auth-input-field ${fieldErrors.email ? 'has-error' : ''}`}
              />
            </div>
            {fieldErrors.email && (
              <p id="signin-email-error" className="auth-field-error" role="alert">
                {fieldErrors.email}
              </p>
            )}
          </div>

          {/* Password */}
          <div className="auth-input-group">
            <label htmlFor="signin-password" className="auth-input-label">
              Password
            </label>
            <div className="auth-input-container">
              <Lock className="auth-input-icon" aria-hidden="true" />
              <input
                id="signin-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
                  if (error) clearError();
                }}
                placeholder="Enter your password"
                required
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                minLength={mode === 'register' ? 12 : 8}
                maxLength={mode === 'register' ? 128 : undefined}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? 'signin-password-error' : undefined}
                className={`auth-input-field has-toggle ${fieldErrors.password ? 'has-error' : ''}`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="auth-password-toggle-btn"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {fieldErrors.password && (
              <p id="signin-password-error" className="auth-field-error" role="alert">
                {fieldErrors.password}
              </p>
            )}
          </div>

          {/* Remember Me */}
          {mode === 'login' && <div className="auth-options-row">
            <label className="auth-checkbox-label">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="auth-checkbox-input"
              />
              <span>Remember me</span>
            </label>
          </div>}

          {/* Primary Burgundy Gradient Submit Button */}
          <button
            type="submit"
            disabled={isSubmitting}
            className="auth-submit-btn"
          >
            {isSubmitting ? (
              <Loader2 className="w-4 h-4 animate-spin auth-btn-icon" aria-hidden="true" />
            ) : (
              <Zap className="w-4 h-4 auth-btn-icon" aria-hidden="true" />
            )}
            <span>{isSubmitting ? 'Please wait…' : mode === 'register' ? 'Create Account' : 'Sign In'}</span>
          </button>
        </form>
        <button type="button" className="auth-text-btn auth-mode-toggle" disabled={isSubmitting} onClick={() => { setMode(mode === 'register' ? 'login' : 'register'); setPassword(''); clearError(); setFieldErrors({}); }}>
          {mode === 'register' ? 'Already have an account? Sign In' : 'New to Min-Sakthi? Create an account'}
        </button>

        </>}

        {/* Concise Customer-Friendly Session Assurance */}
        <div className="auth-security-notice">
          <ShieldCheck className="w-4 h-4 auth-security-icon" aria-hidden="true" />
          <span>
            Protected by encrypted sessions and secure HttpOnly cookies.
          </span>
        </div>
      </div>
    </div>
  );
};

export default AuthModal;
