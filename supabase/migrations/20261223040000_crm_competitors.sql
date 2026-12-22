-- Competitors in the CRM: what each product is, which schools use it, and the
-- proof.
--
-- What.
-- 1. crm_school_key: how two spellings of a school are compared.
-- 2. crm_competitors: one row per product.
-- 3. crm_school_evidence: one row per proof.
-- 4. crm_school_answers: what a coach said or was decided.
-- 5. crm_school_names: a name in the research that is another spelling of
--    one of our schools, or one to leave out.
-- 6. v_crm_school_uses: the word for a school and a product.
-- 7. import_crm_competitor_research: takes a research file.
--
-- Admins read; only the server writes.
--
-- ROLLBACK: the file of the same name, suffix .rollback.sql, in rollbacks/.
-- VERIFY: select 1 where (select count(*) from pg_class where oid in (
-- VERIFY:   'public.crm_competitors'::regclass,
-- VERIFY:   'public.crm_school_evidence'::regclass,
-- VERIFY:   'public.crm_school_answers'::regclass,
-- VERIFY:   'public.crm_school_names'::regclass)
-- VERIFY:   and relrowsecurity
-- VERIFY:   and not has_table_privilege('anon', oid, 'select')
-- VERIFY:   and has_table_privilege('authenticated', oid, 'select')
-- VERIFY:   and not has_table_privilege('authenticated', oid, 'insert')
-- VERIFY:   and not has_table_privilege('authenticated', oid, 'update')
-- VERIFY:   and not has_table_privilege('authenticated', oid, 'delete')
-- VERIFY:   and has_table_privilege('service_role', oid, 'insert')) = 4
-- VERIFY:   and (select count(*) from pg_policies where schemaname = 'public'
-- VERIFY:   and tablename in ('crm_competitors', 'crm_school_evidence',
-- VERIFY:   'crm_school_answers', 'crm_school_names')) = 4
-- VERIFY:   and (select 'security_invoker=true' = any (reloptions)
-- VERIFY:   from pg_class where oid = 'public.v_crm_school_uses'::regclass)
-- VERIFY:   and not has_table_privilege('anon', 'public.v_crm_school_uses',
-- VERIFY:   'select')
-- VERIFY:   and not has_function_privilege('authenticated',
-- VERIFY:   'public.import_crm_competitor_research(jsonb, jsonb, boolean)',
-- VERIFY:   'execute')
-- VERIFY:   and has_function_privilege('service_role',
-- VERIFY:   'public.import_crm_competitor_research(jsonb, jsonb, boolean)',
-- VERIFY:   'execute')

SET LOCAL lock_timeout = '5s';

-- 1. --------------------------------------------------------------------------
-- A non-breaking space counts as a space, as it does in JavaScript.
CREATE FUNCTION public.crm_school_key(name text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path = ''
AS $$
    SELECT lower(btrim(regexp_replace(name, '[\s\u00a0\u2007\u202f\ufeff]+', ' ', 'g')));
$$;

COMMENT ON FUNCTION public.crm_school_key(text) IS
'How two spellings of a school are compared: spaces and case do not count. '
'Must equal schoolKey in src/lib/crm/school-key.ts.';

-- 2. --------------------------------------------------------------------------
CREATE TABLE public.crm_competitors (
    id text PRIMARY KEY,
    name text NOT NULL,
    short_name text NOT NULL,
    company text,
    kind text NOT NULL CHECK (kind IN ('app', 'office', 'gear', 'board')),
    closeness bigint NOT NULL DEFAULT 0 CHECK (closeness BETWEEN 0 AND 5),
    price_line text,
    profile jsonb NOT NULL DEFAULT '{}'::jsonb,
    source text NOT NULL DEFAULT 'research' CHECK (
        source IN ('research', 'you')
    ),
    in_latest boolean NOT NULL DEFAULT TRUE,
    first_seen_at timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.crm_competitors IS
'One row per product. The import owns the rows from research and leaves the '
'ones added by hand alone.';
COMMENT ON COLUMN public.crm_competitors.closeness IS
'How close it is to GolfHelm: 5 is the closest rival, 0 is not ranked yet.';

ALTER TABLE public.crm_competitors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_competitors FROM anon, public, authenticated;
GRANT SELECT ON public.crm_competitors TO authenticated;
GRANT ALL ON public.crm_competitors TO service_role;
CREATE POLICY "Admins can view competitors" ON public.crm_competitors
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.users
        WHERE
            users.id = (SELECT auth.uid())
            AND users.role = 'admin'::public.user_role
    )
);

