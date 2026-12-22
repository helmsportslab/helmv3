-- Contract for 20261223030000_crm_coach_pages.sql: what a school's page says is
-- a suggestion until an admin approves it, a page that can't be read says
-- nothing, and an answer is remembered.

BEGIN;
\ir _helpers.sql

SELECT plan(79);

INSERT INTO auth.users (id, email) VALUES
  ('e3000000-0000-4000-8000-000000000001', 'admin@pages.example.edu'),
  ('e3000000-0000-4000-8000-000000000002', 'coach@pages.example.edu');
INSERT INTO public.users (id, email, role) VALUES
  ('e3000000-0000-4000-8000-000000000001', 'admin@pages.example.edu', 'admin'),
  ('e3000000-0000-4000-8000-000000000002', 'coach@pages.example.edu', 'coach')
ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role;

INSERT INTO public.crm_coaches (id, name, title, email, phone, school, conference, division, email_status) VALUES
  ('e3000000-0000-4000-8000-0000000000a1', 'Pat Example', NULL, 'pat@pages.example.edu', NULL, 'Pages Test College', 'Test Conference', 'D3', 'bounced'),
  ('e3000000-0000-4000-8000-0000000000a2', 'Sam Example', 'Assistant Coach', 'sam@pages.example.edu', '555-0100', 'Pages Test College ', 'Test Conference', 'D3', 'unsubscribed');

CREATE FUNCTION pg_temp.a_read(p_result text, p_changes jsonb, p_site text DEFAULT 'pages.example.edu') RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'key', 'pages test college', 'school', 'Pages Test College', 'site', p_site, 'site_from', CASE WHEN p_site IS NOT NULL THEN 'ncaa' END,
    'page', 'https://pages.example.edu/staff-directory', 'result', p_result, 'due_at', now() + interval '30 days',
    'checks', '[{"coach_id":"e3000000-0000-4000-8000-0000000000a1","listed":true,"page":"https://pages.example.edu/staff-directory"},{"coach_id":"e3000000-0000-4000-8000-0000000000a2","listed":false,"page":"https://pages.example.edu/staff-directory"}]'::jsonb,
    'changes', p_changes)
$$;
CREATE FUNCTION pg_temp.a_change(p_kind text, p_coach text, p_old text, p_new text, p_person jsonb DEFAULT NULL) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'key', p_kind || ':' || coalesce(p_coach, p_person ->> 'name') || ':' || coalesce(p_new, ''), 'kind', p_kind,
    'coach_id', 'e3000000-0000-4000-8000-0000000000' || p_coach, 'old_value', p_old, 'new_value', p_new, 'person', p_person, 'page', 'https://pages.example.edu/staff-directory')
$$;
CREATE FUNCTION pg_temp.decide(p_kind text, p_approve boolean) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(d.outcome, ',') FROM public.crm_decide_coach_proposals(
    (SELECT array_agg(id) FROM public.crm_coach_proposals WHERE school_key = 'pages test college' AND kind = p_kind), p_approve) AS d
$$;
CREATE FUNCTION pg_temp.remove_all() RETURNS integer LANGUAGE plpgsql AS $$
DECLARE n integer;
BEGIN
  DELETE FROM public.crm_coach_proposals;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
CREATE TEMP TABLE all_changes AS SELECT jsonb_build_array(
  pg_temp.a_change('phone', 'a1', NULL, '555-0101'),
  pg_temp.a_change('cell', 'a1', NULL, '555-0102'),
  pg_temp.a_change('title', 'a1', NULL, 'Head Coach', '{"role":"head_coach"}'),
  pg_temp.a_change('email', 'a1', 'pat@pages.example.edu', 'pat.example@pages.example.edu'),
  pg_temp.a_change('phone', 'a2', '555-0100', '555-0109'),
  pg_temp.a_change('not_listed', 'a2', 'Sam Example', NULL),
  pg_temp.a_change('program', 'a2', 'both', 'womens'),
  pg_temp.a_change('new_coach', NULL, NULL, NULL, '{"name":"Lee Example","title":"Head Women''s Golf Coach","email":"lee@pages.example.edu","role":"head_coach","program":"womens","phone":"555-0103","division":"D1"}')
) AS changes;
GRANT SELECT ON all_changes TO authenticated, service_role;

