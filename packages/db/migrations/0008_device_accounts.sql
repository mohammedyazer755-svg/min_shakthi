-- Existing memberships retain site-wide access. New viewer memberships carry a device ID.
ALTER TABLE memberships ADD COLUMN IF NOT EXISTS raw_device_id VARCHAR(64);
