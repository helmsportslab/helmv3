# Feature: CRM Outreach (NCAA cold email)

## Status

- active

**Read this before touching anything below.** The runtime feature registry
carries an explicit owner directive on this feature:

> CRM is NEVER touched — no wrapping, no feature tag, no board presence beyond
> this registry row. File paths are intentionally NOT listed here so no scan or
> tooling can mistake CRM for a wrap target.
> — `src/lib/admin/feature-registry.ts`

That directive governs the **Helm Bridge observability system**: no
`withFeature` wrapping, no error tagging, no health-board presence.
`src/lib/admin/feature-registry.ts:1624` therefore declares
`crm_recruiting_pipeline` with `excluded: 'crm'`, an empty `actions` map, and
`primaryTable: null` — deliberately, and a foundation test
(`coverage-contract.foundation.test.ts`) fails the build if a CRM file is ever
wrapped.

This document is a **knowledge** artifact, not an observability one. It exists
because AGENTS.md requires a live surface to be either mapped or named as a gap,
and it was named as a gap (`feature_awareness_gap`) until this doc was written
from the code. It adds no Bridge coverage and changes no runtime registry row.

## Current State

Coach-facing outreach CRM for NCAA cold email: a private, admin-only operator
tool used to contact college golf coaches, track replies, and move them through
a pipeline. It is **not** a customer-facing product surface.

Not to be confused with **`recruiting`** — the runtime registry labels that one
"Recruiting HQ (coach tracker — NOT CRM)", it is player-facing, and it lives in
`src/app/golf/actions/recruiting.ts` over `golf_recruits`. Two different
products. One feature doc must never answer for both.

Architecturally it is a **single-page shell**: one route renders everything, and
the "tabs" are client state mirrored to the address (`?tab=`, `?outreach=`,
`?view=`, `?inbox=`, `?coach=`, `?competitors=`, `?product=`, `?uses=`), not distinct Next.js routes.
`components/shell/address.ts` is the only writer: a new tab or an open item gets
a history entry, so Back closes what is open and then returns to the tab before.
A coach is a panel over the list; `/golf/admin/crm/coach/<id>` redirects to
`?tab=list&coach=<id>`.

**Nine places:** Today, Inbox, Coaches, Competitors, Calendar, Templates, Sequences, Results
and Settings. Results has one toggle (Pipeline, Email, Delivery) where four
screens used to show the same numbers. Older `?tab=` values open the place that
took over; the map is in `page-contracts.ts` and `page.test.ts` holds it.

**Today is a plan, not a set of lists.** `today/today-plan.ts` puts each coach
in one place: waiting for an answer, a task or follow-up due today, or in play
with no next step. The longest-waiting person is the one green card at the top.

**It looks like Clubhouse without importing it.** Code outside `src/clubhouse`
may not import from it, so `crm-clubhouse.css` gives Fairway's tokens
Clubhouse's values under `html:has([data-crm])` (dialogs render on `<body>`, so
the scope has to be the page). `__tests__/crm-clubhouse-css.test.ts` fails when
Clubhouse changes a colour the CRM copied. Parts shared by the screens are in
`components/shell/`: `CrmDialog`, `CrmConfirm`, `CrmNotice`, `CrmSegmented`,
`Facts`.

**Inbox is the one place for who got in touch and what was sent.** Needs you lists
demo requests, replies and demo visits with no personal email, call or meeting
since; All activity lists everything sent, received and toured; Other mail is mail
from addresses that match no coach. The rules are pure and live in
`src/lib/crm/activity-model.ts`: "waiting" comes from what was sent, never from a
read flag or a request's status, and a mass email does not count as an answer. A
mass email is one whose note says so, or one subject that went to five or more
coaches on one day (Gmail and the template sender log those like personal mail).
A won, lost or archived coach comes back only by writing or asking after that date.
The morning email (`admin-digest`) counts with the same loader, `load-activity.ts`.

