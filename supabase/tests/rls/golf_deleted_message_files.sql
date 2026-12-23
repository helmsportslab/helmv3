-- pgTAP contract for 20261223223000_golf_deleted_message_files.sql.
--
-- Proves: a deleted message gives up only the files its own sender uploaded
-- into that message's own folder. A file somebody else uploaded, one in another
-- place, one another message names (however many do), a reported message's
-- files and a standing message's files all stay. Only the server may ask.
--
-- Ids use the 0000...0c7xxx range.

BEGIN;
\ir _helpers.sql

SELECT plan(12);

DO $$
DECLARE
  a uuid := '00000000-0000-0000-0000-0000000c7001';
  b uuid := '00000000-0000-0000-0000-0000000c7002';
  chat uuid := '00000000-0000-0000-0000-0000000c7501';
  other uuid := '00000000-0000-0000-0000-0000000c7502';
  gone uuid := '00000000-0000-0000-0000-0000000c7601';
  standing uuid := '00000000-0000-0000-0000-0000000c7602';
  reported uuid := '00000000-0000-0000-0000-0000000c7603';
  crowded uuid := '00000000-0000-0000-0000-0000000c7604';
  sender_left uuid := '00000000-0000-0000-0000-0000000c7605';
BEGIN
  INSERT INTO auth.users (id, email, role) VALUES
    (a, 'a@files.test', 'authenticated'),
    (b, 'b@files.test', 'authenticated') ON CONFLICT DO NOTHING;
  INSERT INTO public.golf_conversations (id, created_by) VALUES (chat, a), (other, b);
  INSERT INTO public.golf_conversation_participants (conversation_id, user_id) VALUES
    (chat, a), (chat, b), (other, a), (other, b);
  INSERT INTO public.golf_messages (id, conversation_id, sender_id, content, is_deleted) VALUES
    (gone, chat, a, '', TRUE),
    (standing, chat, b, 'still here', FALSE),
    (reported, chat, a, '', TRUE),
    (crowded, chat, a, '', TRUE),
    (sender_left, chat, NULL, '', TRUE);

  INSERT INTO public.golf_message_attachments (message_id, file_name, file_type, mime_type, file_size, storage_path)
  SELECT m, 'f', 'document', 'application/pdf', 1, p
  FROM (VALUES
    (gone, 'conversations/' || chat || '/' || gone || '/1766500000000_mine.pdf'),
    (gone, 'conversations/' || chat || '/' || gone || '/1766500000000_theirs.pdf'),
    (gone, 'conversations/' || chat || '/' || gone || '/1766500000000_missing.pdf'),
    (gone, 'conversations/' || chat || '/' || gone || '/by-hand.pdf'),
    (gone, 'conversations/' || chat || '/' || standing || '/1766500000000_photo.pdf'),
    (gone, 'conversations/' || other || '/' || gone || '/1766500000000_mine.pdf'),
    (standing, 'conversations/' || chat || '/' || standing || '/1766500000001_kept.pdf'),
    (reported, 'conversations/' || chat || '/' || reported || '/1766500000000_mine.pdf'),
    (crowded, 'conversations/' || chat || '/' || crowded || '/1766500000000_used.pdf'),
    (crowded, 'conversations/' || chat || '/' || crowded || '/1766500000000_used-last.pdf'),
    (standing, 'conversations/' || chat || '/' || crowded || '/1766500000000_used-last.pdf'),
    (sender_left, 'conversations/' || chat || '/' || sender_left || '/1766500000000_mine.pdf')
  ) AS v (m, p);
  -- More uses than one answer from the API can hold.
  INSERT INTO public.golf_message_attachments (message_id, file_name, file_type, mime_type, file_size, storage_path)
  SELECT standing, 'f', 'document', 'application/pdf', 1, 'conversations/' || chat || '/' || crowded || '/1766500000000_used.pdf'
  FROM generate_series(1, 1100);

  INSERT INTO storage.objects (bucket_id, name, owner)
  SELECT DISTINCT 'golf-attachments', x.storage_path,
    CASE WHEN x.storage_path LIKE '%_theirs.pdf' OR x.storage_path LIKE '%_photo.pdf' THEN b ELSE a END
  FROM public.golf_message_attachments x
  WHERE x.storage_path LIKE 'conversations/%0000000c750%' AND x.storage_path NOT LIKE '%_missing.pdf';

  INSERT INTO public.golf_content_reports (reporter_id, message_id, conversation_id, reported_user_id, reason)
  VALUES (b, reported, chat, a, 'spam');
END $$;

CREATE FUNCTION pg_temp.verdict(p_message text, p_ending text) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(verdict, ',') FROM public.golf_deleted_message_files(p_message::uuid)
  WHERE storage_path LIKE '%' || p_ending
$$;

SELECT is(pg_temp.verdict('00000000-0000-0000-0000-0000000c7601', '00000000-0000-0000-0000-0000000c7501/00000000-0000-0000-0000-0000000c7601/1766500000000_mine.pdf'), 'remove', 'the sender''s own file goes');
SELECT is(pg_temp.verdict('00000000-0000-0000-0000-0000000c7601', '_theirs.pdf'), 'other_owner', 'a file somebody else uploaded stays, even in this folder');
SELECT is(pg_temp.verdict('00000000-0000-0000-0000-0000000c7601', '_missing.pdf'), 'gone', 'a file that already left is not asked for again');
SELECT is(pg_temp.verdict('00000000-0000-0000-0000-0000000c7601', '/by-hand.pdf'), 'other_place', 'a name the app did not make stays');
SELECT is(pg_temp.verdict('00000000-0000-0000-0000-0000000c7601', '_photo.pdf'), 'other_place', 'a file in another message''s folder stays');
SELECT is(pg_temp.verdict('00000000-0000-0000-0000-0000000c7601', '00000000-0000-0000-0000-0000000c7502/00000000-0000-0000-0000-0000000c7601/1766500000000_mine.pdf'), 'other_place', 'a file in another chat stays');
SELECT is((SELECT count(*) FROM public.golf_deleted_message_files('00000000-0000-0000-0000-0000000c7602')), 0::bigint, 'a message that still stands gives up nothing');
SELECT is(pg_temp.verdict('00000000-0000-0000-0000-0000000c7603', '_mine.pdf'), 'reported', 'a reported message keeps its files');
SELECT is(pg_temp.verdict('00000000-0000-0000-0000-0000000c7604', '_used.pdf') || pg_temp.verdict('00000000-0000-0000-0000-0000000c7604', '_used-last.pdf'), 'sharedshared', 'a file other messages use stays, however many name another one');
SELECT is(pg_temp.verdict('00000000-0000-0000-0000-0000000c7605', '_mine.pdf'), 'other_owner', 'with no sender left to match, the file stays');
SELECT ok(
  NOT has_function_privilege('anon', 'public.golf_deleted_message_files(uuid)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.golf_deleted_message_files(uuid)', 'EXECUTE'),
  'nobody signed in or out can ask');
SELECT ok(has_function_privilege('service_role', 'public.golf_deleted_message_files(uuid)', 'EXECUTE'), 'the server can');

SELECT * FROM finish();
ROLLBACK;
