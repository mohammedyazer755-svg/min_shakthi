import React, { useEffect, useRef, useState } from 'react';
import { X, UserRound, Lock, Eye, EyeOff, Zap, ShieldCheck, Loader2 } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { ErrorBanner } from '../ErrorBanner';
import './AuthModal.css';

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
  const { login, error, clearError } = useAuth();
  const dialogRef = useRef<HTMLDivElement>(null);

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});

  useEffect(() => {
    if (isOpen) {
      setEmail(initialEmail || '');
      setPassword('');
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
  }, [isClosing, isSubmitting]);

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
      nextErrors.email = 'Enter your username.';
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

    setIsSubmitting(true);
    const ok = await login(email.trim(), password);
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

        {/* Modal Header with MIN-SAKTHI Editorial Serif Typography */}
        <div className="auth-header-wrapper">
          <div className="auth-brand-kicker">MIN-SAKTHI</div>

          <div className="auth-brand-badge">
            <Zap className="w-3.5 h-3.5 auth-badge-icon" aria-hidden="true" />
            <span>SECURE ACCESS</span>
          </div>

          <h2 id="auth-modal-title" className="auth-main-heading">
            Welcome to
            <span className="auth-heading-accent">Min-Sakthi.</span>
          </h2>

          <p id="auth-modal-description" className="auth-sub-text">
            Sign in with the account provided by your administrator.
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
          <div className="auth-input-group">
            <label htmlFor="signin-email" className="auth-input-label">
              Username
            </label>
            <div className="auth-input-container">
              <UserRound className="auth-input-icon" aria-hidden="true" />
              <input
                id="signin-email"
                type="text"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
                  if (error) clearError();
                }}
                maxLength={255}
                required
                autoComplete="username"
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
                autoComplete="current-password"
                maxLength={128}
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
            <span>{isSubmitting ? 'Please wait…' : 'Sign In'}</span>
          </button>
        </form>
        {/* Concise Customer-Friendly Session Assurance */}
        <div className="auth-security-notice">
          <ShieldCheck className="w-4 h-4 auth-security-icon" aria-hidden="true" />
          <span>
            Sessions use secure HttpOnly cookies.
          </span>
        </div>
      </div>
    </div>
  );
};

export default AuthModal;
