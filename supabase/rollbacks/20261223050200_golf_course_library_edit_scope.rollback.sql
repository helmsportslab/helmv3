-- Undoes 20261223050200_golf_course_library_edit_scope.sql. The rules below are
-- the live ones as read on Dec 22 2026, before the change.
--
-- Delete its row from supabase_migrations.schema_migrations as well, or it
-- can't be applied again.
--
-- What it costs. Any golf coach, at any school, can again change a shared
-- course that another school added, its tees and its pars.
--
-- VERIFY: select 1 where
-- VERIFY:   to_regprocedure('public.golf_can_edit_shared_course(uuid, uuid)')
-- VERIFY:   is null and exists (select 1 from pg_policies where schemaname =
-- VERIFY:   'public' and tablename = 'golf_course_holes' and cmd = 'ALL')
SET LOCAL lock_timeout = '5s';

ALTER POLICY golf_courses_update_authenticated ON public.golf_courses
  USING (auth.uid() IS NOT NULL AND (public.is_super_admin() OR (created_by_user_id IS NOT NULL AND public.is_golf_coach())))
  WITH CHECK (auth.uid() IS NOT NULL AND (public.is_super_admin() OR (created_by_user_id IS NOT NULL AND public.is_golf_coach())));

ALTER POLICY golf_courses_insert_authenticated ON public.golf_courses
  WITH CHECK ((SELECT auth.uid()) IS NOT NULL);

ALTER POLICY golf_course_tees_update ON public.golf_course_tees
  USING (public.is_golf_coach() OR public.is_super_admin())
  WITH CHECK ((public.is_golf_coach() OR public.is_super_admin()) AND last_edited_by_user_id = auth.uid());

ALTER POLICY golf_course_tee_holes_insert ON public.golf_course_tee_holes
  WITH CHECK (true);

ALTER POLICY golf_course_tee_holes_update ON public.golf_course_tee_holes
  USING (public.is_golf_coach() OR public.is_super_admin())
  WITH CHECK (public.is_golf_coach() OR public.is_super_admin());

ALTER POLICY golf_course_tee_holes_delete ON public.golf_course_tee_holes
  USING (public.is_golf_coach() OR public.is_super_admin());

CREATE POLICY "Coaches can manage course holes" ON public.golf_course_holes
  TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.golf_coaches c
    WHERE c.user_id = (SELECT auth.uid())
  ));

DROP FUNCTION public.golf_can_edit_shared_course(uuid, uuid);
