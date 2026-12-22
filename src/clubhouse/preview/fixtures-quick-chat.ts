import type { UIMessage } from 'ai';
import type { ActionProposal, ActionReceipt } from '@/lib/coachhelm/v3/chat/action-types';
import type { QcSeamValue } from '../shell/quick-chat/qc-seam';

/** The design page's demo values (coachhelm 03 Fixture): team Varsity, Mon 3 Nov, 11 active players, Travel squad of 6. */
export interface QcFixture {
  messages: UIMessage[];
  /** A card that moves when Confirm is pressed: held for `holdMs`, then saved (or failed). No network, no model. */
  script?: { holdMs: number; fails?: boolean };
  busy?: boolean;
  closed?: boolean;
  failed?: boolean;
}

type Kind = 'cal' | 'msg' | 'qual';
const proposal = (kind: Kind): ActionProposal => {
  const base = { affects: [], missing: [], idempotency_key: `qc-${kind}` };
  if (kind === 'cal')
    return {
      ...base,
      visual: { kind: 'cal', date: '2026-11-06', start: '15:00', end: '17:00', title: 'Team practice', where: 'Lonnie Poole range', who: 'All 11 active', rsvp: false },
      action: 'Add to calendar',
      summary: 'Team practice',
      facts: [{ label: 'When', value: 'Thu, Nov 6, 3:00 to 5:00 PM' }],
      notifications: ['11 players see it on their calendar. No RSVP asked.'],
    };
  if (kind === 'msg')
    return {
      ...base,
      visual: { kind: 'msg', conversationId: '00000000-0000-4000-8000-000000000006', thread: 'Travel squad', count: 6, last: 'Do we need to bring our own lunch Friday?', draft: 'Bus leaves the field house at 6:15 Friday. Bags on by 6. Lunch is covered, so no need to bring one.' },
      action: 'Send to 6 players',
      summary: 'Travel squad',
      facts: [{ label: 'Thread', value: 'Travel squad' }],
      notifications: ['Sends as you to 6 players in Travel squad, after an 8 second Undo.'],
    };
  return {
    ...base,
    visual: { kind: 'qual', title: 'Fall qualifier', rounds: 3, start: '2026-11-10', total: 5, picks: 1, field: 11, deadline: null },
    action: 'Set qualifier',
    summary: 'Fall qualifier',
    facts: [{ label: 'Starts', value: 'Mon, Nov 10' }],
    notifications: ['11 players get a push and an email once Undo closes.'],
  };
};
const ASK: Record<Kind, string> = { cal: 'Add a team practice Thursday 3 to 5 at the range, everyone', msg: 'Tell the travel squad the bus leaves at 6:15 Friday, bags on by 6, lunch is covered', qual: 'Set up the fall qualifier: three rounds next week at Lonnie Poole, top 5 travel' };
const SAY: Record<Kind, string> = { cal: 'Thursday’s lift ends at 2:45, so 3:00 is clear. Here’s the practice.', msg: 'Here’s the draft for the Travel squad.', qual: 'Here’s the qualifier.' };
const DONE: Record<Kind, string> = { cal: 'Thu, Nov 6, 3:00 to 5:00 PM', msg: 'Delivered to 6 players', qual: 'Fall qualifier · starts Mon, Nov 10' };
const TOOL: Record<Kind, string> = { cal: 'create_event', msg: 'send_message', qual: 'create_qualifier' };

const user = (id: string, text: string) => ({ id, role: 'user', parts: [{ type: 'text', text }] }) as unknown as UIMessage;
const step = (i: number, label: string, done = true) => ({ type: 'data-progress', id: `p${i}`, data: { label, ...(done ? { state: 'done' } : {}) } });
const STEPS = [step(1, 'Checked Thursday · lift ends at 2:45'), step(2, 'Found 11 active players'), step(3, 'Drafted the practice')];
const assistant = (parts: unknown[]) => ({ id: 'a1', role: 'assistant', parts }) as unknown as UIMessage;