-- 3. --------------------------------------------------------------------------
CREATE TABLE public.crm_school_evidence (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    natural_key text NOT NULL UNIQUE,
    competitor_id text NOT NULL REFERENCES public.crm_competitors (id),
    school_name text NOT NULL,
    division text,
    program text NOT NULL,
    summary text NOT NULL,
    evidence_type text,
    evidence_on date,
    evidence_exact text CHECK (evidence_exact IN ('day', 'month', 'year')),
    evidence_date_text text,
    status text NOT NULL CHECK (status IN ('current', 'unclear', 'past')),
    confidence text NOT NULL CHECK (confidence IN ('high', 'medium', 'low')),
    source_url text NOT NULL,
    page_opened boolean NOT NULL,
    in_latest boolean NOT NULL DEFAULT TRUE,
    first_seen_at timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.crm_school_evidence IS
'One row per proof that a school uses a product. Only the import writes it. A '
'proof missing from the newest file stays, with in_latest false.';
COMMENT ON COLUMN public.crm_school_evidence.evidence_exact IS
'How much of evidence_on is known. A month is stored as its first day.';
CREATE INDEX idx_crm_school_evidence_competitor_id
ON public.crm_school_evidence (competitor_id);
CREATE INDEX idx_crm_school_evidence_school
ON public.crm_school_evidence (public.crm_school_key(school_name));

ALTER TABLE public.crm_school_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_school_evidence FROM anon, public, authenticated;
GRANT SELECT ON public.crm_school_evidence TO authenticated;
GRANT ALL ON public.crm_school_evidence TO service_role;
CREATE POLICY "Admins can view school evidence" ON public.crm_school_evidence
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.users
        WHERE
            users.id = (SELECT auth.uid())
            AND users.role = 'admin'::public.user_role
    )
);

-- 4. --------------------------------------------------------------------------
CREATE TABLE public.crm_school_answers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    school_key text NOT NULL,
    school_name text NOT NULL,
    competitor_id text NOT NULL REFERENCES public.crm_competitors (id),
    answer text NOT NULL CHECK (answer IN ('uses', 'stopped', 'never')),
    program text CHECK (program IN ('mens', 'womens', 'both')),
    said text CHECK (char_length(said) <= 2000),
    came_from text NOT NULL CHECK (came_from IN ('coach', 'check', 'deal')),
    coach_id uuid REFERENCES public.crm_coaches (id) ON DELETE SET NULL,
    answered_by uuid REFERENCES public.users (id) ON DELETE SET NULL,
    answered_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (school_key, competitor_id),
    CONSTRAINT crm_school_answers_school_key_check
    CHECK (school_key = public.crm_school_key(school_name))
);

COMMENT ON TABLE public.crm_school_answers IS
'What a coach said, or what was decided by hand, about one school and one '
'product. The import never writes it, and it wins over research.';
CREATE INDEX idx_crm_school_answers_competitor_id
ON public.crm_school_answers (competitor_id);
CREATE INDEX idx_crm_school_answers_coach_id
ON public.crm_school_answers (coach_id);
CREATE INDEX idx_crm_school_answers_answered_by
ON public.crm_school_answers (answered_by);

