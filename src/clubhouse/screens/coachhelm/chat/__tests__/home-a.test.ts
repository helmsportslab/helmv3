import { describe, expect, it } from 'vitest';
import type { ChAskData, ChAskFinding, ChAskLegKey, ChAskStrokes } from '../../../../data/coachhelm-chat-shape';
import { ASK_PULSE_FINDINGS, PREVIEW_ASK_DATA, PREVIEW_ASK_DIGEST, PREVIEW_ASK_NOROUNDS } from '../../../../preview/fixtures-ask';
import { biggestLoss, chatToResume, FIRST_TIME_STARTERS, homeFindings, homeLine, homeStarters, legQuestion, setupRows, stepsLeft } from '../home-a';

describe('option A home: the first-time rows', () => {
  it('a roster, no round, nothing scheduled: roster done, round and schedule to do', () => {
    const rows = setupRows({ rosterCount: 12, scheduledThisWeek: false });
    expect(rows.map((r) => [r.id, r.done, r.action])).toEqual([
      ['roster', true, null],
      ['round', false, 'Log'],
      ['schedule', false, 'Add'],
    ]);
    expect(rows[0]!.sub).toBe('12 players');
    expect(rows[1]!.href).toBe('/golf/dashboard/rounds/new');
    expect(rows[2]!.href).toBe('/golf/dashboard/calendar?new=1');
  });
  it('an event this week marks the schedule done', () => {
    const rows = setupRows({ rosterCount: 1, scheduledThisWeek: true });
    expect(rows[0]!.sub).toBe('1 player');
    expect(rows[2]).toMatchObject({ id: 'schedule', done: true, href: null, action: null });
  });
  it('an unread calendar leaves the schedule row out instead of calling it empty', () => {
    expect(setupRows({ rosterCount: 8, scheduledThisWeek: null }).map((r) => r.id)).toEqual(['roster', 'round']);
    expect(setupRows(undefined).map((r) => r.id)).toEqual(['roster', 'round']);
  });
  it('the first-time starters need no stats', () => {
    expect(FIRST_TIME_STARTERS.map((s) => s.text)).toEqual(['What can you do?', 'Plan a first practice', 'How do players log a round?']);
  });
});

describe('option A home: the questions', () => {
  const texts = (d: ChAskData) => homeStarters(d).map((s) => s.text);
  const withFindings = (findings: ChAskFinding[]): ChAskData => ({ ...PREVIEW_ASK_DATA, board: undefined, pulse: { ...PREVIEW_ASK_DATA.pulse!, findings } });

  it('leads with this team’s own event and player, then the general ones', () => {
    expect(texts(withFindings(ASK_PULSE_FINDINGS))).toEqual([
      'What should we work on before Fall Qualifier 2?',
      'What changed in Priya Natarajan’s last three rounds?',
      'Brief me on Finley University',
      'Where is the team losing the most strokes?',
    ]);
  });
  it('"Who is trending up" gives way when the pulse already says who moved', () => {
    expect(texts(withFindings(ASK_PULSE_FINDINGS.slice(1, 2)))).not.toContain('Who is trending up this month?');
    expect(texts(withFindings([]))).toContain('Who is trending up this month?');
  });
  it('names a player only when the line names one who is on the roster', () => {
    const line = { ...ASK_PULSE_FINDINGS[1]!, evidence: 'Priya Natarajanson +2.7 strokes' };
    expect(texts(withFindings([line])).some((t) => t.includes('Priya'))).toBe(false);
    expect(texts({ ...withFindings([ASK_PULSE_FINDINGS[1]!]), players: [] }).some((t) => t.includes('Priya'))).toBe(false);
  });
  it('never repeats a question the page already asks', () => {
    const q = 'What should we work on before Fall Qualifier 2?';
    const digest = { ...PREVIEW_ASK_DIGEST, lines: [{ id: 'x', text: 'x', question: q.toUpperCase() }] };
    expect(texts({ ...withFindings(ASK_PULSE_FINDINGS), digest })).not.toContain(q);
  });
  it('a question a card on the page answers is not asked beside it', () => {
    const asked = texts({ ...PREVIEW_ASK_DATA, pulse: null });
    expect(asked).not.toContain('Where is the team losing the most strokes?');
    expect(asked).not.toContain('Who is trending up this month?');
    expect(asked).toEqual(['Plan a practice for approach play, where we lose the most strokes', 'How can I help Priya Natarajan turn the last three rounds around?', 'Brief me on Finley University', 'What’s on this week?']);
  });
  it('a finding another card answers gives way to it, and only then', () => {
    const data = { ...withFindings(ASK_PULSE_FINDINGS), board: PREVIEW_ASK_DATA.board };
    const ids = (d: ChAskData) => homeFindings(d).map((f) => f.id);
    expect(ids(data).some((id) => id.startsWith('movement'))).toBe(false);
    expect(ids({ ...data, board: { ...data.board!, movers: undefined } }).some((id) => id.startsWith('movement'))).toBe(true);
    const rsvp = { ...ASK_PULSE_FINDINGS[0]!, id: `rsvp-${data.board!.next!.id}` };
    expect(ids({ ...data, pulse: { ...data.pulse!, findings: [rsvp] } })).toEqual([]);
    expect(ids({ ...data, pulse: { ...data.pulse!, findings: [{ ...rsvp, id: 'rsvp-another' }] } })).toEqual(['rsvp-another']);
    expect(ids({ ...data, pulse: { ...data.pulse!, findings: [rsvp] }, board: { ...data.board!, next: { ...data.board!.next!, replies: null } } })).toEqual([rsvp.id]);
  });
  it('a pulse that did not load still leaves the general questions', () => {
    expect(texts({ ...PREVIEW_ASK_DATA, board: undefined, pulse: null })).toEqual(PREVIEW_ASK_DATA.suggestions.map((s) => s.text));
  });
  it('a team with no rounds gets the questions that need none', () => {
    expect(texts(PREVIEW_ASK_NOROUNDS)).toEqual(FIRST_TIME_STARTERS.map((s) => s.text));
  });
  it('a player’s questions are about their own game, whatever else the data holds', () => {
    const asked = texts({ ...withFindings(ASK_PULSE_FINDINGS), role: 'player', digest: PREVIEW_ASK_DIGEST }).join(' ');
    for (const { name } of PREVIEW_ASK_DATA.players) expect(asked).not.toContain(name.split(' ')[0]!);
    expect(asked).not.toMatch(/team|Qualifier/);
  });
});