function task(kind: Kind, phase: 'confirm' | 'busy' | 'held' | 'done' | 'failed' | 'cancelled'): UIMessage[] {
  const p = proposal(kind);
  const approved = phase !== 'confirm' && phase !== 'cancelled';
  const tool = { type: `tool-${TOOL[kind]}`, toolCallId: 'call-1', input: {}, state: phase === 'confirm' ? 'approval-requested' : 'approval-responded', approval: { id: 'approval-1', ...(phase === 'confirm' ? {} : { approved }) } };
  const receipt = (phase === 'held' || phase === 'done' || phase === 'failed'
    ? { status: phase === 'held' ? 'held' : phase === 'done' ? 'completed' : 'failed', ...(phase === 'held' ? { held_until: new Date(Date.now() + 8000).toISOString() } : {}), action: p.action, summary: phase === 'failed' ? 'The calendar didn’t answer. Nothing was saved.' : DONE[kind], created: [{ kind: 'event', count: 1, href: '/golf/dashboard/calendar', label: p.summary }], notifications: phase === 'done' ? [{ channel: 'bell', recipients: kind === 'msg' ? 6 : 11, status: 'sent' as const }] : [], partial_failures: [], retryable: phase === 'failed' }
    : null) as ActionReceipt | null;
  return [
    user('u1', ASK[kind]),
    assistant([...STEPS, { type: 'text', text: SAY[kind], state: 'done' }, tool, { type: 'data-action-proposal', id: `proposal-${p.idempotency_key}`, data: { ...p, tool: TOOL[kind] } }, ...(receipt ? [{ type: 'data-action-receipt', id: `receipt-${p.idempotency_key}`, data: receipt }] : [])]),
  ];
}

const PLAN_PART = {
  type: 'data-practice-plan',
  id: 'plan-1',
  data: {
    version: 1,
    eventId: '00000000-0000-4000-8000-000000000011',
    title: 'Tuesday practice',
    saveOn: true,
    draft: {
      version: 1,
      why: {},
      body: {
        v: 2, focus: 'Putting and wedges', notes: '', place: 'Lonnie Poole', arrivalBufferMin: 15, bring: [], players: [], groups: [],
        variants: {
          rain: null,
          main: {
            blocks: [
              { id: 'b1', kind: 'block', title: 'Putting', len: 20, note: '3, 6, 9, 12 ft, make 3 in a row' },
              { id: 'b2', kind: 'block', title: 'Wedges', len: 30, note: '40, 60, 80 yd, 10 balls each' },
              { id: 'b3', kind: 'block', title: '9 holes', len: 40, note: 'Front nine, pairs' },
            ],
          },
        },
      },
    },
  },
};
const planThread = (): UIMessage[] => [user('u1', 'Make a practice plan for Tuesday, 90 minutes of putting, wedges and some holes'), assistant([...STEPS, { type: 'text', text: 'Here’s the plan.', state: 'done' }, PLAN_PART])];
const brief = (title: string, why: string, questions: Array<[string, string, string[], boolean?]>) => ({
  type: 'data-brief',
  id: 'brief-1',
  data: { title, questions: questions.map(([id, label, options, multi], i) => ({ id, title: label, multi, ...(i === 0 ? { why } : {}), options: options.map((o) => ({ id: o, label: o })) })) },
});
const askPlan = brief('What should Tuesday cover?', 'Pick what fits. Anything you already said is ticked.', [
  ['len', 'How long', ['60 min', '90 min', '2 hours']],
  ['focus', 'Work on', ['Putting', 'Wedges', 'Driving', 'On course'], true],
  ['who', 'Who', ['Everyone', 'Travel squad', 'Pick players']],
]);
const askQual = brief('Two things before I set it', '“Top 5 travel” doesn’t say how many are your picks, and Lonnie Poole has three tees.', [
  ['picks', 'Your picks in the 5', ['None, all by score', '1', '2']],
  ['tees', 'Tees', ['White', 'Blue', 'Black']],
]);