**Competitors is what schools use now, and the proof.** Three panes: Products,
Schools, and To check. Four words say how sure we are (Confirmed, Likely, Unsure,
Past), and one place decides them: the view `v_crm_school_uses`. The app never
works a word out again. Three rules hold it together:

- *A person's answer beats research.* What a coach said is in `crm_school_answers`,
  apart from the proof in `crm_school_evidence`. An import never writes there. When
  newer research points the other way, To check asks, and nothing changes by itself.
- *A school's name is the join.* Proof and coaches meet on `schoolKey`
  (`src/lib/crm/school-key.ts`), which must equal `crm_school_key` in SQL. A spelling
  that matches nobody waits in To check; the choice goes in `crm_school_names`, and
  no coach row is ever renamed.
- *Nothing found is not nothing used*, and a failed read is neither. While it isn't
  loaded, a list filtered by Uses holds nobody, can't be exported or joined to a
  sequence, and says why.

`{competitor}` in an email is filled in on the server (`competitor-tag.ts`) with the
one golf app confirmed for that coach's own team. With none, or two confirmed for them,
it uses the fallback words; with no fallback words, that coach is skipped, and a sequence
stops for them. If it can't be read, the email isn't sent. Marking a coach Lost to a
competitor, or Won from one, saves the same kind of answer.

**The coach panel and the school panel show all contact on record**, read by
`getCoachHistory` (`crm-timeline.ts`) and folded by
`components/timeline/build-history.ts`. A school is every coach whose school name
matches after trimming and ignoring case (`sameGroupKey`). Each thing we sent says
what they did next, by the rule of `get_crm_email_results`: the last contact before
it, within three weeks (`whatItLedTo`). The lines over it are facts with their dates
(`coach-insights.ts`), never a score, and "no answer" is said only when every source
was read. What the product emailed a customer (`emails.source = 'transactional'`) is
behind its own filter, because it arrives daily.

**The words of a sent email are read when somebody asks** (`crm-sent-email.ts`):
from Resend or Gmail by id, for a BCC send by its subject and day, and last from its
template, which the screen then says. Nothing is copied into the database.

**A person or a machine.** A school's mail filter opens an email and presses its
links within two minutes of delivery, so an open or click that early never counts,
and one with no delivery time doesn't either. The rule is
`src/lib/crm/people-events.ts` in the app and `v_crm_people_events` in the
database; the history, the lists, Today and Results all read through it.

**Signs of interest** are what a coach did, not a score: asked for a demo, wrote
back, toured (interested); opened or clicked an email (only a sign). They come from
`get_crm_coach_signs` and are ordered by `src/lib/crm/coach-signs.ts`. The
ready-made lists in the side menu are `components/segments/ready-lists.ts`.

**One place writes an email.** `src/lib/crm/compose-email.ts` fills in the
details (`merge-tags.ts`) and lays it out for every sender and preview, the
batch script included. Three formats: plain text, a Helm letter (Helm adds the
greeting, signature and footer) and your own HTML. A coach saved under a piece
of their address ("new.person") is greeted "Hi Coach,". The checks before
sending and their one-press fixes are `spam-compliance.ts`; the ready-written
emails are `starter-templates.ts`. An HTML template is changed by its words
(`email-words.ts`, `WordsEditor`), which leaves every other byte alone, and a
new one can start from a design (`email-designs.ts`). Each design is built round
something a golf coach handles (a scorecard, a guest pass, a tee sheet), carries
Clubhouse's brass wheel, and has its pictures drawn by
`scripts/crm/email-art.mjs` into `public/email/`. The sign-off, booking link and
postal address are written once, in Settings (`crm_settings`), and never in
code.

**Templates is one shelf by moment**: own ones, then the ready-written ones,
then the designs. "Write to many" on any of them asks who gets it. One nobody
uses is put away (`archived_at`), not deleted: its results stay, it can be
brought back, and one that a sequence sends can't be put away.

