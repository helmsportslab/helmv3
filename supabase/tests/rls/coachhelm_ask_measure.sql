-- pgTAP contract for 20261211120000_coachhelm_ask_measure.sql (thumbs on an Ask
-- answer; the model-call ledger's
-- measurement columns). HELD: the migration is written and not applied in
-- production.
--
-- Proves: the feedback table has RLS on and four policies; anon can neither
-- read nor write it; the ledger has its five
-- new columns and still takes a row without them; a row has exactly one owner;
-- a coach rates an assistant answer in
-- their own conversation, reads it back and changes it; one row per rater and
-- message; the reason must fit the rating;
-- a coach cannot rate another coach's answer, a user message, as someone else,
-- or as another coach; a coach cannot move
-- their own row onto another coach's answer; another coach reads, changes and
-- deletes none of it; a player rates as
-- themselves only (never as another player or a coach), with no conversation
-- (metrics only) or in their own
-- conversation, and then only an assistant answer in it; a rater deletes their
-- own row.
-- RUN LOCALLY 2026-12-11 (local Supabase stack, migration applied with
-- `supabase migration up`): all assertions pass.
-- Run it again with npm run test:rls before applying.
--
-- Ids use the 00000f3a prefix. Coach A owns conversation d01 (assistant answer
-- e01, user question e02); coach B owns
-- conversation d02 (assistant answer e03). Player P owns conversation d03
-- (assistant answer e04, user question e05).
-- Player Q is a second signed-in player.

BEGIN;
\ir _helpers.sql

SELECT plan(32);

SELECT has_table('public',
  'golf_coachhelm_chat_feedback',
  'the feedback table exists');
SELECT ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.golf_coachhelm_chat_feedback'::regclass),
  'RLS is enabled on golf_coachhelm_chat_feedback'
);
SELECT is(
  (SELECT count(*)::int FROM pg_policies WHERE schemaname = 'public' AND tablename = 'golf_coachhelm_chat_feedback'),
  4,
  'one policy per command'
);
SELECT ok(NOT has_table_privilege('anon', 'public.golf_coachhelm_chat_feedback', 'SELECT'),
  'anon cannot read the feedback table');
SELECT is(
  (SELECT count(*)::int FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'golf_coachhelm_llm_calls'
     AND column_name IN ('cache_read_tokens', 'cache_write_tokens', 'first_text_ms', 'surface', 'stop_reason')
     AND is_nullable = 'YES'),
  5,
  'the ledger has the five measurement columns, all nullable'
);

DO $$
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-00000f3a0a01', 'f3a-coach-a@helm.test', 'authenticated'),
    ('00000000-0000-0000-0000-00000f3a0b01', 'f3a-coach-b@helm.test', 'authenticated'),
    ('00000000-0000-0000-0000-00000f3a0c01', 'f3a-player@helm.test', 'authenticated'),
    ('00000000-0000-0000-0000-00000f3a0c11', 'f3a-player-q@helm.test', 'authenticated')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.users (id, email, role) VALUES
    ('00000000-0000-0000-0000-00000f3a0a01', 'f3a-coach-a@helm.test', 'coach'),
    ('00000000-0000-0000-0000-00000f3a0b01', 'f3a-coach-b@helm.test', 'coach'),
    ('00000000-0000-0000-0000-00000f3a0c01', 'f3a-player@helm.test', 'player'),
    ('00000000-0000-0000-0000-00000f3a0c11', 'f3a-player-q@helm.test', 'player')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_coaches (id, user_id, full_name) VALUES
    ('00000000-0000-0000-0000-00000f3a0a02', '00000000-0000-0000-0000-00000f3a0a01', 'F3A Coach A'),
    ('00000000-0000-0000-0000-00000f3a0b02', '00000000-0000-0000-0000-00000f3a0b01', 'F3A Coach B')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_players (id, user_id, first_name) VALUES
    ('00000000-0000-0000-0000-00000f3a0c02', '00000000-0000-0000-0000-00000f3a0c01', 'F3A Player'),
    ('00000000-0000-0000-0000-00000f3a0c12', '00000000-0000-0000-0000-00000f3a0c11', 'F3A Player Q')
  ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_coachhelm_chat_conversations (id, coach_id, title) VALUES
    ('00000000-0000-0000-0000-00000f3a0d01', '00000000-0000-0000-0000-00000f3a0a02', 'f3a conversation a'),
    ('00000000-0000-0000-0000-00000f3a0d02', '00000000-0000-0000-0000-00000f3a0b02', 'f3a conversation b');
  INSERT INTO public.golf_coachhelm_chat_conversations (id, player_id, title) VALUES
    ('00000000-0000-0000-0000-00000f3a0d03', '00000000-0000-0000-0000-00000f3a0c02', 'f3a conversation p');
  INSERT INTO public.golf_coachhelm_chat_messages (id, conversation_id, role, content) VALUES
    ('00000000-0000-0000-0000-00000f3a0e01', '00000000-0000-0000-0000-00000f3a0d01', 'assistant', 'An answer.'),
    ('00000000-0000-0000-0000-00000f3a0e02', '00000000-0000-0000-0000-00000f3a0d01', 'user', 'A question.'),
    ('00000000-0000-0000-0000-00000f3a0e03', '00000000-0000-0000-0000-00000f3a0d02', 'assistant', 'Another answer.'),
    ('00000000-0000-0000-0000-00000f3a0e04', '00000000-0000-0000-0000-00000f3a0d03', 'assistant', 'A player answer.'),
    ('00000000-0000-0000-0000-00000f3a0e05', '00000000-0000-0000-0000-00000f3a0d03', 'user', 'A player question.');
