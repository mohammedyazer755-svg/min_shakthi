import { describe, expect, it } from 'vitest';
import { prepareAuthProduction, validateProductionAuthConfiguration } from '../../scripts/prepare-auth-production.mjs';

describe('production authentication preparation', () => {
  it('requires PostgreSQL and works without mail credentials', () => {
    expect(() => validateProductionAuthConfiguration({ DATABASE_URL: 'postgres://local-test' })).not.toThrow();
    expect(() => validateProductionAuthConfiguration({ DATABASE_URL: '' })).toThrow('DATABASE_URL');
  });
  it('skips migrations for previews and local execution without touching production', async () => {
    await expect(prepareAuthProduction({ VERCEL_ENV:'preview' })).resolves.toBeUndefined();
    await expect(prepareAuthProduction({})).resolves.toBeUndefined();
  });
});