**A mass email is one email each, never a shared one.** "Who gets it?"
(`email/PickGroupDialog.tsx`, rules in `pick-group.ts`) takes a list, a division
and how long to leave people alone, and puts whoever has waited longest first.
What we know about an address or a school holds for every record of it, so a
customer's assistant, or a second record of someone who unsubscribed, is left
out. The email window then shows how each coach's email starts
(`email/greeting.ts`). Helm sends up to 500 a day through Resend; Gmail sends
one every few seconds (`sendOneByOne` in `send-mail.ts`), only as many as the
day still allows, and stops at the first failure or when you leave the page. It
is always a cold send, whatever it starts from, so the server's own refusals
apply. Both need `CRM_UNSUB_SECRET`: without it the window says so and Send is
off. One Gmail draft with everyone in BCC remains only while the CRM can't send
from Gmail itself.

**The demo link is written once** (`src/lib/crm/demo-link.ts`), and Settings
shows it with the booking link, to copy or open. Pasted in as the booking page
it is refused with the reason. Every email turns it into that coach's own link
(`/demo?c=<coach id>`), older templates with `?ref={email}` included; in an
email to several people it names nobody. The page greets the coach by name and
lets them in with one press, with no form. The page behind it is in
[golf-demo-team.md](golf-demo-team.md).

**A follow-up is a rule, not a template.** `sendCoachViaGmail({ followUp: true })`
refuses someone who wrote back, asked for or toured the demo, never had an email,
is in a sequence, was contacted in the last four days or had two already, and puts
the email in the same Gmail conversation when the last one went from Gmail within
60 days. The rule is `src/lib/crm/follow-ups.ts`. Today asks it (`whoToFollowUp`)
before it offers a batch of ten, so nobody it refuses holds up the ones behind them. The pace line counts coaches
contacted since midnight against `crm_settings.daily_goal`.

**"Talking" counts only for someone who did something** (`what-to-write.ts`), since a
stage can be set on a whole list.

**"Reply STOP" is honoured, once we know who sent it.** `opt-out.ts` recognises
it, and the Gmail job puts the address on the do-not-email list
(`do-not-email.ts`) only when Gmail confirmed the sender (`isSenderVerified` in
`gmail-read.ts`). Anyone can type a coach's address into a From line, so an
unconfirmed one waits in the Inbox with "Stop emailing them". For the same reason
a bounce report counts only for a coach emailed in the last 14 days.

**The server refuses a first or sequence email without a postal address**, and
the windows say so before: while a check says "Fix this", the batch window offers
the fix instead of Send. When a sequence email fails before it leaves, its coach
is given back (`releaseEnrollment`), so sending again finds them.

**Email rates are a share of what was delivered**, in `outreach-math.ts` and
`get_crm_email_results` alike. An email that came back counts as nothing else. One
marked as spam did arrive, so it is counted as delivered and shown on its own.

Sending is **human-triggered by design.** The sequence-processing route is fully
wired but deliberately absent from `vercel.json`, so nothing sends on a
schedule. An operator presses Send the next 10 on Sequences
(`sendSequenceEmail`, one coach at a time through Gmail), or runs
`scripts/crm/process-sequence-batch.mjs [N] --apply` (without `--apply` it is a dry
run that lists who would be emailed and writes nothing). None of them emails a
coach someone contacted personally since enrolling. What a step says and when the
next is due is `src/lib/crm/sequence-step.ts`, shared by the button and the route.
Enabling automation is a one-line `vercel.json` addition — treat that as
a product decision, not a config tidy-up.

## Primary Entry Points

### Routes

- `src/app/golf/admin/crm/page.tsx` — the SPA shell (`/golf/admin/crm`)
- `src/app/golf/admin/crm/coach/[id]/page.tsx` — coach detail, `force-dynamic`
- `src/app/golf/admin/crm/layout.tsx` — pass-through; the gate is one level up

Access is gated by `src/app/golf/admin/layout.tsx`: session check, then
`users.role === 'admin'`. The whole `/golf/admin/*` subtree is also hidden from
the native iOS app (`AdminNativeGuard`) for App Store review reasons — not
CRM-specific.

