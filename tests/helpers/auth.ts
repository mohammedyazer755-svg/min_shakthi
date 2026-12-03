import crypto from 'node:crypto';
import type { AuthService } from '../../apps/server/src/auth/service.js';
import { TEST_PASSWORD } from '@minsakthi/db';

// A test-only mail transport. Codes never appear in API responses or logs.
export const testMailbox = new Map<string, string>();
export const testAuthOptions = {
  secret: crypto.randomBytes(32).toString('hex'),
  sendEmail: async (email: string, code: string) => { testMailbox.set(email, code); },
};

export async function completeHttpLogin(response: Response, base: string, email: string) {
  const data = await response.json();
  if (!data.requiresOtp) return data;
  const cookie = response.headers.get('set-cookie')?.match(/authChallenge=([^;]+)/)?.[0];
  const verified = await fetch(`${base}/api/v1/auth/otp/verify`, {
    method: 'POST', headers: { 'Content-Type':'application/json', Cookie:cookie ?? '' },
    body: JSON.stringify({ code:testMailbox.get(email) }),
  });
  if (!verified.ok) throw new Error('Test OTP login failed');
  return verified.json();
}

export async function completeServiceLogin(auth: AuthService, email: string) {
  const result = await auth.login({ email,password:TEST_PASSWORD });
  if (!('requiresOtp' in result)) return result;
  const verified = await auth.verifyChallenge(result.challengeToken,testMailbox.get(email)!);
  if ('pendingApproval' in verified) throw new Error('Test user unexpectedly pending');
  return verified;
}
