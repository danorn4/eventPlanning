-- Migration 004: Vendor Portal (auth link, hourly minimums, custom quotes)
ALTER TABLE vendors
ADD COLUMN IF NOT EXISTS auth_user_id UUID UNIQUE;

ALTER TABLE services
ADD COLUMN IF NOT EXISTS min_hours INT;

ALTER TABLE services
ALTER COLUMN base_price DROP NOT NULL;