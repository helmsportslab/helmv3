# P010 — Changelog

## 2026-12-23 — Home, Announcements, Tasks and Documents say what is true and open what they show

```text
Design package: none (root causes HUB-C04, C08, C13, C19, C20, C21, C22, C24, C28, C29, C26, C27, EAR-C6, EAR-C72, C10, C14, C15, C30)
PR/commit:      agent/people-majors
Contract IDs:   100511, 100512, 100626 (new)
Actions:        replaceGolfDocumentFile (new); updateDocument refuses a blank name
Data impact:    none (the week read also asks for end_time)
Held items:     none
```

### Changed

- "Up next" moves on when an event ends, and says "Now" while one is on.
- A post still waiting for a player leads their Home and counts in "to do", so
  Home no longer says nothing is asked under it.
- A queue row names the reply's day, and a task's own words; the task opens.
- A post that asks for no sign off says how many players it went to. It no
  longer
  says who read it: nothing records that.
- A post is signed with the name of the coach who wrote it. It said "Coach".
- An earlier post opens in place to all of it; Home's latest post opens it.
- A task shows its category and all the coach wrote.
- A coach-only file says "Only coaches"; the rest show type and date.
- A player who can't go is named apart from the travelers and left out of the
  trip's "travelers" audience.
- Trip countdowns count days on the calendar. Due days carry their date.
- A player whose posts, replies or tasks didn't load reads as unknown.
- Late tasks are one number on Team Hub, Home and the menu: today's roster, due
  since August 1. Older ones are listed under "From last season".
- A task whose players have all left says "No one left to do this", offers
  Delete
  and no longer hides the summary.
- Travelers hear about a trip. Planning one, changing a day, time, place, ride
  or
  the hotel, and removing one each send them one notice in the app and on their
  phone, naming what changed ("Leaves at 6:15 AM, was 7:00 AM."). No email. The
  coach can switch it off on the form. Edits to anything else, and trips already
  over, send nothing.
- A trip says where it stands: "Next trip", "On the road · Day 2 of 3" or "Past
  trip", with Left, Stayed and Back once those have happened. Its plan is read
  by
  the trip's own dates, so the days already played stay on it, for the coach and
  for every player on the trip. A plan that didn't load says so.
- Both trip forms take the hotel's address and phone, rooms, uniform, gear and
  flight details, and Travel shows them. The address opens a map and the phone
  number calls. The icon and the words follow the ride: "Van leaves 11:00 AM".
- After picking files a coach names each one, picks its folder and says who can
  open it: everyone on the team or only coaches. Then it uploads.
- A file's menu has Rename, Replace file, Move, Only coaches or Share with
  players, and Delete. Replacing keeps the name, folder and who can open it.
- Replacing keeps the old file as an earlier version. The menu says so and
  points
  to Delete, which removes both. GolfHelm now gives a player the current file
  only; the database still lets them reach an older one, which takes a migration
  to close.

### Verification

- `data/__tests__/hub-majors.test.ts`, `hub-late-tasks.test.ts`,
  `hub-trip-days.test.ts`, `screens/hub/__tests__/hub-next.test.tsx`,
  `hub-summary.test.ts`, `hub-due-label.test.ts`, `hub-trip-to-go.test.ts`,
  `__tests__/hub-trip-manage.test.tsx`, `__tests__/hub-documents.test.tsx`,
  `src/app/golf/actions/__tests__/documents-coach-only.test.ts`,
  `src/lib/golf/__tests__/trip-notice.test.ts`,
  `src/app/golf/actions/__tests__/travel.test.ts`.
