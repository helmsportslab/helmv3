import { describe, expect, it } from 'vitest';
import { buildPlan, fileTeams, importInput, matchNames, nameScore, planCounts, sameTeam, withChoices, type ChPlanContext, MANY_ROUNDS } from '../plan';
import { readResults } from '../results';
import type { ChTourField, ChTourHoleLedger } from '../../types';
import { COURSE, HOLES, PARS, ROSTER, card, ctx, player, pr, total } from './fixtures';

/** A hole-by-hole file: our five and Elon's five, two rounds. */
function holesFile(cards: Record<string, [number[], number[]]>) {
  const rows = [['Player', 'Team', 'Round', ...HOLES, 'Total']];
  for (const [who, [r1, r2]] of Object.entries(cards)) {
    const team = who.startsWith('Elon') ? 'Elon University' : 'Demo University';
    const name = who.replace(/^Elon /, '');
    rows.push([name, team, '1', ...r1.map(String), String(total(r1))]);
    rows.push([name, team, '2', ...r2.map(String), String(total(r2))]);
  }
  return readResults([{ name: 'Hole by hole', rows }]);
}

const OURS = { 'Lindqvist, Ava': [card(0), card(1)], 'Theo Marchetti': [card(1), card(1)], 'Sofia Alvarez': [card(2), card(0)], 'Jonah Okafor': [card(3), card(2)], 'Eli Brandt': [card(4), card(4)] } as Record<string, [number[], number[]]>;
const ELON = { 'Elon Kai Ito': [card(0), card(0)], 'Elon Bo Kim': [card(1), card(2)], 'Elon Max Roy': [card(1), card(1)], 'Elon Lu Chen': [card(2), card(2)], 'Elon Ren Ota': [card(5), card(1)] } as Record<string, [number[], number[]]>;

describe('results import: names', () => {
  it('scores a name against the roster: the same, turned round, a nickname, an initial, a typo', () => {
    expect(nameScore('Ava Lindqvist', 'Ava Lindqvist')).toBe(1);
    expect(nameScore('Ava Marie Lindqvist', 'Ava Lindqvist')).toBe(0.95);
    expect(nameScore('Will Harper', 'William Harper')).toBe(0.9);
    expect(nameScore('W. Harper', 'William Harper')).toBe(0.8);
    expect(nameScore('Ava Lindqvst', 'Ava Lindqvist')).toBeGreaterThanOrEqual(0.8);
    expect(nameScore('Bo Kim', 'Ava Lindqvist')).toBe(0);
  });

  it('never matches two names in the file to one player, and leaves an even choice unmatched', () => {
    const m = matchNames(['Ava Lindqvist', 'A. Lindqvist'], ROSTER);
    expect(m.map((x) => x.playerId)).toEqual(['ava', null]);
    const twins = [player('a', 'Sam Lee'), player('b', 'Sam Lee')];
    expect(matchNames(['Sam Lee'], twins)[0]).toMatchObject({ playerId: null, how: 'none' });
  });

  it('matches team names written differently', () => {
    expect(sameTeam('Demo Univ.', 'Demo University')).toBe(true);
    expect(sameTeam('University of Demo', 'Demo')).toBe(true);
    expect(sameTeam('Elon University', 'Elon')).toBe(true);
    expect(sameTeam('Elon', 'Wake Forest')).toBe(false);
  });

  it('never takes one school for another that differs by a direction or a state', () => {
    expect(sameTeam('North Carolina', 'South Carolina')).toBe(false);
    expect(sameTeam('Western Kentucky', 'Eastern Kentucky')).toBe(false);
    expect(sameTeam('Arkansas State', 'Kansas State')).toBe(false);
    expect(sameTeam('Boston College', 'Boston University')).toBe(false);
    expect(sameTeam('Wake Forrest', 'Wake Forest')).toBe(true);
    expect(sameTeam('Nort Carolina', 'North Carolina')).toBe(true);
  });
});

