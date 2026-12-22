-- The CRM keeps what each school's own staff page says about its golf coaches,
-- and offers the differences as suggestions.
--
-- Why. On 2026-12-22, 1,272 of 2,319 coaches had no phone number and 336 no
-- title, and nothing noticed when a coach left, changed teams or was never in
-- the CRM. The pages are public; a small hourly job reads them.
--
-- What.
-- 1. crm_coaches.cell_phone: a cell, apart from the office phone.
-- 2. crm_school_pages: per school, its athletics site, what the last try gave
--    and when the next one is due.
-- 3. crm_coach_page_checks: per coach, whether that page lists them, with its
--    address and the date. "Not listed" is only that, never "they left".
-- 4. crm_coach_proposals: one row per difference. Nothing changes a coach
--    until an admin approves it. One that was skipped is never offered again.
-- 5. crm_save_school_read(read): the job writes one school's result, whole or
--    not at all. Server only.
-- 6. crm_decide_coach_proposals(ids, approve): approves or skips. It writes a
--    value only while the CRM still holds the one the suggestion was made
--    against, for a coach who is still at that school. A new address takes the
--    old one's do-not-email entries with it. It runs as the caller, so the
--    admin policies decide.
--
-- No data is changed.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where
-- VERIFY:   exists (select 1 from information_schema.columns
-- VERIFY:   where table_schema = 'public' and table_name = 'crm_coaches'
-- VERIFY:   and column_name = 'cell_phone')
-- VERIFY:   and 3 = (select count(*) from pg_class as t where t.relrowsecurity
-- VERIFY:   and t.oid in ('public.crm_school_pages'::regclass,
-- VERIFY:   'public.crm_coach_page_checks'::regclass,
-- VERIFY:   'public.crm_coach_proposals'::regclass)
-- VERIFY:   and not has_table_privilege('anon', t.oid,
-- VERIFY:   'select, insert, update, delete, truncate, references, trigger')
-- VERIFY:   and not has_table_privilege('authenticated', t.oid,
-- VERIFY:   'insert, truncate, references, trigger')
-- VERIFY:   and has_table_privilege('authenticated', t.oid, 'select')
-- VERIFY:   and has_table_privilege('service_role', t.oid, 'insert')
-- VERIFY:   and 1 = (select count(*) from pg_policy as y
-- VERIFY:   where y.polrelid = t.oid)
-- VERIFY:   and 1 = (select count(*) from pg_policy as y
-- VERIFY:   where y.polrelid = t.oid
-- VERIFY:   and y.polroles = array['authenticated'::regrole::oid]
-- VERIFY:   and pg_get_expr(y.polqual, y.polrelid) like '%auth.uid()%'
-- VERIFY:   and pg_get_expr(y.polqual, y.polrelid) like '%''admin''%'))
-- VERIFY:   and 2 = (select count(*) from pg_proc as f
-- VERIFY:   where not f.prosecdef and f.oid in (
-- VERIFY:   'public.crm_save_school_read(jsonb)'::regprocedure,
-- VERIFY:   'public.crm_decide_coach_proposals(uuid[],boolean)'::regprocedure)
-- VERIFY:   and not has_function_privilege('anon', f.oid, 'execute')
-- VERIFY:   and has_function_privilege('authenticated', f.oid, 'execute')
-- VERIFY:   = (f.proname = 'crm_decide_coach_proposals')
-- VERIFY:   and has_function_privilege('service_role', f.oid, 'execute')
-- VERIFY:   = (f.proname = 'crm_save_school_read'))

SET LOCAL lock_timeout = '5s';

-- 1. --------------------------------------------------------------------------
ALTER TABLE public.crm_coaches ADD COLUMN cell_phone text;

COMMENT ON COLUMN public.crm_coaches.cell_phone IS
'A number their page calls cell or mobile, one of their own that an admin '
'took for it, or one typed in. phone is the office, or the same number.';

