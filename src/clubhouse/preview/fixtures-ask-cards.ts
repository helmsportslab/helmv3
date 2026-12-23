import type { UIMessage } from 'ai';
import { capTask } from './fixtures-chat-capabilities';

/**
 * The real thread with the server-built cards in it (preview only): `/clubhouse-preview/coachhelm-ask?state=several` and
 * `?state=outofdate`. The proposals are the capability gallery's own (fixtures-chat-capabilities), so the thread shows what
 * the gallery shows: a card that declares what may be edited, several cards in one turn, a card that went out of date.
 */
const user = (id: string, text: string): UIMessage => ({ id, role: 'user', parts: [{ type: 'text', text }] }) as unknown as UIMessage;
const assistant = (id: string, parts: unknown[]): UIMessage => ({ id, role: 'assistant', parts }) as unknown as UIMessage;
const text = (t: string) => ({ type: 'text', text: t });
const step = (n: number, label: string, tool: string) => ({ type: 'data-progress', id: `progress-${n}`, data: { label, tool } });

/** One waiting card as the stream writes it: the tool part that carries the approval, then the plan. The approval id is the card's key. */
function waiting(tool: string): unknown[] {
  const cap = capTask(tool)!;
  const key = cap.proposal.idempotency_key;
  return [
    { type: `tool-${tool}`, toolCallId: `call-${tool}`, state: 'approval-requested', input: {}, approval: { id: key } },
    { type: 'data-action-proposal', id: `proposal-${key}`, data: { ...cap.proposal, tool } },
  ];
}

/** Three cards in one turn: two that can be approved together and a lock, which is always confirmed on its own. */
const SEVERAL: UIMessage[] = [
  user('u1', 'Set up Thursday: add the short-game practice, give the travel squad the Ridgeline task, and lock the lineup'),
  assistant('a1', [step(1, 'Drafting the practice', 'create_event'), text('Here are the three. Nothing is saved until you confirm.'), ...waiting('create_event'), ...waiting('create_task'), ...waiting('lock_lineup')]),
];

/** The design's "Asks to add an event": one card, the facts the coach checks, before anything is saved. */
const MEETING_KEY = 'event:team-meeting:2026-12-17:07:00:07:30';
const meetingParts = (approved: boolean | null = null, receipt?: Record<string, unknown>): unknown[] => {
  const cap = capTask('create_event')!;
  const key = 'event:team-meeting:2026-12-17:07:00:07:30';
  const proposal = {
    ...cap.proposal,
    visual: { kind: 'cal', date: '2026-12-17', start: '07:00', end: '07:30', title: 'Team meeting', where: 'Room 114, Athletics Center', who: 'Everyone · 12 players', rsvp: false },
    summary: 'Team meeting',
    facts: [
      { label: 'When', value: '2026-12-17, 07:00 to 07:30' },
      { label: 'Type', value: 'meeting' },
      { label: 'Where', value: 'Room 114, Athletics Center' },
      { label: 'Invited', value: 'Everyone · 12 players' },
    ],
    notifications: ['12 players get a bell, email and push once Undo closes.'],
    delivery: { channels: ['push', 'email'], title: 'Team meeting', body: 'Thu, Dec 17, 7:00 AM · Room 114, Athletics Center' },
    // What the Edit forms start from: this meeting's own values, not the gallery event's.
    editable: [
      { key: 'title', label: 'Title', type: 'text', value: 'Team meeting', required: true, max_length: 200 },
      { key: 'date', label: 'Day', type: 'date', value: '2026-12-17', required: true },
      { key: 'start', label: 'Start', type: 'time', value: '07:00', required: false },
      { key: 'end', label: 'End', type: 'time', value: '07:30', required: false },
      { key: 'location', label: 'Place', type: 'text', value: 'Room 114, Athletics Center', required: false, max_length: 500 },
    ],
    lands: { kind: 'event', home: '/golf/dashboard/calendar', day: '2026-12-17' },
    idempotency_key: key,
    tool: 'create_event',
  };
  return [
    { type: 'tool-create_event', toolCallId: 'call-create_event', state: approved === null ? 'approval-requested' : 'approval-responded', input: {}, approval: approved === null ? { id: key } : { id: key, approved } },
    { type: 'data-action-proposal', id: `proposal-${key}`, data: proposal },
    ...(receipt ? [{ type: 'data-action-receipt', id: `receipt-${key}`, data: receipt }] : []),
  ];
};
const meetingReceipt = (over: Record<string, unknown>): Record<string, unknown> => ({
  action: 'Add to calendar',
  summary: 'Team meeting',
  created: [],
  notifications: [],
  partial_failures: [],
  retryable: false,
  idempotency_key: MEETING_KEY,
  at: '2026-12-17T13:40:00.000Z',
  ...over,
});
const meetingTurn = (parts: unknown[]): UIMessage[] => [
  user('u1', 'Add a team meeting Thursday at 7 AM in Room 114'),
  assistant('a1', [step(1, 'Checking the calendar', 'get_calendar'), text('Here\u2019s the meeting, check it, then add it.'), ...parts]),
];
const MEETING: UIMessage[] = [
  user('u1', 'Add a team meeting Thursday at 7 AM in Room 114'),
  assistant('a1', [step(1, 'Checking the calendar', 'get_calendar'), text('Here\u2019s the meeting, check it, then add it.'), ...meetingParts()]),
];

