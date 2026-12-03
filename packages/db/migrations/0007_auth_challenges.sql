-- Existing users, memberships and sessions are intentionally preserved.
CREATE TABLE IF NOT EXISTS auth_security_records (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_security_records_expiry_idx ON auth_security_records(expires_at);

CREATE TABLE IF NOT EXISTS account_requests (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  site_id uuid NOT NULL REFERENCES sites(id),
  email_verified_at timestamptz,
  approved_at timestamptz,
  approved_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
