-- Read CoachHelm AI choices straight from the accounts.
--
-- Why. The server read each person's choice through the auth admin API, which
-- loads the whole auth row and fails on a row it cannot parse (production,
-- 24 Dec 2026: NULL token columns). Ask then could not tell whether a player
-- had said no and left their rounds out of the answer.
--
-- What. One new function that returns only the stored choice for the accounts
-- asked about. It reads one key of the account's metadata, so no other column
-- can break it. Only the service role can run it. No row is changed.
--
-- Order against the app: either. The app falls back to the auth admin API
-- while the function is missing.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where has_function_privilege('service_role',
-- VERIFY:   'public.golf_ai_consent_of(uuid[])', 'execute')
-- VERIFY:   and not has_function_privilege('authenticated',
-- VERIFY:   'public.golf_ai_consent_of(uuid[])', 'execute')
-- VERIFY:   and not has_function_privilege('anon',
-- VERIFY:   'public.golf_ai_consent_of(uuid[])', 'execute')
SET LOCAL lock_timeout = '5s';

CREATE FUNCTION public.golf_ai_consent_of(p_user_ids uuid [])
RETURNS TABLE (user_id uuid, consent jsonb)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT u.id, u.raw_user_meta_data -> 'coachhelm_ai_consent'
  FROM auth.users AS u
  WHERE u.id = ANY (p_user_ids) AND u.deleted_at IS NULL
$$;

REVOKE ALL ON FUNCTION public.golf_ai_consent_of(uuid []) FROM public,
anon,
authenticated;
GRANT EXECUTE ON FUNCTION public.golf_ai_consent_of(uuid []) TO service_role;
