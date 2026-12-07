-- Migration 001: Final project schema updates
-- Adds is_add_on to services, backfills existing add-ons, and adds boards + board_items.
-- Run this once in the Supabase SQL Editor (as postgres / admin).

-- 1. Distinguish main service packages from optional add-ons
ALTER TABLE services
    ADD COLUMN IF NOT EXISTS is_add_on BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN services.is_add_on IS
    'TRUE for optional extras (extra hours, dessert table, upgrades); FALSE for main packages';

UPDATE services
SET is_add_on = TRUE
WHERE name IN (
    'Additional hours',
    'Ceremony sound & wireless mic',
    'Dessert table',
    'Ceremony space add-on',
    'Tables & chairs package',
    'Additional booth hour',
    'Custom backdrop & props upgrade',
    'Drone footage add-on'
);

-- 2. Pinterest-style boards for saving vendors, services, and inspiration images
CREATE TABLE IF NOT EXISTS boards (
    id          SERIAL PRIMARY KEY,
    client_id   INT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    is_shared   BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS board_items (
    id          SERIAL PRIMARY KEY,
    board_id    INT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    vendor_id   INT REFERENCES vendors(id) ON DELETE CASCADE,
    service_id  INT REFERENCES services(id) ON DELETE CASCADE,
    image_url   TEXT,
    note        TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (vendor_id IS NOT NULL OR service_id IS NOT NULL OR image_url IS NOT NULL)
);

-- 3. Lock down private board tables (no GRANT and no RLS policy for ai_readonly)
ALTER TABLE boards ENABLE ROW LEVEL SECURITY;
ALTER TABLE board_items ENABLE ROW LEVEL SECURITY;