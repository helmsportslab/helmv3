-- Contract for 20261223040000_crm_competitors.sql: only admins see the research
-- and the answers, only the server writes them, an answer outlives every
-- import, and v_crm_school_uses picks the right word.

BEGIN;
\ir _helpers.sql

SELECT plan(51);

INSERT INTO auth.users (id, email) VALUES
  ('e4000000-0000-4000-8000-000000000001', 'admin@rivals.example.edu'),
  ('e4000000-0000-4000-8000-000000000002', 'coach@rivals.example.edu');
INSERT INTO public.users (id, email, role) VALUES
  ('e4000000-0000-4000-8000-000000000001', 'admin@rivals.example.edu', 'admin'),
  ('e4000000-0000-4000-8000-000000000002', 'coach@rivals.example.edu', 'coach')
ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role;

-- The same cases as src/lib/crm/__tests__/school-key.test.ts.
SELECT is(public.crm_school_key('  Rivals   State '), 'rivals state', 'spaces and case do not count');
SELECT is(public.crm_school_key(E'\tRivals\n State\u00a0'), 'rivals state', 'nor do tabs, new lines and non-breaking spaces');
SELECT is(public.crm_school_key(''), '', 'nothing stays nothing');

CREATE FUNCTION pg_temp.product(id text, kind text DEFAULT 'app') RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('id', id, 'name', initcap(id), 'short_name', initcap(id), 'kind', kind, 'closeness', 3, 'profile', '{"website":"https://x.example"}'::jsonb)
$$;
CREATE FUNCTION pg_temp.proof(school text, product text, extra jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('competitor_id', product, 'school_name', school, 'division', 'D3', 'program', 'mens',
    'summary', 'A page says so', 'evidence_type', 'announcement', 'evidence_on', current_date - 30, 'evidence_exact', 'day',
    'status', 'current', 'confidence', 'high', 'source_url', 'https://x.example/a', 'page_opened', true) || extra
$$;
CREATE FUNCTION pg_temp.word(of_school text, of_product text DEFAULT 'zz-one') RETURNS text LANGUAGE sql AS $$
  SELECT word FROM public.v_crm_school_uses WHERE school_key = public.crm_school_key(of_school) AND competitor_id = of_product
$$;
CREATE TEMP TABLE file AS SELECT
  jsonb_build_array(pg_temp.product('zz-one'), pg_temp.product('zz-two', 'office')) AS products,
  jsonb_build_array(
    pg_temp.proof('Rivals Sure', 'zz-one'),
    pg_temp.proof('Rivals Undated', 'zz-one', '{"evidence_on":null,"evidence_exact":null,"evidence_date_text":"undated (live 2026-12-22)"}'),
    pg_temp.proof('Rivals Old', 'zz-one', jsonb_build_object('evidence_on', current_date - 900)),
    pg_temp.proof('Rivals Unopened', 'zz-one', '{"page_opened":false,"evidence_on":null,"evidence_exact":null}'),
    pg_temp.proof('Rivals Medium', 'zz-one', '{"confidence":"medium","evidence_exact":"month"}'),
    pg_temp.proof('Rivals Low', 'zz-one', '{"confidence":"low","status":"unclear"}'),
    pg_temp.proof('Rivals Ended', 'zz-one', '{"status":"past"}'),
    pg_temp.proof('Rivals Left', 'zz-one', jsonb_build_object('status', 'past', 'summary', 'They left')),
    pg_temp.proof('Rivals Left', 'zz-one', jsonb_build_object('evidence_on', current_date - 60)),
    pg_temp.proof('Rivals Back', 'zz-one', jsonb_build_object('status', 'past', 'summary', 'They left', 'evidence_on', current_date - 60)),
    pg_temp.proof('Rivals Back', 'zz-one'),
    pg_temp.proof('Rivals Two', 'zz-two'),
    pg_temp.proof('Rivals Teams', 'zz-one'),
    pg_temp.proof('Rivals Teams', 'zz-one', '{"program":"womens","confidence":"low"}'),
    pg_temp.proof('Rivals Split', 'zz-one'),
    pg_temp.proof('Rivals Split', 'zz-one', jsonb_build_object('program', 'womens', 'evidence_on', current_date - 60)),
    pg_temp.proof('Rivals Split', 'zz-one', jsonb_build_object('program', 'womens', 'status', 'past', 'summary', 'They left', 'evidence_on', current_date - 40))
  ) AS proofs;
GRANT SELECT ON file TO service_role, authenticated;

-- The import, as the server runs it.
SET LOCAL ROLE service_role;
SELECT is((SELECT public.import_crm_competitor_research(products, proofs, false) FROM file) ->> 'proofs_new', '17', 'a preview counts what is new');
SELECT is((SELECT count(*)::int FROM public.crm_school_evidence WHERE competitor_id LIKE 'zz-%'), 0, 'and writes nothing');
SELECT is((SELECT count(*)::int FROM public.crm_competitors WHERE id LIKE 'zz-%'), 0, 'nor any product');
SELECT is((SELECT public.import_crm_competitor_research(products, proofs, true) FROM file) ->> 'products_new', '2', 'the import says the same');
SELECT is((SELECT count(*)::int FROM public.crm_school_evidence WHERE competitor_id LIKE 'zz-%'), 17, 'and writes every proof');
SELECT is((SELECT public.import_crm_competitor_research(products, proofs, true) - 'proofs_in_file' FROM file),
  '{"products_new":0,"products_gone":0,"proofs_new":0,"proofs_changed":0,"proofs_gone":0}'::jsonb, 'the same file again changes nothing');

-- The word.
SELECT is(pg_temp.word('Rivals Sure'), 'confirmed', 'a recent page that was opened and names them');
SELECT is(pg_temp.word('Rivals Undated'), 'confirmed', 'a live page without a date is as good');
-- The newest date, and how much of it is known.
CREATE FUNCTION pg_temp.newest(of_school text) RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws(' ', newest_exact, newest_on) FROM public.v_crm_school_uses WHERE school_key = public.crm_school_key(of_school) AND competitor_id = 'zz-one'
$$;
SELECT is(pg_temp.newest('Rivals Undated'), 'live 2026-12-22', 'an undated page counts from the day it was seen live');
SELECT is(pg_temp.newest('Rivals Unopened'), 'live', 'no date at all stays no date');
SELECT is(pg_temp.newest('Rivals Medium'), 'month ' || (current_date - 30), 'a month is still marked as a month');
SELECT is(pg_temp.word('Rivals Old'), 'likely', 'older than eighteen months is no longer sure');
SELECT is(pg_temp.word('Rivals Unopened'), 'likely', 'a page nobody opened is not sure');
SELECT is(pg_temp.word('Rivals Medium'), 'likely', 'nor is a medium proof');
SELECT is(pg_temp.word('Rivals Low'), 'unsure', 'low proof alone is unsure');
SELECT is(pg_temp.word('Rivals Ended'), 'past', 'only past proof is past');
SELECT is(pg_temp.word('Rivals Left'), 'past', 'leaving wins over older proof');
SELECT is(pg_temp.word('Rivals Back'), 'confirmed', 'newer proof wins over leaving');

-- Which teams it is confirmed for: one team's proof says nothing about the other.
CREATE FUNCTION pg_temp.sure(of_school text) RETURNS text[] LANGUAGE sql AS $$
  SELECT sure_programs FROM public.v_crm_school_uses WHERE school_key = public.crm_school_key(of_school) AND competitor_id = 'zz-one'
$$;
SELECT is(pg_temp.word('Rivals Teams'), 'confirmed', 'one team is enough to confirm the school');
SELECT is(pg_temp.sure('Rivals Teams'), '{mens}'::text[], 'but not for the team whose own proof is low');
SELECT is(pg_temp.sure('Rivals Split'), '{mens}'::text[], 'nor for the team that left');
SELECT is(pg_temp.sure('Rivals Low'), '{}'::text[], 'and no team where nothing is sure');

-- An answer wins, and no import touches it.
INSERT INTO public.crm_school_answers (school_key, school_name, competitor_id, answer, came_from) VALUES
  ('rivals sure', 'Rivals Sure', 'zz-one', 'stopped', 'coach'),
  ('rivals low', 'Rivals Low', 'zz-one', 'uses', 'coach'),
  ('rivals medium', 'Rivals Medium', 'zz-one', 'never', 'check'),
  ('rivals new', 'Rivals New', 'zz-one', 'uses', 'coach');
SELECT is(pg_temp.word('Rivals Sure'), 'past', 'they stopped');
SELECT is(pg_temp.word('Rivals Low'), 'confirmed', 'a coach told us');
SELECT is(pg_temp.word('Rivals Medium'), 'no', 'they never did');
SELECT is(pg_temp.word('Rivals New'), 'confirmed', 'an answer needs no research');
SELECT public.import_crm_competitor_research(products, proofs, true) FROM file;
SELECT results_eq(
  $$SELECT word, found_word, answer FROM public.v_crm_school_uses WHERE school_key = 'rivals sure'$$,
  $$VALUES ('past', 'confirmed', 'stopped')$$, 'the answer outlives an import, and what research says is kept beside it');
SELECT throws_ok(
  $$INSERT INTO public.crm_school_answers (school_key, school_name, competitor_id, answer, came_from) VALUES ('Rivals Odd', 'Rivals Odd', 'zz-one', 'uses', 'coach')$$,
  '23514', NULL, 'a key that is not the name''s own is refused');

-- A smaller file, and a product added by hand.
INSERT INTO public.crm_competitors (id, name, short_name, kind, source) VALUES ('zz-mine', 'Mine', 'Mine', 'app', 'you');
SELECT is((SELECT public.import_crm_competitor_research(jsonb_build_array(products -> 0), proofs - 11 - 10, true) ->> 'proofs_gone' FROM file)::int, 2, 'proofs that are missing are counted');
SELECT is((SELECT count(*)::int FROM public.crm_school_evidence WHERE competitor_id LIKE 'zz-%' AND NOT in_latest), 2, 'they stay, marked');
SELECT is(pg_temp.word('Rivals Back'), 'likely', 'proof that left the research no longer makes it sure');
SELECT is((SELECT in_latest FROM public.crm_competitors WHERE id = 'zz-two'), false, 'so does a product');
SELECT is((SELECT in_latest FROM public.crm_competitors WHERE id = 'zz-mine'), true, 'one added by hand is left alone');
SELECT throws_ok($$SELECT public.import_crm_competitor_research('[]', '[]', true)$$, 'P0001', NULL, 'an empty file is refused');

-- The same proof now says they left: that is news, so it counts as found today.
UPDATE public.crm_school_evidence SET first_seen_at = now() - interval '60 days' WHERE school_name IN ('Rivals Sure', 'Rivals Low');
SELECT public.import_crm_competitor_research(products, jsonb_set(proofs, '{0,status}', '"past"'), true) FROM file;
SELECT is((SELECT newest_found_at FROM public.v_crm_school_uses WHERE school_key = 'rivals sure'), now(), 'proof that changed its mind is new');
SELECT is((SELECT newest_found_at FROM public.v_crm_school_uses WHERE school_key = 'rivals low'), now() - interval '60 days', 'proof that did not is as old as it was');

-- Names.
INSERT INTO public.crm_school_names (found_key, found_name, school_name) VALUES
  ('rivals undated', 'Rivals Undated', 'University of Rivals'),
  ('rivals old', 'Rivals Old', NULL);
SELECT is(pg_temp.word('University of Rivals'), 'confirmed', 'a matched name counts for the school it is');
SELECT is(pg_temp.word('Rivals Undated'), NULL, 'and no longer for itself');
SELECT is(pg_temp.word('Rivals Old'), NULL, 'a name left out is left out');
RESET ROLE;

-- Who sees it.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"e4000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.crm_competitors) + (SELECT count(*)::int FROM public.crm_school_evidence)
  + (SELECT count(*)::int FROM public.crm_school_answers) + (SELECT count(*)::int FROM public.crm_school_names)
  + (SELECT count(*)::int FROM public.v_crm_school_uses), 0, 'a coach sees none of it');
SELECT set_config('request.jwt.claims', '{"sub":"e4000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT is(pg_temp.word('Rivals Low'), 'confirmed', 'an admin sees the words');
SELECT throws_ok($$INSERT INTO public.crm_school_answers (school_key, school_name, competitor_id, answer, came_from) VALUES ('x', 'x', 'zz-one', 'uses', 'coach')$$, '42501', NULL, 'nobody signed in can write an answer');
SELECT throws_ok($$UPDATE public.crm_competitors SET closeness = 0$$, '42501', NULL, 'nor change a product');
SELECT throws_ok($$DELETE FROM public.crm_school_evidence$$, '42501', NULL, 'nor delete proof');
SELECT throws_ok($$SELECT public.import_crm_competitor_research('[]', '[]', false)$$, '42501', NULL, 'nor import');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT * FROM public.crm_competitors$$, '42501', NULL, 'a visitor is refused');
SELECT throws_ok($$SELECT * FROM public.crm_school_answers$$, '42501', NULL, 'the answers too');
SELECT throws_ok($$SELECT * FROM public.v_crm_school_uses$$, '42501', NULL, 'and the words');

SELECT * FROM finish();
ROLLBACK;