-- The job.
SET LOCAL ROLE service_role;
SELECT is(public.crm_save_school_read(pg_temp.a_read('read', (SELECT changes FROM all_changes))), 8, 'a read leaves its suggestions open');
SELECT is((SELECT phone FROM public.crm_coaches WHERE id = 'e3000000-0000-4000-8000-0000000000a1'), NULL, 'and changes no coach');
SELECT is((SELECT count(*)::int FROM public.crm_coach_page_checks WHERE listed AND last_listed_at IS NOT NULL AND coach_id = 'e3000000-0000-4000-8000-0000000000a1'), 1, 'who the page lists is kept');
SELECT is((SELECT last_listed_at FROM public.crm_coach_page_checks WHERE coach_id = 'e3000000-0000-4000-8000-0000000000a2'), NULL, 'and who it doesn''t');
SELECT throws_ok($$SELECT public.crm_decide_coach_proposals('{}', true)$$, '42501', NULL, 'the job can''t approve what it suggests');
SELECT is(public.crm_save_school_read(pg_temp.a_read('unreachable', '[]', NULL)), 0, 'a page that can''t be read is saved as a try');
SELECT is((SELECT count(*)::int FROM public.crm_coach_proposals WHERE school_key = 'pages test college' AND status = 'open'), 8, 'and takes nothing back');
SELECT is((SELECT site || ' ' || result FROM public.crm_school_pages WHERE school_key = 'pages test college'), 'pages.example.edu unreachable', 'the site stays through a bad day');
SELECT isnt((SELECT read_at FROM public.crm_school_pages WHERE school_key = 'pages test college'), NULL, 'and so does the day it was last read');
SELECT is(public.crm_save_school_read(pg_temp.a_read('not_confirmed', '[]', NULL)), 0, 'a page that may be another school''s says nothing');
SELECT is((SELECT site FROM public.crm_school_pages WHERE school_key = 'pages test college'), NULL, 'and its site is looked for again');
RESET ROLE;

-- Who may look and decide. By name for each role: a missing REVOKE shows here.
CREATE TEMP TABLE open_ids AS SELECT array_agg(id) AS ids FROM public.crm_coach_proposals WHERE school_key = 'pages test college';
GRANT SELECT ON open_ids TO anon, authenticated;
SELECT is((SELECT count(*)::int FROM pg_proc WHERE prosecdef AND oid IN ('public.crm_save_school_read(jsonb)'::regprocedure, 'public.crm_decide_coach_proposals(uuid[],boolean)'::regprocedure)), 0, 'both functions run as whoever calls them');
SELECT is((SELECT string_agg(r || ':' || has_function_privilege(r, 'public.crm_save_school_read(jsonb)', 'execute') || ':' || has_function_privilege(r, 'public.crm_decide_coach_proposals(uuid[],boolean)', 'execute'), ' ' ORDER BY r) FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) AS r), 'anon:false:false authenticated:false:true service_role:true:false', 'the job saves, a signed-in user decides, nobody does both');
SELECT is((SELECT string_agg(t || ':' || (SELECT coalesce(string_agg(lower(v), '+' ORDER BY v), 'none') FROM unnest(ARRAY['DELETE', 'INSERT', 'REFERENCES', 'SELECT', 'TRIGGER', 'TRUNCATE', 'UPDATE']) AS v WHERE has_table_privilege('authenticated', 'public.' || t, v)), ' ' ORDER BY t) FROM unnest(ARRAY['crm_coach_page_checks', 'crm_coach_proposals', 'crm_school_pages']) AS t), 'crm_coach_page_checks:select crm_coach_proposals:delete+select+update crm_school_pages:select+update', 'a signed-in user has only what the screen needs');
SELECT is((SELECT count(*)::int FROM unnest(ARRAY['crm_coach_page_checks', 'crm_coach_proposals', 'crm_school_pages']) AS t WHERE has_table_privilege('anon', 'public.' || t, 'select, insert, update, delete, truncate, references, trigger')), 0, 'a visitor has nothing');
SELECT is((SELECT count(*)::int FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('crm_coach_page_checks', 'crm_coach_proposals', 'crm_school_pages') AND roles = '{authenticated}' AND qual LIKE '%auth.uid()%' AND qual LIKE '%admin%'), 3, 'one admin policy each');
SELECT is((SELECT count(*)::int FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('crm_coach_page_checks', 'crm_coach_proposals', 'crm_school_pages')), 3, 'and no other');
SET LOCAL ROLE anon;
SELECT throws_ok('SELECT * FROM public.crm_decide_coach_proposals((SELECT ids FROM open_ids), true)', '42501', NULL, 'nobody signed out decides');
SELECT throws_ok($$SELECT public.crm_save_school_read('{}')$$, '42501', NULL, 'or writes a read');
SELECT throws_ok('SELECT 1 FROM public.crm_coach_proposals', '42501', NULL, 'nobody signed out sees suggestions');
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"e3000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.crm_coach_proposals), 0, 'a coach sees no suggestions');
SELECT is((SELECT count(*)::int FROM public.crm_school_pages) + (SELECT count(*)::int FROM public.crm_coach_page_checks), 0, 'nor what was read');
SELECT is((SELECT count(*)::int FROM public.crm_decide_coach_proposals((SELECT ids FROM open_ids), true)), 0, 'and decides nothing');
SELECT is(pg_temp.remove_all(), 0, 'nor removes any');
SELECT throws_ok($$SELECT public.crm_save_school_read('{}')$$, '42501', NULL, 'nor writes a read');

