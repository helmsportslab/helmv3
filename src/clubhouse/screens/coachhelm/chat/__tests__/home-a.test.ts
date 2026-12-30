import { describe, expect, it } from 'vitest';
import type { ChAskData, ChAskFinding } from '../../../../data/coachhelm-chat-shape';
import { ASK_PULSE_FINDINGS, PREVIEW_ASK_DATA, PREVIEW_ASK_DIGEST, PREVIEW_ASK_NOROUNDS } from '../../../../preview/fixtures-ask';
import { chatToResume, FIRST_TIME_STARTERS, findingFigure, findingTone, homeLine, homeStarters, setupRows, stepsLeft, worthLabel } from '../home-a';

describe('option A home: the Since Monday figure', () => {
  it('a percentage wins', () => {
    expect(findingFigure('Downhill putts from 4 to 6 feet dropped to 58%')).toBe('58%');
    expect(findingFigure('Putts from 3 to 6 feet fell to 71.5%')).toBe('71.5%');
  });
  it('otherwise the first count', () => {
    expect(findingFigure('Theo Marchetti has 3 rounds under 72 in a row')).toBe('3');
  });
  it('a date’s day is not the figure', () => {
    expect(findingFigure('Qualifier on Oct 6, 2 players haven’t replied')).toBe('2');
    expect(findingFigure('2 players haven’t replied for Jan 12')).toBe('2');
  });
  it('no number, no figure (never a made-up one)', () => {
    expect(findingFigure('Practice plan for Thursday is missing')).toBeNull();
    expect(findingFigure('Qualifier on Oct 6')).toBeNull();
  });
});

describe('option A home: tone and label', () => {
  it('maps the pulse’s tones', () => {
    expect(findingTone('positive')).toBe('gain');
    expect(findingTone('attention')).toBe('loss');
    expect(findingTone('neutral')).toBe('info');
  });
  it('counts one thing and many', () => {
    // No "since Monday": the pulse's lines each cover their own span, so one day is not true of them.
    expect(worthLabel(1)).toBe('1 thing worth a look');
    expect(worthLabel(3)).toBe('3 things worth a look');
  });
});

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
  const withFindings = (findings: ChAskFinding[]): ChAskData => ({ ...PREVIEW_ASK_DATA, pulse: { ...PREVIEW_ASK_DATA.pulse!, findings } });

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
  it('a pulse that did not load still leaves the general questions', () => {
    expect(texts({ ...PREVIEW_ASK_DATA, pulse: null })).toEqual(PREVIEW_ASK_DATA.suggestions.map((s) => s.text));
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

describe('the home’s one line (RD-010, "First screen"): first match wins', () => {
  const coach = (over: Partial<ChAskData> = {}): ChAskData => ({ ...PREVIEW_ASK_DATA, digest: PREVIEW_ASK_DIGEST, ...over });
  const player = (over: Partial<ChAskData> = {}): ChAskData => ({ ...PREVIEW_ASK_DATA, role: 'player', allowance: 'plenty', focus: [], ...over });
  const quietPulse = { findings: [], coverage: null, asOfLabel: '2:00 PM' };

  it('offline beats everything, for both roles, and opens nothing', () => {
    for (const data of [coach(), player({ allowance: 'low' })])
      expect(homeLine(data, { offline: true, out: true })).toMatchObject({ id: 'offline', text: 'You’re offline.', opens: null });
  });

  it('a team with no round: what is left, before any finding or digest', () => {
    expect(homeLine(coach({ ...PREVIEW_ASK_NOROUNDS }))).toMatchObject({ id: 'setup', opens: 'setup', mark: { kind: 'bar' } });
  });

  it('findings, counted to three; then the digest’s event', () => {
    expect(homeLine(coach())).toMatchObject({ id: 'findings', text: '3 things worth a look', count: 3, opens: 'findings' });
    expect(homeLine(coach({ pulse: quietPulse }))).toMatchObject({ id: 'digest', text: 'Bayou City Invitational', opens: 'digest' });
  });

  it('nothing to lead with: the read failed, part of it failed, or a quiet team, and none of them opens', () => {
    expect(homeLine(coach({ pulse: null, digest: null }))).toMatchObject({ id: 'failed', text: 'I couldn’t check what’s new just now.', opens: null });
    const gaps = homeLine(coach({ pulse: { ...quietPulse, missing: ['rounds'] }, digest: null }));
    expect(gaps).toMatchObject({ id: 'gaps', opens: null });
    expect(gaps.text).toContain('didn’t load, so I can’t say what stands out.');
    expect(homeLine(coach({ pulse: quietPulse, digest: null }))).toMatchObject({ id: 'quiet', text: 'Nothing stands out as of 2:00 PM.', opens: null });
  });

  it('a player: out, then low, then the focus area, then who sees this; a level, never an amount', () => {
    const focus = [{ id: 'f1', text: 'Lag putting', sub: '', ask: 'How is my lag putting going?' }];
    expect(homeLine(player({ focus }), { out: true })).toMatchObject({ id: 'out', opens: 'focus', mark: { kind: 'bar', fill: 0 } });
    expect(homeLine(player({ focus, allowance: 'low' }))).toMatchObject({ id: 'low', text: 'Running low this week, resets Monday' });
    expect(homeLine(player({ focus }))).toMatchObject({ id: 'focus', text: 'Your focus: Lag putting', mark: null });
    expect(homeLine(player())).toMatchObject({ id: 'player', opens: 'focus' });
    expect(homeLine(player({ allowance: undefined }))).toMatchObject({ id: 'player', opens: null });
  });

  it('a player never gets the team’s line, whatever the read holds', () => {
    expect(['player', 'focus', 'low', 'out', 'offline']).toContain(homeLine(player()).id);
  });
});
