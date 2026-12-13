/**
 * Team Hub "Next up": every line the redesign shows, with its CH- code. Proposal: not compiled. Lines marked `isNew`
 * are not in today's catalog (OPEN-DECISIONS #6). Spec: docs/clubhouse/team-hub/SPEC.md.
 */
export interface HubLine {
  text: string;
  code?: string;
  isNew?: boolean;
}

type ByRole = { coach: HubLine; player: HubLine };

export const HUB_COPY = {
  pageEmpty: {
    coach: { text: 'Nothing posted yet', code: 'CH-10305' },
    player: { text: 'No team updates yet', code: 'CH-10306' },
  } satisfies ByRole,
  quiet: {
    waitingOn: { text: 'Everyone is square. No replies, posts or tasks are waiting.', isNew: true },
    everyoneElse: { text: 'Everyone else is square', isNew: true },
    yourQueue: { text: 'Nothing is asked of you', isNew: true },
    week: { text: 'Nothing on the calendar in the next 7 days.', isNew: true },
  },
  ann: {
    compose: { text: 'Post to the team…', isNew: true },
    emptyTitle: { text: 'No announcements yet', code: 'CH-10307' },
    empty: {
      coach: { text: 'Post one and see who has read it.', code: 'CH-10307' },
      player: { text: 'Posts from your coaches show here.', code: 'CH-10307' },
    } satisfies ByRole,
    acknowledged: { text: 'Acknowledged' },
    read: { text: 'Read' },
    everyoneHas: { text: 'Everyone has.' },
    remind: { text: 'Remind them', isNew: true },
    deleteConfirm: { text: "Players can no longer see it. This can't be undone." },
  },
  travel: {
    emptyTitle: { text: 'No trips planned', code: 'CH-10308' },
    empty: {
      coach: { text: 'Plan a trip and players see the itinerary here.', code: 'CH-10308' },
      player: { text: 'Trips your coaches plan show here with the bus time and hotel.', code: 'CH-10308' },
    } satisfies ByRole,
    noHotel: {
      coach: { text: 'Add the hotel and bus time and players see them here.', isNew: true },
      player: { text: "Your coaches haven't added the hotel and bus time yet.", isNew: true },
    } satisfies ByRole,
    missing: { text: "That trip isn't here", code: 'CH-10391' },
    notTraveling: { text: 'Not traveling:' },
  },
  docs: {
    drop: { text: 'Drop files to share with the team', isNew: true },
    dropPhone: { text: 'Tap to add files', isNew: true },
    hint: { text: 'PDF, Office files, images, video or zip, up to 25 MB', isNew: true },
    uploading: { text: 'Uploading…' },
    draft: { text: 'Draft · Only coaches' },
    emptyTitle: { text: 'No documents yet', code: 'CH-10304' },
    empty: {
      coach: { text: 'Files you share show here in folders.', code: 'CH-10304' },
      player: { text: 'Files your coaches share show here.', code: 'CH-10304' },
    } satisfies ByRole,
    deleteConfirm: { text: "Players can no longer open it. This can't be undone." },
    openFailed: { text: "Couldn't open {file}", code: 'CH-10004' },
    uploadFailed: { text: "Couldn't upload {name}", code: 'CH-10008' },
    uploadHint: { text: 'Check the file is under 25 MB and try again.', code: 'CH-10008' },
    deleteFailed: { text: "Couldn't delete {name}", code: 'CH-10009' },
  },
  tasks: {
    empty: {
      coach: { text: 'No tasks assigned', code: 'CH-10303' },
      player: { text: 'No tasks right now', code: 'CH-10303' },
    } satisfies ByRole,
    emptyBody: {
      coach: { text: 'Assign a task and see who has done it.', code: 'CH-10303' },
      player: { text: 'Tasks your coaches assign show here with their due date.', code: 'CH-10303' },
    } satisfies ByRole,
    allDone: { text: 'All done', isNew: true },
    allDoneBody: { text: "You've finished every task your coaches assigned.", isNew: true },
    notDone: { text: 'Not done yet' },
    remind: { text: 'Remind', isNew: true },
    deleteConfirm: { text: "It comes off every player's list. This can't be undone." },
    done: { text: 'Task done' },
    removed: { text: 'That task was removed', code: 'CH-10390' },
  },
  states: {
    loading: { text: 'Loading Team Hub' },
    cardFailed: { text: "Couldn't load {what}." },
    restFine: { text: 'Everything else on this page is up to date.' },
    bannerFailed: { text: "Couldn't load {list}. The rest is up to date.", code: 'CH-1209' },
    retry: { text: 'Try again' },
  },
} as const;

export function fill(line: HubLine, values: Record<string, string>): string {
  return line.text.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? `{${k}}`);
}