-- 2. --------------------------------------------------------------------------
CREATE TABLE public.crm_school_pages (
    school_key text PRIMARY KEY,
    site text,
    site_from text CHECK (site_from IN ('ncaa', 'homepage', 'saved', 'person')),
    page_url text CHECK (page_url ~ '^https://'),
    result text CHECK (
        result IN (
            'read', 'no_coaches', 'no_site', 'not_confirmed', 'robots',
            'refused', 'missing', 'unreachable', 'no_time'
        )
    ),
    tried_at timestamptz,
    read_at timestamptz,
    due_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.crm_school_pages IS
'Per school (crm_coaches.school, trimmed and lower case): its athletics site '
'and how the last try at its staff page went. site_from person: typed in.';

-- 3. --------------------------------------------------------------------------
CREATE TABLE public.crm_coach_page_checks (
    coach_id uuid PRIMARY KEY
    REFERENCES public.crm_coaches (id) ON DELETE CASCADE,
    listed boolean NOT NULL,
    page_url text NOT NULL CHECK (page_url ~ '^https://'),
    checked_at timestamptz NOT NULL DEFAULT now(),
    last_listed_at timestamptz
);

COMMENT ON TABLE public.crm_coach_page_checks IS
'Whether the school page listed the coach when it was last read. A page that '
'could not be read writes nothing here.';

-- 4. --------------------------------------------------------------------------
CREATE TABLE public.crm_coach_proposals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    dedupe_key text NOT NULL UNIQUE,
    school_key text NOT NULL,
    school text NOT NULL,
    kind text NOT NULL CHECK (
        kind IN (
            'phone', 'cell', 'email', 'title', 'program', 'not_listed',
            'new_coach'
        )
    ),
    coach_id uuid REFERENCES public.crm_coaches (id) ON DELETE CASCADE,
    old_value text,
    new_value text,
    person jsonb,
    page_url text NOT NULL CHECK (page_url ~ '^https://'),
    seen_at timestamptz NOT NULL DEFAULT now(),
    status text NOT NULL DEFAULT 'open' CHECK (
        status IN ('open', 'approved', 'skipped')
    ),
    decided_at timestamptz,
    decided_by uuid REFERENCES public.users (id) ON DELETE SET NULL,
    CHECK ((kind = 'new_coach') = (coach_id IS NULL)),
    CHECK (kind <> 'new_coach' OR person ->> 'name' IS NOT NULL),
    CHECK (kind IN ('not_listed', 'new_coach') OR new_value IS NOT NULL),
    -- The text is a stranger's page.
    CHECK (
        length(new_value) <= CASE kind
            WHEN 'title' THEN 200 WHEN 'email' THEN 254 ELSE 40
        END
    ),
    CHECK (length(person ->> 'name') <= 60),
    CHECK (length(person ->> 'title') <= 200),
    CHECK (length(person ->> 'email') <= 254),
    CHECK (length(person ->> 'phone') <= 40),
    CHECK (length(person ->> 'cell') <= 40),
    CHECK (length(page_url) <= 2000)
);

COMMENT ON TABLE public.crm_coach_proposals IS
'What a school page says that the CRM does not, waiting for a yes or a no.';

CREATE INDEX crm_coach_proposals_open_idx
ON public.crm_coach_proposals (school_key) WHERE status = 'open';
CREATE INDEX crm_coach_proposals_coach_idx
ON public.crm_coach_proposals (coach_id);
CREATE INDEX crm_coach_proposals_decided_by_idx
ON public.crm_coach_proposals (decided_by) WHERE decided_by IS NOT NULL;

-- Who may do what. The job writes; an admin reads, decides and may type in a
-- school's site.
ALTER TABLE public.crm_school_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_coach_page_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_coach_proposals ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.crm_school_pages FROM anon, public, authenticated;
REVOKE ALL ON public.crm_coach_page_checks FROM anon, public, authenticated;
REVOKE ALL ON public.crm_coach_proposals FROM anon, public, authenticated;
GRANT SELECT, UPDATE ON public.crm_school_pages TO authenticated;
GRANT SELECT ON public.crm_coach_page_checks TO authenticated;
GRANT SELECT, UPDATE, DELETE ON public.crm_coach_proposals TO authenticated;
GRANT ALL ON public.crm_school_pages TO service_role;
GRANT ALL ON public.crm_coach_page_checks TO service_role;
GRANT ALL ON public.crm_coach_proposals TO service_role;

CREATE POLICY "Admins can manage school pages" ON public.crm_school_pages
FOR ALL TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.users
        WHERE
            users.id = (SELECT auth.uid())
            AND users.role = 'admin'::public.user_role
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.users
        WHERE
            users.id = (SELECT auth.uid())
            AND users.role = 'admin'::public.user_role
    )
);

CREATE POLICY "Admins can view page checks" ON public.crm_coach_page_checks
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.users
        WHERE
            users.id = (SELECT auth.uid())
            AND users.role = 'admin'::public.user_role
    )
);