### Components

Colocated at `src/app/golf/admin/crm/components/**`, one folder per place, and
deliberately NOT under `src/components/**`. From the shared design system it
consumes only Fairway primitives and `src/components/ui/*`.

### Actions

Twenty-one `'use server'` files under `src/app/golf/actions/crm-*.ts`, plus two
that break the naming convention and are easy to miss:

- `src/app/golf/actions/resend-activity.ts` — the Resend activity dashboard;
  no `crm-` prefix
- `src/app/golf/admin/crm/components/resend/actions.ts` — colocated with its
  component rather than in `actions/`

### API routes

- `src/app/api/admin/crm/send-email/route.ts` — bulk send, ≤100 recipients per
  call via the Resend Batch API, super-admin gated, daily cap, suppression and
  `email_status` gating
- `src/app/api/crm/book-call/route.ts` — tracked redirect with a fixed,
  non-parameterised destination (deliberate open-redirect hardening)
- `src/app/api/crm/google-calendar/{auth,callback,sync}/route.ts`
- `src/app/api/crm/unsubscribe/route.ts` — RFC 8058 one-click unsubscribe
- `src/app/api/webhooks/resend/route.ts` — outbound events, svix-verified
- `src/app/api/webhooks/resend-inbound/route.ts` — inbound replies, svix-verified
  (both: bad/stale signature → 401; signed body that is not a JSON object →
  400. svix 2 `verify()` returns nothing, so the routes parse the verified raw
  body; contract test `resend/__tests__/signature-verification.test.ts`)
- `src/app/api/cron/{process-sequences,ingest-gmail-replies,refresh-engagement,refresh-coach-pages}/route.ts`
  — all `Bearer ${CRON_SECRET}` via `requireCronAuth`

## Core Data

Owned tables, all `crm_`-prefixed except the email ledger:

`crm_coaches`, `crm_contact_log`, `crm_email_suppressions`,
`crm_email_templates`, `crm_events`, `crm_google_calendar_tokens`, `crm_notes`,
`crm_replies`, `crm_segments`, `crm_sequences`, `crm_sequence_steps`,
`crm_sequence_enrollments`, `crm_tasks`, `crm_automations`,
`crm_stage_transitions`, `crm_unmatched_inbound`, `crm_settings` (one row),
`crm_school_pages`, `crm_coach_page_checks`, `crm_coach_proposals`, `crm_competitors`, `crm_school_evidence`,
`crm_school_answers`, `crm_school_names`, plus `emails`,
`email_events`, `email_clicks` and `golf_demo_sessions`.

Derived: `v_crm_people_events`, `v_crm_answers` and `v_crm_school_uses`. No screen reads
`crm_coach_engagement` (materialized view, still refreshed by cron) or
`v_crm_coach_signal_summary` any more; dropping them is a follow-up.

Reached only through `SECURITY DEFINER` RPCs, never a direct `.from()`:
`get_crm_email_stats`, `get_crm_stage_ages`, `get_crm_weekly_kpis`,
`get_crm_coach_stage_history`, `get_crm_email_results`, `get_crm_coach_signs`.

`crm_save_school_read` (service role only) and `crm_decide_coach_proposals` run as
the caller, so row security still decides.

Touched but **not owned**: `users` (role check), `admin_events`,
`demo_requests` (written upstream by `src/app/actions/demo-request.ts`; CRM only
reads it), `background_job_logs`.

## How data gets in