END
$$;

-- The ledger still takes a row written without the new columns (a process that
-- has not seen them yet).
SELECT lives_ok(
  $$INSERT INTO public.golf_coachhelm_llm_calls
      (task, coach_id, prompt_hash, model_id, prompt_tokens, completion_tokens, cost_usd, verified)
    VALUES ('coach_chat', '00000000-0000-0000-0000-00000f3a0a02', 'f3a-ledger', 'm', 1, 1, 0, true)$$,
  'a ledger row without the measurement columns is accepted'
);

-- Exactly one owner, whoever writes it (checked here as the table owner, below
-- RLS).
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_chat_feedback (rater_user_id, coach_id, player_id, conversation_id, message_id, rating)
    VALUES ('00000000-0000-0000-0000-00000f3a0a01', '00000000-0000-0000-0000-00000f3a0a02', '00000000-0000-0000-0000-00000f3a0c02',
            '00000000-0000-0000-0000-00000f3a0d01', '00000000-0000-0000-0000-00000f3a0e01', 'up')$$,
  '23514',
  NULL,
  'a row with both a coach and a player is refused'
);

-- anon writes nothing.
SET LOCAL ROLE anon;
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_chat_feedback (rater_user_id, player_id, message_id, rating)
    VALUES ('00000000-0000-0000-0000-00000f3a0c01', '00000000-0000-0000-0000-00000f3a0c02', '00000000-0000-0000-0000-00000f3a0f09', 'up')$$,
  '42501',
  NULL,
  'anon cannot insert'
);
SELECT throws_ok($$UPDATE public.golf_coachhelm_chat_feedback SET rating = 'down'$$,
  '42501',
  NULL,
  'anon cannot update');
SELECT throws_ok($$DELETE FROM public.golf_coachhelm_chat_feedback$$,
  '42501',
  NULL,
  'anon cannot delete');
RESET ROLE;

