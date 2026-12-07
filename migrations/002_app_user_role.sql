-- Migration 002: Create a limited app_user role for FastAPI write endpoints
-- Run once in the Supabase SQL Editor (as postgres / admin).
-- IMPORTANT: Replace CHANGE_ME_STRONG_PASSWORD with a strong password before running.

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
        CREATE ROLE app_user LOGIN PASSWORD 'AIDi8390!KDI8DIdj8s0bx!!';
    END IF;
END $$;

GRANT USAGE ON SCHEMA public TO app_user;

-- Read access to all public tables and views
GRANT SELECT ON ALL TABLES IN SCHEMA public TO app_user;

-- Write access only to tables the web app modifies
GRANT INSERT, UPDATE, DELETE ON TABLE
    events, bookings, boards, board_items, reviews, clients
TO app_user;

GRANT UPDATE ON TABLE availability TO app_user;

-- Sequence permissions so SERIAL primary keys work on INSERT
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_user;

-- RLS policies allowing app_user to read/write (until per-user auth is added)
DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'categories', 'vendors', 'services', 'availability',
        'clients', 'events', 'bookings', 'reviews', 'boards', 'board_items'
    ]
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS app_user_all ON public.%I', t);
        EXECUTE format(
            'CREATE POLICY app_user_all ON public.%I FOR ALL TO app_user USING (true) WITH CHECK (true)',
            t
        );
    END LOOP;
END $$;