| Data | Path |
| --- | --- |
| Coaches | CSV import (`ImportModal`, `scripts/crm/*`), Add Coach, website demo requests (`src/app/actions/demo-request.ts`), and approved finds from school pages |
| Replies | Gmail → `ingest-gmail-replies` → `crm_replies` when the sender is a known coach |
| An answer from another address | same job: filed under the coach whose email it answers (by `In-Reply-To`), one message at a time, when it is exactly one coach and Gmail confirmed the sender |
| Mail from anyone else | same job → `crm_unmatched_inbound`, worked in Inbox → Other mail (`crm-unmatched.ts`): file under a coach, which inserts the `crm_replies` row, or clear |
| Mail sent by hand | Gmail Sent folder → same job → `crm_contact_log` (`metadata.source = 'gmail_sent_sync'`) |
| Mail sent by the app | `crm-gmail-send.ts`, `send-email` route, `process-sequences` → `crm_contact_log` |
| Deliveries, opens, clicks, bounces | Resend webhook → `email_events`. This includes product mail: outreach figures must filter on `contact_log_id` |
| Demo requests | website form → `demo_requests` (`status`, `crm_coach_id`), worked in Inbox → Needs you |
| Who opened the demo link | the demo's page → `openDemoDoor` → `crm_demo_opens` (`link-opens.ts`, shared with the booking page: a mail filter is marked, at most six an hour per coach). In the coach's history, in the signs of interest and as a step in Results → The way to a meeting. Opening it is not an answer: follow-ups go on until they go in. A link we sent before a merge counts for the record that stayed (`merged-into.ts`), and one of us trying a link, signed in as an admin, leaves no trace on the coach |
| Demo visits | demo gate → `golf_demo_sessions`; `traffic_quality = 'automated'` is a mail filter opening the link, and is left out everywhere. Any other visit emails the team at once, once a day per person and at most ten an hour, from production only. A new lead takes its division from a coach already at that school (`school-place.ts`). A visit within two minutes of our email is kept: a filter opens links, it doesn't press the button |
| Mail older than a week | Settings → Sync → Import older mail (`/api/crm/import-mail`): the same Gmail job, a week at a time from 1 March 2026. It skips old bounces, and a coach who wrote back leaves their sequence, as with new mail. The hourly run looks back seven days, then reads one older week by itself until it meets them (`crm_settings.older_mail_read_to`) |
| What schools use | A research file, in Competitors → Update research (`importResearch` → `import_crm_competitor_research`). It counts first and saves all of it or none. Answers are written only by a person (`saveSchoolAnswer`, `saveSchoolNames`), and an import never touches them |
| What a school's own page says about its coaches | `refresh-coach-pages`, every 15 minutes → `crm_school_pages`, `crm_coach_page_checks` and `crm_coach_proposals`, never `crm_coaches`. Coaches → Updates approves or skips |
| Scores | `refresh-engagement` every four hours → `crm_coach_engagement` |

**The contact log owns "contacted".** Inserting any `crm_contact_log` row that is
not a note and not in the future moves `crm_coaches.last_contacted_at` forward and
takes an unarchived `new_lead` to `contacted`, with a follow-up three days later
(`trg_crm_contact_log_touch_coach`). A new sender only has to write the log.

**A school's page suggests, an admin decides** (`src/lib/crm/coach-pages/`). The
job runs every 15 minutes and reads the staff directory, each golf team's coaches
page and up to four coaches' own pages. It takes 32 schools a run, a site somebody
pasted in first, and comes back to each about once a month. What differs waits in
Coaches → Updates, with the page and the day it was read. The rules worth knowing:

- *Not listed* is only that. It is said when the coach's own team page or a
  directory with golf coaches on it was read to its end, every page answered, and
  at least one of the school's coaches was found. *On the page as* is a coach the
  page has under another job. Nobody is archived without a yes, and the job's key
  can't give one: `crm_decide_coach_proposals` is for a signed-in admin.
- *Cell* is a number the page calls cell or mobile, and nothing else is. A number
  the page doesn't name is offered as a phone, says so, and takes its own yes. The
  call list rings a cell before an office line.
- Two addresses are two people, whatever their names. Chris and Christina of one
  last name are joined only by the same address or number. The same full name with
  another address is asked about as a new address, and nothing else of that row is
  used until it is settled.
