# Change ledger — crm_outreach

## 2026-12-21 — sync gaps closed, Inbox and Today made usable

- Change: `trg_crm_contact_log_touch_coach` makes the contact log the one owner of
  "contacted", with a backfill (`20261221230000`, `20261221230100`); weekly opens
  and clicks count CRM email only; Inbox → Other mail shows
  `crm_unmatched_inbound`; Settings → Sync shows feed health; Google Calendar
  connects and mirrors events; stalled enrollments no longer hide schools from
  Today; the fit score counts customers from the coach list.
- Why: mail sent from Gmail never updated the coach, 239 inbound messages were
  stored and shown nowhere, the Connect Google button had no handler, and 1,188
  enrollments that stopped sending in June hid 893 of 936 schools from Today.
- Change: Inbox became Needs you / All activity / Other mail and replaced the
  Replies and Demo requests screens and Outreach's Contacted list; the coach panel
  shows all contact ever, not 90 days, and a school opens a panel of its own; older
  Gmail can be imported by date range; demo visits made by mail filters are marked
  (`20261221230300`) and left out of the intent ranking (`20261221230200`).
- Why: three screens disagreed about who had been in touch, 448 of 467 contacted
  coaches showed no history, and four people who asked about Helm had no personal
  answer on record.
- Verification: see the PR.

## 2026-09-07 — route `loading.tsx` fallbacks reshaped to the real first paint

- SHA: 6eccdf03d.
- Change: this feature's route Suspense fallbacks (`admin/crm`) were reshaped.
  No route, table, server action, data flow or business rule changed — the
  edits are confined to `loading.tsx` skeleton geometry and its ARIA
  wrapper.
- Why: the fallbacks were shape-matched to each page's SETTLED layout
  rather than the markup that paints at t=0. For a `'use client'` page
  holding its own `loading` state, the Suspense fallback is replaced by
  that component's loading branch, so reserving the populated geometry
  caused the layout shift the fallback exists to prevent. A route whose
  `page.tsx` is a pure `permanentRedirect` shim now renders `bg-canvas`
  only — no geometry, no `<h1>` for a screen that never mounts.
- Verification: every edited file was adversarially re-verified against
  its page's source, twice for the files that failed the first pass.
  typecheck 0, lint 0, build 0.
