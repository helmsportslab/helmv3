-- Only the server makes someone a coach.
--
-- Why. The app checks an access code or a staff invite before it makes someone
-- a coach. This has the database hold the same rule.
--
-- What.
-- 1. guard_users_role_self_change: an account may only make itself a player.
--    It now covers a new row as well as a change.
-- 2. handle_new_user: every new account starts as a player. The role sent
--    with the sign-up only decides whether a baseball player card is started.
-- 3. golf_coaches and baseball_coaches: an account can no longer add its own
--    record. The server still can.
--
-- ORDER: only after the app that grants the role on the server is live. The
-- app before it would leave every new coach as a player.
--
-- No row is changed. Coaches and admins keep the role they have.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where not exists (select 1 from pg_policies
-- VERIFY:   where schemaname = 'public' and policyname in
-- VERIFY:   ('golf_coaches_insert_own', 'baseball_coaches_insert_own'))
-- VERIFY:   and exists (select 1 from pg_trigger
-- VERIFY:   where tgname = 'trg_guard_users_role_self_change'
-- VERIFY:   and (tgtype & 4) = 4)

CREATE OR REPLACE FUNCTION public.guard_users_role_self_change() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  -- A person's own row starts as a player. The server makes a coach.
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() = NEW.id
      AND NEW.role IS DISTINCT FROM 'player'::user_role
    THEN
      RAISE EXCEPTION 'role cannot be self-escalated to %', NEW.role;
    END IF;
    RETURN NEW;
  END IF;

  IF auth.uid() = OLD.id
    AND NEW.role IS DISTINCT FROM OLD.role
  THEN
    IF NEW.role IS DISTINCT FROM 'player'::user_role THEN
      RAISE EXCEPTION 'role cannot be self-escalated to %', NEW.role;
    END IF;

    IF OLD.role = 'admin'::user_role AND public.is_super_admin() THEN
      RAISE EXCEPTION 'role cannot be self-demoted away from admin for an allowlisted super admin';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_users_role_self_change ON public.users;
CREATE TRIGGER trg_guard_users_role_self_change
BEFORE INSERT OR UPDATE OF role ON public.users
FOR EACH ROW EXECUTE FUNCTION public.guard_users_role_self_change();

CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  wants_coach boolean;
  user_email TEXT;
  user_sport TEXT;
  meta_first_name TEXT;
  meta_last_name TEXT;
BEGIN
  user_email := NEW.email;

  -- The role sent with a sign-up is a wish. Every account starts as a player,
  -- and only the server makes one a coach (src/lib/auth/grant-coach-role.ts).
  -- The wish still decides whether a baseball player card is started.
  wants_coach := COALESCE(NEW.raw_user_meta_data->>'role', '') = 'coach';

  user_sport := NEW.raw_user_meta_data->>'sport';
  meta_first_name := COALESCE(NEW.raw_user_meta_data->>'first_name', '');
  meta_last_name := COALESCE(NEW.raw_user_meta_data->>'last_name', '');

  INSERT INTO public.users (
    id,
    email,
    role,
    created_at,
    updated_at
  ) VALUES (
    NEW.id,
    user_email,
    'player'::user_role,
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO NOTHING;

  IF user_sport = 'baseball' AND NOT wants_coach THEN
    BEGIN
      INSERT INTO public.baseball_players (
        user_id,
        player_type,
        first_name,
        last_name,
        email,
        recruiting_activated,
        onboarding_completed,
        profile_completion_percent
      ) VALUES (
        NEW.id,
        'high_school'::public.baseball_player_type,
        NULLIF(meta_first_name, ''),
        NULLIF(meta_last_name, ''),
        user_email,
        false,
        false,
        0
      )
      ON CONFLICT (user_id) DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'handle_new_user: baseball_players seed failed for %: %', NEW.id, SQLERRM;
    END;
  END IF;

  RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS golf_coaches_insert_own ON public.golf_coaches;
DROP POLICY IF EXISTS baseball_coaches_insert_own ON public.baseball_coaches;
