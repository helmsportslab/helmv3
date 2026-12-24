-- Rollback for 20261223160000_golf_course_same_names.sql (one transaction).
-- Drops the table; its rows, indexes, policies, grants and demo guard trigger
-- go with it. No round was changed by it: each course reads on its own again.
drop table if exists public.golf_course_same_names;
