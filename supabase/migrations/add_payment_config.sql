-- Migration: add payment_config table
-- Run this in the Supabase SQL Editor (Project → SQL Editor → New query).
-- Replace 'davidsap01@hotmail.com' with your admin email if different.

-- ── Table ────────────────────────────────────────────────────────────
CREATE TABLE payment_config (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  effective_from DATE NOT NULL,
  monthly_fee   DECIMAL(10,2) NOT NULL,
  on_demand_fee DECIMAL(10,2) NOT NULL,
  created_at    TIMESTAMPTZ DEFAULT now()
);

-- ── Row Level Security ───────────────────────────────────────────────
ALTER TABLE payment_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY "read_payment_config"
  ON payment_config FOR SELECT TO authenticated USING (true);

CREATE POLICY "admin_insert_payment_config"
  ON payment_config FOR INSERT TO authenticated
  WITH CHECK (auth.email() = 'davidsap01@hotmail.com');

CREATE POLICY "admin_update_payment_config"
  ON payment_config FOR UPDATE TO authenticated
  USING  (auth.email() = 'davidsap01@hotmail.com')
  WITH CHECK (auth.email() = 'davidsap01@hotmail.com');

CREATE POLICY "admin_delete_payment_config"
  ON payment_config FOR DELETE TO authenticated
  USING (auth.email() = 'davidsap01@hotmail.com');

-- ── Grants ───────────────────────────────────────────────────────────
GRANT SELECT                 ON payment_config TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON payment_config TO authenticated;

-- ── Seed: initial values (matches the current hardcoded defaults) ────
INSERT INTO payment_config (effective_from, monthly_fee, on_demand_fee)
VALUES ('2026-01-21', 53.00, 20.00);