ALTER TABLE public.crm_school_answers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_school_answers FROM anon, public, authenticated;
GRANT SELECT ON public.crm_school_answers TO authenticated;
GRANT ALL ON public.crm_school_answers TO service_role;
CREATE POLICY "Admins can view school answers" ON public.crm_school_answers
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.users
        WHERE
            users.id = (SELECT auth.uid())
            AND users.role = 'admin'::public.user_role
    )
);

-- 5. --------------------------------------------------------------------------
CREATE TABLE public.crm_school_names (
    found_key text PRIMARY KEY,
    found_name text NOT NULL,
    school_name text,
    decided_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT crm_school_names_found_key_check
    CHECK (found_key = public.crm_school_key(found_name))
);

COMMENT ON TABLE public.crm_school_names IS
'A school name from research that is one of our schools under another '
'spelling, or one to leave out.';
COMMENT ON COLUMN public.crm_school_names.school_name IS
'The school it is. Null when the name is left out. The same name again means '
'it was decided to be a school of its own.';

ALTER TABLE public.crm_school_names ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_school_names FROM anon, public, authenticated;
GRANT SELECT ON public.crm_school_names TO authenticated;
GRANT ALL ON public.crm_school_names TO service_role;
CREATE POLICY "Admins can view school names" ON public.crm_school_names
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.users
        WHERE
            users.id = (SELECT auth.uid())
            AND users.role = 'admin'::public.user_role
    )
);

-- 6. --------------------------------------------------------------------------
CREATE VIEW public.v_crm_school_uses
WITH (security_invoker = TRUE)
AS
WITH proofs AS (
    SELECT
        e.competitor_id,
        e.program,
        e.status,
        e.confidence,
        e.page_opened,
        e.evidence_on,
        -- An undated live page counts from the day it was seen.
        coalesce(
            e.evidence_on,
            substring(e.evidence_date_text, 'live (\d{4}-\d\d-\d\d)')::date
        ) AS seen_on,
        coalesce(e.evidence_exact, 'live') AS exact,
        e.in_latest,
        e.first_seen_at,
        coalesce(n.school_name, e.school_name) AS school,
        public.crm_school_key(coalesce(n.school_name, e.school_name))
            AS school_key
    FROM public.crm_school_evidence AS e
    LEFT JOIN public.crm_school_names AS n
        ON public.crm_school_key(e.school_name) = n.found_key
    WHERE n.found_key IS NULL OR n.school_name IS NOT NULL
),

rated AS (
    SELECT
        *,
        max(evidence_on) FILTER (WHERE status = 'past')
            OVER (PARTITION BY school_key, competitor_id) AS ended_on,
        max(evidence_on) FILTER (WHERE status = 'past')
            OVER (PARTITION BY school_key, competitor_id, program)
            AS team_ended_on,
        status = 'current' AND confidence = 'high' AND page_opened
        AND in_latest AND (
            evidence_on IS NULL
            OR evidence_on >= date_trunc(
                'month', current_date - interval '18 months'
            )
        ) AS sure
    FROM proofs
),

found AS (
    SELECT
        p.school_key,
        p.competitor_id,
        min(p.school) AS school,
        count(*)::int AS proofs,
        max(p.seen_on) AS newest_on,
        (array_agg(p.exact ORDER BY p.seen_on DESC NULLS LAST, p.exact))[1]
            AS newest_exact,
        array_agg(DISTINCT p.program) AS programs,
        array_agg(DISTINCT p.program) FILTER (
            WHERE
            p.sure AND NOT coalesce(p.evidence_on < p.team_ended_on, FALSE)
        ) AS sure_programs,
        max(p.first_seen_at) AS newest_found_at,
        bool_or(p.in_latest) AS in_latest,
        CASE
            WHEN bool_and(p.status = 'past') THEN 'past'
            -- It ended, and no proof of using it is newer.
            WHEN
                bool_and(coalesce(p.evidence_on < p.ended_on, FALSE))
                FILTER (WHERE p.status <> 'past')
                THEN 'past'
            WHEN bool_or(p.sure) THEN 'confirmed'
            WHEN
                bool_or(p.confidence IN ('high', 'medium'))
                FILTER (WHERE p.status <> 'past')
                THEN 'likely'
            ELSE 'unsure'
        END AS found_word
    FROM rated AS p
    GROUP BY p.school_key, p.competitor_id
)