-- Coach A.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-00000f3a0a01", "role": "authenticated"}';
SELECT lives_ok(
  $$INSERT INTO public.golf_coachhelm_chat_feedback (rater_user_id, coach_id, conversation_id, message_id, rating, reason)
    VALUES ('00000000-0000-0000-0000-00000f3a0a01', '00000000-0000-0000-0000-00000f3a0a02',
            '00000000-0000-0000-0000-00000f3a0d01', '00000000-0000-0000-0000-00000f3a0e01', 'down', 'too_long')$$,
  'a coach rates an answer in their own conversation'
);
SELECT lives_ok(
  $$INSERT INTO public.golf_coachhelm_chat_feedback (rater_user_id, coach_id, conversation_id, message_id, rating, reason)
    VALUES ('00000000-0000-0000-0000-00000f3a0a01', '00000000-0000-0000-0000-00000f3a0a02',
            '00000000-0000-0000-0000-00000f3a0d01', '00000000-0000-0000-0000-00000f3a0e01', 'up', 'great')
    ON CONFLICT (rater_user_id, message_id) DO UPDATE SET rating = excluded.rating, reason = excluded.reason$$,
  'a second tap changes the same row (upsert)'
);
SELECT is(
  (SELECT rating || '/' || reason FROM public.golf_coachhelm_chat_feedback WHERE message_id = '00000000-0000-0000-0000-00000f3a0e01'),
  'up/great',
  'the coach reads their changed rating back, one row'
);
SELECT throws_ok(
  $$UPDATE public.golf_coachhelm_chat_feedback SET reason = 'wrong_numbers'
    WHERE message_id = '00000000-0000-0000-0000-00000f3a0e01'$$,
  '23514',
  NULL,
  'a down reason does not go with up'
);
SELECT throws_ok(
  $$UPDATE public.golf_coachhelm_chat_feedback
    SET conversation_id = '00000000-0000-0000-0000-00000f3a0d02', message_id = '00000000-0000-0000-0000-00000f3a0e03'
    WHERE message_id = '00000000-0000-0000-0000-00000f3a0e01'$$,
  '42501',
  NULL,
  'a coach cannot move their own rating onto another coach''s answer'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_chat_feedback (rater_user_id, coach_id, conversation_id, message_id, rating)
    VALUES ('00000000-0000-0000-0000-00000f3a0a01', '00000000-0000-0000-0000-00000f3a0a02',
            '00000000-0000-0000-0000-00000f3a0d02', '00000000-0000-0000-0000-00000f3a0e03', 'down')$$,
  '42501',
  NULL,
  'a coach cannot rate another coach''s answer'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_chat_feedback (rater_user_id, coach_id, conversation_id, message_id, rating)
    VALUES ('00000000-0000-0000-0000-00000f3a0a01', '00000000-0000-0000-0000-00000f3a0a02',
            '00000000-0000-0000-0000-00000f3a0d01', '00000000-0000-0000-0000-00000f3a0e02', 'down')$$,
  '42501',
  NULL,
  'a coach cannot rate a question (a user row)'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_chat_feedback (rater_user_id, coach_id, conversation_id, message_id, rating)
    VALUES ('00000000-0000-0000-0000-00000f3a0b01', '00000000-0000-0000-0000-00000f3a0a02',
            '00000000-0000-0000-0000-00000f3a0d01', '00000000-0000-0000-0000-00000f3a0e01', 'down')$$,
  '42501',
  NULL,
  'a coach cannot write a rating as someone else'
);

-- Coach B: reads none of A's, changes none, deletes none, and cannot write as
-- coach A.
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-00000f3a0b01", "role": "authenticated"}';
SELECT is(
  (SELECT count(*)::int FROM public.golf_coachhelm_chat_feedback),
  0,
  'another coach reads no rating that is not theirs'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_chat_feedback (rater_user_id, coach_id, conversation_id, message_id, rating)
    VALUES ('00000000-0000-0000-0000-00000f3a0b01', '00000000-0000-0000-0000-00000f3a0a02',
            '00000000-0000-0000-0000-00000f3a0d01', '00000000-0000-0000-0000-00000f3a0e01', 'down')$$,
  '42501',
  NULL,
  'a coach signed in as themselves cannot write a rating as another coach'
);
UPDATE public.golf_coachhelm_chat_feedback SET rating = 'down', reason = NULL WHERE message_id = '00000000-0000-0000-0000-00000f3a0e01';
DELETE FROM public.golf_coachhelm_chat_feedback WHERE message_id = '00000000-0000-0000-0000-00000f3a0e01';

