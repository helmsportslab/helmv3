-- Undo 20261223043000_deleted_player_leaves_only_rounds.sql.
--
-- Rules only. What a deletion cleared while it was live is not brought back.
begin;

drop trigger if exists golf_players_forget_on_unlink on public.golf_players;
drop function if exists helm_private.golf_player_forget_on_unlink();
drop function if exists helm_private.golf_player_forget(uuid);
drop function if exists helm_private.golf_without_notes(jsonb);
drop function if exists helm_private.golf_player_unlink_rules();

create or replace function public.golf_player_anonymize_on_unlink()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
    if old.user_id is not null and new.user_id is null then
        new.first_name := null;
        new.last_name := null;
        new.email := null;
        new.phone := null;
        new.avatar_url := null;
        new.hometown := null;
        new.state := null;
        new.high_school_name := null;
        new.graduation_year := null;
        new.gpa := null;
        new.anonymized_at := now();
    end if;
    return new;
end;
$$;

CREATE OR REPLACE FUNCTION helm_private.prevent_team_member_active_round_stranding()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.golf_rounds
    WHERE team_id = OLD.team_id
      AND player_id = OLD.player_id
      AND status = 'in_progress'
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '55000',
      MESSAGE = 'This player has a saved round. Have them finish or explicitly discard it before removing them from the team.';
  END IF;

  RETURN OLD;
END;
$function$;

commit;