/** Five lines at the phone's width: A-11 types it and watches the field grow to its limit. */
const LONG_QUESTION = 'Before the conference tournament I want to know which four players have the steadiest rounds since September, who is trending down on approach play, and whether the two freshmen are ready to travel.\nThen draft a practice plan for Thursday that works on whatever that shows.';

/** What a signed-in read would have given the panel, per `?qc=`. */
export function seamFor(state: string): QcSeamValue {
  // The greeting's name and hour are fixed, so a capture reads the same at any time of day.
  const hello = { firstName: 'Maya', hour: 18 };
  if (state === 'hello-kb') return { planOn: true, keyboard: 336, ...hello };
  // Typing with the keyboard up; offline with words in the field (they stay until the phone is back); a five-line question.
  if (state === 'typing-kb') return { planOn: true, keyboard: 336, text: 'Which of my players has improved the most since September?', ...hello };
  if (state === 'offline') return { planOn: true, offline: true, text: 'Who is slipping this month?', ...hello };
  if (state === 'long-question') return { planOn: true, text: LONG_QUESTION, ...hello };
  if (state === 'today') return { planOn: true, today: true, ...hello };
  return { planOn: true, ...hello };
}

/** A task for one player: a flow with no picture of its own, whose home is the Team Hub's tasks (QUICK-CHAT.md, Moment 8). */
const TASK_PROPOSAL = {
  affects: [{ kind: 'player', label: 'Eli Brandt' }],
  missing: [],
  idempotency_key: 'qc-task',
  action: 'Add task',
  summary: 'Putting ladder for Eli',
  facts: [
    { label: 'Task', value: 'Putting ladder: 3, 6 and 9 ft, three in a row' },
    { label: 'For', value: 'Eli Brandt' },
    { label: 'Due', value: 'Fri, Nov 14' },
  ],
  notifications: ['Eli gets a push once Undo closes.'],
} as unknown as ActionProposal;
export const taskReceipt = (status: 'held' | 'completed' | 'failed', holdMs = 8000): ActionReceipt =>
  ({
    status,
    ...(status === 'held' ? { held_until: new Date(Date.now() + holdMs).toISOString() } : {}),
    action: TASK_PROPOSAL.action,
    summary: status === 'failed' ? 'Tasks didn’t answer. Nothing was saved.' : 'Putting ladder for Eli · due Fri, Nov 14',
    created: status === 'completed' ? [{ kind: 'task', count: 1, href: '/golf/dashboard/team-hub?tab=tasks', label: TASK_PROPOSAL.summary }] : [],
    notifications: status === 'completed' ? [{ channel: 'push', recipients: 1, status: 'sent' as const }] : [],
    partial_failures: [],
    retryable: status === 'failed',
    at: new Date().toISOString(),
  }) as ActionReceipt;
/** The task thread at one step of its life. `receipt` null is the card waiting for Confirm. */
export const taskThread = (receipt: ActionReceipt | null, approved = !!receipt): UIMessage[] => [
  user('u1', 'Give Eli a putting ladder task due Friday'),
  assistant([
    step(1, 'Read Eli’s putting · 38 rounds'),
    { type: 'text', text: 'Eli is losing most inside 10 feet. Here’s the task.', state: 'done' },
    { type: 'tool-create_task', toolCallId: 'call-1', input: {}, state: approved ? 'approval-responded' : 'approval-requested', approval: { id: 'approval-1', ...(approved ? { approved: true } : {}) } },
    { type: 'data-action-proposal', id: 'proposal-qc-task', data: { ...TASK_PROPOSAL, tool: 'create_task' } },
    ...(receipt ? [{ type: 'data-action-receipt', id: 'receipt-qc-task', data: receipt }] : []),
  ]),
];
const TODAY: UIMessage[] = [
  user('t1', 'How is Eli putting?'),
  { id: 't2', role: 'assistant', parts: [step(1, 'Read Eli’s putting · 38 rounds'), { type: 'text', text: 'Eli makes 61% from 3 to 6 feet, down from 70% in September. Outside 10 feet he is level with the team.', state: 'done' }] } as unknown as UIMessage,
  user('t3', 'Give Eli a putting ladder task due Friday'),
  { id: 't4', role: 'assistant', parts: (taskThread(taskReceipt('completed'))[1] as unknown as { parts: unknown[] }).parts } as unknown as UIMessage,
];