- An address another coach in the CRM has, archived or at another school, can be
  opened or skipped, not approved. Nobody is moved between schools by the job.
- A page is somebody else's text. Only https on a public host is read, checked
  again at every redirect. A coach's own page is read on the same host only. What
  a page can cost is capped: its length, people, depth and lines.
- A coach made by a public form (source `website` or `demo_gate`) decides nothing
  about where the job reads: not its email domain, link or school name. A school
  with only such coaches isn't read until somebody adds one by hand.
- Before a school is read it is saved as tried and due tomorrow, so a page that
  breaks the reader costs that school a day and the run nothing.
- *Team* comes from the team's own page or a title that names it. A coach of both
  loses one only when the other team's page was read without them.
- An answer is remembered: what was skipped is not suggested again.
- `athletics-sites.json` is every NCAA member with its site, from ncaa.com
  (`scripts/crm/list-athletics-sites.mjs`, about once a year). A member the CRM has
  nobody at is read too, and its golf coaches are offered as new. NAIA, NJCAA and
  CCCAA publish no list a program may read, so schools of theirs that the CRM
  doesn't have are not found.
- The reader says nothing about Helm, follows robots.txt, asks one page at a time
  per site and leaves a site that refuses alone for 90 days. Try it without a
  database with `scripts/crm/read-coach-pages.ts`; keep its files out of the repo.

Settings → Sync (`crm-sync-health.ts`) shows when each feed last reported, and
lists coaches who have a Helm account but are not marked Won.

**An `active` enrollment is not proof that anything is sending.** Sequences run by
hand, so one whose `next_send_at` passed more than 14 days ago is *stalled*
(`components/enrollment-state.ts`): it no longer hides the school from Today.

**An archived coach is in no list, but still opens.** Their address
(`?coach=<id>`), an Inbox row or their school's panel shows their history, read
only, with one button: Bring back. A school's history includes theirs.

**A coach on the do-not-email list reads as `blocked`.** An address added by hand
leaves no mark on `crm_coaches`, so the page lays the list over the coaches it
loads. `blocked` is never written to the database, and it turns off every email
button the way a bounce does.

**The do-not-email list decides, and it is asked first.** Bulk email, Gmail
included, waits for `getSuppressions` and sends to nobody when that read fails.
Taking an address off the list also clears the coach's `email_status`, which
blocks on its own.

**Merging duplicates moves everything that points at the coach**, demo requests,
demo visits, calendar events and email events included (`COACH_LINKS` in
`crm-dedup.ts` goes through the service role, after the admin check, because row
security lets nobody else change those tables). The duplicate is archived last,
and only when all of it moved.

## Integrations

- **Resend** — bulk send, inbound receiving, and the outbound event webhook
- **Gmail API, send** — Workspace domain-wide delegation, true 1:1 text/plain
  for Primary-inbox placement (`src/lib/crm/gmail-send.ts`)
- **Gmail API, read** — polls the admin mailbox hourly (`20 * * * *`) and
  mirrors replies, bounces and mail sent by hand, deliberately not through
  Resend so Reply-To stays the real mailbox
- **Gmail compose** — a pure URL builder for "Open in Gmail"; no API call
- **Google Calendar** — OAuth2 with an HMAC-signed `state` parameter
  (`src/lib/crm/oauth-state.ts`), added after a CSRF/account-linking fix. Each
  admin connects their own calendar from Calendar or Settings → Sync. Events
  then go CRM → Google on create, edit, cancel and delete
  (`src/lib/crm/google-calendar-client.ts`); nothing is read back from Google
- **`deep-email-validator`** — pre-send deliverability checks; SMTP probing is
  deliberately disabled
- **DNS TXT** — SPF/DKIM/DMARC self-check (`src/lib/crm/domain-auth-check.ts`)

Background work is **Vercel Cron** only.

## Known Risk Areas

- **Two files break the `crm-` naming convention** (`resend-activity.ts` and the
  colocated `components/resend/actions.ts`). A sweep keyed on the prefix misses
  both.