/** The meeting card through its other states, for the side-by-sides with the design (Holding, Done, Undone, Failed). */
const MEETING_HELD = (): UIMessage[] => meetingTurn(meetingParts(true, meetingReceipt({ status: 'held', held_until: new Date(Date.now() + 13_000).toISOString() })));
const MEETING_DONE: UIMessage[] = meetingTurn(
  meetingParts(true, meetingReceipt({ status: 'completed', created: [{ kind: 'event', count: 1, href: '/golf/dashboard/calendar', label: 'Team meeting' }], notifications: [{ channel: 'Push and email', recipients: 12, status: 'sent' }] })),
);
const MEETING_UNDONE: UIMessage[] = meetingTurn(meetingParts(true, meetingReceipt({ status: 'cancelled' })));
const MEETING_FAILED: UIMessage[] = meetingTurn(meetingParts(true, meetingReceipt({ status: 'failed', error: 'The calendar did not answer. Nothing was saved.', summary: 'The calendar did not answer. Nothing was saved.', retryable: true })));
/** The write may have landed and nobody could look; a refusal that is final; and a card overtaken by a change. */
const MEETING_UNCLEAR: UIMessage[] = meetingTurn(meetingParts(true, meetingReceipt({ status: 'failed', error: 'The calendar did not answer.', summary: 'The calendar did not answer. I could not check whether anything was saved: look in the Calendar before trying again.', outcome_unknown: true })));
const MEETING_REFUSED: UIMessage[] = meetingTurn(meetingParts(true, meetingReceipt({ status: 'failed', error: 'Only coaches on this team can add events.', summary: 'Only coaches on this team can add events. Nothing was saved.' })));
const MEETING_STALE: UIMessage[] = meetingTurn(meetingParts(true, meetingReceipt({ status: 'failed', error: 'card_out_of_date', summary: 'It can no longer be confirmed. Nothing was saved.' })));

/** The design's "Publish a plan": the same card as the gallery's, filled with the design's team (Thursday practice, 11 of 12 going). */
const PUB_KEY = 'publish_plan:plan-thu:2:chat';
const pubParts = (approved: boolean | null = null, receipt?: Record<string, unknown>): unknown[] => {
  const cap = capTask('publish_practice_plan')!;
  const proposal = {
    ...cap.proposal,
    action: 'Publish to 11',
    summary: 'Thursday practice',
    publish: {
      ...(cap.proposal as { publish: Record<string, unknown> }).publish,
      heading: 'Publish Thursday\u2019s plan',
      coins: (cap.proposal as { publish: { coins: { name: string }[] } }).publish.coins.slice(0, 3),
      coinsMore: 8,
      tellsLine: '11 players, Coach Reyes',
      folder: 'Practice plans',
      sample: { player: 'Jonah', title: 'Thursday practice, 2:00 PM', body: 'You start on the practice green with Group B: lag ladder.' },
    },
    notifications: ['Posts in Team chat and Practice plans. Emma is out Thursday, so she won\u2019t get it.'],
    idempotency_key: PUB_KEY,
    tool: 'publish_practice_plan',
  };
  return [
    { type: 'tool-publish_practice_plan', toolCallId: 'call-publish', state: approved === null ? 'approval-requested' : 'approval-responded', input: {}, approval: approved === null ? { id: PUB_KEY } : { id: PUB_KEY, approved } },
    { type: 'data-action-proposal', id: `proposal-${PUB_KEY}`, data: proposal },
    ...(receipt ? [{ type: 'data-action-receipt', id: `receipt-${PUB_KEY}`, data: receipt }] : []),
  ];
};
const pubReceipt = (over: Record<string, unknown>): Record<string, unknown> => ({
  action: 'Publish to 11',
  summary: 'Thursday practice',
  created: [],
  notifications: [],
  partial_failures: [],
  retryable: false,
  idempotency_key: PUB_KEY,
  at: '2026-12-17T18:42:00.000Z',
  ...over,
});
const pubTurn = (parts: unknown[]): UIMessage[] => [
  user('u1', 'Publish it to the team'),
  assistant('a1', [step(1, 'Checking who\u2019s going', 'get_roster'), text('Ready to send. Emma is out Thursday, so she won\u2019t get it.'), ...parts]),
];
const PUB: UIMessage[] = pubTurn(pubParts());
const PUB_HELD = (): UIMessage[] => pubTurn(pubParts(true, pubReceipt({ status: 'held', held_until: new Date(Date.now() + 13_000).toISOString() })));
const PUB_SUGGEST = { type: 'data-suggestions', id: 'suggest-pub', data: { items: [{ label: 'Message Emma separately', prompt: 'Message Emma separately about Thursday practice' }, { label: 'Add a putting test', prompt: 'Add a putting test to Thursday practice' }] } };
const PUB_DONE: UIMessage[] = pubTurn([...pubParts(true, pubReceipt({ status: 'completed', created: [{ kind: 'practice_plan', count: 1, href: '/golf/dashboard/practice/plan/plan-thu', label: 'Thursday practice' }], notifications: [{ channel: 'Team chat', recipients: 11, status: 'sent' }] })), PUB_SUGGEST]);