SELECT
    coalesce(f.school_key, a.school_key) AS school_key,
    coalesce(f.competitor_id, a.competitor_id) AS competitor_id,
    coalesce(f.school, a.school_name) AS school,
    CASE a.answer
        WHEN 'uses' THEN 'confirmed'
        WHEN 'stopped' THEN 'past'
        WHEN 'never' THEN 'no'
        ELSE f.found_word
    END AS word,
    f.found_word,
    a.answer,
    a.answered_at,
    coalesce(f.proofs, 0) AS proofs,
    f.newest_on,
    f.newest_exact,
    coalesce(f.programs, '{}') AS programs,
    a.program AS answer_program,
    f.newest_found_at,
    coalesce(f.in_latest, TRUE) AS in_latest,
    -- Teams whose own proof is enough for an email.
    coalesce(f.sure_programs, '{}') AS sure_programs
FROM found AS f
FULL JOIN public.crm_school_answers AS a
    ON f.school_key = a.school_key AND f.competitor_id = a.competitor_id;

COMMENT ON VIEW public.v_crm_school_uses IS
'One row per school and product, and the only place that decides the word. '
'found_word is what research alone says.';

-- 7. --------------------------------------------------------------------------
CREATE FUNCTION public.import_crm_competitor_research(
    p_products jsonb, p_proofs jsonb, p_apply boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    result jsonb;
BEGIN
    IF jsonb_array_length(p_products) = 0 OR jsonb_array_length(p_proofs) = 0 THEN
        RAISE EXCEPTION 'The research file is empty';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtext('import_crm_competitor_research'));

    CREATE TEMP TABLE new_products ON COMMIT DROP AS
    SELECT * FROM jsonb_to_recordset(p_products) AS x (
        id text, name text, short_name text, company text, kind text,
        closeness bigint, price_line text, profile jsonb
    );

    -- The same school, team, product, page and summary is the same proof.
    CREATE TEMP TABLE new_proofs ON COMMIT DROP AS
    SELECT DISTINCT ON (y.natural_key) y.*
    FROM (
        SELECT
            encode(sha256(convert_to(concat_ws(
                E'\x1f', public.crm_school_key(x.school_name), x.program,
                x.competitor_id, x.source_url, x.summary
            ), 'UTF8')), 'hex') AS natural_key,
            x.*
        FROM ROWS FROM (
            jsonb_to_recordset(p_proofs) AS (
                competitor_id text, school_name text, division text,
                program text, summary text, evidence_type text,
                evidence_on date, evidence_exact text,
                evidence_date_text text, status text, confidence text,
                source_url text, page_opened boolean
            )
        ) WITH ORDINALITY AS x
    ) AS y
    ORDER BY y.natural_key, y.ordinality;

    SELECT jsonb_build_object(
        'products_new', (
            SELECT count(*) FROM pg_temp.new_products AS n
            WHERE NOT EXISTS (
                SELECT 1 FROM public.crm_competitors AS c WHERE c.id = n.id
            )
        ),
        'products_gone', (
            SELECT count(*) FROM public.crm_competitors AS c
            WHERE c.source = 'research' AND c.in_latest AND NOT EXISTS (
                SELECT 1 FROM pg_temp.new_products AS n WHERE n.id = c.id
            )
        ),
        'proofs_in_file', (SELECT count(*) FROM pg_temp.new_proofs),
        'proofs_new', (
            SELECT count(*) FROM pg_temp.new_proofs AS n
            WHERE NOT EXISTS (
                SELECT 1 FROM public.crm_school_evidence AS e
                WHERE e.natural_key = n.natural_key
            )
        ),
        'proofs_changed', (
            SELECT count(*)
            FROM pg_temp.new_proofs AS n
            INNER JOIN public.crm_school_evidence AS e USING (natural_key)
            WHERE (
                e.division, e.evidence_type, e.evidence_on, e.evidence_exact,
                substring(e.evidence_date_text, 'live [-0-9]+'),
                e.status, e.confidence, e.page_opened
            ) IS DISTINCT FROM (
                n.division, n.evidence_type, n.evidence_on, n.evidence_exact,
                substring(n.evidence_date_text, 'live [-0-9]+'),
                n.status, n.confidence, n.page_opened
            )
        ),
        'proofs_gone', (
            SELECT count(*) FROM public.crm_school_evidence AS e
            WHERE e.in_latest AND NOT EXISTS (
                SELECT 1 FROM pg_temp.new_proofs AS n
                WHERE n.natural_key = e.natural_key
            )
        )
    ) INTO result;

    IF p_apply THEN
        INSERT INTO public.crm_competitors AS c (
            id, name, short_name, company, kind, closeness, price_line, profile
        )
        SELECT
            n.id, n.name, n.short_name, n.company, n.kind,
            coalesce(n.closeness, 0), n.price_line, coalesce(n.profile, '{}')
        FROM pg_temp.new_products AS n
        ON CONFLICT (id) DO UPDATE SET
            name = excluded.name,
            short_name = excluded.short_name,
            company = excluded.company,
            kind = excluded.kind,
            closeness = excluded.closeness,
            price_line = excluded.price_line,
            profile = excluded.profile,
            in_latest = true,
            last_seen_at = now()
        WHERE c.source = 'research';

        UPDATE public.crm_competitors AS c SET in_latest = false
        WHERE c.source = 'research' AND c.in_latest AND NOT EXISTS (
            SELECT 1 FROM pg_temp.new_products AS n WHERE n.id = c.id
        );

        INSERT INTO public.crm_school_evidence AS e (
            natural_key, competitor_id, school_name, division, program, summary,
            evidence_type, evidence_on, evidence_exact, evidence_date_text,
            status, confidence, source_url, page_opened
        )
        SELECT
            n.natural_key, n.competitor_id, n.school_name, n.division,
            n.program, n.summary, n.evidence_type, n.evidence_on,
            n.evidence_exact, n.evidence_date_text, n.status, n.confidence,
            n.source_url, n.page_opened
        FROM pg_temp.new_proofs AS n
        ON CONFLICT (natural_key) DO UPDATE SET
            school_name = excluded.school_name,
            division = excluded.division,
            evidence_type = excluded.evidence_type,
            evidence_on = excluded.evidence_on,
            evidence_exact = excluded.evidence_exact,
            evidence_date_text = excluded.evidence_date_text,
            status = excluded.status,
            first_seen_at = CASE e.status WHEN excluded.status
                THEN e.first_seen_at ELSE now() END,
            confidence = excluded.confidence,
            page_opened = excluded.page_opened,
            in_latest = true,
            last_seen_at = now();

        UPDATE public.crm_school_evidence AS e SET in_latest = false
        WHERE e.in_latest AND NOT EXISTS (
            SELECT 1 FROM pg_temp.new_proofs AS n
            WHERE n.natural_key = e.natural_key
        );
    END IF;

    DROP TABLE pg_temp.new_products, pg_temp.new_proofs;
    RETURN result;
END;
$$;

COMMENT ON FUNCTION public.import_crm_competitor_research(
    jsonb, jsonb, boolean
) IS
'Takes a research file, all or nothing, and says what is new. With p_apply '
'false it only counts. Never touches answers, names or coaches.';

-- Who may do what.
REVOKE ALL ON public.v_crm_school_uses FROM anon, public, authenticated;
GRANT SELECT ON public.v_crm_school_uses TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.crm_school_key(text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.crm_school_key(text)
TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.import_crm_competitor_research(
    jsonb, jsonb, boolean
) FROM anon, public, authenticated;
GRANT EXECUTE ON FUNCTION public.import_crm_competitor_research(
    jsonb, jsonb, boolean
) TO service_role;
