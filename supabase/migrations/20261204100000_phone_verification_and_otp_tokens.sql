-- Phase 1: Verified phone identity, unverified phone update revocation, and OTP token replay protection.
-- Rollback: supabase/rollback/20261204100000_phone_verification_and_otp_tokens.down.sql

-- 1. Add server-managed verified phone columns to public.profiles (preserving existing profiles.phone values).
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone_e164 text CHECK (phone_e164 IS NULL OR phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  ADD COLUMN IF NOT EXISTS phone_verified_at timestamptz;

-- Enforce unique verified phone numbers across customers (partial index ignores unverified/null rows).
CREATE UNIQUE INDEX IF NOT EXISTS profiles_verified_phone_uidx
  ON public.profiles (phone_e164)
  WHERE phone_verified_at IS NOT NULL AND phone_e164 IS NOT NULL;

-- 2. Revoke client-side unverified updates to phone columns on public.profiles.
-- Authenticated users may still update full_name and marketing_opt_in only.
REVOKE UPDATE (phone, phone_e164, phone_verified_at) ON public.profiles FROM PUBLIC, anon, authenticated;

-- 3. Service-role-only lookup of a verified customer by normalized E.164 phone.
-- Note: GoTrue stores auth.users.phone without a leading '+', so we match both '+...' and '...' safely.
CREATE OR REPLACE FUNCTION public.find_verified_user_by_phone(p_phone_e164 text)
RETURNS TABLE (
  user_id uuid,
  email text,
  email_confirmed boolean,
  phone text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    u.id AS user_id,
    u.email::text AS email,
    (u.email_confirmed_at IS NOT NULL) AS email_confirmed,
    u.phone::text AS phone
  FROM auth.users u
  WHERE p_phone_e164 ~ '^\+[1-9][0-9]{6,14}$'
    AND (u.phone = p_phone_e164 OR u.phone = ltrim(p_phone_e164, '+'))
    AND u.phone_confirmed_at IS NOT NULL
    AND NOT u.is_anonymous
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.find_verified_user_by_phone(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.find_verified_user_by_phone(text) TO service_role;

-- 4. OTP token replay protection table (service_role only, RLS enabled with zero client policies).
CREATE TABLE IF NOT EXISTS public.otp_consumed_tokens (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  phone_e164 text NOT NULL CHECK (phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS otp_consumed_tokens_expires_idx
  ON public.otp_consumed_tokens (expires_at);

ALTER TABLE public.otp_consumed_tokens ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.otp_consumed_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.otp_consumed_tokens TO service_role;
