import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, RefreshCw, Users } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { API_BASE } from '../../api';

interface AccountRequest { userId: string; displayName: string; email: string; emailVerified: boolean }

export function AccountApprovals() {
  const { user, accessToken } = useAuth();
  const [accounts, setAccounts] = useState<AccountRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [approving, setApproving] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    if (!accessToken || user?.role !== 'admin') return;
    const id = ++generation.current;
    setLoading(true); setError('');
    try {
      const response = await fetch(`${API_BASE}/api/v1/auth/accounts/pending`, { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!response.ok) throw new Error('Unable to load account requests. Please try again.');
      const data = await response.json() as { accounts: AccountRequest[] };
      if (id === generation.current) setAccounts(data.accounts);
    } catch (err) { if (id === generation.current) setError((err as Error).message); }
    finally { if (id === generation.current) setLoading(false); }
  }, [accessToken, user?.role]);
  useEffect(() => { void refresh(); return () => { ++generation.current; }; }, [refresh]);
  if (user?.role !== 'admin') return null;

  async function approve(account: AccountRequest) {
    if (!account.emailVerified || approving) return;
    setApproving(account.userId); setError(''); setNotice('');
    try {
      const response = await fetch(`${API_BASE}/api/v1/auth/accounts/${account.userId}/approve`, {
        method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }, body: '{}',
      });
      if (!response.ok) throw new Error('Unable to approve this account. Refresh the requests and try again.');
      setNotice(`${account.displayName} can now sign in with email verification.`);
      await refresh();
    } catch (err) { setError((err as Error).message); }
    finally { setApproving(null); }
  }

  return <section aria-labelledby="account-approvals-title" className="rounded-xl border p-5 space-y-4" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-card)' }}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 id="account-approvals-title" className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}><Users size={16} style={{ color: 'var(--accent)' }} />Account approvals</h3>
        <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>Review requests for your organization. Approved members receive viewer access.</p>
      </div>
      <button type="button" disabled={loading || Boolean(approving)} onClick={() => { void refresh(); }} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs disabled:opacity-50 focus-visible:outline focus-visible:outline-2" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)' }}><RefreshCw size={13} />Refresh requests</button>
    </div>
    {error && <p role="alert" className="text-xs" style={{ color: 'var(--status-critical)' }}>{error}</p>}
    {notice && <p role="status" className="text-xs flex items-center gap-2" style={{ color: 'var(--status-good, #56602c)' }}><CheckCircle2 size={14} />{notice}</p>}
    {loading ? <p role="status" className="text-xs flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}><Loader2 size={14} className="animate-spin" />Loading account requests…</p>
      : accounts.length === 0 ? <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>No accounts are awaiting approval.</p>
        : <ul className="divide-y" style={{ borderColor: 'var(--border)' }}>{accounts.map(account => <li key={account.userId} className="py-3 flex flex-wrap items-center justify-between gap-3" style={{ borderColor: 'var(--border)' }}>
          <div className="min-w-0"><p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>{account.displayName}</p><p className="text-xs break-all mt-1" style={{ color: 'var(--text-secondary)' }}>{account.email}</p><p className="text-[11px] mt-1" style={{ color: account.emailVerified ? '#56602c' : 'var(--text-secondary)' }}>{account.emailVerified ? 'Email verified' : 'Awaiting email verification'}</p></div>
          <button type="button" disabled={!account.emailVerified || Boolean(approving)} onClick={() => { void approve(account); }} aria-label={`Approve ${account.displayName} as viewer`} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" style={{ background: 'var(--accent)', color: '#fff' }}>
            {approving === account.userId ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}Approve viewer
          </button>
        </li>)}</ul>}
  </section>;
}
