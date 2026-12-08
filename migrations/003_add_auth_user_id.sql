-- Migration 003: Link clients table to Supabase Auth users (auth.users.id)
ALTER TABLE clients
ADD COLUMN IF NOT EXISTS auth_user_id UUID UNIQUE;