/** The design's "Message the team": a draft the coach sends from Messages. */
const HANDOFF: UIMessage[] = [
  user('u1', 'Tell the team to bring their own balls'),
  assistant('a1', [
    step(1, 'Read the plan', 'get_practice_plan'),
    text('I drafted it. You send it from Messages.'),
    { type: 'data-handoff', id: 'handoff-1', data: { kind: 'message', players: Array.from({ length: 12 }, (_, i) => `p-${i + 1}`), conversationId: 'c-team', thread: 'Team chat', title: 'Message for the team', draft: 'Thursday is all putting: 2:00 on the range, then the practice green at 2:30. Bring your own balls for the lag ladder. Ava and Jade, come at 2:30 after class.' } },
  ]),
];

/** The design's desktop "Tasks": the meeting and the reminder, two cards side by side with one band to approve both. */
const PAIR: UIMessage[] = [
  user('u1', 'Set up next week: team meeting Thursday 7 AM in Room 114, and remind everyone about the qualifier'),
  assistant('a1', [step(1, 'Checking the calendar and RSVPs', 'get_calendar'), text('Two things to add. Check each, or approve both.'), ...meetingParts(), ...waiting('create_team_announcement')]),
];

/** A confirmed change the server refused because the event had moved on: the card is out of date, and asking again is the way on. */
function outOfDate(): UIMessage[] {
  const cap = capTask('update_event')!;
  const key = cap.proposal.idempotency_key;
  return [
    user('u1', 'Move Thursday’s short-game practice to Friday at 3:30'),
    assistant('a1', [
      step(1, 'Drafting the change', 'update_event'),
      text('Here is the change. Nothing is changed until you confirm.'),
      { type: 'tool-update_event', toolCallId: 'call-update_event', state: 'approval-responded', input: {}, approval: { id: key, approved: true } },
      { type: 'data-action-proposal', id: `proposal-${key}`, data: { ...cap.proposal, tool: 'update_event' } },
      { type: 'data-action-receipt', id: `receipt-${key}`, data: cap.failed },
    ]),
  ];
}

export const ASK_CARD_STATES: Record<string, { messages: UIMessage[] }> = {
  several: { messages: SEVERAL },
  meeting: { messages: MEETING },
  pair: { messages: PAIR },
  meetingheld: { messages: MEETING_HELD() },
  meetingdone: { messages: MEETING_DONE },
  meetingundone: { messages: MEETING_UNDONE },
  meetingfailed: { messages: MEETING_FAILED },
  meetingunclear: { messages: MEETING_UNCLEAR },
  meetingrefused: { messages: MEETING_REFUSED },
  meetingstale: { messages: MEETING_STALE },
  handoff: { messages: HANDOFF },
  pub: { messages: PUB },
  pubheld: { messages: PUB_HELD() },
  pubdone: { messages: PUB_DONE },
  outofdate: { messages: outOfDate() },
};
