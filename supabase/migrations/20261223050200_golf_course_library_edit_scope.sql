-- Shared course list: a course is changed by the school that added it
--
-- Why. Every team reads one shared list of courses, tees and holes. Its rules
-- asked only "is this person a golf coach", so a coach at any school could
-- change the holes and pars of a course another school added. New rounds take
-- their pars from that list, so a wrong par becomes a wrong score.
--
-- What.
-- 1. golf_can_edit_shared_course(creator, team): a golf coach who added it, or
--    who is on the staff of a team at the school that added it. The school is
--    the team saved with the row or, where none was saved (players' own
--    additions), the team its creator is on.
-- 2. Changing a course, a tee or a tee's holes asks that, or the super admin. A
--    row with no creator is the library's own and stays with the admin.
-- 3. Holes are added only to a tee the caller added or may change. Players
--    still add a new course, tee and holes with their own round.
-- 4. A new course carries its creator, as a new tee already does.
-- 5. golf_course_holes, an older table that nothing in the app writes and that
--    is empty, is no longer writable by a login.
--
-- Live counts, Dec 22 2026, read only: 85 courses, 25 with no creator, 29 with
-- a creator and no team, 31 with both. 124 tees, 65, 29 and 30. 2,205 tee
-- holes. golf_course_holes has no rows. Of 74 logged tee edits 3 were made by
-- someone other than the tee's creator.
--
-- No data changes. Rounds keep their own copy of the pars they were played with.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where (select count(*) from pg_policies where schemaname =
-- VERIFY:   'public' and tablename in ('golf_courses', 'golf_course_tees',
-- VERIFY:   'golf_course_tee_holes') and coalesce(qual, '') || coalesce(
-- VERIFY:   with_check, '') like '%golf_can_edit_shared_course%') = 5
-- VERIFY:   and not exists (select 1 from pg_policies where schemaname =
-- VERIFY:   'public' and tablename = 'golf_course_holes' and cmd <> 'SELECT')
-- VERIFY:   and not has_function_privilege('anon',
-- VERIFY:   'public.golf_can_edit_shared_course(uuid, uuid)', 'execute')

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.golf_can_edit_shared_course(p_creator uuid, p_team uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT p_creator IS NOT NULL
     AND public.is_golf_coach()
     AND (
          p_creator = (SELECT auth.uid())
          OR EXISTS (
            SELECT 1
            FROM public.golf_coaches me
            JOIN public.golf_team_coach_staff mine ON mine.coach_id = me.id
            JOIN public.golf_teams my_team ON my_team.id = mine.team_id
            JOIN public.golf_teams added_by
              ON added_by.organization_id = my_team.organization_id
            WHERE me.user_id = (SELECT auth.uid())
              AND (
                added_by.id = p_team
                OR (p_team IS NULL AND (
                  EXISTS (
                    SELECT 1
                    FROM public.golf_players p
                    JOIN public.golf_team_members m ON m.player_id = p.id
                    WHERE p.user_id = p_creator
                      AND m.team_id = added_by.id
                      AND m.status = 'active'
                  )
                  OR EXISTS (
                    SELECT 1
                    FROM public.golf_coaches c
                    JOIN public.golf_team_coach_staff s ON s.coach_id = c.id
                    WHERE c.user_id = p_creator
                      AND s.team_id = added_by.id
                  )
                ))
              )
          )
     );
$$;

ALTER FUNCTION public.golf_can_edit_shared_course(uuid, uuid) OWNER TO postgres;

COMMENT ON FUNCTION public.golf_can_edit_shared_course(uuid, uuid) IS 'Whether the caller may change a shared course or tee, given who added it: a golf coach who added it, or is staff at the school that did. False for the library''s own rows (no creator); rules pair it with is_super_admin(). Definer, so it reads the team tables without their own rules.';

REVOKE ALL ON FUNCTION public.golf_can_edit_shared_course(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.golf_can_edit_shared_course(uuid, uuid) TO authenticated, service_role;

-- Courses -------------------------------------------------------------------

ALTER POLICY golf_courses_update_authenticated ON public.golf_courses
  USING (public.is_super_admin() OR public.golf_can_edit_shared_course(created_by_user_id, created_by_team_id))
  WITH CHECK (public.is_super_admin() OR public.golf_can_edit_shared_course(created_by_user_id, created_by_team_id));

ALTER POLICY golf_courses_insert_authenticated ON public.golf_courses
  WITH CHECK (created_by_user_id = (SELECT auth.uid()));

-- Tees ----------------------------------------------------------------------

ALTER POLICY golf_course_tees_update ON public.golf_course_tees
  USING (public.is_super_admin() OR public.golf_can_edit_shared_course(created_by_user_id, created_by_team_id))
  WITH CHECK (
    (public.is_super_admin() OR public.golf_can_edit_shared_course(created_by_user_id, created_by_team_id))
    AND last_edited_by_user_id = (SELECT auth.uid())
  );

-- Holes ---------------------------------------------------------------------

ALTER POLICY golf_course_tee_holes_insert ON public.golf_course_tee_holes
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.golf_course_tees t
    WHERE t.id = golf_course_tee_holes.tee_id
      AND (
        t.created_by_user_id = (SELECT auth.uid())
        OR public.is_super_admin()
        OR public.golf_can_edit_shared_course(t.created_by_user_id, t.created_by_team_id)
      )
  ));

ALTER POLICY golf_course_tee_holes_update ON public.golf_course_tee_holes
  USING (EXISTS (
    SELECT 1 FROM public.golf_course_tees t
    WHERE t.id = golf_course_tee_holes.tee_id
      AND (public.is_super_admin() OR public.golf_can_edit_shared_course(t.created_by_user_id, t.created_by_team_id))
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.golf_course_tees t
    WHERE t.id = golf_course_tee_holes.tee_id
      AND (public.is_super_admin() OR public.golf_can_edit_shared_course(t.created_by_user_id, t.created_by_team_id))
  ));

ALTER POLICY golf_course_tee_holes_delete ON public.golf_course_tee_holes
  USING (EXISTS (
    SELECT 1 FROM public.golf_course_tees t
    WHERE t.id = golf_course_tee_holes.tee_id
      AND (public.is_super_admin() OR public.golf_can_edit_shared_course(t.created_by_user_id, t.created_by_team_id))
  ));

DROP POLICY "Coaches can manage course holes" ON public.golf_course_holes;
