import { useEffect, useState } from 'react';
import { API_BASE } from '../api';
import { useAuth } from '../auth/AuthContext';

interface AuditEntry {
  id: string;
  at: string;
  action: string;
  target: string;
}

export function AuditLog() {
  const { user, accessToken } = useAuth();
  const siteId = user?.siteId;
  const isAdmin = user?.role === 'admin';
  const [logs, setLogs] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!isAdmin || !siteId || !accessToken) return;
    const controller = new AbortController();
    setError(false);
    fetch(`${API_BASE}/api/v1/users/sites/${siteId}/audit-logs?limit=50`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: controller.signal,
    }).then(async response => {
      if (!response.ok) throw new Error('Unable to load audit log');
      const data = await response.json() as { logs: AuditEntry[] };
      if (!controller.signal.aborted) setLogs(data.logs);
    }).catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [isAdmin, siteId, accessToken]);

  if (!isAdmin) return null;

  return (
    <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
      <h1 className="border-b border-[var(--border)] px-5 py-4 text-lg font-semibold">Audit log</h1>
      {error ? <p className="p-5 text-sm" role="alert">Unable to load the audit log.</p>
        : logs?.length ? <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr><th className="px-5 py-3">Time</th><th className="px-5 py-3">Action</th><th className="px-5 py-3">Target</th></tr></thead>
            <tbody>{logs.map(entry => <tr key={entry.id} className="border-t border-[var(--border)]">
              <td className="px-5 py-3">{new Date(entry.at).toLocaleString()}</td>
              <td className="px-5 py-3">{entry.action}</td>
              <td className="px-5 py-3">{entry.target}</td>
            </tr>)}</tbody>
          </table>
        </div> : <p className="p-5 text-sm" role="status">{logs ? 'No actions recorded yet.' : 'Loading audit log...'}</p>}
    </section>
  );
}