describe('results import: the plan for our players', () => {
  it('finds our team by its players, and new rounds become cards', () => {
    const plan = buildPlan(holesFile({ ...OURS, ...ELON }), ctx());
    expect(plan.players.map((p) => p.playerId)).toEqual(['ava', 'theo', 'sofia', 'jonah', 'eli']);
    expect(plan.players.every((p) => p.rounds.every((r) => r.action === 'new'))).toBe(true);
    const input = importInput(plan, ctx());
    expect(input.cards).toHaveLength(10);
    expect(input.cards[0]).toMatchObject({ roundEventId: 'r1', playerId: 'ava', date: '2026-10-20', pars: PARS, total: null, status: 'ok', replace: false });
    expect(input.cards[0]!.holes).toEqual(card(0));
  });

  it('a round already holding the same card is left alone; an open card with different holes is the coach’s call', () => {
    const ledger: ChTourHoleLedger = {
      courseId: 'pin',
      pars: PARS,
      handicaps: [],
      totalsOnly: [],
      cards: [
        { playerId: 'ava', roundNumber: 1, roundEventId: 'r1', startHole: 1, holes: card(0).map((s, i) => ({ n: i + 1, par: PARS[i]!, strokes: s, source: 'card', disputed: false })) },
        { playerId: 'theo', roundNumber: 1, roundEventId: 'r1', startHole: 1, holes: card(1, 5).map((s, i) => ({ n: i + 1, par: PARS[i]!, strokes: s, source: 'card', disputed: false })) },
      ],
    };
    const c = ctx({ playerRounds: [pr({ playerId: 'ava', roundNumber: 1, roundId: 'g1', total: 72, holesKnown: true, cardOpen: true }), pr({ playerId: 'theo', roundNumber: 1, roundId: 'g2', total: 73, holesKnown: true, cardOpen: true })] }, ledger);
    const plan = buildPlan(holesFile(OURS), c);
    const ava = plan.players.find((p) => p.playerId === 'ava')!.rounds[0]!;
    const theo = plan.players.find((p) => p.playerId === 'theo')!.rounds[0]!;
    expect(ava.action).toBe('same');
    // Same total (73), the bogey on a different hole: the team score is the same, so the card stays by default.
    expect(theo).toMatchObject({ action: 'differs', differsOn: [1, 5], use: 'card' });
    expect(importInput(plan, c).cards.some((x) => x.playerId === 'theo' && x.roundEventId === 'r1')).toBe(false);
  });

  it('a submitted round that differs takes the official score as an entered total, never as holes', () => {
    const c = ctx({ playerRounds: [pr({ playerId: 'eli', roundNumber: 2, roundId: 'g9', total: 74, cardOpen: false })] });
    const plan = buildPlan(holesFile(OURS), c);
    const eli = plan.players.find((p) => p.playerId === 'eli')!.rounds[1]!;
    expect(eli).toMatchObject({ action: 'differs', use: 'file', total: 76 });
    expect(importInput(plan, c).cards.find((x) => x.playerId === 'eli' && x.roundEventId === 'r2')).toMatchObject({ holes: null, pars: null, total: 76, replace: true });
  });

  it('holes for an entered total that says the same fill it in as a card', () => {
    const c = ctx({ playerRounds: [pr({ playerId: 'jonah', roundNumber: 1, total: 75, source: 'coach' })] });
    const plan = buildPlan(holesFile(OURS), c);
    expect(plan.players.find((p) => p.playerId === 'jonah')!.rounds[0]!.action).toBe('update');
    expect(importInput(plan, c).cards.find((x) => x.playerId === 'jonah' && x.roundEventId === 'r1')).toMatchObject({ holes: card(3), replace: true });
  });

  it('skips an alternate and a round the event doesn’t have, and asks for the round when the file names none', () => {
    const read = readResults([{ name: 'Card', rows: [['Name', ...HOLES], ['William Harper', ...card(0).map(String)], ['Ava Lindqvist', ...card(0).map(String)]] }]);
    const plan = buildPlan(read, ctx({ playerRounds: [pr({ playerId: 'ava', roundNumber: 1, total: 72, source: 'coach' })] }));
    expect(plan.pickRound).toBe(2);
    expect(plan.players.find((p) => p.playerId === 'will')!.rounds[0]).toMatchObject({ roundNumber: 2, action: 'skip', skip: 'not_playing' });
    const r3 = readResults([{ name: 'R3', rows: [['Name', ...HOLES], ['Ava Lindqvist', ...card(0).map(String)]] }]);
    const p3 = buildPlan(r3, ctx());
    expect(p3.players[0]!.rounds[0]).toMatchObject({ roundNumber: 3, skip: 'no_round' });
    expect(p3.warnings.join(' ')).toMatch(/round 3, which this event doesn’t/);
  });

  it('a course without hole pars saves round totals instead of holes, and says so', () => {
    const c: ChPlanContext = { ...ctx(), courses: { pin: { ...COURSE, holes: [] } } };
    const plan = buildPlan(holesFile(OURS), c);
    expect(plan.warnings.join(' ')).toMatch(/no hole pars yet/);
    expect(importInput(plan, c).cards[0]).toMatchObject({ holes: null, total: 72 });
  });
});

