-- Migration 005: Add-on parent service dependency
ALTER TABLE services
ADD COLUMN IF NOT EXISTS parent_service_id INT REFERENCES services(id) ON DELETE SET NULL;