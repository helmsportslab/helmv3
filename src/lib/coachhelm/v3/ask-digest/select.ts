/**
 * CoachHelm Ask digests: which lines a finished event gets, in the template's words.
 *
 * Pure: the figures come in computed (`DigestEventFigures`), the lines go out with every figure they print listed beside them, so the
 * model's wording can be checked against the template line by line (`wording.ts`). These words are also the fallback: when the model is
 * off, over the day's cap, refuses, or writes a line that fails the check, the line reads as written here.
 *
 * A player is compared with their own season and the team only (owner rule): no other benchmark exists in the input.
 */
import { DIGEST_MAX_LINES, type DigestEventFigures, type DigestLine, type DigestLegs, type DigestPlayer } from './types';

/** A gap smaller than this between a player's event and season scoring is noise over two or three rounds, not news. */
export const SCORING_GAP_MIN = 1.0;
/** The smallest strokes-gained swing per round worth a line. */
export const SG_SWING_MIN = 0.5;
/** A player's season needs this many rounds before "their season level" means anything (Stats' strokes-gained floor). */
export const SEASON_ROUNDS_MIN = 3;

const MINUS = '−';

/** One decimal, with the typographic minus Clubhouse prints. */
export function fixed1(n: number): string {
  const s = Math.abs(n).toFixed(1);
  return n < 0 && s !== '0.0' ? `${MINUS}${s}` : s;
}

/** A signed figure: +1.9, −0.6, 0.0. */
export function signed1(n: number): string {
  const s = Math.abs(n).toFixed(1);
  if (s === '0.0') return s;
  return n < 0 ? `${MINUS}${s}` : `+${s}`;
}

/** To par: E, +3, −4. */
export function toParText(n: number): string {
  if (n === 0) return 'E';
  return n < 0 ? `${MINUS}${Math.abs(n)}` : `+${n}`;
}

const LEG_WORD: Record<keyof DigestLegs, string> = { tee: 'off the tee', approach: 'approach', around: 'around the green', putting: 'putting' };

function comparable(p: DigestPlayer): boolean {
  return p.event.scoring != null && p.season.scoring != null && p.event.rounds > 0 && p.season.rounds >= SEASON_ROUNDS_MIN;
}

/** The leg that moved most between the season and the event, when both sides have it. */
function biggestLeg(p: DigestPlayer): { leg: keyof DigestLegs; diff: number } | null {
  let best: { leg: keyof DigestLegs; diff: number } | null = null;
  for (const leg of Object.keys(LEG_WORD) as Array<keyof DigestLegs>) {
    const e = p.event.legs[leg];
    const s = p.season.legs[leg];
    if (e == null || s == null) continue;
    const diff = e - s;
    if (!best || Math.abs(diff) > Math.abs(best.diff)) best = { leg, diff };
  }
  return best;
}

function scoringLine(p: DigestPlayer, kind: 'above' | 'below', eventName: string): DigestLine {
  const here = fixed1(p.event.scoring!);
  const season = fixed1(p.season.scoring!);
  const gap = Math.abs(p.event.scoring! - p.season.scoring!).toFixed(1);
  const better = kind === 'above';
  return {
    id: kind,
    kind,
    playerId: p.id,
    first: p.first,
    text: `${p.first}: ${here} a round here against a season average of ${season} (${gap} ${better ? 'better' : 'worse'}).`,
    question: better
      ? `What went right for ${p.name} at the ${eventName} compared with their season?`
      : `What went wrong for ${p.name} at the ${eventName} compared with their season?`,
    figures: [here, season, gap],
  };
}

function sgLine(p: DigestPlayer, eventName: string): DigestLine | null {
  if (p.event.sg == null || p.season.sg == null || p.event.sgRounds < 1 || p.season.sgRounds < SEASON_ROUNDS_MIN) return null;
  const diff = p.event.sg - p.season.sg;
  if (Math.abs(diff) < SG_SWING_MIN) return null;
  const swing = signed1(diff);
  const leg = biggestLeg(p);
  const legPart = leg && Math.abs(leg.diff) >= 0.1 ? `, most of it ${LEG_WORD[leg.leg]} (${signed1(leg.diff)})` : '';
  return {
    id: 'sg',
    kind: 'sg',
    playerId: p.id,
    first: p.first,
    text: `Biggest strokes-gained swing: ${p.first}, ${swing} a round against their season${legPart}.`,
    question: `Break down ${p.name}'s strokes gained at the ${eventName} against their season.`,
    figures: legPart && leg ? [swing, signed1(leg.diff)] : [swing],
  };
}