describe('option A home: the chat to pick up', () => {
  const now = '2026-09-30T18:00:00.000Z';
  it('is the newest one, whatever order the list is in', () => {
    const list = [
      { id: 'a', title: 'A', updatedAt: '2026-09-28T10:00:00.000Z' },
      { id: 'b', title: 'B', updatedAt: '2026-09-29T10:00:00.000Z' },
    ];
    expect(chatToResume(list, now)?.id).toBe('b');
  });
  it('is nothing once a week has passed, or with no chats', () => {
    expect(chatToResume([{ id: 'a', title: 'A', updatedAt: '2026-09-23T17:59:00.000Z' }], now)).toBeNull();
    expect(chatToResume([], now)).toBeNull();
  });
});

describe('option A home: what is left to set up', () => {
  it('counts the steps still to do', () => {
    expect(stepsLeft(setupRows({ rosterCount: 8, scheduledThisWeek: false }))).toBe('Two steps and I can start.');
    expect(stepsLeft(setupRows({ rosterCount: 8, scheduledThisWeek: true }))).toBe('One step and I can start.');
  });
});

/** The one line with its sheet (RD-010) gave way to cards on the home (Nick, 1 Jan 2027): the line now only says what the answers rest on. */
describe('the line under the greeting', () => {
  const player: ChAskData = { ...PREVIEW_ASK_DATA, role: 'player', allowance: 'plenty', focus: [] };

  it('offline beats everything, for both roles', () => {
    for (const data of [PREVIEW_ASK_DATA, player]) expect(homeLine(data, { offline: true })?.id).toBe('offline');
  });
  it('a coach reads what the figures cover, and nothing where the summary did not load', () => {
    expect(homeLine(PREVIEW_ASK_DATA)).toEqual({ id: 'cover', text: PREVIEW_ASK_DATA.pulse!.coverage });
    expect(homeLine({ ...PREVIEW_ASK_DATA, pulse: null })).toBeNull();
  });
  it('a player never gets the team’s line, whatever the read holds', () => {
    expect(homeLine(player)).toMatchObject({ id: 'player' });
    expect(homeLine(player)!.text).toContain('isn’t saved');
  });
});

describe('the questions behind the home’s figures', () => {
  const leg = (key: ChAskLegKey, value: number | null) => ({ key, label: key, value, worst: null });
  const strokes = (...legs: ReturnType<typeof leg>[]): ChAskStrokes => ({ total: 0, legs, rounds: 10, players: 5 });

  it('brass marks the part that costs the most, and nothing when none is losing', () => {
    expect(biggestLoss(strokes(leg('tee', 0.3), leg('approach', -2.1), leg('putting', -1.2), leg('around', null)))).toBe('approach');
    expect(biggestLoss(strokes(leg('tee', 0.3), leg('approach', 0), leg('putting', null)))).toBeNull();
  });
  it('a part that is gaining is never asked about as a loss', () => {
    expect(legQuestion(leg('putting', 0.4), false)).toBe('What is working for the team on the greens, and who is leading it?');
    expect(legQuestion(leg('putting', -0.4), false)).toBe('Where is the team losing strokes on the greens, and who is losing the most?');
  });
  it('a player is asked about their own game, never the team', () => {
    for (const key of ['tee', 'approach', 'around', 'putting'] as const) for (const v of [-1, 1]) expect(legQuestion(leg(key, v), true)).not.toMatch(/team|who/);
  });
});
