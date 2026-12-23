-- Undoes 20261223200000_coachhelm_harmful_answers_and_chat_team.sql.
-- Not run by anything: it drops columns, so it needs its own yes. Reports
-- already filed stay (they lose the id of the answer); chats lose their team.
drop function if exists public.golf_report_coachhelm_answer(uuid, text);
drop index if exists public.golf_content_reports_reporter_answer_key;
alter table public.golf_content_reports
drop column if exists snapshot_from_reporter,
drop column if exists coachhelm_message_id;
alter table public.golf_coachhelm_chat_conversations
drop column if exists team_id;