describe('results import: the field and places', () => {
  it('works out other teams’ round scores from their players by the event’s format', () => {
    const plan = buildPlan(holesFile({ ...OURS, ...ELON }), ctx());
    const elon = plan.teams.find((t) => t.name === 'Elon University')!;
    // Round 1: 72, 73, 73, 74 count (77 drops) = 292. Round 2: 72, 73, 73, 74 count = 292.
    expect(elon).toMatchObject({ us: false, fieldTeamId: null, from: 'players', rounds: [292, 292], total: 584 });
    const us = plan.teams.find((t) => t.us)!;
    // Ours round 1: 72, 73, 74, 75 (76 drops) = 294; round 2: 72, 73, 73, 74 (76 drops) = 292.
    expect(us.rounds).toEqual([294, 292]);
  });

  const board = (rows: string[][]) => readResults([{ name: 'Individual', rows: [['Player', 'Team', 'R1', 'R2'], ['Ava Lindqvist', 'Demo University', '72', '73'], ...rows] }]);
  const five = [['Kai Ito', 'Elon', '72', '72'], ['Bo Kim', 'Elon', '73', '73'], ['Max Roy', 'Elon', '74', '74'], ['Lu Chen', 'Elon', '75', '75'], ['Ren Ota', 'Elon', '80', '80']];

  it('an individual marked in the file never counts for another team', () => {
    const elon = buildPlan(board([...five, ['Jo Park (Ind.)', 'Elon', '60', '60']]), ctx()).teams.find((t) => t.name === 'Elon')!;
    expect(elon.rounds).toEqual([294, 294]);
  });

  it('a team with more players than a lineup and no written total stays blank, and says why', () => {
    const plan = buildPlan(board([...five, ['Jo Park', 'Elon', '60', '60']]), ctx());
    expect(plan.teams.find((t) => t.name === 'Elon')!).toMatchObject({ rounds: [null, null], total: null });
    expect(plan.warnings.join(' ')).toMatch(/Elon.*more players than a lineup/);
  });

  it('our team’s rounds count only our lineup: an individual’s or alternate’s low round in the file never does', () => {
    // Will is an individual here (and an alternate in the base event); his 70s would count first if he were in the lineup.
    const will = { 'William Harper': [card(-2), card(-2)] } as Record<string, [number[], number[]]>;
    const individual = { entries: [...['ava', 'theo', 'sofia', 'jonah', 'eli'].map((playerId, i) => ({ playerId, role: 'lineup' as const, slot: i + 1, squad: 'A' as const })), { playerId: 'will', role: 'individual' as const, slot: null, squad: 'A' as const }] };
    for (const over of [{}, individual]) {
      const plan = buildPlan(holesFile({ ...OURS, ...will, ...ELON }), ctx(over));
      expect(plan.teams.find((t) => t.us)!.rounds).toEqual([294, 292]);
    }
    // A lineup change for one round counts him in that round only.
    const swapped = buildPlan(holesFile({ ...OURS, ...will, ...ELON }), ctx({ ...individual, playerRounds: [pr({ playerId: 'will', roundNumber: 2, role: 'lineup' }), pr({ playerId: 'eli', roundNumber: 2, role: 'individual' })] }));
    // Round 2 without Eli (76) and with Will (70): 70, 72, 73, 73 count = 288.
    expect(swapped.teams.find((t) => t.us)!.rounds).toEqual([294, 288]);
  });

  it('a finished field with every player gets NCAA ladder places; a tie on total goes to the lower dropped scores', () => {
    // Elon tie us at 586 (292 + 294 against our 294 + 292) with lower dropped scores.
    const elon = { ...ELON, 'Elon Kai Ito': [card(1), card(1)], 'Elon Ren Ota': [card(1), card(3)] } as Record<string, [number[], number[]]>;
    const plan = buildPlan(holesFile({ ...OURS, ...elon }), ctx());
    const us = plan.teams.find((t) => t.us)!;
    const them = plan.teams.find((t) => !t.us)!;
    expect(us.total).toBe(586);
    expect(them.total).toBe(586);
    expect(plan.places).toBe('ladder');
    // Their dropped scores: 74 + 75 = 149; ours: 76 + 76 = 152. They win the tie.
    expect(them.place).toEqual({ n: 1, tied: false });
    expect(us.place).toEqual({ n: 2, tied: false });
    const input = importInput(plan, ctx());
    expect(input.teams.find((t) => t.us)).toMatchObject({ rounds: [], place: { n: 2, tied: false }, total: null });
    expect(input.teams.find((t) => !t.us)).toMatchObject({ rounds: [{ n: 1, total: 292 }, { n: 2, total: 294 }], place: { n: 1, tied: false }, total: 586 });
  });

  it('a file’s own team positions win over the ladder; ties stand when the event doesn’t use the NCAA rule', () => {
    const teamSheet = { name: 'Team', rows: [['Pos', 'Team', 'R1', 'R2', 'Total'], ['T1', 'Demo University', '290', '290', '580'], ['T1', 'Elon', '291', '289', '580']] };
    const field: ChTourField = { size: 2, entered: 0, teams: [{ id: 'f-us', name: 'Demo', us: true, squad: 'A', sameDivision: true, seed: null, rounds: [null, null], total: null, toPar: null, place: null, placeN: null, thru: null, enteredAt: null, source: 'card' }, { id: 'f-elon', name: 'Elon University', us: false, squad: 'A', sameDivision: true, seed: null, rounds: [null, null], total: null, toPar: null, place: null, placeN: null, thru: null, enteredAt: null, source: 'coach' }], line: null, asOf: null };
    const plan = buildPlan(readResults([teamSheet]), ctx({ field }));
    expect(plan.places).toBe('file');
    expect(plan.teams.find((t) => t.name === 'Elon')).toMatchObject({ fieldTeamId: 'f-elon', place: { n: 1, tied: true } });
    expect(plan.teams.find((t) => t.us)).toMatchObject({ fieldTeamId: 'f-us' });
    const noPos = { name: 'Team', rows: [['Team', 'R1', 'R2'], ['Demo University', '290', '290'], ['Elon', '291', '289']] };
    expect(buildPlan(readResults([noPos]), ctx({ tiebreak: 'ties_stand' })).places).toBe('none');
  });

  const rained = () => ctx({ rounds: [1, 2, 3].map((n) => ({ ...ctx().event.rounds[0]!, roundEventId: `r${n}`, number: n, ...(n === 3 ? { cancelled: 'washed_out' as const } : {}) })) });

  it('a rained-out round is left out of the places and the totals', () => {
    const plan = buildPlan(holesFile({ ...OURS, ...ELON }), rained());
    expect(plan.places).toBe('ladder');
    expect(plan.teams.map((t) => [t.us, t.total, t.place?.n])).toEqual(expect.arrayContaining([[false, 584, 1], [true, 586, 2]]));
  });

  it('the file’s own places stand when one team is a round short', () => {
    const sheet = { name: 'Team', rows: [['Pos', 'Team', 'R1', 'R2', 'Total'], ['1', 'Demo University', '290', '290', '580'], ['2', 'Elon', '291', '', '291']] };
    const plan = buildPlan(readResults([sheet]), ctx());
    expect(plan.places).toBe('file');
    expect(plan.teams.find((t) => t.name === 'Elon')!.place).toEqual({ n: 2, tied: false });
  });

  it('the file’s places are not final while no team has every round', () => {
    const sheet = { name: 'Team', rows: [['Pos', 'Team', 'R1', 'Total'], ['1', 'Demo University', '290', '290'], ['2', 'Elon', '291', '291']] };
    expect(buildPlan(readResults([sheet]), ctx()).places).toBe('none');
  });

  it('a team one word away from a field team is asked about, not matched', () => {
    const team = (id: string, name: string, us: boolean) => ({ id, name, us, squad: 'A' as const, sameDivision: true, seed: null, rounds: [null, null], total: null, toPar: null, place: null, placeN: null, thru: null, enteredAt: null, source: 'coach' as const });
    const field: ChTourField = { size: 2, entered: 0, teams: [team('f-us', 'Demo University', true), team('f-nc', 'North Carolina', false)], line: null, asOf: null };
    const sheet = { name: 'Team', rows: [['Team', 'R1', 'R2'], ['Demo University', '290', '290'], ['South Carolina', '291', '289']] };
    const plan = buildPlan(readResults([sheet]), ctx({ field }));
    expect(plan.teams.find((t) => t.name === 'South Carolina')!.fieldTeamId).toBeNull();
    expect(plan.warnings.join(' ')).toMatch(/South Carolina.*North Carolina/);
  });

  it('counts what the Save button says', () => {
    const plan = buildPlan(holesFile({ ...OURS, ...ELON }), ctx());
    expect(planCounts(plan)).toMatchObject({ cards: 10, same: 0, differs: 0, unmatched: 0, teams: 1, newTeams: 1 });
  });
});

