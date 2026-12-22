import type { AuthService } from '../../apps/server/src/auth/service.js';
import { TEST_PASSWORD } from '@minsakthi/db';

export async function completeHttpLogin(response: Response) {
  if (!response.ok) throw new Error(`Test sign-in failed (${response.status})`);
  return response.json();
}

export async function completeServiceLogin(auth: AuthService, email: string) {
  return auth.login({ email, password: TEST_PASSWORD });
}