SELECT set_config('request.jwt.claims', '{"sub":"e3000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT throws_ok($$SELECT public.crm_save_school_read('{}')$$, '42501', NULL, 'an admin doesn''t either');
SELECT is(pg_temp.decide('title', true), 'approved', 'an admin approves a title');
SELECT is((SELECT title || ' ' || role_level FROM public.crm_coaches WHERE id = 'e3000000-0000-4000-8000-0000000000a1'), 'Head Coach head_coach', 'and the coach has it, with the role it means');
SELECT is(pg_temp.decide('cell', true), 'approved', 'a cell');
SELECT is(pg_temp.decide('email', true), 'approved', 'an address');
SELECT is((SELECT cell_phone || ' ' || email || ' ' || email_status FROM public.crm_coaches WHERE id = 'e3000000-0000-4000-8000-0000000000a1'), '555-0102 pat.example@pages.example.edu valid', 'the bounce goes with the old address');
UPDATE public.crm_coaches SET phone = '555-0199' WHERE id = 'e3000000-0000-4000-8000-0000000000a1';
SELECT is((SELECT string_agg(outcome, ',' ORDER BY outcome) FROM public.crm_decide_coach_proposals((SELECT array_agg(id) FROM public.crm_coach_proposals WHERE kind = 'phone' AND school_key = 'pages test college'), true)), 'approved,changed', 'a number typed in meanwhile wins');
SELECT is((SELECT string_agg(phone, ',' ORDER BY name) FROM public.crm_coaches WHERE school LIKE 'Pages Test%'), '555-0199,555-0109', 'only the other one was written');
SELECT is(pg_temp.decide('new_coach', true), 'approved', 'a new coach');
SELECT is((SELECT concat_ws('|', school, conference, division, program, role_level, source) FROM public.crm_coaches WHERE name = 'Lee Example'), 'Pages Test College|Test Conference|D3|womens|head_coach|staff_page', 'joins their school');
SELECT is((SELECT concat_ws('|', phone, coalesce(cell_phone, 'no cell')) FROM public.crm_coaches WHERE name = 'Lee Example'), '555-0103|no cell', 'with the one number the page gives as their phone');
SELECT is(pg_temp.decide('program', true), 'approved', 'the team they coach');
SELECT is((SELECT program::text FROM public.crm_coaches WHERE id = 'e3000000-0000-4000-8000-0000000000a2'), 'womens', 'is the one the page says');
SELECT is(pg_temp.decide('not_listed', false), 'skipped', 'keeping a coach who isn''t listed');
SELECT is((SELECT is_archived FROM public.crm_coaches WHERE id = 'e3000000-0000-4000-8000-0000000000a2'), false, 'keeps them');
SELECT is((SELECT count(*)::int FROM public.crm_coach_proposals WHERE decided_by = 'e3000000-0000-4000-8000-000000000001'), 7, 'who decided is kept');
UPDATE public.crm_school_pages SET site = 'golf.example.edu', site_from = 'person' WHERE school_key = 'pages test college';
RESET ROLE;

-- The next read.
SET LOCAL ROLE service_role;
SELECT is(public.crm_save_school_read(pg_temp.a_read('read', (SELECT changes FROM all_changes))), 1, 'an answer is remembered, and only the one the CRM overtook comes back');
SELECT is(public.crm_save_school_read(pg_temp.a_read('read', '[]')), 0, 'what the page no longer says goes');
SELECT is((SELECT site FROM public.crm_school_pages WHERE school_key = 'pages test college'), 'golf.example.edu', 'a site that was typed in stays');
RESET ROLE;

-- A school the CRM has nobody at.
SET LOCAL ROLE service_role;
SELECT is(public.crm_save_school_read('{"key":"unknown test college","school":"Unknown Test College","site":"unknown.example.edu","site_from":"ncaa","page":"https://unknown.example.edu/staff-directory","result":"read","due_at":"2030-01-01","checks":[],"changes":[
  {"key":"new:unknown:1","kind":"new_coach","person":{"name":"Ash Example","title":"Head Golf Coach","email":"ash@unknown.example.edu","phone":"555-0104","cell":"555-0105","division":"D2","conference":"Unknown Conference","newSchool":true},"page":"https://unknown.example.edu/staff-directory"}]}'), 1, 'a school that isn''t in the CRM can be read');
SELECT is(public.crm_save_school_read('{"key":"gone test college","school":"Gone Test College","page":"https://gone.example.edu/staff-directory","result":"read","due_at":"2030-01-01","checks":[],"changes":[
  {"key":"new:gone:1","kind":"new_coach","person":{"name":"Bo Example","title":"Head Golf Coach","division":"D2","newSchool":false},"page":"https://gone.example.edu/staff-directory"}]}'), 1, 'so can one whose coaches are deleted meanwhile');
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT is((SELECT string_agg(outcome, ',' ORDER BY outcome) FROM public.crm_decide_coach_proposals((SELECT array_agg(id) FROM public.crm_coach_proposals WHERE school_key IN ('unknown test college', 'gone test college')), true)), 'approved,changed', 'the new school''s coach is added, the deleted one''s isn''t');
SELECT is((SELECT concat_ws('|', school, conference, division, program) FROM public.crm_coaches WHERE name = 'Ash Example'), 'Unknown Test College|Unknown Conference|D2|both', 'filed as the NCAA lists it');
SELECT is((SELECT phone || ' ' || cell_phone FROM public.crm_coaches WHERE name = 'Ash Example'), '555-0104 555-0105', 'with the office number and the cell the page names');
RESET ROLE;

SELECT throws_ok($$INSERT INTO public.crm_coach_proposals (dedupe_key, school_key, school, kind, coach_id, page_url) VALUES ('x', 'x', 'x', 'phone', 'e3000000-0000-4000-8000-0000000000a1', 'x')$$, '23514', NULL, 'a suggestion has to suggest something');
SELECT throws_ok($$INSERT INTO public.crm_coach_proposals (dedupe_key, school_key, school, kind, coach_id, new_value, page_url) VALUES ('y', 'y', 'y', 'phone', 'e3000000-0000-4000-8000-0000000000a1', '555-0100', 'javascript:alert(1)')$$, '23514', NULL, 'and its page is a web address');
DELETE FROM public.crm_coaches WHERE id = 'e3000000-0000-4000-8000-0000000000a2';
SELECT is((SELECT count(*)::int FROM public.crm_coach_proposals WHERE coach_id = 'e3000000-0000-4000-8000-0000000000a2'), 0, 'they go with the coach');

-- What can happen between the page and the yes. One school, three coaches.
INSERT INTO public.crm_coaches (id, name, email, school, conference, division, source, created_at) VALUES
  ('e3000000-0000-4000-8000-0000000000b0', 'Web Visitor', 'web@visitor.example.edu', 'SECOND test college', 'Typed In', 'D1', 'website', now() - interval '9 years'),
  ('e3000000-0000-4000-8000-0000000000b1', 'Ann Example', 'ann@second.example.edu', 'Second Test College', 'Second Conference', 'D2', 'import', now()),
  ('e3000000-0000-4000-8000-0000000000b2', E'Ben Example\u00A0', E'ben@second.example.edu\n', 'Second Test College', 'Second Conference', 'D2', 'import', now()),
  ('e3000000-0000-4000-8000-0000000000b3', 'Cal Example', 'cal@second.example.edu', 'Second Test College', 'Second Conference', 'D2', 'import', now());
INSERT INTO public.crm_email_suppressions (email, reason, source) VALUES
  ('ben@second.example.edu', 'manual', 'system'), ('ben@second.example.edu', 'hard_bounce', 'system');
CREATE FUNCTION pg_temp.second(p_changes jsonb, p_more jsonb DEFAULT '{}', p_listed boolean DEFAULT true) RETURNS integer LANGUAGE sql AS $$
  SELECT public.crm_save_school_read(jsonb_build_object(
    'key', 'second test college', 'school', 'Second Test College', 'site', 'second.example.edu', 'site_from', 'ncaa', 'page', 'https://second.example.edu/golf',
    'result', 'read', 'due_at', now() + interval '30 days', 'changes', p_changes,
    'checks', (SELECT jsonb_agg(jsonb_build_object('coach_id', 'e3000000-0000-4000-8000-0000000000b' || n, 'listed', p_listed, 'page', 'https://second.example.edu/golf')) FROM generate_series(1, 3) AS n)) || p_more)
$$;
CREATE FUNCTION pg_temp.answer(p_school text, p_approve boolean) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(string_agg(d.outcome, ',' ORDER BY d.outcome), 'none') FROM public.crm_decide_coach_proposals((SELECT array_agg(id) FROM public.crm_coach_proposals WHERE school_key = p_school AND status = 'open'), p_approve) AS d
$$;

SELECT is(pg_temp.second(jsonb_build_array(pg_temp.a_change('phone', 'b1', NULL, '555-0110'), pg_temp.a_change('phone', 'b1', NULL, '555-0110'))), 1, 'the same suggestion twice on a page is one');
SELECT is(pg_temp.second('[]', '{"complete": false}'), 1, 'a page read in part takes nothing back');
CREATE TEMP TABLE old_screen AS SELECT array_agg(id) AS ids FROM public.crm_coach_proposals WHERE school_key = 'second test college';
GRANT SELECT ON old_screen TO authenticated;
SELECT is(pg_temp.second(jsonb_build_array(pg_temp.a_change('phone', 'b1', NULL, '555-0110'))), 1, 'read again');
SELECT is((SELECT array_agg(id) FROM public.crm_coach_proposals WHERE school_key = 'second test college'), (SELECT ids FROM old_screen), 'the same words are the same suggestion');
SELECT is(pg_temp.second(jsonb_build_array(pg_temp.a_change('phone', 'b1', NULL, '555-0110') || '{"new_value": "555-0111"}')), 1, 'other words under the same key');
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM public.crm_decide_coach_proposals((SELECT ids FROM old_screen), true)), 0, 'aren''t approved from a screen that shows the old ones');
RESET ROLE;

