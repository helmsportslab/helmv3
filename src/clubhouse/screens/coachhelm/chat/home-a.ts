import type { ChAskConversation, ChAskData, ChAskFinding, ChAskLegKey, ChAskMover, ChAskStrokes } from '../../../data/coachhelm-chat-shape';
import { plural } from '../../../lib/plural';

/**
 * CoachHelm Ask option A's home (docs/clubhouse/coachhelm-ask, BUILD step 2): what the screen draws, worked out from the loader's data
 * with no rendering, so each rule has a test of its own.
 */

export interface ChAskAStarter {
  id: string;
  text: string;
}

/** The first roster player a line names, earliest in the line. Whole names only, so "Ava" never matches "Avalon". */
function namedIn(line: string, players: ChAskData['players']): string | null {
  let first: { at: number; name: string } | null = null;
  for (const { name } of players) {
    const clean = name.trim();
    if (!clean) continue;
    const at = line.indexOf(clean);
    if (at < 0 || /[\p{L}\p{N}]/u.test(line[at + clean.length] ?? '')) continue;
    if (!first || at < first.at) first = { at, name: clean };
  }
  return first?.name ?? null;
}

/** The event a schedule line is about, in the pulse's own two sentences (program-pulse.ts): the replies one and the missing practice one. */
function eventIn(headline: string): string | null {
  return (/^No practice scheduled before (.+)$/.exec(headline) ?? /repl(?:ied|y) to (.+)$/.exec(headline))?.[1]?.trim() || null;
}

/** The questions a finding makes worth asking about one player or one event, past the question the finding asks itself. */
function fromFinding(f: ChAskFinding, players: ChAskData['players']): ChAskAStarter | null {
  const who = namedIn(f.evidence, players);
  if (f.id.startsWith('movement') && who) return { id: `who-${f.id}`, text: `What changed in ${who}’s last three rounds?` };
  if (f.id.startsWith('focus') && who) return { id: `who-${f.id}`, text: `How is ${who}’s focus area going?` };
  if (f.id.startsWith('rsvp') || f.id.startsWith('prep')) {
    const event = eventIn(f.headline);
    if (event) return { id: `event-${f.id}`, text: `What should we work on before ${event}?` };
  }
  return null;
}

/**
 * The findings "Worth a look" shows: the ones no other card on the page already answers. On the move names who moved and by how much, over
 * counted rounds only, and Next up counts the replies to its own event.
 */
export function homeFindings(data: ChAskData): ChAskFinding[] {
  const { movers, next } = data.board ?? {};
  return (data.pulse?.findings ?? []).filter((f) => !(movers && f.id.startsWith('movement')) && !(next?.replies && f.id === `rsvp-${next.id}`));
}

/** The openers a card on the page answers, so the question is not asked beside its own answer. */
function answeredOnPage({ board }: ChAskData): Set<string> {
  return new Set([...(board?.strokes ? ['strokes', 'my_shots'] : []), ...(board?.movers?.length ? ['trending'] : []), ...(board?.last ? ['my_last'] : [])]);
}

const LEG_WORK: Record<ChAskLegKey, string> = { tee: 'driving', approach: 'approach play', around: 'the short game', putting: 'putting' };

/** What to do about what the cards show: a practice for the part costing the most, and the player who has slipped the furthest. */
export function nextSteps({ board }: Pick<ChAskData, 'board'>): ChAskAStarter[] {
  const leg = board?.strokes ? biggestLoss(board.strokes) : null;
  const slipped = board?.movers?.find((m) => m.delta > 0);
  return [
    ...(leg ? [{ id: 'plan-leg', text: `Plan a practice for ${LEG_WORK[leg]}, where we lose the most strokes` }] : []),
    ...(slipped ? [{ id: 'help-mover', text: `How can I help ${slipped.name} turn the last three rounds around?` }] : []),
  ];
}

/** A question repeats another when it says the same words, whatever their capitals and marks. */
const sameWords = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * The home's questions: first up to two about this team's own players and events, worked out from what the pulse already found, then
 * what to do about the biggest loss and the player who slipped, then the general ones the data can answer. A question a finding or the digest already asks on this page is left out, and "Who is trending
 * up" gives way when the pulse already says who moved. Nothing here is a claim: each is a question the coach can send.
 */
export function homeStarters(data: ChAskData, limit = 4): ChAskAStarter[] {
  const shown = answeredOnPage(data);
  if (data.role === 'player') {
    // Only the player's own questions and the week: the shared suggestions are about the team. One a focus line above already asks is left out.
    const asked = new Set((data.focus ?? []).map((f) => sameWords(f.ask ?? '')));
    return data.suggestions.filter((s) => (s.id === 'week' || s.id.startsWith('my_')) && !shown.has(s.id) && !asked.has(sameWords(s.text))).slice(0, limit).map(({ id, text }) => ({ id, text }));
  }
  if (data.noRounds) return FIRST_TIME_STARTERS.map(({ id, text }) => ({ id, text }));
  const findings = homeFindings(data);
  const taken = new Set([...findings.map((f) => f.ask ?? ''), ...(data.digest?.lines ?? []).map((l) => l.question)].map(sameWords));
  const out: ChAskAStarter[] = [];
  const add = (s: ChAskAStarter | null) => {
    if (!s || taken.has(sameWords(s.text))) return;
    taken.add(sameWords(s.text));
    out.push(s);
  };
  for (const f of findings) if (out.length < 2) add(fromFinding(f, data.players));
  for (const s of nextSteps(data)) add(s);
  const moved = findings.some((f) => f.id.startsWith('movement'));
  for (const s of data.suggestions) if (!shown.has(s.id) && !(moved && s.id === 'trending')) add({ id: s.id, text: s.text });
  return out.slice(0, limit);
}