CREATE POLICY "Admins can decide proposals" ON public.crm_coach_proposals
FOR ALL TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.users
        WHERE
            users.id = (SELECT auth.uid())
            AND users.role = 'admin'::public.user_role
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.users
        WHERE
            users.id = (SELECT auth.uid())
            AND users.role = 'admin'::public.user_role
    )
);

-- 5. --------------------------------------------------------------------------
CREATE FUNCTION public.crm_save_school_read(p_read jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_key text := p_read ->> 'key';
  -- False when some of the school's pages couldn't be read.
  v_complete boolean := coalesce((p_read ->> 'complete')::boolean, TRUE);
  v_started timestamptz := coalesce((p_read ->> 'started_at')::timestamptz, now());
  v_open integer;
BEGIN
  INSERT INTO public.crm_school_pages AS saved
    (school_key, site, site_from, page_url, result, tried_at, read_at, due_at)
  VALUES (
    v_key, p_read ->> 'site', p_read ->> 'site_from', p_read ->> 'page',
    p_read ->> 'result', now(),
    CASE WHEN p_read ->> 'result' = 'read' THEN now() END,
    (p_read ->> 'due_at')::timestamptz
  )
  ON CONFLICT (school_key) DO UPDATE SET
    -- One typed in stays until it is typed over. One that was found stays while
    -- it works, and through a bad day.
    site = CASE
      WHEN saved.site_from = 'person' THEN saved.site
      WHEN excluded.result IN ('robots', 'refused', 'unreachable', 'no_time')
        THEN coalesce(excluded.site, saved.site)
      ELSE excluded.site END,
    site_from = CASE
      WHEN saved.site_from = 'person' THEN saved.site_from
      WHEN excluded.result IN ('robots', 'refused', 'unreachable', 'no_time')
        THEN coalesce(excluded.site_from, saved.site_from)
      ELSE excluded.site_from END,
    page_url = coalesce(excluded.page_url, saved.page_url),
    result = excluded.result,
    tried_at = excluded.tried_at,
    read_at = coalesce(excluded.read_at, saved.read_at),
    -- A site typed in while the job was reading the old one is still due.
    due_at = CASE
      WHEN saved.site_from = 'person' AND saved.due_at > v_started AND saved.due_at <= now() THEN saved.due_at
      ELSE excluded.due_at END;

  -- A page that could not be read says nothing about anybody.
  IF p_read ->> 'result' IS DISTINCT FROM 'read' THEN
    RETURN 0;
  END IF;

  INSERT INTO public.crm_coach_page_checks AS saved
    (coach_id, listed, page_url, checked_at, last_listed_at)
  SELECT
    c.coach_id, c.listed, c.page, now(), CASE WHEN c.listed THEN now() END
  FROM jsonb_to_recordset(p_read -> 'checks')
    AS c (coach_id uuid, listed boolean, page text)
  INNER JOIN public.crm_coaches ON crm_coaches.id = c.coach_id
  ON CONFLICT (coach_id) DO UPDATE SET
    listed = excluded.listed,
    page_url = excluded.page_url,
    checked_at = excluded.checked_at,
    last_listed_at = coalesce(excluded.last_listed_at, saved.last_listed_at);

  -- What the page no longer says, or the CRM has since put right. The coaches'
  -- own too: their school may have been renamed since.
  DELETE FROM public.crm_coach_proposals
  WHERE
    v_complete
    AND (
      school_key = v_key
      OR coach_id IN (SELECT c.coach_id FROM jsonb_to_recordset(p_read -> 'checks') AS c (coach_id uuid))
    )
    AND status = 'open'
    AND NOT (p_read -> 'changes') @> jsonb_build_array(jsonb_build_object('key', dedupe_key));

  -- Listed again: an old answer about their leaving says nothing about the next time.
  DELETE FROM public.crm_coach_proposals
  WHERE
    kind = 'not_listed'
    AND status <> 'open'
    AND coach_id IN (
      SELECT c.coach_id FROM jsonb_to_recordset(p_read -> 'checks') AS c (coach_id uuid, listed boolean)
      WHERE c.listed
    )
    AND NOT (p_read -> 'changes') @> jsonb_build_array(jsonb_build_object('key', dedupe_key));

  INSERT INTO public.crm_coach_proposals AS saved
    (dedupe_key, school_key, school, kind, coach_id, old_value, new_value, person, page_url)
  SELECT DISTINCT ON (c.key)
    c.key, v_key, p_read ->> 'school', c.kind, c.coach_id, c.old_value, c.new_value, c.person, c.page
  FROM jsonb_to_recordset(p_read -> 'changes')
    AS c (key text, kind text, coach_id uuid, old_value text, new_value text, person jsonb, page text)
  WHERE
    c.coach_id IS NULL
    OR EXISTS (SELECT 1 FROM public.crm_coaches WHERE crm_coaches.id = c.coach_id)
  ORDER BY c.key
  ON CONFLICT (dedupe_key) DO UPDATE SET
    -- Another suggestion now: a yes from a screen that still shows the old one
    -- must not count for it.
    id = CASE
      WHEN
        (saved.old_value, saved.new_value, saved.person)
        IS DISTINCT FROM (excluded.old_value, excluded.new_value, excluded.person)
        THEN gen_random_uuid()
      ELSE saved.id END,
    school_key = excluded.school_key,
    school = excluded.school,
    old_value = excluded.old_value,
    new_value = excluded.new_value,
    person = excluded.person,
    page_url = excluded.page_url,
    seen_at = now()
  WHERE saved.status = 'open';

  SELECT count(*) INTO v_open
  FROM public.crm_coach_proposals
  WHERE school_key = v_key AND status = 'open';
  RETURN v_open;
END;
$$;

COMMENT ON FUNCTION public.crm_save_school_read(jsonb) IS
'Writes one school''s read: its page, who it lists, and what differs. Returns '
'how many suggestions the school has open.';

REVOKE ALL ON FUNCTION public.crm_save_school_read(jsonb)
FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_save_school_read(jsonb) TO service_role;

-- 6. --------------------------------------------------------------------------
CREATE FUNCTION public.crm_decide_coach_proposals(
    p_ids uuid[], p_approve boolean
)
RETURNS TABLE (proposal_id uuid, outcome text)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  p public.crm_coach_proposals%ROWTYPE;
  -- What the job trims, so both sides see the same value.
  v_space CONSTANT text := E' \t\n\r\u000B\f\u00A0\uFEFF';
  v_done boolean;
BEGIN
  FOR p IN
    SELECT * FROM public.crm_coach_proposals
    WHERE id = ANY (p_ids) AND status = 'open'
    ORDER BY id
    FOR UPDATE
  LOOP
    v_done := TRUE;
    IF p_approve AND p.coach_id IS NOT NULL THEN
      -- Still in the CRM, still at the school whose page this was.
      PERFORM 1 FROM public.crm_coaches
      WHERE
        id = p.coach_id
        AND is_archived IS NOT TRUE
        AND lower(btrim(school, v_space)) = p.school_key
        AND (p.kind <> 'not_listed' OR btrim(name, v_space) = p.old_value)
      FOR UPDATE;
      v_done := FOUND;
    END IF;
    -- Somebody else's, at another school.
    IF p_approve AND p.person ? 'heldBy' THEN
      v_done := FALSE;
    END IF;
    IF p_approve AND v_done THEN
      IF p.kind = 'phone' THEN
        UPDATE public.crm_coaches SET phone = p.new_value
        WHERE id = p.coach_id AND nullif(btrim(phone, v_space), '') IS NOT DISTINCT FROM p.old_value;
      ELSIF p.kind = 'cell' THEN
        UPDATE public.crm_coaches SET cell_phone = p.new_value
        WHERE id = p.coach_id AND nullif(btrim(cell_phone, v_space), '') IS NOT DISTINCT FROM p.old_value;
      ELSIF p.kind = 'title' THEN
        UPDATE public.crm_coaches
        SET title = p.new_value, role_level = coalesce(p.person ->> 'role', role_level)
        WHERE id = p.coach_id AND nullif(btrim(title, v_space), '') IS NOT DISTINCT FROM p.old_value;
      ELSIF p.kind = 'program' THEN
        UPDATE public.crm_coaches SET program = p.new_value::public.program_type
        WHERE id = p.coach_id AND program::text IS NOT DISTINCT FROM p.old_value;
      ELSIF p.kind = 'email' THEN
        -- A bounce was the old address's. Asking not to be emailed is theirs, and stays.
        UPDATE public.crm_coaches
        SET
          email = p.new_value,
          email_status = CASE WHEN email_status = 'bounced' THEN 'valid'::public.email_status ELSE email_status END
        WHERE
          id = p.coach_id
          AND nullif(btrim(email, v_space), '') IS NOT DISTINCT FROM p.old_value
          AND NOT EXISTS (
            SELECT 1 FROM public.crm_coaches AS other
            WHERE lower(btrim(other.email, v_space)) = lower(p.new_value) AND other.id <> p.coach_id
          );
      ELSIF p.kind = 'not_listed' THEN
        UPDATE public.crm_coaches
        SET is_archived = TRUE, archived_at = now(), archived_by = (SELECT auth.uid())
        WHERE id = p.coach_id AND is_archived IS NOT TRUE;
      ELSE
        -- At a school the CRM has: spelled and filed as its other coaches are. At
        -- one it doesn't have: as the NCAA lists it.
        INSERT INTO public.crm_coaches
          (name, title, email, phone, cell_phone, school, conference, division, program, role_level, source, athletics_url, created_by)
        SELECT
          p.person ->> 'name', p.person ->> 'title', p.person ->> 'email',
          p.person ->> 'phone', p.person ->> 'cell',
          coalesce(near.school, p.school), coalesce(near.conference, p.person ->> 'conference'),
          coalesce(near.division, (p.person ->> 'division')::public.ncaa_division),
          coalesce(p.person ->> 'program', 'both')::public.program_type, p.person ->> 'role',
          'staff_page', p.page_url, (SELECT auth.uid())
        FROM (SELECT p.school_key AS school_key) AS wanted
        LEFT JOIN LATERAL (
          SELECT c.school, c.conference, c.division
          FROM public.crm_coaches AS c
          WHERE
            lower(btrim(c.school, v_space)) = wanted.school_key
            -- Typed into a form on the website, by anybody.
            AND coalesce(c.source, '') NOT IN ('website', 'demo_gate')
          ORDER BY c.is_archived, (c.conference IS NULL), c.created_at
          LIMIT 1
        ) AS near ON TRUE
        WHERE
          (near.school IS NOT NULL OR p.person ->> 'newSchool' = 'true')
          AND NOT EXISTS (
            SELECT 1 FROM public.crm_coaches AS other
            WHERE
              lower(btrim(other.email, v_space)) = lower(p.person ->> 'email')
              OR (
                lower(btrim(other.school, v_space)) = p.school_key
                AND lower(btrim(other.name, v_space)) = lower(p.person ->> 'name')
                -- Two people can share a name. Two addresses say they do.
                AND (nullif(btrim(other.email, v_space), '') IS NULL OR p.person ->> 'email' IS NULL)
              )
          );
      END IF;
      v_done := FOUND;

      -- Somebody who asked not to be emailed asked it of us, not of one address.
      IF v_done AND p.kind = 'email' THEN
        INSERT INTO public.crm_email_suppressions (email, reason, source, metadata)
        SELECT lower(p.new_value), s.reason, 'system', jsonb_build_object('via', 'address_change', 'from', s.id)
        FROM public.crm_email_suppressions AS s
        WHERE
          lower(btrim(s.email::text, v_space)) = lower(p.old_value)
          AND s.reason IN ('unsubscribed', 'complained', 'manual')
        ON CONFLICT (email, reason) DO NOTHING;
      END IF;
    END IF;

    IF v_done THEN
      UPDATE public.crm_coach_proposals
      SET
        status = CASE WHEN p_approve THEN 'approved' ELSE 'skipped' END,
        decided_at = now(),
        decided_by = (SELECT auth.uid())
      WHERE id = p.id;
    ELSE
      -- The CRM has moved on. The next read compares again.
      DELETE FROM public.crm_coach_proposals WHERE id = p.id;
    END IF;
    proposal_id := p.id;
    outcome := CASE WHEN NOT v_done THEN 'changed' WHEN p_approve THEN 'approved' ELSE 'skipped' END;
    RETURN NEXT;
  END LOOP;
END;
$$;

COMMENT ON FUNCTION public.crm_decide_coach_proposals(uuid[], boolean) IS
'Approves or skips suggestions. "changed": the CRM no longer holds the value '
'it was made against, so nothing was written.';

-- Not for the job: it may suggest, and only a signed-in admin says yes.
REVOKE ALL ON FUNCTION public.crm_decide_coach_proposals(uuid[], boolean)
FROM public, anon, service_role;
GRANT EXECUTE ON FUNCTION public.crm_decide_coach_proposals(uuid[], boolean)
TO authenticated;