SELECT is(pg_temp.second(jsonb_build_array(pg_temp.a_change('phone', 'b1', NULL, '555-0110'), pg_temp.a_change('not_listed', 'b1', 'Ann Example', NULL), pg_temp.a_change('not_listed', 'b3', 'Cal Example', NULL))), 3, 'one coach moves on, one changes their name');
UPDATE public.crm_coaches SET school = 'Third Test College' WHERE id = 'e3000000-0000-4000-8000-0000000000b1';
UPDATE public.crm_coaches SET name = 'Cal Newname' WHERE id = 'e3000000-0000-4000-8000-0000000000b3';
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.answer('second test college', true), 'changed,changed,changed', 'what their old page said isn''t written');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.crm_coaches WHERE id IN ('e3000000-0000-4000-8000-0000000000b1', 'e3000000-0000-4000-8000-0000000000b3') AND phone IS NULL AND NOT is_archived), 2, 'and nobody is archived');

SELECT is(pg_temp.second(jsonb_build_array(pg_temp.a_change('email', 'b2', 'ben@second.example.edu', 'Ben.Example@second.example.edu'))), 1, 'a new address for a coach on the do-not-email list');
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.answer('second test college', true), 'approved', 'is taken, stray spaces or not');
RESET ROLE;
SELECT is((SELECT string_agg(reason, ',' ORDER BY reason) FROM public.crm_email_suppressions WHERE lower(email::text) = 'ben.example@second.example.edu'), 'manual', 'and goes on the list too, without the old address''s bounce');