describe('results import: the coach’s choices', () => {
  it('lists the file’s teams once each, and lets the coach say which is ours', () => {
    const read = holesFile({ ...OURS, ...ELON });
    expect(fileTeams(read).map((t) => t.name)).toEqual(['Demo University', 'Elon University']);
    // Told Elon is ours, the plan lists Elon's five (none on our roster) and Demo becomes a field team.
    const plan = buildPlan(read, ctx(), { team: 'elon university' });
    expect(plan.players.map((p) => p.fileName)).toEqual(['Kai Ito', 'Bo Kim', 'Max Roy', 'Lu Chen', 'Ren Ota']);
    expect(plan.players.every((p) => p.playerId == null)).toBe(true);
    expect(plan.teams.find((t) => t.us)?.name).toBe('Elon University');
    // A key the file doesn't have is ignored.
    expect(buildPlan(read, ctx(), { team: 'nobody' }).teams.find((t) => t.us)?.name).toBe('Demo University');
  });

  it('applies the card-or-file choice to a differing round only, and leaves a team out of the save', () => {
    const ledger: ChTourHoleLedger = {
      courseId: 'pin',
      pars: PARS,
      handicaps: [],
      totalsOnly: [],
      cards: [{ playerId: 'theo', roundNumber: 1, roundEventId: 'r1', startHole: 1, holes: card(1, 5).map((s, i) => ({ n: i + 1, par: PARS[i]!, strokes: s, source: 'card', disputed: false })) }],
    };
    const c = ctx({ playerRounds: [pr({ playerId: 'theo', roundNumber: 1, roundId: 'g2', total: 73, holesKnown: true, cardOpen: true })] }, ledger);
    const base = buildPlan(holesFile({ ...OURS, ...ELON }), c);
    const theoKey = base.players.find((p) => p.playerId === 'theo')!.key;
    const elonKey = base.teams.find((t) => !t.us)!.key;
    const chosen = withChoices(base, { [`${theoKey}:1`]: 'file', [`${theoKey}:2`]: 'card' }, new Set([elonKey]));
    const theo = chosen.players.find((p) => p.playerId === 'theo')!;
    expect(theo.rounds[0]).toMatchObject({ action: 'differs', use: 'file' });
    // Round 2 is new, not differing: the choice doesn't touch it.
    expect(theo.rounds[1]).toMatchObject({ action: 'new', use: 'file' });
    const input = importInput(chosen, c);
    expect(input.cards.some((x) => x.playerId === 'theo' && x.roundEventId === 'r1' && x.replace)).toBe(true);
    expect(input.teams.some((t) => !t.us)).toBe(false);
    expect(planCounts(chosen)).toMatchObject({ teams: 0, newTeams: 0 });
  });
});

