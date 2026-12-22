import { useState, type FormEvent } from 'react';
import { Users } from 'lucide-react';
import { CreateDeviceAccountSchema } from '@minsakthi/contracts';
import { useAuth } from '../../auth/AuthContext';
import { API_BASE } from '../../api';

export function DeviceAccounts() {
  const { user, accessToken } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  if (user?.role !== 'admin') return null;

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const channels = String(data.get('channels') ?? '').trim();
    const parsed = CreateDeviceAccountSchema.safeParse({
      username: data.get('username'),
      password: data.get('password'),
      deviceId: data.get('deviceId'),
      ...(channels && { channels: channels.split(',') }),
    });
    if (!parsed.success) {
      setFeedback({ ok: false, message: 'Check the username and device ID. Enter a password of at least 12 characters and up to five distinct channel IDs.' });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const response = await fetch(`${API_BASE}/api/v1/users/accounts`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.message || 'Unable to create the account.');
      }
      form.reset();
      setFeedback({ ok: true, message: `${parsed.data.username} can now sign in and view ${parsed.data.deviceId}.` });
    } catch (error) {
      setFeedback({ ok: false, message: (error as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass = 'w-full rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-3 py-2';
  return (
    <section aria-labelledby="device-accounts-title" className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
      <h3 id="device-accounts-title" className="flex items-center gap-2 text-sm font-semibold">
        <Users size={16} aria-hidden="true" /> Create device account
      </h3>
      <p className="text-xs text-[var(--text-secondary)]">The account can view only the assigned device.</p>
      <form onSubmit={createAccount} className="space-y-3 text-sm" autoComplete="off">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span>Username</span>
            <input className={inputClass} name="username" required minLength={3} maxLength={64} pattern="[a-zA-Z0-9][a-zA-Z0-9_.\-]{2,63}" />
          </label>
          <label className="space-y-1">
            <span>Password</span>
            <input className={inputClass} name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" />
          </label>
          <label className="space-y-1">
            <span>MQTT device ID</span>
            <input className={inputClass} name="deviceId" required maxLength={64} placeholder="prototype2" />
          </label>
          <label className="space-y-1">
            <span>Channel IDs for a new device</span>
            <input className={inputClass} name="channels" maxLength={324} placeholder="channel1, channel2" />
            <span className="block text-xs text-[var(--text-secondary)]">Use the IDs sent by the device. Leave blank for an existing device.</span>
          </label>
        </div>
        <button type="submit" disabled={submitting} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-white disabled:opacity-50">
          {submitting ? 'Creating account...' : 'Create account'}
        </button>
        {feedback && <p role={feedback.ok ? 'status' : 'alert'}>{feedback.message}</p>}
      </form>
    </section>
  );
}
