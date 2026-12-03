import type { Pool } from 'pg';

/** All challenge transitions and counters serialize across processes in PostgreSQL. */
export interface SecurityStore {
  update<T, R>(key: string, initial: T, expiresAt: number, work: (value: T) => Promise<R> | R): Promise<R>;
}

export class PostgresSecurityStore implements SecurityStore {
  constructor(private readonly pool: Pool) {}
  async update<T, R>(key: string, initial: T, expiresAt: number, work: (value: T) => Promise<R> | R): Promise<R> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('INSERT INTO auth_security_records(key,value,expires_at) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
        [key, JSON.stringify(initial), new Date(expiresAt)]);
      const { rows } = await client.query('SELECT value FROM auth_security_records WHERE key=$1 FOR UPDATE', [key]);
      const value = rows[0].value as T;
      const result = await work(value);
      await client.query('UPDATE auth_security_records SET value=$2,expires_at=$3 WHERE key=$1', [key, JSON.stringify(value), new Date(expiresAt)]);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }
}

/** Development/test only. Production AuthService rejects this adapter. */
export class MemorySecurityStore implements SecurityStore {
  private readonly values = new Map<string, unknown>();
  private readonly locks = new Map<string, Promise<unknown>>();
  async update<T, R>(key: string, initial: T, _expiresAt: number, work: (value: T) => Promise<R> | R): Promise<R> {
    const previous = this.locks.get(key) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(async () => {
      const value = structuredClone(this.values.get(key) ?? initial) as T;
      const result = await work(value);
      this.values.set(key, value);
      return result;
    });
    this.locks.set(key, next);
    try { return await next; }
    finally { if (this.locks.get(key) === next) this.locks.delete(key); }
  }
}
