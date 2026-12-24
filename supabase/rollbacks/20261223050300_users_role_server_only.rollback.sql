-- Way back for 20261223050300_users_role_server_only.sql.
-- It reopens the gap: an account can make itself a coach again.

CREATE OR REPLACE FUNCTION public.guard_users_role_self_change() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF auth.uid() = OLD.id
     AND NEW.role IS DISTINCT FROM OLD.role
  THEN
    IF NEW.role NOT IN ('player'::user_role, 'coach'::user_role) THEN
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
BEFORE UPDATE OF role ON public.users
FOR EACH ROW EXECUTE FUNCTION public.guard_users_role_self_change();

CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  user_role_value user_role;
  user_email TEXT;
  user_sport TEXT;
  meta_first_name TEXT;
  meta_last_name TEXT;
BEGIN
  user_email := NEW.email;

  -- W0 P0: self-service signup may only mint 'player' or 'coach'.
  user_role_value := CASE NEW.raw_user_meta_data->>'role'
    WHEN 'coach'  THEN 'coach'::user_role
    WHEN 'player' THEN 'player'::user_role
    ELSE 'player'::user_role
  END;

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
    user_role_value,
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO NOTHING;

  IF user_sport = 'baseball' AND user_role_value = 'player'::user_role THEN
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

CREATE POLICY golf_coaches_insert_own ON public.golf_coaches
FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY baseball_coaches_insert_own ON public.baseball_coaches
FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));
