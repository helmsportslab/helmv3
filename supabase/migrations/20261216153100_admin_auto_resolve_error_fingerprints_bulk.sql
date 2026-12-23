-- Bulk form of admin_auto_resolve_error_fingerprint, for the triage close.
--
-- WHY
-- ---
-- `applyPlan` (src/lib/admin/triage-apply.ts) records one ledger row per
-- triage member, and did so with one PostgREST round trip per member: Sentry
-- JAVASCRIPT-NEXTJS-T9 (GET /api/cron/selfheal-triage, trace 6e924d98) shows
-- nine sequential POST /rpc/admin_auto_resolve_error_fingerprint calls in one
-- run. This function takes every member in one call.
--
-- SAME SEMANTICS, BY CONSTRUCTION
-- -------------------------------
-- It does not re-implement the ledger rule. Each item is handed, in order, to
-- the existing single function (20260827031754_admin_error_resolutions.sql,
-- unchanged and still the only place the rule lives): the empty-fingerprint
-- guard, the never-downgrade-a-manual-resolution guard and the upsert all
-- stay in one body. Items run in array order, so a fingerprint listed twice
-- behaves as two calls in a row did.
--
-- Each item runs in its own subtransaction (BEGIN ... EXCEPTION), so one bad
-- item (an unparseable last_seen_at, a fixed_in_sha the CHECK refuses) fails
-- alone with its own message, as its own RPC call failed alone before, and
-- the other items are still recorded.
--
-- Result: one row per item, `ord` its 0-based position in p_items,
-- `recorded` the single function's boolean (true recorded, false declined),
-- or NULL with `error_message` (SQLERRM, the same text PostgREST returned as
-- error.message) when the item raised.
--
-- SECURITY: identical to the single function. SECURITY DEFINER with
-- search_path pg_catalog, public; EXECUTE revoked from public, anon and
-- authenticated, granted to service_role only (the selfheal cron and the
-- triage CLI both use the service-role client).
--
-- Items: [{ "fingerprint": text, "last_seen_at": timestamptz text,
--           "fixed_in_sha": text|null, "note": text|null }, ...]
-- A missing key is NULL, which is what the single function's DEFAULT NULL
-- gave an omitted argument.
--
-- ROLLBACK: drop function public.admin_auto_resolve_error_fingerprints(jsonb);
-- (the app falls back to the per-item RPC when the function is missing).

create or replace function public.admin_auto_resolve_error_fingerprints(
    p_items jsonb
)
returns table (ord integer, recorded boolean, error_message text)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_item jsonb;
  v_ord bigint;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'p_items must be a json array' using errcode = '22023';
  end if;

  for v_item, v_ord in
    select e.value, e.idx
    from jsonb_array_elements(p_items) with ordinality as e(value, idx)
    order by e.idx
  loop
    ord := (v_ord - 1)::integer;
    recorded := null;
    error_message := null;
    begin
      recorded := public.admin_auto_resolve_error_fingerprint(
        v_item ->> 'fingerprint',
        (v_item ->> 'last_seen_at')::timestamptz,
        v_item ->> 'fixed_in_sha',
        v_item ->> 'note'
      );
    exception when others then
      recorded := null;
      error_message := sqlerrm;
    end;
    return next;
  end loop;
end;
$$;

comment on function public.admin_auto_resolve_error_fingerprints(jsonb) is
'Bulk admin_auto_resolve_error_fingerprint: one call for a whole triage close. '
'Calls the single function per item, in order, each in its own subtransaction; '
'returns (ord, recorded, error_message) per item. service_role only.';

revoke execute on function public.admin_auto_resolve_error_fingerprints(
    jsonb
) from public;
revoke execute on function public.admin_auto_resolve_error_fingerprints(
    jsonb
) from anon;
revoke execute on function public.admin_auto_resolve_error_fingerprints(
    jsonb
) from authenticated;
grant execute on function public.admin_auto_resolve_error_fingerprints(
    jsonb
) to service_role;

-- VERIFY: select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- VERIFY:  where n.nspname = 'public' and p.proname = 'admin_auto_resolve_error_fingerprints' -- noqa: LT05
-- VERIFY:    and p.prosecdef and not has_function_privilege('authenticated', p.oid, 'EXECUTE') -- noqa: LT05
-- VERIFY:    and not has_function_privilege('anon', p.oid, 'EXECUTE')
-- VERIFY:    and has_function_privilege('service_role', p.oid, 'EXECUTE');
