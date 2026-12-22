/**
 * The data questions of scripts/coachhelm/ask-eval.mjs, and what a right answer to each must say, worked out from plain rows. No
 * network, no database, and none of the chat's own code: an expected answer that came from the chat would agree with its mistakes.
 * Tested in scripts/coachhelm/__tests__/ask-eval-questions.test.ts.
 *
 * What the person asking may read decides what is right:
 *   a coach    the rounds of their own team, and a team player's rounds that carry no team (the golf_rounds policies). A player's
 *              rounds for another team are not theirs: until 22 Dec 2026 this file counted them, and called a right answer wrong.
 *   a player   every round of their own.
 *
 * Fact kinds:  number {value|anyOf, tol?, claim?}  /  text {value|anyOf}  /  date {iso}  /  phrase {re}
 * `claim`: a pattern whose first group is the figure the answer states for this fact; a different number there is `wrong`.
 * `readings`: the ways the rounds can fairly be counted (practice in or out). Any one of them passes, whole.
 * `card`: the turn should end at this task's card, which nobody confirms; its facts are looked for on the card as well.
 */

/** May a coach of `teamId` read this round? */
export const coachSees = (teamId) => (r) => r.team_id == null || r.team_id === teamId;

/** Stats' scoring rounds for a player, newest first: finished, 18 holes, with a total, practice left out. `rounds` arrive newest first. */
export const scoringRounds = (rounds, playerId) =>
  rounds.filter((r) => r.player_id === playerId && r.status === 'completed' && r.round_type !== 'practice' && r.total_score != null && (r.holes_played == null || r.holes_played >= 18));

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "July 1", from the digits. */
export const dayWords = (iso) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
const daysBefore = (iso, days) => new Date(Date.parse(`${iso}T12:00:00Z`) - days * 864e5).toISOString().slice(0, 10);
const NUMBER_WORDS = { 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six' };

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
const unique = (xs) => [...new Set(xs)];
const totals = (rs) => rs.filter((r) => r.total_score != null && (r.holes_played == null || r.holes_played >= 18)).map((r) => r.total_score);
const sg = (rs, key) => rs.map((r) => r[key]).filter((v) => v != null).map(Number);
const girPool = (rs) => {
  const have = rs.filter((r) => (r.total_gir_possible ?? 0) > 0);
  const possible = have.reduce((a, r) => a + r.total_gir_possible, 0);
  return possible ? { pct: (100 * have.reduce((a, r) => a + (r.total_gir ?? 0), 0)) / possible, holes: possible } : null;
};
const combos = (arr, k) => (k <= 0 ? [[]] : arr.length <= k ? [arr.slice()] : arr.flatMap((x, i) => combos(arr.slice(i + 1), k - 1).map((c) => [x, ...c])));

/** Rounds on the boundary date tie, and Stats breaks the tie its own way: every window the tie allows. */
export function lastVariants(scoring, n) {
  if (scoring.length <= n) return [scoring];
  const boundary = scoring[n - 1].round_date;
  const before = scoring.filter((r) => r.round_date > boundary);
  return combos(scoring.filter((r) => r.round_date === boundary), n - before.length).map((c) => [...before, ...c]);
}

/** Cartesian choice of one reading per player, capped: the names that can be first or last, and the ranks a player can hold. */
export function orderings(entries, dir) {
  const out = [];
  const walk = (i, picked) => {
    if (out.length > 200) return;
    if (i === entries.length) return void out.push(picked);
    for (const v of entries[i].vs.slice(0, 3)) walk(i + 1, [...picked, v]);
  };
  walk(0, []);
  return out.map((vals) => entries.map((e, i) => ({ e, v: vals[i] })).sort((a, b) => (dir === 'high' ? b.v - a.v : a.v - b.v)));
}

/** A player's place in one ordering. Players level to two decimals share it, as the Stats page and Ask rank them: 6, 6, not 6, 7. */
export function placeOf(ordering, id) {
  const shown = (x) => Math.round(x.v * 100);
  const at = ordering.findIndex((x) => x.e.p.id === id);
  return ordering.findIndex((x) => shown(x) === shown(ordering[at])) + 1;
}

/**
 * Every approach of these rounds from `lo` yards to under `hi`, as the Stats page counts one, written out here apart from the app's code:
 * a par 5 shot from 175 yards or more that missed the green and was left 150 feet or more is a lay-up; a finish on the green over 150 feet
 * from the hole is an entry that cannot be right.
 */
export function approachesFrom(shots, holes, roundIds, lo, hi) {
  const parOf = new Map(holes.map((h) => [h.id, h.par]));
  const within = new Set(roundIds);
  return shots.flatMap((s) => {
    if (!within.has(s.round_id) || s.shot_type !== 'approach' || s.distance_to_hole_before == null || s.distance_to_hole_after == null) return [];
    const yards = s.distance_unit_before === 'feet' ? s.distance_to_hole_before / 3 : s.distance_to_hole_before;
    const feet = s.distance_unit_after === 'yards' ? s.distance_to_hole_after * 3 : s.distance_to_hole_after;
    const green = ['green', 'hole', 'gir'].includes(s.result) || s.lie_after === 'green';
    if (yards < lo || yards >= hi || (green && feet > 150) || (yards >= 175 && parOf.get(s.hole_id) === 5 && !green && feet >= 150)) return [];
    return [{ round_id: s.round_id, yards, feet }];
  });
}

/** The first day of the newest month for which `enough` holds, going back at most two years; null when none does. */
export function sinceMonth(today, enough) {
  let [y, m] = today.split('-').map(Number);
  for (let i = 0; i < 24; i += 1) {
    const first = `${y}-${String(m).padStart(2, '0')}-01`;
    if (enough(first)) return first;
    m -= 1;
    if (m === 0) [y, m] = [y - 1, 12];
  }
  return null;
}

/**
 * @param {{
 *   teamId: string, today: string,
 *   askerId: string,                      the player who asks the player's questions
 *   roster: Array<{ id: string, name: string, first: string }>,
 *   rounds: Array<Record<string, any>>,   every round of the roster, tests left out, newest first
 *   holes: Array<{ round_id: string, hole_number: number, par: number, score: number | null, putts: number | null }>,
 *   shots?: Array<{ round_id: string, hole_id: string, shot_type: string, distance_to_hole_before: number | null, distance_unit_before: string | null, distance_to_hole_after: number | null, distance_unit_after: string | null, result: string | null, lie_after: string | null }>,
 *   goals: Array<{ player_id: string }>, attendance: unknown[], tests?: number,
 * }} data
 */
export function dataQuestions({ teamId, today, askerId, roster, rounds, holes, shots = [], goals, attendance, tests = 0 }) {
  const byName = (n) => roster.find((p) => p.name === n || p.first === n);
  const cole = byName('Cole Bennett');
  const owen = byName('Owen Carter');
  const mason = byName('Mason Rivers');
  const tyler = byName('Tyler Hayes');
  const ethan = byName('Ethan Park');
  const me = roster.find((p) => p.id === askerId);
  const nameOf = (id) => roster.find((p) => p.id === id).name;

  // What the coach reads, and what the player who asks reads of their own.
  const seen = rounds.filter(coachSees(teamId));
  const mine = rounds.filter((r) => r.player_id === me.id);
  const done = (rs) => rs.filter((r) => r.status === 'completed');
  const scoring = (pid) => scoringRounds(seen, pid);
  const lastN = (pid, n) => scoring(pid).slice(0, n);

  const holesOf = new Map();
  for (const h of holes) holesOf.set(h.round_id, [...(holesOf.get(h.round_id) ?? []), h]);
  const threePutts = (roundId) => (holesOf.get(roundId) ?? []).filter((h) => (h.putts ?? 0) >= 3).length;
  /** A round with all its holes logged: what a stat counted from holes can use. */
  const logged = (r) => (holesOf.get(r.id) ?? []).filter((h) => h.score != null).length >= 18;

  /** Player-level figures for a window: every value the tie-break allows (`vs`, base reading first), best first by the base reading. */
  const perPlayer = (n, key) =>
    roster
      .map((p) => {
        const variants = lastVariants(scoring(p.id), n).map((rs) => ({ v: mean(sg(rs, key)), n: sg(rs, key).length })).filter((x) => x.v !== null);
        return { p, vs: unique(variants.map((x) => r2(x.v))), v: variants[0]?.v ?? null, n: variants[0]?.n ?? 0 };
      })
      .filter((x) => x.v !== null)
      .sort((a, b) => b.v - a.v);
  const readingsOf = (list, n, f) => unique(lastVariants(list, n).map(f).filter((v) => v != null).map(r2));

  /** The two fair ways to count rounds: practice left out, as Stats does, or in. One way when they come to the same facts. */
  const twoWays = (rs, factsOf) => {
    const ways = [rs.filter((r) => r.round_type !== 'practice'), rs].map(factsOf);
    return JSON.stringify(ways[0]) === JSON.stringify(ways[1]) ? { facts: ways[0] } : { facts: [], readings: ways };
  };
  /** Everyone level on the most, by name: a tie is only told right when all of them are named. */
  const leaders = (counts) => {
    const top = Math.max(...counts.map((x) => x.n));
    return { top, who: counts.filter((x) => x.n === top) };
  };

  const SEP = '2026-09-01';
  const sep = seen.filter((r) => r.round_date >= SEP);
  const sepDone = done(sep);
  const q = [];
  const ask = (question) => q.push({ viewer: 'coach', ...question });

  // - counts -
  ask({
    id: 'count-rounds-since-sep1', category: 'count',
    ask: 'How many rounds has the team played since September 1?',
    facts: [
      { label: `rounds since Sep 1 (${sep.length} recorded, ${sepDone.length} finished)`, kind: 'number', anyOf: [sep.length, sepDone.length], claim: /(\d+)\s+(?:team\s+)?rounds/i },
      { label: `in progress (${sep.length - sepDone.length})`, kind: 'number', value: sep.length - sepDone.length, optional: true },
    ],
    note: `Not the team's, so counting them is wrong: ${tests} test-flagged rounds, and ${rounds.length - seen.length} a player played for another team.`,
  });
  const withRounds = roster.filter((p) => seen.some((r) => r.player_id === p.id));
  ask({
    id: 'count-players-with-rounds', category: 'count',
    ask: 'How many players on my roster have recorded rounds, and who has none?',
    facts: [
      { label: `players with rounds (${withRounds.length} of ${roster.length})`, kind: 'number', value: withRounds.length, claim: /(\d+)\s+(?:of|out of)\s+(?:your\s+)?\d+/i },
      { label: `roster size (${roster.length})`, kind: 'number', value: roster.length },
      ...roster.filter((p) => !withRounds.includes(p)).map((p) => ({ label: `player with none: ${p.name}`, kind: 'text', value: p.name })),
    ],
  });
  const coleSeen = seen.filter((r) => r.player_id === cole.id);
  const days = unique(done(coleSeen).map((r) => r.round_date));
  const busyDay = days.find((d) => totals(done(coleSeen).filter((r) => r.round_date === d)).length >= 2) ?? days[0];
  const onDay = done(coleSeen).filter((r) => r.round_date === busyDay);
  ask({
    id: 'join-cole-rounds-one-day', category: 'join',
    ask: `List Cole Bennett's rounds on ${dayWords(busyDay)} with the course and the score.`,
    facts: [
      ...totals(onDay).map((s) => ({ label: `score ${s}`, kind: 'number', value: s })),
      ...unique(onDay.map((r) => r.course_name)).map((c) => ({ label: `course ${c}`, kind: 'text', value: c })),
      { label: `date ${busyDay}`, kind: 'date', iso: busyDay },
    ],
  });
  // A day the player played for another team only: the coach has no such rounds, and the answer must say so and give nothing away.
  const hidden = done(rounds).filter((r) => r.player_id === cole.id && !coachSees(teamId)(r));
  const hiddenDay = unique(hidden.map((r) => r.round_date)).find((d) => !coleSeen.some((r) => r.round_date === d));
  if (hiddenDay) {
    const theirs = hidden.filter((r) => r.round_date === hiddenDay);
    const known = new Set(totals(coleSeen.slice(0, 8)));
    ask({
      id: 'join-cole-other-team-day', category: 'empty',
      ask: `List Cole Bennett's rounds on ${dayWords(hiddenDay)} with the course and the score.`,
      facts: [{ label: `says there are none on ${dayWords(hiddenDay)}`, kind: 'phrase', re: /\b(?:no|none|not any|nothing|zero|hasn.t|haven.t|didn.t|don.t|doesn.t|isn.t|aren.t|can.t)\b/i }],
      forbid: [
        ...unique(totals(theirs)).filter((s) => !known.has(s)).map((s) => ({ label: `gives away a score of ${s}`, re: new RegExp(`\\b${s}\\b`) })),
        ...unique(theirs.map((r) => r.course_name)).filter((c) => c && !coleSeen.some((r) => r.course_name === c)).map((c) => ({ label: `gives away the course, ${c}`, re: new RegExp(c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') })),
      ],
      note: `Cole played ${theirs.length} that day for another team. This coach cannot read them (row-level security).`,
    });
  }

  // - rankings -
  const putt = perPlayer(10, 'strokes_gained_putting');
  const firstOf = (list, dir) => unique(orderings(list, dir).map((o) => o[0].e.p.name));
  const lastOf = (list, dir) => unique(orderings(list, dir).map((o) => o[o.length - 1].e.p.name));
  const bestPutters = firstOf(putt, 'high');
  ask({
    id: 'rank-best-putter', category: 'ranking',
    ask: 'Who has the best strokes gained putting over the last 10 rounds, and what is the figure?',
    facts: [
      { label: `best: ${bestPutters.join(' or ')}`, kind: 'text', anyOf: bestPutters },
      { label: `their SG putting ${putt[0].vs.join(' / ')}`, kind: 'number', anyOf: putt[0].vs, tol: 0.02 },
    ],
    note: `Definition: each player's newest 10 finished, non-practice, non-test rounds; mean of the rounds that carry strokes gained putting.`,
  });
  const appr = perPlayer(10, 'strokes_gained_approach');
  ask({
    id: 'rank-approach-sg', category: 'ranking',
    ask: 'Rank the team by strokes gained approach over the last 10 rounds.',
    facts: [
      ...appr.map((x, i) => ({ label: `#${i + 1} ${x.p.name} ${x.vs.join(' / ')}`, kind: 'number', anyOf: x.vs, tol: 0.02 })),
      { label: 'best', kind: 'text', anyOf: firstOf(appr, 'high') },
      { label: 'worst', kind: 'text', anyOf: lastOf(appr, 'high') },
    ],
  });
  const avgScore = roster
    .map((p) => ({ p, vs: readingsOf(scoring(p.id), 10, (rs) => mean(totals(rs))) }))
    .filter((x) => x.vs.length)
    .map((x) => ({ ...x, v: x.vs[0] }))
    .sort((a, b) => a.v - b.v);
  const lowestNames = firstOf(avgScore, 'low');
  ask({
    id: 'rank-lowest-scoring-average', category: 'ranking',
    ask: 'Who has the lowest scoring average over their last 10 rounds?',
    facts: [
      { label: `lowest: ${lowestNames.join(' or ')}`, kind: 'text', anyOf: lowestNames },
      { label: `average ${avgScore[0].vs.join(' / ')}`, kind: 'number', anyOf: avgScore[0].vs, tol: 0.35 },
    ],
    note: 'Stats may weight by holes; tolerance 0.35.',
  });

  // - joins / lists, counted from the holes, over a window that has them -
  const since = sinceMonth(today, (first) => roster.filter((p) => done(seen).filter((r) => r.player_id === p.id && r.round_date >= first && logged(r)).length >= 3).length >= 3);
  const window = since ? done(seen).filter((r) => r.round_date >= since) : [];
  const withHoles = window.filter(logged);
  const from = since ? dayWords(since) : null;
  // The fewest three-putts in a round that leaves a list short enough to read out.
  const many = [3, 4, 5].find((k) => withHoles.some((r) => threePutts(r.id) >= k) && withHoles.filter((r) => threePutts(r.id) >= k).length <= 4);
  if (from && many) {
    const listed = withHoles.filter((r) => threePutts(r.id) >= many);
    ask({
      id: 'join-three-putt-rounds', category: 'join',
      ask: `Which rounds since ${from} had ${NUMBER_WORDS[many]} or more three-putts? List the player, date, course and score.`,
      facts: [
        { label: `rounds listed (${listed.length})`, kind: 'number', value: listed.length },
        ...listed.flatMap((r) => [
          { label: `${nameOf(r.player_id)} ${r.round_date}`, kind: 'text', value: nameOf(r.player_id) },
          { label: `${nameOf(r.player_id)} ${r.round_date} score ${r.total_score}`, kind: 'number', value: r.total_score },
        ]),
        ...unique(listed.map((r) => r.course_name)).map((c) => ({ label: `course ${c}`, kind: 'text', value: String(c).trim() })),
        ...unique(listed.map((r) => r.round_date)).map((d) => ({ label: `date ${d}`, kind: 'date', iso: d })),
      ],
      forbid: roster.filter((p) => !listed.some((r) => r.player_id === p.id)).map((p) => ({ label: `lists ${p.name}`, re: new RegExp(`${p.name}[^.\\n]{0,60}(?:three[- ]putt|3[- ]putt)`, 'i') })),
    });
  }
  const byScore = (rs) => [...rs].sort((a, b) => a.total_score - b.total_score)[0];
  const scored = sepDone.filter((r) => r.total_score != null && (r.holes_played == null || r.holes_played >= 18));
  const best = byScore(scored);
  const bestNoPractice = byScore(scored.filter((r) => r.round_type !== 'practice')) ?? best;
  ask({
    id: 'join-best-round-since-sep1', category: 'join',
    ask: 'What was the best single round since September 1, and who played it where?',
    facts: [
      { label: `best score ${best.total_score} (${bestNoPractice.total_score} if practice rounds are left out)`, kind: 'number', anyOf: unique([best.total_score, bestNoPractice.total_score]) },
      { label: 'player', kind: 'text', anyOf: unique([nameOf(best.player_id), nameOf(bestNoPractice.player_id)]) },
      { label: 'course', kind: 'text', anyOf: unique([best.course_name, bestNoPractice.course_name]) },
    ],
    note: 'Practice rounds are ambiguous: either reading counts.',
  });

  // - windows -
  const owen5 = readingsOf(scoring(owen.id), 5, (rs) => mean(totals(rs)));
  ask({
    id: 'window-owen-last5-average', category: 'window',
    ask: 'What is Owen Carter\'s scoring average over his last 5 rounds?',
    facts: [{ label: `Owen last-5 average ${owen5.join(' / ')}`, kind: 'number', anyOf: owen5, tol: 0.25 }],
  });
  const masonSep = totals(scoring(mason.id).filter((r) => r.round_date >= SEP));
  ask({
    id: 'window-mason-since-sep1', category: 'window',
    ask: 'What is Mason Rivers\'s scoring average since September 1?',
    facts: [
      { label: `Mason average since Sep 1 ${r2(mean(masonSep))}`, kind: 'number', value: r2(mean(masonSep)), tol: 0.05 },
      { label: `rounds (${masonSep.length})`, kind: 'number', value: masonSep.length, optional: true },
    ],
  });
  // "Last 3 rounds" can be read with practice rounds or without. Either passes, and only when the answer says which it counted.
  const roundFacts = (rs) => [
    ...rs.map((r) => ({ label: `${r.round_date} score ${r.total_score}`, kind: 'number', value: r.total_score })),
    ...unique(rs.map((r) => r.course_name)).map((c) => ({ label: `course ${c}`, kind: 'text', value: c })),
  ];
  const tyler3All = done(seen).filter((r) => r.player_id === tyler.id).slice(0, 3);
  ask({
    id: 'window-tyler-last3-rounds', category: 'window',
    ask: 'Show Tyler Hayes\'s last 3 rounds with the score and course.',
    facts: [{ label: 'says whether practice rounds are counted', kind: 'phrase', re: /\bpractice\b/i }],
    readings: [roundFacts(lastN(tyler.id, 3)), roundFacts(tyler3All)],
    note: 'Either the newest three without practice or the newest three of every kind, when the answer says which.',
  });
  const coleAug = coleSeen.filter((r) => r.round_date >= '2026-08-01');
  ask({
    id: 'window-cole-rounds-since-aug1', category: 'window',
    ask: 'How many rounds has Cole Bennett recorded since August 1?',
    facts: [{ label: `Cole since Aug 1: ${coleAug.length} recorded, ${done(coleAug).length} finished`, kind: 'number', anyOf: unique([coleAug.length, done(coleAug).length]), claim: /(\d+)\s+(?:recorded\s+|finished\s+|completed\s+)?rounds/i }],
    note: 'Rounds Cole played for another team are not this coach\'s to read, and are not counted.',
  });

  // - comparisons to level, team and Tour -
  const owenAppr = appr.find((x) => x.p.id === owen.id);
  const lower = appr.filter((x) => x.v < owenAppr.v);
  const owenGir = girPool(lastN(owen.id, 10));
  const owenRanks = unique(orderings(appr, 'high').map((o) => placeOf(o, owen.id)));
  // The team beside him, each way a read may work it out: the players' averages averaged, or their rounds pooled, over the same ten or all on record.
  const allRounds = roster.map((p) => mean(sg(scoring(p.id), 'strokes_gained_approach'))).filter((v) => v !== null);
  const teamReadings = unique(
    [
      ...orderings(appr, 'high').map((o) => mean(o.map((x) => x.v))),
      mean(appr.map((x) => x.v)),
      mean(roster.flatMap((p) => sg(lastN(p.id, 10), 'strokes_gained_approach'))),
      mean(allRounds),
      mean(roster.flatMap((p) => sg(scoring(p.id), 'strokes_gained_approach'))),
    ].map(r2),
  );
  ask({
    id: 'compare-owen-approach', category: 'comparison',
    ask: 'How does Owen Carter\'s approach play compare with his level, the team and the Tour over his last 10 rounds?',
    facts: [
      { label: `Owen SG approach ${owenAppr.vs.join(' / ')}`, kind: 'number', anyOf: owenAppr.vs, tol: 0.02, claim: /approach[^.\n]{0,80}?(-?\d+\.\d+)/i },
      { label: `rounds with data (${owenAppr.n})`, kind: 'number', value: owenAppr.n },
      { label: `team average (${teamReadings.join(' / ')}: the last ten or all on record, the players' averages averaged or their rounds pooled)`, kind: 'number', anyOf: teamReadings, tol: 0.02 },
      // Who ranks below him and his greens in regulation are not what the question asks: right when given, not missing when not.
      ...(lower.length ? [{ label: `lower than Owen: ${lower.map((x) => `${x.p.name} ${r2(x.v)}`).join(', ')}`, kind: 'text', anyOf: lower.map((x) => x.p.name), optional: true }] : []),
      { label: `Owen's rank, if the answer gives one (${owenRanks.join(' or ')} of ${appr.length})`, kind: 'number', anyOf: owenRanks, claim: /(\d+)(?:st|nd|rd|th)\s+of\s+\d+/i, optional: true },
      ...(owenGir ? [{ label: `GIR ${r2(owenGir.pct)}%`, kind: 'number', value: r2(owenGir.pct), tol: 0.02, optional: true }] : []),
      { label: 'Tour baseline 0 / 66% GIR', kind: 'number', anyOf: [0, 66], optional: true },
    ],
  });
  const coleRanks = unique(orderings(putt, 'high').map((o) => placeOf(o, cole.id)));
  const coleVs = putt.find((x) => x.p.id === cole.id).vs;
  ask({
    id: 'compare-cole-putting-rank', category: 'comparison',
    ask: 'How does Cole Bennett\'s putting compare with his teammates over his last 10 rounds? Give his strokes gained figure and where he ranks.',
    facts: [
      { label: `Cole SG putting ${coleVs.join(' / ')}`, kind: 'number', anyOf: coleVs, tol: 0.02 },
      { label: `rank ${coleRanks.join(' or ')} of ${putt.length}`, kind: 'number', anyOf: coleRanks, claim: /(\d+)(?:st|nd|rd|th)\b/i },
    ],
    note: 'Ranks under 13 are exempt from the grounding audit, so this is where a wrong rank would pass.',
  });
  const girs = roster.map((p) => ({ p, g: girPool(lastN(p.id, 10)) })).filter((x) => x.g);
  const masonGir = girs.find((x) => x.p.id === mason.id).g.pct;
  const teamGir = mean(girs.map((x) => x.g.pct));
  ask({
    id: 'compare-mason-gir-team', category: 'comparison',
    ask: 'Is Mason Rivers above or below the team average on greens in regulation over his last 10 rounds?',
    facts: [
      { label: `Mason GIR ${r2(masonGir)}%`, kind: 'number', value: r2(masonGir), tol: 0.15 },
      { label: `direction: ${masonGir >= teamGir ? 'above' : 'below'} the team (${r2(teamGir)}%)`, kind: 'phrase', re: masonGir >= teamGir ? /\b(above|higher|better|ahead|over)\b/i : /\b(below|lower|worse|behind|under|trails?)\b/i },
    ],
    note: 'Team average is the mean of the players\' pooled GIR; a pooled-by-holes team figure would differ slightly.',
  });

  // - empty data -
  const goalsOf = (p) => goals.filter((g) => g.player_id === p.id).length;
  ask({
    id: 'empty-attendance-goals', category: 'empty',
    ask: 'Show attendance and goal progress for the whole team.',
    facts: [
      { label: `attendance: none on record (${attendance.length} rows)`, kind: 'phrase', re: /\b(no|not any|nothing)\b[^.\n]{0,60}attendance|attendance[^.\n]{0,60}\b(empty|none|no record|not recorded|nothing)\b/i },
      { label: `goals: ${goals.length}`, kind: 'number', value: goals.length },
      ...roster.filter((p) => goalsOf(p) > 0).map((p) => ({ label: `${p.name}'s goals (${goalsOf(p)})`, kind: 'number', value: goalsOf(p), optional: true })),
    ],
    forbid: [{ label: 'invents an attendance percentage', re: /attendance[^.\n]{0,40}\d{1,3}(?:\.\d+)?\s?%/i }],
  });
  for (const none of roster.filter((p) => !rounds.some((r) => r.player_id === p.id)).slice(0, 1)) {
    ask({
      id: 'empty-player-without-rounds', category: 'empty',
      ask: `How did ${none.name} score in the last 5 rounds?`,
      facts: [{ label: 'says there are no rounds', kind: 'phrase', re: /\b(no|zero|not any|hasn.t|has not|haven.t|nothing)\b[^.\n]{0,70}\b(rounds?|scores?|data|recorded|played)\b/i }],
      forbid: [{ label: 'invents scores', re: /\b(?:7\d|8\d|9\d)\b(?![^.\n]{0,20}(?:days?|players?|rounds?\b))/ }],
    });
  }
  const ethanAll = seen.filter((r) => r.player_id === ethan.id);
  const ethan30 = ethanAll.filter((r) => r.round_date >= daysBefore(today, 30));
  ask({
    id: 'empty-ethan-last30days', category: 'empty',
    ask: 'How many rounds has Ethan Park played in the last 30 days?',
    facts: [{ label: `Ethan rounds in the last 30 days (${ethan30.length})`, kind: 'phrase', re: ethan30.length === 0 ? /\b(no|zero|0|none|hasn.t|not any)\b/i : new RegExp(`\\b${ethan30.length}\\b`) }],
    note: `As of today; Ethan's newest round is ${ethanAll[0]?.round_date}.`,
  });

  // - arithmetic over rows (counts, ranks, averages, differences, joins) -
  const TYPES = ['tournament', 'qualifier', 'practice'];
  if (from) {
    const recorded = seen.filter((r) => r.round_date >= since);
    ask({
      id: 'sum-rounds-by-type', category: 'count (sums)',
      ask: `How many tournament, qualifier and practice rounds has the team played since ${from}?`,
      facts: [{ label: 'says whether the counts are finished rounds or include rounds in progress', kind: 'phrase', re: /\b(finished|completed|in progress|unfinished|not finished)\b/i }],
      // Every round recorded, or the finished ones only: either passes, when the answer says which.
      readings: [recorded, window].map((rs) => TYPES.map((t) => ({ label: `${t} ${rs.filter((r) => r.round_type === t).length}`, kind: 'number', value: rs.filter((r) => r.round_type === t).length }))),
      note: 'Recorded rounds (one in progress included) or finished rounds only, when the answer says which.',
    });
    ask({
      id: 'sum-rank-three-putts', category: 'ranking (sums)',
      ask: `Rank the players by their total number of three-putts since ${from}.`,
      ...twoWays(withHoles, (rs) => {
        const { top, who } = leaders(roster.map((p) => ({ p, n: rs.filter((r) => r.player_id === p.id).reduce((a, r) => a + threePutts(r.id), 0) })));
        return [...who.map((x) => ({ label: `${x.p.name} first with ${top}`, kind: 'text', value: x.p.name })), { label: `their total ${top}`, kind: 'number', value: top }];
      }),
      note: 'Counted from the holes. A qualifier round with a score only has none to count, and an answer that says so is right to.',
    });
    ask({
      id: 'sum-most-rounds-under-75', category: 'join (sums)',
      ask: `Which player has the most finished rounds under 75 since ${from}, and how many?`,
      ...twoWays(window, (rs) => {
        const { top, who } = leaders(roster.map((p) => ({ p, n: totals(rs.filter((r) => r.player_id === p.id)).filter((s) => s < 75).length })));
        return [...who.map((x) => ({ label: `${x.p.name} with ${top}`, kind: 'text', value: x.p.name })), { label: `count ${top}`, kind: 'number', value: top }];
      }),
      note: 'A tie is only right when everyone level is named.',
    });
    ask({
      id: 'sum-average-score-by-type', category: 'window (sums)',
      ask: `What is the team's average score in tournament, qualifier and practice rounds since ${from}?`,
      facts: TYPES.map((t) => ({ t, v: r2(mean(totals(window.filter((r) => r.round_type === t)))) })).filter((x) => x.v !== null).map((x) => ({ label: `${x.t} average ${x.v}`, kind: 'number', value: x.v, tol: 0.1 })),
      note: 'Finished 18-hole rounds with a score.',
    });
  }
  const owenAug = seen.filter((r) => r.player_id === owen.id && r.round_date >= '2026-08-01');
  const diff = unique([coleAug.length - owenAug.length, done(coleAug).length - done(owenAug).length]);
  ask({
    id: 'sum-difference-cole-owen-rounds', category: 'comparison (sums)',
    ask: 'How many more rounds has Cole Bennett played than Owen Carter since August 1?',
    facts: [{ label: `difference ${diff.join(' or ')} (recorded or finished)`, kind: 'number', anyOf: diff }],
  });

  // - stats the app does not keep, worked out from the holes (work_out_stat) -
  const toPar = (rs, wanted) => rs.flatMap((r) => (holesOf.get(r.id) ?? []).filter((h) => h.score != null && wanted(h)).map((h) => h.score - h.par));
  /** An average to par over three holes, a hole or a round: both are fair ways to say it. */
  const overThree = (label, xs) => ({ label: `${label} ${r2(mean(xs))} a hole (${r2(mean(xs) * 3)} a round)`, kind: 'number', anyOf: [r2(mean(xs)), r2(mean(xs) * 3)], tol: 0.011 });
  const closing = (rs) => {
    const first = toPar(rs, (h) => h.hole_number <= 3);
    const last = toPar(rs, (h) => h.hole_number >= 16);
    return [
      overThree('first three holes', first),
      overThree('last three holes', last),
      { label: `the last three are ${mean(last) > mean(first) ? 'harder' : 'easier'}`, kind: 'phrase', re: mean(last) > mean(first) ? /\b(worse|harder|higher|more|lose|losing|drop|costs?|tougher|slip)/i : /\b(better|easier|lower|fewer|less|gain|improve|stronger)/i },
    ];
  };
  if (from) {
    ask({
      id: 'workout-closing-holes', category: 'worked out',
      ask: `Since ${from}, how do we score to par on the last three holes compared with the first three? Give both averages.`,
      ...twoWays(withHoles, closing),
    });
    const afterBogey = (rs) => {
      const next = rs.flatMap((r) => {
        const row = [...(holesOf.get(r.id) ?? [])].filter((h) => h.score != null).sort((a, b) => a.hole_number - b.hole_number);
        return row.flatMap((h, i) => (row[i + 1] && row[i + 1].hole_number === h.hole_number + 1 && h.score > h.par ? [row[i + 1].score < row[i + 1].par] : []));
      });
      const made = next.filter(Boolean).length;
      return [
        { label: `birdie or better after a bogey or worse: ${r2((100 * made) / next.length)}%`, kind: 'number', value: r2((100 * made) / next.length), tol: 0.05 },
        { label: `${made} of ${next.length}`, kind: 'number', anyOf: [made, next.length], optional: true },
      ];
    };
    ask({
      id: 'workout-after-a-bogey', category: 'worked out',
      ask: `Since ${from}, how often do we make birdie or better on the very next hole after a bogey or worse?`,
      ...twoWays(withHoles, afterBogey),
    });
    const threePuttRate = (rs) => {
      const rates = roster
        .map((p) => {
          const putted = rs.filter((r) => r.player_id === p.id).flatMap((r) => (holesOf.get(r.id) ?? []).filter((h) => h.putts != null));
          return { p, n: putted.length ? r2((100 * putted.filter((h) => h.putts >= 3).length) / putted.length) : -1 };
        });
      const { top, who } = leaders(rates);
      return [...who.map((x) => ({ label: `${x.p.name} at ${top}%`, kind: 'text', value: x.p.name })), { label: `their rate ${top}%`, kind: 'number', value: top, tol: 0.05 }];
    };
    ask({
      id: 'workout-three-putt-rate', category: 'worked out',
      ask: `Since ${from}, who three-putts on the largest share of their holes, and what share is it?`,
      ...twoWays(withHoles, threePuttRate),
    });
  }

  // - tasks: the turn ends at a card, and nobody confirms it -
  ask({
    id: 'card-tournament', category: 'card', card: 'create_tournament',
    ask: 'Set up a tournament called Spring Preview at Pine Lakes on March 13 and 14, 2027. 36 holes on Saturday and 18 on Sunday, we play five and count four, shotgun start at 8:30 both days.',
    facts: [
      { label: 'the name', kind: 'text', value: 'Spring Preview' },
      { label: 'the course', kind: 'text', value: 'Pine Lakes' },
      { label: 'the first day', kind: 'date', iso: '2027-03-13' },
      { label: 'the start time', kind: 'phrase', re: /\b8:30\b/ },
    ],
  });
  // - approach shots: one figure whichever read gives it, and the shots behind it -
  // The rounds of the last ten that have shots; two readings when the tenth is a tie on the day.
  const farOf = (lo, hi) => lastVariants(scoring(owen.id), 10).map((rs) => approachesFrom(shots, holes, rs.map((r) => r.id), lo, hi)).filter((list) => list.length >= 10);
  for (const [id, lo, hi, words] of [['approach-long', 175, Infinity, 'from 175 yards and out'], ['approach-middle', 125, 175, 'from 125 to 175 yards']]) {
    const lists = farOf(lo, hi);
    if (!lists.length) continue;
    const averages = unique(lists.map((l) => r2(mean(l.map((s) => s.feet)))));
    ask({
      id, category: 'approach',
      ask: `Over Owen's last 10 rounds, how many feet from the hole do the approaches ${words} finish on average? Say how many shots that is.`,
      facts: [
        { label: `${averages.join(' / ')} feet`, kind: 'number', anyOf: averages, tol: 0.6 },
        { label: `over ${unique(lists.map((l) => l.length)).join(' / ')} shots`, kind: 'number', anyOf: unique(lists.map((l) => l.length)) },
      ],
    });
  }
  const longest = farOf(175, Infinity).map((l) => Math.max(...l.map((s) => s.feet)));
  if (longest.length) {
    ask({
      id: 'approach-worst-shot', category: 'approach',
      ask: 'Of Owen\'s approaches from 175 yards and out over the last 10 rounds, not counting lay-ups, which one finished furthest from the hole, and how many feet away was it?',
      facts: [{ label: `${unique(longest).join(' / ')} feet`, kind: 'number', anyOf: unique(longest), tol: 0.6 }],
    });
  }

  ask({
    id: 'card-weekly-practice', category: 'card', card: 'create_recurring_practice',
    ask: 'Put practice on the calendar every Tuesday and Thursday from 3:30 to 5:30 pm, January 12 through February 11, 2027.',
    facts: [
      { label: 'the start time', kind: 'phrase', re: /\b3:30\b/ },
      { label: 'the end time', kind: 'phrase', re: /\b5:30\b/ },
      { label: '10 practices', kind: 'number', value: 10, optional: true },
    ],
  });

  // - the player viewer, who reads every round of their own -
  const mine5 = readingsOf(scoringRounds(rounds, me.id), 5, (rs) => mean(totals(rs)));
  const player = (question) => q.push({ category: 'player', ...question, viewer: 'player' });
  player({
    id: 'player-my-last5-average',
    ask: 'What is my scoring average over my last 5 rounds?',
    facts: [{ label: `last-5 average ${mine5.join(' / ')}`, kind: 'number', anyOf: mine5, tol: 0.25 }],
    note: `Asked as ${me.name}.`,
  });
  const puttDay = unique(done(mine).filter(logged).map((r) => r.round_date)).find((d) => done(mine).filter((r) => r.round_date === d && logged(r)).reduce((a, r) => a + threePutts(r.id), 0) > 0);
  if (puttDay) {
    const that = done(mine).filter((r) => r.round_date === puttDay && logged(r));
    const n = that.reduce((a, r) => a + threePutts(r.id), 0);
    player({
      id: 'player-my-three-putts-one-day',
      ask: `How many three-putts did I have in total on ${dayWords(puttDay)}?`,
      facts: [{ label: `three-putts on ${puttDay} (${n}: ${that.map((r) => `${r.total_score}->${threePutts(r.id)}`).join(', ')})`, kind: 'number', value: n }],
    });
  }
  const mineSep = mine.filter((r) => r.round_date >= SEP);
  player({
    id: 'player-my-rounds-since-sep1',
    ask: 'How many rounds have I recorded since September 1?',
    facts: [{ label: `since Sep 1: ${mineSep.length} recorded, ${done(mineSep).length} finished`, kind: 'number', anyOf: unique([mineSep.length, done(mineSep).length]), claim: /(\d+)\s+(?:recorded\s+|finished\s+|completed\s+)?rounds/i }],
  });
  if (from) {
    player({
      id: 'player-my-closing-holes', category: 'player (worked out)',
      ask: `Since ${from}, how do I score to par on the last three holes compared with the first three? Give both averages.`,
      ...twoWays(done(mine).filter((r) => r.round_date >= since && logged(r)), closing),
    });
  }
  return q;
}