/** The chat to pick up again: the newest one, while it is under a week old. Older than that it is history, not unfinished business. */
export function chatToResume(list: readonly ChAskConversation[], nowIso: string): ChAskConversation | null {
  const newest = list.reduce<ChAskConversation | null>((best, c) => (!best || c.updatedAt > best.updatedAt ? c : best), null);
  if (!newest) return null;
  const age = new Date(nowIso).getTime() - new Date(newest.updatedAt).getTime();
  return age < 7 * 86_400_000 ? newest : null;
}

/** "One step and I can start.", "Two steps and I can start.": the first-time card's own count of what is left. */
export function stepsLeft(rows: readonly ChAskASetupRow[]): string {
  const left = rows.filter((r) => !r.done).length;
  const said = ['', 'One step', 'Two steps', 'Three steps'][left] ?? plural(left, 'step');
  return left === 0 ? 'You’re set up.' : `${said} and I can start.`;
}

export interface ChAskASetupRow {
  id: 'roster' | 'round' | 'schedule';
  title: string;
  sub: string;
  done: boolean;
  /** Where the row's button goes while it is not done. */
  href: string | null;
  action: string | null;
}

/**
 * The first-time card's rows (STATES `first`). Roster: done with players on it. First round: never done here, since the card only
 * shows while no player has a round. Schedule: done when the team has an event in the next seven days; left out when the events read
 * failed, because an unread calendar is not an empty one.
 */
export function setupRows(setup: ChAskData['setup']): ChAskASetupRow[] {
  const rosterCount = setup?.rosterCount ?? 0;
  const rows: ChAskASetupRow[] = [
    {
      id: 'roster',
      title: 'Add your roster',
      sub: plural(rosterCount, 'player'),
      done: rosterCount > 0,
      href: rosterCount > 0 ? null : '/golf/dashboard/roster',
      action: rosterCount > 0 ? null : 'Add',
    },
    { id: 'round', title: 'Log the first round', sub: 'Any qualifier or practice round', done: false, href: '/golf/dashboard/rounds/new', action: 'Log' },
  ];
  if (setup && setup.scheduledThisWeek !== null) {
    rows.push({
      id: 'schedule',
      title: 'Add this week’s schedule',
      sub: setup.scheduledThisWeek ? 'On the calendar' : 'So I can plan around it',
      done: setup.scheduledThisWeek,
      href: setup.scheduledThisWeek ? null : '/golf/dashboard/calendar?new=1',
      action: setup.scheduledThisWeek ? null : 'Add',
    });
  }
  return rows;
}

/** The starters a team with no rounds can use: none of them needs a stat (STATES `first`). */
export const FIRST_TIME_STARTERS: ReadonlyArray<{ id: string; text: string; tag: string }> = [
  { id: 'can', text: 'What can you do?', tag: 'Start here' },
  { id: 'practice', text: 'Plan a first practice', tag: 'No stats needed' },
  { id: 'log', text: 'How do players log a round?', tag: 'Setup' },
];

/** What the line under the greeting says: what the figures rest on, or the one thing that is wrong. */
export interface ChAskHomeLine {
  id: 'offline' | 'cover' | 'player';
  text: string;
}

/**
 * The line under the greeting. What was found, the setup left, a player's focus and the week's Ask are cards of their own (HomeBoard), so
 * the line only ever says what the answers can read. None for a coach whose summary did not load: its card says that.
 */
export function homeLine(data: ChAskData, { offline = false }: { offline?: boolean } = {}): ChAskHomeLine | null {
  if (offline) return { id: 'offline', text: 'You’re offline. These figures are from when the page loaded.' };
  if (data.role === 'player') return { id: 'player', text: 'I read your rounds and shots. This chat isn’t saved: once you leave the page, it’s gone.' };
  return data.pulse?.coverage ? { id: 'cover', text: data.pulse.coverage } : null;
}

/** The part that costs the most strokes, the one brass marks. None when no part is losing any. */
export function biggestLoss(s: ChAskStrokes): ChAskLegKey | null {
  const worst = s.legs.reduce<ChAskStrokes['legs'][number] | null>((low, l) => (l.value != null && l.value < 0 && (!low || l.value < low.value!) ? l : low), null);
  return worst?.key ?? null;
}

const LEG_PLACE: Record<ChAskLegKey, string> = { tee: 'off the tee', approach: 'on approach', around: 'around the green', putting: 'on the greens' };

/** What pressing a part asks: why it is losing strokes, or what is working when it is not. */
export function legQuestion(l: ChAskStrokes['legs'][number], player: boolean): string {
  const place = LEG_PLACE[l.key];
  if ((l.value ?? 0) >= 0) return player ? `What is working for me ${place}?` : `What is working for the team ${place}, and who is leading it?`;
  return player ? `Why am I losing strokes ${place}, and what should I practice?` : `Where is the team losing strokes ${place}, and who is losing the most?`;
}

export function moverQuestion(m: ChAskMover): string {
  return `What changed in ${m.name}’s last three rounds?`;
}