const kinds: Kind[] = ['cal', 'msg', 'qual'];
export const QC_FIXTURES: Record<string, QcFixture> = {
  hello: { messages: [] },
  // The empty start with the phone's keyboard up (the capture browser has none: a block stands where it would be).
  'hello-kb': { messages: [] },
  'typing-kb': { messages: [] },
  offline: { messages: [] },
  'long-question': { messages: [] },
  // `ST-9.qc.today`: reopened later the same day.
  today: { messages: TODAY },
  // Moment 8: a task through Confirm, the hold and the save, with the page behind as the proof. `-fast` holds 1.6 s.
  land: { messages: taskThread(null), script: { holdMs: 8000 } },
  'land-fast': { messages: taskThread(null), script: { holdMs: 1600 } },
  'land-fail': { messages: taskThread(null), script: { holdMs: 1600, fails: true } },
  closed: { messages: [], closed: true },
  steps: { messages: [user('u1', ASK.cal), assistant([step(1, 'Checked Thursday · lift ends at 2:45'), step(2, 'Finding everyone on the active roster', false)])], busy: true },
  stopped: {
    messages: [
      user('u1', ASK.cal),
      assistant([
        step(1, 'Checked Thursday · lift ends at 2:45'),
        { type: 'data-turn-meta', id: 'turn-meta', data: { started_at: '2026-11-03T14:12:00.000Z', duration_ms: 3100, reads: 0 } },
        { type: 'data-turn-incomplete', id: 'turn-verdict', data: { note: 'Stopped before it finished.' } },
      ]),
    ],
  },
  live: { messages: [user('u1', ASK.cal), assistant([step(1, 'Checking Thursday on the team calendar', false)])], busy: true, closed: true },
  ...Object.fromEntries(kinds.flatMap((k) => [
    [`confirm-${k}`, { messages: task(k, 'confirm') }],
    [`receipt-${k}`, { messages: task(k, 'held') }],
    [`told-${k}`, { messages: task(k, 'done') }],
    [`failed-${k}`, { messages: task(k, 'failed') }],
    [`undone-${k}`, { messages: task(k, 'held') }],
  ])),
  ...Object.fromEntries(kinds.map((k) => [`busy-${k}`, { messages: task(k, 'busy') }])),
  // S-LIVE at work: the panel closed while a step runs.
  'live-work': { messages: [user('u1', ASK.cal), assistant([step(1, 'Finding everyone on the active roster', false)])], busy: true, closed: true },
  // AC-QC-CMP-06: the stream went mid-run.
  // The states the sweep asked to see (QC-23).
  error: { messages: [user('u1', ASK.cal), assistant([step(1, 'Checked Thursday · lift ends at 2:45')])], failed: true },
  'task-failed': { messages: task('cal', 'failed') },
  'task-cancelled': { messages: task('cal', 'cancelled') },
  'stream-error': { messages: [user('u1', ASK.cal), assistant([step(1, 'Checked Thursday · lift ends at 2:45')])], failed: true },
  cancelled: { messages: task('cal', 'cancelled') },
  asking: { messages: [user('u1', 'Make a practice plan for Tuesday'), assistant([step(1, 'Checked Tuesday · nothing else on the calendar'), askPlan])] },
  'asking-qual': { messages: [user('u1', ASK.qual), assistant([step(1, 'Read the course’s tees'), askQual])] },
  ...Object.fromEntries(['confirm-plan', 'folder', 'folder-menu', 'folder-new', 'receipt-plan', 'told-plan', 'undone-plan', 'failed-plan'].map((k) => [k, { messages: planThread() }])),
};