function qualifierLines(f: DigestEventFigures): DigestLine[] {
  const q = f.qualifier;
  if (!q) return [];
  const out: DigestLine[] = [];
  if (!q.confirmed && q.inside.length > 0) {
    const names = q.inside.map((p) => p.first);
    const list = names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
    const places = String(q.inside.length);
    const picks = String(q.picks);
    const picksPart = q.picks > 0 ? `; ${picks} coach's ${q.picks === 1 ? 'pick is' : 'picks are'} open` : '';
    out.push({
      id: 'qualifier',
      kind: 'qualifier',
      playerIds: q.inside.map((p) => p.playerId),
      text: `Squad not confirmed: ${list} hold the ${places} ${q.inside.length === 1 ? 'place' : 'places'} on score${picksPart}.`,
      question: q.picks > 0 ? `Who should I pick for the open spots after the ${f.eventName}?` : `Is there anything I should check before I confirm the squad for the ${f.eventName}?`,
      figures: q.picks > 0 ? [places, picks] : [places],
    });
  }
  if (q.bubble && q.bubble.strokes > 0) {
    const strokes = String(q.bubble.strokes);
    out.push({
      id: 'bubble',
      kind: 'bubble',
      playerId: q.bubble.playerId,
      first: q.bubble.first,
      text: `${q.bubble.first} missed a place on score by ${strokes} ${q.bubble.strokes === 1 ? 'stroke' : 'strokes'}.`,
      question: `Where did ${q.bubble.name} lose the strokes that cost a place in the ${f.eventName}?`,
      figures: [strokes],
    });
  }
  return out;
}

function roundLine(f: DigestEventFigures): DigestLine | null {
  const b = f.bestRound;
  if (!b) return null;
  const total = String(b.total);
  const par = toParText(b.toPar);
  const round = String(b.round);
  return {
    id: 'round',
    kind: 'round',
    playerId: b.playerId,
    first: b.first,
    text: `Round of the ${f.kind === 'qualifier' ? 'qualifier' : 'event'}: ${b.first}'s ${total} (${par}) in round ${round}.`,
    question: `Walk me through ${b.name}'s round ${round} at the ${f.eventName}.`,
    figures: [total, par, round],
  };
}

function holeLine(f: DigestEventFigures): DigestLine | null {
  const h = f.swingHole;
  if (!h || h.toPar === 0) return null;
  const hole = String(h.hole);
  const par = toParText(h.toPar);
  return {
    id: 'hole',
    kind: 'hole',
    text: h.toPar > 0 ? `Hole ${hole} cost the team most: ${par} over the event.` : `Hole ${hole} was the team's best: ${par} over the event.`,
    question: `What happened on hole ${hole} at the ${f.eventName}?`,
    figures: [hole, par],
  };
}

function teamLine(f: DigestEventFigures): DigestLine | null {
  const { event, season, players } = f.team;
  if (event == null || season == null || players < 2) return null;
  const here = fixed1(event);
  const avg = fixed1(season);
  const n = String(players);
  return {
    id: 'team',
    kind: 'team',
    text: `The ${n} who played: ${here} a round here against ${avg} over their season.`,
    question: `How did the team's scoring at the ${f.eventName} compare with our season, and where did it come from?`,
    figures: [n, here, avg],
  };
}

/**
 * The digest's lines, most actionable first: the qualifier's outcome, who played above and below their own season, the biggest
 * strokes-gained swing, the round of the event, the swing hole, the team. At most `DIGEST_MAX_LINES`; an event with little data gets
 * fewer lines, never filler.
 */
export function selectDigestLines(f: DigestEventFigures): DigestLine[] {
  const lines: DigestLine[] = [...qualifierLines(f)];

  const scored = f.players.filter(comparable).map((p) => ({ p, diff: p.season.scoring! - p.event.scoring! }));
  const above = scored.filter((s) => s.diff >= SCORING_GAP_MIN).sort((a, b) => b.diff - a.diff)[0];
  const below = scored.filter((s) => -s.diff >= SCORING_GAP_MIN).sort((a, b) => a.diff - b.diff)[0];
  if (above) lines.push(scoringLine(above.p, 'above', f.eventName));
  if (below) lines.push(scoringLine(below.p, 'below', f.eventName));

  const sg = f.players
    .map((p) => sgLine(p, f.eventName))
    .filter((l): l is DigestLine => l !== null)
    .sort((a, b) => Math.abs(parseSigned(b.figures[0]!)) - Math.abs(parseSigned(a.figures[0]!)))[0];
  if (sg) lines.push(sg);

  for (const l of [roundLine(f), holeLine(f), teamLine(f)]) if (l) lines.push(l);
  return lines.slice(0, DIGEST_MAX_LINES);
}

/** Reads a figure this file printed back as a number (the typographic minus included). */
export function parseSigned(s: string): number {
  return Number(s.replace(MINUS, '-').replace('+', ''));
}
