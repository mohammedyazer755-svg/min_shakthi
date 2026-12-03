import { describe, expect, it } from 'vitest';
import { prepareAuthProduction, validateProductionAuthConfiguration } from '../../scripts/prepare-auth-production.mjs';

describe('production authentication preparation', () => {
  const configured = {
    DATABASE_URL:'postgres://local-test',AUTH_OTP_SECRET:'test-only-configuration-key-long-enough',
    AUTH_EMAIL_PROVIDER:'smtp',SMTP_HOST:'smtp.gmail.com',SMTP_PORT:'465',
    SMTP_USER:'sender@example.test',SMTP_PASS:'test-only-app-password',
  };
  it('allows Gmail without any Resend configuration', () => {
    expect(() => validateProductionAuthConfiguration(configured)).not.toThrow();
  });
  it('rejects missing SMTP credentials before deploying a broken authentication service', () => {
    expect(() => validateProductionAuthConfiguration({ ...configured,SMTP_PASS:'' })).toThrow('SMTP_PASS');
  });
  it('requires persistent storage, a strong OTP key and an encrypted SMTP port', () => {
    expect(() => validateProductionAuthConfiguration({ ...configured,DATABASE_URL:'',AUTH_OTP_SECRET:'short',SMTP_PORT:'25' })).toThrow('DATABASE_URL');
    expect(() => validateProductionAuthConfiguration({ ...configured,AUTH_OTP_SECRET:'short' })).toThrow('AUTH_OTP_SECRET');
    expect(() => validateProductionAuthConfiguration({ ...configured,SMTP_PORT:'25' })).toThrow('SMTP_PORT');
  });
  it('skips migrations for previews and local execution without touching production', async () => {
    await expect(prepareAuthProduction({ VERCEL_ENV:'preview' })).resolves.toBeUndefined();
    await expect(prepareAuthProduction({})).resolves.toBeUndefined();
  });
});
