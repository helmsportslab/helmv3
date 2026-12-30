-- Open reads with no drill, though the library has one that fits (CH-C33).
-- NOT APPLIED.
--
-- One-off production data repair. Nick runs it, or says yes to it by name,
-- after the app fix is live and after the scripts that retire old reads. No
-- schema change, and nothing is changed or deleted: it only adds drills. It
-- sends nothing. As written it ends in ROLLBACK, so a run only prints the
-- counts; change that line to COMMIT to keep the change.
--
-- Which reads: the current engine's own (v3), open, saved as a weakness, with
-- no drill on them. That includes reads somebody already acknowledged or
-- addressed, since the drill still fits them. A read built from other reads
-- counts as a weakness only when its number is worse than the one beside it.
-- Drills are matched as the app does it when it saves a read: the library
-- drill that practises the read's number, three at most.
--
-- RUN ORDER, for these four scripts:
--   1 to 3  the retire scripts: retire-overstated-reads.sql,
--           retire-old-approach-and-driver-reads.sql,
--           retire-reads-with-no-cost.sql
--   4       this one, last
-- An added drill counts as acting on a read, so running this first would keep
-- every read those scripts retire. A player's rating, or a note left with one,
-- does not count as acting on a read there.

BEGIN;

CREATE TEMP TABLE drill_metric (read_metric text, library_metric text)
  ON COMMIT DROP;
INSERT INTO drill_metric VALUES
  ('approach_sg_per_shot_50_125', 'approach_proximity_50_125ft'),
  ('approach_sg_per_shot_125_175', 'approach_proximity_125_175ft'),
  ('approach_sg_per_shot_175_plus', 'approach_proximity_175_plus_ft'),
  ('par3_tee_sg_per_shot', 'scoring_par_3'),
  ('driver_sg_per_shot', 'sg_ott'),
  ('tee_miss_next_shot_cost', 'sg_ott'),
  ('tee_fairway_rough_exposure', 'sg_ott'),
  ('three_putts_per_18', 'putts_made_25_plus_ft_pct'),
  ('three_putt_chain', 'putts_made_25_plus_ft_pct'),
  ('lag_leave_inside_5ft_pct', 'putts_made_25_plus_ft_pct'),
  ('putt_break_low_side_miss_pct', 'putt_miss_bias_high_pct');

CREATE TEMP TABLE to_add ON COMMIT DROP AS
SELECT insight_id, drill_id, rank
FROM (
  SELECT
    i.id AS insight_id,
    d.id AS drill_id,
    (row_number() OVER (PARTITION BY i.id ORDER BY d.slug))::int AS rank
  FROM public.golf_coach_insights i
  LEFT JOIN drill_metric m ON m.read_metric = i.evidence->>'metric'
  JOIN public.golf_drills d
    ON d.impacts_metric_id
      = coalesce(m.library_metric, i.evidence->>'metric')
  WHERE i.engine_version = 'v3'
    AND i.lifecycle_state IN ('tentative', 'detected', 'matured')
    AND coalesce(i.status, 'active') = 'active'
    -- Only a weakness carries a diagnosis. A read built from other reads has
    -- none, so its two numbers decide. Lower is better for all of them but
    -- the ones that say otherwise and saves from the sand.
    AND (
      i.evidence ? 'diagnosis'
      OR (
        i.insight_type = 'composite'
        AND CASE
          WHEN i.evidence->>'polarity' = 'higher_better'
            OR i.evidence->>'metric' = 'scrambling_pct_sand' THEN
            (i.evidence->>'your_value')::numeric
              < (i.evidence->>'comparison_value')::numeric
          ELSE
            (i.evidence->>'your_value')::numeric
              > (i.evidence->>'comparison_value')::numeric
        END
      )
    )
    AND coalesce((i.evidence->>'feed_exempt')::boolean, false) = false
    AND NOT EXISTS (
      SELECT 1 FROM public.golf_insight_drill_attachments a
      WHERE a.insight_id = i.id
    )
) ranked
WHERE rank <= 3;

SELECT count(DISTINCT insight_id) AS reads, count(*) AS drills FROM to_add;

INSERT INTO public.golf_insight_drill_attachments (insight_id, drill_id, rank)
SELECT insight_id, drill_id, rank FROM to_add
ON CONFLICT (insight_id, drill_id) DO NOTHING;

-- Asked of the table again. Must be 0.
SELECT count(*) AS still_without
FROM (SELECT DISTINCT insight_id FROM to_add) t
WHERE NOT EXISTS (
  SELECT 1 FROM public.golf_insight_drill_attachments a
  WHERE a.insight_id = t.insight_id
);

ROLLBACK;
