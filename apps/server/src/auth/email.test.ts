import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendVerificationEmail, verifyEmailDeliveryConfiguration } from './email.js';

const smtp = vi.hoisted(() => ({ createTransport:vi.fn(),sendMail:vi.fn(),verify:vi.fn(),close:vi.fn() }));
vi.mock('nodemailer',() => ({ default:{ createTransport:smtp.createTransport } }));
beforeEach(() => {
  vi.stubEnv('AUTH_EMAIL_PROVIDER','resend');
  vi.clearAllMocks();
  smtp.createTransport.mockReturnValue({ sendMail:smtp.sendMail,verify:smtp.verify,close:smtp.close });
  smtp.sendMail.mockResolvedValue({ accepted:['member@example.test'] });
  smtp.verify.mockResolvedValue(true);
});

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

  function gmail() {
    vi.stubEnv('AUTH_EMAIL_PROVIDER','smtp'); vi.stubEnv('SMTP_HOST','smtp.gmail.com');
    vi.stubEnv('SMTP_PORT','465'); vi.stubEnv('SMTP_USER','sender@example.test');
    vi.stubEnv('SMTP_PASS','test only app pass'); vi.stubEnv('AUTH_EMAIL_FROM','');
    vi.stubEnv('RESEND_API_KEY','');
  }
  it('delivers through Gmail SMTP without a Resend key or separate sender override', async () => {
    gmail();
    await sendVerificationEmail('member@example.test','582719');
    expect(smtp.createTransport).toHaveBeenCalledWith(expect.objectContaining({
      host:'smtp.gmail.com',port:465,secure:true,requireTLS:true,tls:{ minVersion:'TLSv1.2' },
      auth:{ user:'sender@example.test',pass:'testonlyapppass' },logger:false,debug:false,
    }));
    expect(smtp.sendMail).toHaveBeenCalledWith(expect.objectContaining({
      from:'sender@example.test',to:'member@example.test',disableFileAccess:true,disableUrlAccess:true,
      text:expect.stringContaining('582719'),
    }));
    expect(smtp.close).toHaveBeenCalledOnce();
  });
  it('requires STARTTLS for port 587 and retains spaces in non-Gmail passwords', async () => {
    gmail(); vi.stubEnv('SMTP_HOST','mail.example.test'); vi.stubEnv('SMTP_PORT','587');
    await sendVerificationEmail('member@example.test','582719');
    expect(smtp.createTransport).toHaveBeenCalledWith(expect.objectContaining({
      port:587,secure:false,requireTLS:true,auth:{ user:'sender@example.test',pass:'test only app pass' },
    }));
  });
  it('fails closed for missing credentials, invalid SMTP ports and unsupported providers', async () => {
    gmail(); vi.stubEnv('SMTP_PASS','');
    await expect(sendVerificationEmail('member@example.test','582719')).rejects.toThrow('EMAIL_UNAVAILABLE');
    gmail(); vi.stubEnv('SMTP_PORT','25');
    await expect(sendVerificationEmail('member@example.test','582719')).rejects.toThrow('EMAIL_UNAVAILABLE');
    vi.stubEnv('AUTH_EMAIL_PROVIDER','unsupported');
    await expect(sendVerificationEmail('member@example.test','582719')).rejects.toThrow('EMAIL_UNAVAILABLE');
    expect(smtp.sendMail).not.toHaveBeenCalled();
  });
  it('does not report success when SMTP rejects the recipient or connection', async () => {
    gmail(); smtp.sendMail.mockResolvedValueOnce({ accepted:[] }).mockRejectedValueOnce(new Error('sensitive-smtp-detail'));
    await expect(sendVerificationEmail('member@example.test','582719')).rejects.toThrow('EMAIL_UNAVAILABLE');
    await expect(sendVerificationEmail('member@example.test','582719')).rejects.toThrow('EMAIL_UNAVAILABLE');
    expect(smtp.close).toHaveBeenCalledTimes(2);
  });
  it('authenticates the configured SMTP transport without sending a message during deployment', async () => {
    gmail();
    await verifyEmailDeliveryConfiguration();
    expect(smtp.verify).toHaveBeenCalledOnce(); expect(smtp.sendMail).not.toHaveBeenCalled();
    expect(smtp.close).toHaveBeenCalledOnce();
  });
  it('closes failed SMTP verification and keeps its error generic', async () => {
    gmail(); smtp.verify.mockRejectedValueOnce(new Error('sensitive-authentication-detail'));
    await expect(verifyEmailDeliveryConfiguration()).rejects.toThrow('EMAIL_UNAVAILABLE');
    expect(smtp.close).toHaveBeenCalledOnce();
  });
});
