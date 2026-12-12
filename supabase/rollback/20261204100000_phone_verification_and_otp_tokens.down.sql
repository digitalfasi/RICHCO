-- Rollback: 20261204100000_phone_verification_and_otp_tokens

BEGIN;

-- Guard against silent data loss if verified phones or consumed OTP tokens exist.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.profiles
    WHERE phone_verified_at IS NOT NULL OR phone_e164 IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Rollback aborted: public.profiles contains verified phone data (phone_verified_at / phone_e164).';
  END IF;

  IF EXISTS (SELECT 1 FROM public.otp_consumed_tokens) THEN
    RAISE EXCEPTION 'Rollback aborted: public.otp_consumed_tokens contains recorded tokens.';
  END IF;
END $$;

DROP TABLE IF EXISTS public.otp_consumed_tokens;
DROP FUNCTION IF EXISTS public.find_verified_user_by_phone(text);

-- Restore previous authenticated update grant on public.profiles.phone
GRANT UPDATE (phone) ON public.profiles TO authenticated;

DROP INDEX IF EXISTS public.profiles_verified_phone_uidx;
ALTER TABLE public.profiles
  DROP COLUMN IF EXISTS phone_verified_at,
  DROP COLUMN IF EXISTS phone_e164;

COMMIT;