-- Player P.
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-00000f3a0c01", "role": "authenticated"}';
SELECT lives_ok(
  $$INSERT INTO public.golf_coachhelm_chat_feedback (rater_user_id, player_id, message_id, rating, reason)
    VALUES ('00000000-0000-0000-0000-00000f3a0c01', '00000000-0000-0000-0000-00000f3a0c02',
            '00000000-0000-0000-0000-00000f3a0f01', 'down', 'wrong_numbers')$$,
  'a player rates their own answer with no conversation (metrics only)'
);
SELECT lives_ok(
  $$INSERT INTO public.golf_coachhelm_chat_feedback (rater_user_id, player_id, conversation_id, message_id, rating)
    VALUES ('00000000-0000-0000-0000-00000f3a0c01', '00000000-0000-0000-0000-00000f3a0c02',
            '00000000-0000-0000-0000-00000f3a0d03', '00000000-0000-0000-0000-00000f3a0e04', 'up')$$,
  'a player rates an answer in their own conversation'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_chat_feedback (rater_user_id, player_id, conversation_id, message_id, rating)
    VALUES ('00000000-0000-0000-0000-00000f3a0c01', '00000000-0000-0000-0000-00000f3a0c02',
            '00000000-0000-0000-0000-00000f3a0d03', '00000000-0000-0000-0000-00000f3a0e05', 'up')$$,
  '42501',
  NULL,
  'a player naming their conversation cannot rate a question in it'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_chat_feedback (rater_user_id, player_id, conversation_id, message_id, rating)
    VALUES ('00000000-0000-0000-0000-00000f3a0c01', '00000000-0000-0000-0000-00000f3a0c02',
            '00000000-0000-0000-0000-00000f3a0d03', '00000000-0000-0000-0000-00000f3a0e01', 'up')$$,
  '42501',
  NULL,
  'a player naming their conversation cannot rate an answer from another conversation'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_chat_feedback (rater_user_id, player_id, conversation_id, message_id, rating)
    VALUES ('00000000-0000-0000-0000-00000f3a0c01', '00000000-0000-0000-0000-00000f3a0c02',
            '00000000-0000-0000-0000-00000f3a0d01', '00000000-0000-0000-0000-00000f3a0e01', 'down')$$,
  '42501',
  NULL,
  'a player cannot rate inside a coach''s conversation'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_chat_feedback (rater_user_id, coach_id, conversation_id, message_id, rating)
    VALUES ('00000000-0000-0000-0000-00000f3a0c01', '00000000-0000-0000-0000-00000f3a0a02',
            '00000000-0000-0000-0000-00000f3a0d01', '00000000-0000-0000-0000-00000f3a0e01', 'down')$$,
  '42501',
  NULL,
  'a player cannot rate as a coach'
);
SELECT throws_ok(
  $$INSERT INTO public.golf_coachhelm_chat_feedback (rater_user_id, player_id, message_id, rating)
    VALUES ('00000000-0000-0000-0000-00000f3a0c01', '00000000-0000-0000-0000-00000f3a0c12',
            '00000000-0000-0000-0000-00000f3a0f02', 'up')$$,
  '42501',
  NULL,
  'a player cannot rate as another player'
);
SELECT is(
  (SELECT count(*)::int FROM public.golf_coachhelm_chat_feedback),
  2,
  'the player reads only their own ratings'
);
SELECT lives_ok(
  $$DELETE FROM public.golf_coachhelm_chat_feedback WHERE message_id = '00000000-0000-0000-0000-00000f3a0f01'$$,
  'a rater deletes their own rating'
);
SELECT is(
  (SELECT count(*)::int FROM public.golf_coachhelm_chat_feedback WHERE message_id = '00000000-0000-0000-0000-00000f3a0f01'),
  0,
  'and it is gone'
);

-- Back to coach A: B's update and delete changed nothing.
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims TO '{"sub": "00000000-0000-0000-0000-00000f3a0a01", "role": "authenticated"}';
SELECT is(
  (SELECT count(*)::int FROM public.golf_coachhelm_chat_feedback WHERE message_id = '00000000-0000-0000-0000-00000f3a0e01'),
  1,
  'another coach''s delete removed nothing'
);
SELECT is(
  (SELECT rating || '/' || reason FROM public.golf_coachhelm_chat_feedback WHERE message_id = '00000000-0000-0000-0000-00000f3a0e01'),
  'up/great',
  'another coach''s update changed nothing'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