SELECT is(pg_temp.second(jsonb_build_array(pg_temp.a_change('not_listed', 'b2', 'Ben Example', NULL)), '{}', false), 1, 'a coach the page doesn''t list');
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.answer('second test college', false), 'skipped', 'is kept');
RESET ROLE;
SELECT is(pg_temp.second(jsonb_build_array(pg_temp.a_change('not_listed', 'b2', 'Ben Example', NULL)), '{}', false), 0, 'and not asked about again');
SELECT is(pg_temp.second('[]'), 0, 'until the page lists them');
SELECT is(pg_temp.second(jsonb_build_array(pg_temp.a_change('not_listed', 'b2', 'Ben Example', NULL)), '{}', false), 1, 'and drops them once more');

SELECT is(pg_temp.second('[]', '{"key": "renamed test college", "school": "Renamed Test College"}'), 0, 'a school under a new name');
SELECT is((SELECT count(*)::int FROM public.crm_coach_proposals WHERE status = 'open' AND coach_id = 'e3000000-0000-4000-8000-0000000000b2'), 0, 'leaves nothing open under the old one');

SELECT is(pg_temp.second(jsonb_build_array(
  pg_temp.a_change('new_coach', NULL, NULL, NULL, '{"name":"Ben Example","email":"other.ben@second.example.edu","title":"Assistant Coach"}'),
  pg_temp.a_change('new_coach', NULL, NULL, NULL, '{"name":"Dee Example","email":"dee@second.example.edu","heldBy":{"name":"Dee Example","school":"Elsewhere College"}}'))), 2, 'a second person of the same name, and somebody the CRM has elsewhere');
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.answer('second test college', true), 'approved,changed', 'the first is added, the second isn''t');
RESET ROLE;
SELECT is((SELECT concat_ws('|', school, conference, division) FROM public.crm_coaches WHERE email = 'other.ben@second.example.edu'), 'Second Test College|Second Conference|D2', 'filed as the CRM''s own coaches are, not as a visitor typed it');

UPDATE public.crm_school_pages SET site = 'typed.example.edu', site_from = 'person', result = NULL, due_at = now() WHERE school_key = 'second test college';
SELECT is(pg_temp.second('[]', jsonb_build_object('started_at', now() - interval '1 minute')), 0, 'a site typed in while the job was reading');
SELECT is((SELECT site || ' ' || (due_at <= now()) FROM public.crm_school_pages WHERE school_key = 'second test college'), 'typed.example.edu true', 'is still read next');
SELECT is(pg_temp.second(jsonb_build_array(pg_temp.a_change('phone', 'b2', NULL, '555-0112')), '{"result": null}'), 0, 'a read without a result says nothing');
SELECT is((SELECT count(*)::int FROM public.crm_coach_proposals WHERE new_value = '555-0112'), 0, 'and suggests nothing');
SELECT throws_ok($$INSERT INTO public.crm_coach_proposals (dedupe_key, school_key, school, kind, coach_id, new_value, page_url) VALUES ('z', 'z', 'z', 'title', 'e3000000-0000-4000-8000-0000000000a1', repeat('a', 201), 'https://z.example.edu/')$$, '23514', NULL, 'a page can''t fill the CRM with text');

SELECT * FROM finish();
ROLLBACK;