/** TRN-C50: odd files the import guessed at or stayed quiet about. */
describe('results import: lone totals, rows with no score, one player twice', () => {
  const lone = (rows: string[][]) => readResults([{ name: 'Leaderboard', rows: [['Player', 'Team', 'Total'], ...rows] }]);

  it('a total too high for one round goes to no round until the coach says which, and nothing is saved from it', () => {
    const read = lone([['Ava Lindqvist', 'Demo University', '219'], ['Theo Marchetti', 'Demo University', '222'], ['Kai Ito', 'Elon', '225']]);
    const plan = buildPlan(read, ctx());
    expect(plan).toMatchObject({ pickRound: MANY_ROUNDS, loneTotals: true });
    expect(plan.players[0]!.rounds).toEqual([expect.objectContaining({ total: 219, action: 'skip', skip: 'many_rounds' })]);
    expect(plan.teams.every((t) => t.rounds.every((v) => v == null))).toBe(true);
    expect(importInput(plan, ctx()).cards).toEqual([]);
    expect(plan.warnings.join(' ')).toContain('over several rounds');
    // The coach's own answer wins.
    expect(buildPlan(read, ctx(), { pickRound: 2 }).players[0]!.rounds[0]).toMatchObject({ roundNumber: 2, action: 'new' });
  });

  it('a one-round total still goes to the first round with no scores, and can be said to cover several', () => {
    const read = lone([['Ava Lindqvist', 'Demo University', '71'], ['Theo Marchetti', 'Demo University', '88']]);
    expect(buildPlan(read, ctx())).toMatchObject({ pickRound: 1, loneTotals: true });
    expect(buildPlan(read, ctx(), { pickRound: MANY_ROUNDS }).players[0]!.rounds[0]).toMatchObject({ skip: 'many_rounds' });
    // Holes with no round name are never totals over several.
    const holes = readResults([{ name: 'Card', rows: [['Player', ...HOLES], ['Ava Lindqvist', ...card(0).map(String)]] }]);
    expect(buildPlan(holes, ctx())).toMatchObject({ pickRound: 1, loneTotals: false });
  });

  it('names the rows it leaves out and why, ours first', () => {
    const read = readResults([{ name: 'L', rows: [['Player', 'Team', 'R1', 'R2'], ['Kai Ito', 'Elon', '', ''], ['Ava Lindqvist', 'Demo University', '71', '70'], ['Eli Brandt', 'Demo University', 'NC', 'NC'], ['Demo University', '', '', '']] }]);
    expect(read.skipped.map((x) => [x.name, x.said])).toEqual([['Kai Ito', null], ['Eli Brandt', 'NC']]);
    expect(buildPlan(read, ctx()).warnings).toContain('Left out, with no score to save: Eli Brandt (NC) and Kai Ito (blank).');
  });

  it('never matches one roster player to two rows: the coach’s pick holds them', () => {
    const read = readResults([{ name: 'L', rows: [['Player', 'Team', 'R1'], ['Ava Lindqvist', 'Demo University', '71'], ['A. L.', 'Demo University', '74']] }]);
    const other = read.players[1]!.key;
    expect(buildPlan(read, ctx(), { picks: { [other]: 'ava' } }).players.map((p) => [p.playerId, p.how])).toEqual([[null, 'none'], ['ava', 'picked']]);
    expect(buildPlan(read, ctx(), { picks: { [read.players[0]!.key]: 'ava', [other]: 'ava' } }).players.map((p) => p.playerId)).toEqual(['ava', null]);
  });
});
