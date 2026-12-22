import "jsr:@supabase/functions-js/edge-runtime.d.ts";

/**
 * RETIRED.
 *
 * This was a sales-list clean-up job that nothing in the app calls. It builds no client, reads no secret and refuses
 * every request, the same way create-admin-user was retired. Do not turn it back into a job here: if the clean-up is
 * needed again, run it from a super-admin route or a cron.
 */
Deno.serve(() =>
  new Response(
    JSON.stringify({ error: "gone", message: "verify-emails has been retired." }),
    { status: 410, headers: { "Content-Type": "application/json" } },
  ),
);
