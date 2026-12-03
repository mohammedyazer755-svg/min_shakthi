import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendVerificationEmail } from './email.js';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe('server-only email delivery adapter', () => {
  it('requires configured credentials and never simulates delivery', async () => {
    vi.stubEnv('RESEND_API_KEY',''); vi.stubEnv('AUTH_EMAIL_FROM','');
    const fetchMock = vi.fn(); vi.stubGlobal('fetch',fetchMock);
    await expect(sendVerificationEmail('member@example.test','582719')).rejects.toThrow('EMAIL_UNAVAILABLE');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('sends branded HTML and text through the provider only from the server', async () => {
    vi.stubEnv('RESEND_API_KEY','test-only-provider-key'); vi.stubEnv('AUTH_EMAIL_FROM','Min-Sakthi <verify@example.test>');
    const fetchMock = vi.fn().mockResolvedValue({ ok:true }); vi.stubGlobal('fetch',fetchMock);
    await sendVerificationEmail('member@example.test','582719');
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url,options] = fetchMock.mock.calls[0]!; expect(url).toBe('https://api.resend.com/emails');
    expect(options.headers.Authorization).toBe('Bearer test-only-provider-key');
    expect(JSON.parse(options.body)).toMatchObject({ to:['member@example.test'],from:'Min-Sakthi <verify@example.test>' });
    expect(JSON.parse(options.body).text).toContain('582719');
  });
  it('maps provider errors and network failures to a generic unavailable error', async () => {
    vi.stubEnv('RESEND_API_KEY','test-only-provider-key'); vi.stubEnv('AUTH_EMAIL_FROM','verify@example.test');
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok:false }).mockRejectedValueOnce(new Error('provider-secret-detail'));
    vi.stubGlobal('fetch',fetchMock);
    await expect(sendVerificationEmail('member@example.test','582719')).rejects.toThrow('EMAIL_UNAVAILABLE');
    await expect(sendVerificationEmail('member@example.test','582719')).rejects.toThrow('EMAIL_UNAVAILABLE');
  });
});
