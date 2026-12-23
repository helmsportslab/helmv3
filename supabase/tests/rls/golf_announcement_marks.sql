-- pgTAP contract for the marks a post keeps
-- (20261223080000_golf_announcement_marks.sql): a coach deleting a file marks
-- every post that carried it and no other, an edit to a published post is
-- timed, and a write that leaves the words alone is not an edit.

BEGIN;
\ir _helpers.sql

SELECT plan(8);

-- Seed. Ids use the 0000...0181xxx range.
DO $$
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-000000181001', 'coach@annmarks.test', 'authenticated')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.organizations (id, name, type) VALUES
    ('00000000-0000-0000-0000-000000181201', 'Ann Marks Org', 'college')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_teams (id, name, join_code, organization_id) VALUES
    ('00000000-0000-0000-0000-000000181301', 'Ann Marks Team', 'GANNMARK', '00000000-0000-0000-0000-000000181201')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_coaches (id, user_id, organization_id) VALUES
    ('00000000-0000-0000-0000-000000181401', '00000000-0000-0000-0000-000000181001', '00000000-0000-0000-0000-000000181201')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_team_coach_staff (team_id, coach_id) VALUES
    ('00000000-0000-0000-0000-000000181301', '00000000-0000-0000-0000-000000181401')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.golf_announcements (id, team_id, title, body, created_by, published_at) VALUES
    ('00000000-0000-0000-0000-000000181601', '00000000-0000-0000-0000-000000181301', 'With the file', 'Body',
     '00000000-0000-0000-0000-000000181401', now()),
    ('00000000-0000-0000-0000-000000181602', '00000000-0000-0000-0000-000000181301', 'Without it', 'Body',
     '00000000-0000-0000-0000-000000181401', now()),
    ('00000000-0000-0000-0000-000000181603', '00000000-0000-0000-0000-000000181301', 'A draft', 'Body',
     '00000000-0000-0000-0000-000000181401', NULL);

  INSERT INTO public.golf_documents (id, team_id, title, file_url) VALUES
    ('00000000-0000-0000-0000-000000181701', '00000000-0000-0000-0000-000000181301', 'Travel list', 'x');
  INSERT INTO public.golf_announcement_documents (announcement_id, document_id, sort_order) VALUES
    ('00000000-0000-0000-0000-000000181601', '00000000-0000-0000-0000-000000181701', 0);
END $$;

SET LOCAL role TO authenticated;
SET LOCAL request.jwt.claims TO
  '{"sub": "00000000-0000-0000-0000-000000181001", "role": "authenticated"}';

SELECT lives_ok(
  $$DELETE FROM public.golf_documents WHERE id = '00000000-0000-0000-0000-000000181701'$$,
  'a coach on the team can delete the file'
);
SELECT is(
  (SELECT removed_attachments FROM public.golf_announcements WHERE id = '00000000-0000-0000-0000-000000181601'),
  1, 'the post that carried the file counts one removed'
);
SELECT is(
  (SELECT removed_attachments FROM public.golf_announcements WHERE id = '00000000-0000-0000-0000-000000181602'),
  0, 'a post that never carried it counts none'
);
SELECT ok(
  (SELECT edited_at IS NULL FROM public.golf_announcements WHERE id = '00000000-0000-0000-0000-000000181601'),
  'losing a file is not an edit'
);

UPDATE public.golf_announcements SET send_push = true WHERE id = '00000000-0000-0000-0000-000000181602';
SELECT ok(
  (SELECT edited_at IS NULL FROM public.golf_announcements WHERE id = '00000000-0000-0000-0000-000000181602'),
  'recording a push is not an edit'
);
UPDATE public.golf_announcements SET body = 'New words' WHERE id = '00000000-0000-0000-0000-000000181602';
SELECT ok(
  (SELECT edited_at IS NOT NULL FROM public.golf_announcements WHERE id = '00000000-0000-0000-0000-000000181602'),
  'new words on a published post are an edit'
);
UPDATE public.golf_announcements SET title = 'Still a draft' WHERE id = '00000000-0000-0000-0000-000000181603';
SELECT ok(
  (SELECT edited_at IS NULL FROM public.golf_announcements WHERE id = '00000000-0000-0000-0000-000000181603'),
  'a draft is not marked'
);
SELECT throws_ok(
  $$SELECT helm_private.golf_documents_mark_posts()$$,
  '42501', NULL, 'the trigger function can''t be called by a signed-in account'
);

SELECT * FROM finish();
ROLLBACK;
