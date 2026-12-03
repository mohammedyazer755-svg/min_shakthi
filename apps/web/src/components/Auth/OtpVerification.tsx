import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Loader2, MailCheck, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';

export function OtpVerification({ onSuccess, onBack, onPending }: {
  onSuccess: () => void; onBack: () => void; onPending: () => void;
}) {
  const { challenge, verifyOtp, resendOtp, error, clearError } = useAuth();
  const [digits, setDigits] = useState<string[]>(Array(6).fill(''));
  const [busy, setBusy] = useState<'verify' | 'resend' | null>(null);
  const [now, setNow] = useState(Date.now());
  const [notice, setNotice] = useState('');
  const [verified, setVerified] = useState(false);
  const inputs = useRef<Array<HTMLInputElement | null>>([]);
  const inFlight = useRef(false);

  useEffect(() => {
    inputs.current[0]?.focus();
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  if (!challenge) return null;
  const cooldown = Math.max(0, Math.ceil((challenge.resendAt - now) / 1000));
  const expired = now >= challenge.expiresAt;

  function enter(value: string, index: number) {
    const numeric = value.replace(/\D/g, '').slice(0, 6);
    setNotice(''); clearError();
    setDigits(previous => {
      const next = [...previous];
      if (numeric.length > 1) {
        // Full-code autofill or paste replaces all boxes from the first digit.
        const start = numeric.length === 6 ? 0 : index;
        numeric.split('').forEach((digit, offset) => { if (start + offset < 6) next[start + offset] = digit; });
      } else next[index] = numeric;
      return next;
    });
    const target = numeric.length === 6 ? 5 : Math.min(index + numeric.length, 5);
    inputs.current[target]?.focus();
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (inFlight.current || digits.some(d => !d) || expired) return;
    inFlight.current = true; setBusy('verify');
    const result = await verifyOtp(digits.join(''), () => { setVerified(true); setNotice('Access verified. Opening your workspace…'); });
    setBusy(null); inFlight.current = false;
    if (result === 'authenticated') onSuccess();
    else if (result === 'pending') onPending();
    else { setDigits(Array(6).fill('')); inputs.current[0]?.focus(); }
  }

  return <div className="auth-otp-stage">
    <div className="auth-header-wrapper">
      <div className="auth-brand-kicker">MIN-SAKTHI</div>
      <div className="auth-brand-badge"><ShieldCheck size={14} className="auth-security-icon" aria-hidden="true" />SECURE VERIFICATION</div>
      <div className="auth-otp-seal" aria-hidden="true"><MailCheck size={27} /><span><Check size={10} /></span></div>
      <h2 id="auth-modal-title" className="auth-main-heading">Verify your <span className="auth-heading-accent auth-otp-heading">access.</span></h2>
      <p id="auth-modal-description" className="auth-sub-text">Enter the six-digit verification code sent to your registered work email.</p>
      <div className="auth-otp-destination"><span className="auth-otp-dot" />{challenge.maskedEmail}</div>
    </div>
    <form onSubmit={submit} aria-busy={Boolean(busy)}>
      <div className="auth-otp-label"><span>VERIFICATION CODE</span><span>6 DIGITS</span></div>
      <div className="auth-otp-inputs" role="group" aria-label="Six-digit verification code">
        {digits.map((digit, index) => <input
          key={index} ref={element => { inputs.current[index] = element; }}
          className={`auth-otp-digit ${digit ? 'is-filled' : ''}`} type="text" inputMode="numeric" pattern="[0-9]*"
          autoComplete={index === 0 ? 'one-time-code' : 'off'} value={digit}
          aria-label={`Digit ${index + 1} of 6`} aria-invalid={Boolean(error)} aria-describedby="otp-status"
          disabled={Boolean(busy)} onFocus={event => event.target.select()}
          onChange={event => enter(event.target.value, index)}
          onPaste={event => { event.preventDefault(); enter(event.clipboardData.getData('text'), index); }}
          onKeyDown={event => {
            if (event.key === 'Backspace') {
              event.preventDefault();
              const target = digit ? index : Math.max(0, index - 1);
              setDigits(previous => previous.map((d, i) => i === target ? '' : d));
              inputs.current[target]?.focus(); clearError();
            } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
              event.preventDefault(); inputs.current[Math.max(0, Math.min(5, index + (event.key === 'ArrowLeft' ? -1 : 1)))]?.focus();
            } else if (event.key === 'Home') { event.preventDefault(); inputs.current[0]?.focus(); }
            else if (event.key === 'End') { event.preventDefault(); inputs.current[5]?.focus(); }
          }}
        />)}
      </div>
      <p id="otp-status" className={`auth-otp-status ${error || expired ? 'is-error' : ''}`} role="status" aria-live="polite">
        {verified ? notice : error || (expired ? 'This code has expired. Request a new code.' : notice || 'Your code is valid for five minutes.')}
      </p>
      <button type="submit" className="auth-submit-btn" disabled={Boolean(busy) || expired || digits.some(d => !d)}>
        {verified ? <Check size={16} /> : busy === 'verify' ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
        {verified ? 'Access verified' : busy === 'verify' ? 'Verifying…' : 'Verify & Continue'}<ArrowRight size={16} />
      </button>
      <div className="auth-otp-resend"><span>Didn’t receive a code?</span><button type="button" className="auth-text-btn" disabled={Boolean(busy) || cooldown > 0} onClick={async () => {
        if (inFlight.current) return;
        inFlight.current = true; setBusy('resend');
        if (await resendOtp()) { setDigits(Array(6).fill('')); setNow(Date.now()); setNotice('A new code has been sent. Use the latest email.'); }
        setBusy(null); inFlight.current = false; inputs.current[0]?.focus();
      }}>{busy === 'resend' ? 'Sending…' : 'Resend code'}</button>{cooldown > 0 && <span className="auth-otp-countdown">in {cooldown}s</span>}</div>
      <div className="auth-otp-navigation"><button type="button" className="auth-text-btn" disabled={Boolean(busy)} onClick={onBack}><ArrowLeft size={14} />Back to Sign In</button><button type="button" className="auth-text-btn" disabled={Boolean(busy)} onClick={onBack}>Change email</button></div>
    </form>
  </div>;
}