- **`scripts/crm/process-sequence-batch.mjs` duplicates** the unsubscribe-link and
  header logic in `unsubscribe-token.ts` / `outreach-headers.ts` rather than
  importing it, and the two are kept in step by comment convention alone.
- **A stale schedule comment.** `refresh-engagement/route.ts` says
  "every 5 minutes"; `vercel.json` schedules
  `10 */4 * * *`. `vercel.json` is what runs. Recorded rather than silently
  corrected, because which one is intended is a product question.
- **Sending needs `CRM_UNSUB_SECRET`.** Without it no unsubscribe link can be
  signed, so every send is refused, and Settings → Sending says so. On 2026-12-21 it was not among production's settings.
- **A dated cleanup**: `src/lib/crm/unsubscribe-token.ts` carries
  `TODO(2026-11-01)` to delete the `CRM_UNSUB_LEGACY_SECRET` fallback, tied to a
  hardcoded `LEGACY_VERIFY_UNTIL` cutoff.
- **Automated sending is off by omission**, not by a flag. Someone adding the
  `process-sequences` cron to `vercel.json` to "fix a missing schedule" would
  start sending cold email automatically.
- **Coach inbound reply mail does not arrive in a personal inbox — it is
  meant to land in `crm_replies` via the Gmail-poll ingestion cron, and a
  `crm_coaches` status of `'engaged'` means the email was delivered (or
  opened/clicked), never that the coach replied.** There is no
  `last_email_event_type` value for "replied", so any dashboard or digest
  phrasing that reads "engaged" as "replied" is overstating the signal — call
  it "delivered"/"opened"/"clicked" instead. The ingestion cron runs:
  on 2026-12-21 production had 2,172 completed runs and 2 failures since
  22 September, and 6 rows in `crm_replies`. (STU, source:
  `coach-reply-digest-routine.md` dated 2026-07-24, sanitized of the
  specific coach identities and Notion page ids in the original note; verified
  2026-09-05 that `crm_coaches` and `demo_requests` exist in
  `src/lib/types/database.ts`.)
- **A large majority of recorded outreach-email clicks and demo-gate
  sessions are corporate email-security scanners prefetching links, not
  buying intent** — a full forensic sweep found roughly 93% of clicks and
  most demo-gate sessions fired within two minutes of send. User-agent is
  useless as a filter (scanners spoof real browser strings, and the same UA
  family appears on both sides of any latency boundary); the strongest
  discriminators are an IP `/16` fanning out across many distinct recipients
  in one short window (Microsoft Safe Links' signature), a different
  user-agent across two hits from the same recipient (a conclusive human
  negative — people do not switch browsers 60 seconds apart), and cloud/
  hosting egress ranges. `countsAsHumanEngagement()` in
  `src/app/api/webhooks/resend/route.ts` already treats an `'unknown'`
  classification as non-engagement at write time — this is the write-time
  half of that same defense; a delayed second scanner pass firing hours
  later is a known false-positive shape ("evening returners") that is not
  new human activity. (STU, source:
  `scanner-prefetch-poisons-crm-signals.md` dated 2026-07-24, sanitized of
  the specific coach names/emails/IPs in the original note; verified
  2026-09-05 that `countsAsHumanEngagement` exists in the cited route file.)

## Related Docs

- `docs/superpowers/specs/helm-bridge/FEATURE_COVERAGE.md` — the exclusion
  contract and the file-by-file list it covers
- `src/lib/admin/feature-registry.ts` — the runtime row and the owner directive

## UI Contract

- A route's `loading.tsx` reserves the page's paint at t=0 — for a
  `'use client'` page holding its own `loading` state that is that
  component's loading branch, not its settled layout. A route whose
  `page.tsx` is a pure `permanentRedirect` shim renders `bg-canvas` only:
  no geometry, and no real `<h1>` for a screen that never mounts.
  Reference implementation: `dashboard/alerts/loading.tsx`.
