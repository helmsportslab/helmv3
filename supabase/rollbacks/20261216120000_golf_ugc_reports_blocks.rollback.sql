-- Rollback for 20261216120000_golf_ugc_reports_blocks.sql (one transaction).
-- Drops the golf_messages removed-message trigger, the six functions and the two tables (their rows, indexes,
-- policies, grants and the demo guard trigger go with them). Nothing else
-- depends on them: the app reads a missing table or function as "no blocks,
-- no reports" and says reporting is not available yet. Rows the moderation
-- function wrote to public.audit_log stay (they are the record of removals).
drop trigger if exists golf_messages_removed_guard on public.golf_messages;
drop function if exists public.golf_messages_removed_guard();
drop function if exists public.golf_moderate_delete_message(uuid);
drop function if exists public.golf_report_message(uuid, text, text);
drop function if exists public.golf_blocked_people();
drop function if exists public.golf_block_user(uuid);
drop function if exists public.golf_blocked_between(uuid, uuid);
drop table if exists public.golf_content_reports;
drop table if exists public.golf_user_blocks;
