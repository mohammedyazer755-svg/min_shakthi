import { useState, type FormEvent } from 'react';
import { Users } from 'lucide-react';
import { CreateDeviceAccountSchema } from '@minsakthi/contracts';
import { useAuth } from '../../auth/AuthContext';
import { API_BASE } from '../../api';

export function DeviceAccounts({ devices, onCreated }: { devices: string[]; onCreated?: (deviceId: string) => void }) {
  const { user, accessToken } = useAuth();
  const [deviceChoice, setDeviceChoice] = useState('');
  const isNew = deviceChoice === ':new';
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
      deviceId: isNew ? data.get('deviceId') : deviceChoice,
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
      setDeviceChoice('');
      onCreated?.(parsed.data.deviceId);
      setFeedback({ ok: true, message: `${parsed.data.username} can now sign in and view ${parsed.data.deviceId}.` });
    } catch (error) {
      setFeedback({ ok: false, message: (error as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass = 'block w-full rounded-lg border border-[var(--border-strong)] bg-[var(--canvas)] px-3 py-2.5 text-sm';
  return (
    <section aria-labelledby="device-accounts-title" className="max-w-3xl overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
      <header className="flex items-start gap-4 border-b border-[var(--border)] px-5 py-5 sm:px-7">
        <div className="rounded-xl bg-[var(--surface-raised)] p-3 text-[var(--accent)]"><Users size={22} aria-hidden="true" /></div>
        <div>
          <h1 id="device-accounts-title" className="text-xl font-semibold tracking-tight">Create a device account</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">Give someone a login for one MQTT device.</p>
        </div>
      </header>
      <form onSubmit={createAccount} className="px-5 py-6 sm:px-7" autoComplete="off">
        <fieldset disabled={submitting} className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5 text-sm font-medium">
              <span>Username</span>
              <input className={inputClass} name="username" required minLength={3} maxLength={64} placeholder="e.g. customer01" />
            </label>
            <label className="space-y-1.5 text-sm font-medium">
              <span>Password</span>
              <input className={inputClass} name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" placeholder="At least 12 characters" />
            </label>
          </div>
          <div className="space-y-4 border-t border-[var(--border)] pt-5">
            <label className="block space-y-1.5 text-sm font-medium">
              <span>Assigned MQTT device</span>
              <select className={inputClass} required value={deviceChoice} onChange={event => setDeviceChoice(event.target.value)}>
                <option value="" disabled>Choose a device</option>
                {devices.map(deviceId => <option key={deviceId} value={deviceId}>{deviceId}</option>)}
                <option value=":new">Register a new device</option>
              </select>
            </label>
            {isNew && <div className="grid gap-4 rounded-xl border border-[var(--border)] p-4 sm:grid-cols-2">
              <label className="space-y-1.5 text-sm font-medium">
                <span>MQTT device ID</span>
                <input className={inputClass} name="deviceId" required maxLength={64} placeholder="e.g. prototype2" />
              </label>
              <label className="space-y-1.5 text-sm font-medium">
                <span>MQTT channel IDs</span>
                <input className={inputClass} name="channels" required maxLength={324} placeholder="channel1, channel2" />
                <span className="block text-xs font-normal text-[var(--text-secondary)]">Enter up to five IDs in display order, separated by commas.</span>
              </label>
            </div>}
          </div>
          <button type="submit" className="w-full rounded-lg bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto">
            {submitting ? 'Creating account...' : 'Create account'}
          </button>
        </fieldset>
        {feedback && <p className="mt-4 rounded-lg border border-[var(--border)] px-3 py-2 text-sm" role={feedback.ok ? 'status' : 'alert'}>{feedback.message}</p>}
      </form>
    </section>
  );
}
