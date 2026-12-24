-- ROLLBACK for 20261223223000_golf_deleted_message_files.sql.
-- Drops the function. No saved data changes. After it, the app removes no files
-- when a message is deleted, and logs that it could not.

SET LOCAL lock_timeout = '3s';

DROP FUNCTION IF EXISTS public.golf_deleted_message_files(uuid);
