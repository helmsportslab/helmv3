import type { ChAskConversation, ChAskData, ChAskFinding } from '../../../data/coachhelm-chat-shape';
import { pulseGapsLabel } from '../../../data/coachhelm-shape';
import { plural } from '../../../lib/plural';

/**
 * CoachHelm Ask option A's home (docs/clubhouse/coachhelm-ask, BUILD step 2): what the screen draws, worked out from the loader's data
 * with no rendering, so each rule has a test of its own.
 */

/** The colour a Since Monday line's figure and dot take: good news in green, what needs attention in the loss colour, the rest sky. */
export type ChAskATone = 'gain' | 'loss' | 'info';

const TONE: Record<ChAskFinding['tone'], ChAskATone> = { positive: 'gain', attention: 'loss', neutral: 'info' };

export function findingTone(tone: ChAskFinding['tone']): ChAskATone {
  return TONE[tone] ?? 'info';
}

/**
 * The figure a Since Monday line leads with ("71%", "3"): the number its headline is about, kept as it is written. A percentage wins
 * ("dropped to 58%"); otherwise the first count that is not a date's day ("Qualifier on Oct 6, 2 players" is 2, not 6). The pulse has no
 * figure field of its own (DATA-CONTRACT NEW, "the figure per line may need a field"), so a headline with no number has no figure, and
 * its row leads with its dot instead of a made-up one.
 */
const MONTH = /(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s*$/i;
export function findingFigure(headline: string): string | null {
  const numbers = [...headline.matchAll(/(\d+(?:\.\d+)?%?)(?![\w])/g)].filter((m) => !/[\w.]/.test(headline[m.index - 1] ?? ''));
  const percent = numbers.find((m) => m[1]!.endsWith('%'));
  if (percent) return percent[1]!;
  const count = numbers.find((m) => !MONTH.test(headline.slice(0, m.index)));
  return count ? count[1]! : null;
}

/**
 * "3 things worth a look": the heading over what the pulse found. It does not say "since Monday": the pulse is read when the page opens
 * and its lines cover different spans (three rounds against three, the next event, a task past its day), so no one day is true of them.
 */
export function worthLabel(count: number): string {
  return `${plural(count, 'thing')} worth a look`;
}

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

/** A question repeats another when it says the same words, whatever their capitals and marks. */
const sameWords = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * The home's questions: first up to two about this team's own players and events, worked out from what the pulse already found, then
 * the general ones the data can answer. A question a finding or the digest already asks on this page is left out, and "Who is trending
 * up" gives way when the pulse already says who moved. Nothing here is a claim: each is a question the coach can send.
 */
export function homeStarters(data: ChAskData, limit = 4): ChAskAStarter[] {
  if (data.role === 'player') {
    // Only the player's own questions and the week: the shared suggestions are about the team. One a focus line above already asks is left out.
    const asked = new Set((data.focus ?? []).map((f) => sameWords(f.ask ?? '')));
    return data.suggestions.filter((s) => (s.id === 'week' || s.id.startsWith('my_')) && !asked.has(sameWords(s.text))).slice(0, limit).map(({ id, text }) => ({ id, text }));
  }
  if (data.noRounds) return FIRST_TIME_STARTERS.map(({ id, text }) => ({ id, text }));
  const findings = data.pulse?.findings ?? [];
  const taken = new Set([...findings.map((f) => f.ask ?? ''), ...(data.digest?.lines ?? []).map((l) => l.question)].map(sameWords));
  const out: ChAskAStarter[] = [];
  const add = (s: ChAskAStarter | null) => {
    if (!s || taken.has(sameWords(s.text))) return;
    taken.add(sameWords(s.text));
    out.push(s);
  };
  for (const f of findings) if (out.length < 2) add(fromFinding(f, data.players));
  const moved = findings.some((f) => f.id.startsWith('movement'));
  for (const s of data.suggestions) if (!(moved && s.id === 'trending')) add({ id: s.id, text: s.text });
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

/** What the home's one quiet line says, the small mark in front of it, and what a tap opens (RD-010, "First screen"). */
export interface ChAskHomeLine {
  id: 'offline' | 'out' | 'low' | 'focus' | 'player' | 'setup' | 'findings' | 'digest' | 'failed' | 'gaps' | 'quiet';
  text: string;
  mark: { kind: 'dot'; tone: 'off' | 'gain' | 'loss' } | { kind: 'bar'; fill: number; tone: 'gain' | 'loss' } | null;
  /** The sheet a tap opens; none: a plain line with no chevron. */
  opens: 'findings' | 'digest' | 'setup' | 'focus' | null;
  /** The findings count at the start of the words, drawn green with tabular figures. */
  count?: number;
}

/** How much of the week's Ask is left, as the small bar draws it: a level, never an amount (AK10b). */
const LOW_FILL = 0.25;

/**
 * The home's one line, first match wins. Coach: offline, no rounds, findings, digest, then why there is nothing to lead with.
 * Player: offline, out, low, focus, the privacy sentence. `out` is a player out of this week's Ask (also when it ran out on this visit).
 */
export function homeLine(data: ChAskData, { offline = false, out = false }: { offline?: boolean; out?: boolean } = {}): ChAskHomeLine {
  if (offline) return { id: 'offline', text: 'You’re offline.', mark: { kind: 'dot', tone: 'off' }, opens: null };
  if (data.role === 'player') {
    if (out) return { id: 'out', text: 'You’ve used this week’s Ask, resets Monday', mark: { kind: 'bar', fill: 0, tone: 'loss' }, opens: 'focus' };
    if (data.allowance === 'low') return { id: 'low', text: 'Running low this week, resets Monday', mark: { kind: 'bar', fill: LOW_FILL, tone: 'loss' }, opens: 'focus' };
    const first = data.focus?.[0];
    // A focus area with no outcome yet has no dot, so nothing on the line claims a direction.
    if (first) return { id: 'focus', text: `Your focus: ${first.text}`, mark: first.trend ? { kind: 'dot', tone: first.trend === 'up' ? 'gain' : 'loss' } : null, opens: 'focus' };
    return { id: 'player', text: 'I read your rounds and shots. This chat isn’t saved: once you leave the page, it’s gone.', mark: null, opens: data.allowance ? 'focus' : null };
  }
  if (data.noRounds) {
    const rows = setupRows(data.setup);
    return { id: 'setup', text: stepsLeft(rows).replace(/\.$/, ''), mark: { kind: 'bar', fill: rows.filter((r) => r.done).length / rows.length, tone: 'gain' }, opens: 'setup' };
  }
  const count = Math.min(data.pulse?.findings.length ?? 0, 3);
  if (count > 0) return { id: 'findings', text: worthLabel(count), mark: null, opens: 'findings', count };
  if (data.digest) return { id: 'digest', text: data.digest.eventName, mark: null, opens: 'digest' };
  if (!data.pulse) return { id: 'failed', text: 'I couldn’t check what’s new just now.', mark: null, opens: null };
  if (data.pulse.missing?.length) return { id: 'gaps', text: `${pulseGapsLabel(data.pulse.missing)} didn’t load, so I can’t say what stands out.`, mark: null, opens: null };
  return { id: 'quiet', text: `Nothing stands out as of ${data.pulse.asOfLabel ?? 'now'}.`, mark: null, opens: null };
}
