import type { UIMessage } from 'ai';
import { describe, expect, it } from 'vitest';
import {
  ASK_EV_EMPTY,
  ASK_EV_FAILED,
  ASK_EV_JONAH,
  ASK_EV_PARTIAL,
  ASK_EV_RANKING,
  ASK_EV_SLOPE,
  ASK_MSGS_ABANDONED,
  ASK_MSGS_ACTION,
  ASK_MSGS_ANSWER,
  ASK_MSGS_CANCELLED,
  ASK_MSGS_CONFIRMED,
  ASK_MSGS_RECEIPT,
  ASK_MSGS_RECEIPT_FAILED,
  ASK_MSGS_REJECTED,
  ASK_PROPOSAL,
  ASK_RECEIPT_DONE,
  ASK_FOCUS_JONAH,
} from '../preview/fixtures-ask-thread';
import {
  REJECTED_TURN_NOTE,
  SMALL_SAMPLE_MAX,
  buildEvidencePanel,
  buildTurns,
  detailTable,
  evidenceAvailable,
  evidenceBlocks,
  failedAnswerChangedNothing,
  followUpsFor,
  formatValue,
  pairProposals,
  parseProse,
  pendingApproval,
  splitAtMentions,
  splitInline,
  stepLabel,
  type AskAssistantTurn, measurementTable, rankRows } from '../data/coachhelm-chat-thread';

/** Ask CoachHelm (P013), the conversation's pure steps: what a thread of message parts means on screen. */

const asst = (turns: ReturnType<typeof buildTurns>, i = -1): AskAssistantTurn => {
  const t = turns.at(i);
  if (!t || t.role !== 'assistant') throw new Error('not an assistant turn');
  return t;
};
const parts = (m: UIMessage) => (m as unknown as { parts: Array<Record<string, unknown>> }).parts;
const tool = (toolCallId: string, approvalId: string, state: string, approved?: boolean) => ({
  type: 'tool-create_focus_area',
  toolCallId,
  state,
  input: {},
  approval: approved === undefined ? { id: approvalId } : { id: approvalId, approved },
});
const proposal = (key: string, label: string) => ({ type: 'data-action-proposal', id: `proposal-${key}`, data: { ...ASK_PROPOSAL, idempotency_key: key, affects: [{ kind: 'player', id: `p-${label}`, label }] } });
const msg = (id: string, role: 'user' | 'assistant', ps: unknown[]) => ({ id, role, parts: ps }) as unknown as UIMessage;

describe('pendingApproval: the action the coach still has to answer', () => {
  it('returns the approval id, never the tool-call id, with the action it is for', () => {
    expect(pendingApproval(ASK_MSGS_ACTION)).toEqual({ approvalId: 'approval-1', tool: 'create_focus_area', action: 'Create focus area' });
  });
  it('is null once the coach answered it', () => {
    expect(pendingApproval(ASK_MSGS_CONFIRMED)).toBeNull();
    expect(pendingApproval(ASK_MSGS_CANCELLED)).toBeNull();
  });
  it('is null when the thread moved past it, and when the last message is the coach', () => {
    expect(pendingApproval(ASK_MSGS_ABANDONED)).toBeNull();
    expect(pendingApproval([...ASK_MSGS_ACTION, msg('u9', 'user', [{ type: 'text', text: 'hi' }])])).toBeNull();
    expect(pendingApproval([])).toBeNull();
  });
  it('an approval-requested part with no approval id cannot be answered, so it does not block', () => {
    expect(pendingApproval([msg('a', 'assistant', [{ type: 'tool-create_task', state: 'approval-requested' }])])).toBeNull();
  });
  it('falls back to a plain name for the action when no proposal card came', () => {
    const only = msg('a', 'assistant', [{ type: 'tool-create_task', toolCallId: 'c', state: 'approval-requested', approval: { id: 'ap' } }]);
    expect(pendingApproval([only])).toEqual({ approvalId: 'ap', tool: 'create_task', action: 'Assign task' });
  });
});

describe('pairProposals: each card with its own approval', () => {
  const two = msg('a', 'assistant', [tool('c1', 'ap-1', 'approval-responded', true), proposal('k1', 'Jonah'), tool('c2', 'ap-2', 'approval-requested'), proposal('k2', 'Eli')]);
  it('two proposals of one tool are not crossed: the n-th card takes the n-th part', () => {
    const paired = pairProposals(parts(two) as never, { isLast: true, busy: false });
    const views = [...paired.values()];
    expect(views.map((v) => [v.key, v.approvalId, v.status])).toEqual([
      ['k1', 'ap-1', 'confirmed'],
      ['k2', 'ap-2', 'live'],
    ]);
  });
  it('a card in a turn that is not the last has no live approval: it is abandoned, nothing was created', () => {
    const views = [...pairProposals(parts(two) as never, { isLast: false, busy: false }).values()];
    expect(views.map((v) => v.status)).toEqual(['confirmed', 'abandoned']);
  });
  it('a card that arrived before its approval waits while the turn streams, and is abandoned when it does not', () => {
    const card = msg('a', 'assistant', [proposal('k1', 'Jonah')]);
    expect([...pairProposals(parts(card) as never, { isLast: true, busy: true }).values()][0]?.status).toBe('preparing');
    expect([...pairProposals(parts(card) as never, { isLast: true, busy: false }).values()][0]?.status).toBe('abandoned');
  });
  it('a denial is cancelled; a receipt says confirmed even if the approval part is gone (a reload)', () => {
    const denied = msg('a', 'assistant', [tool('c1', 'ap-1', 'approval-responded', false), proposal('k1', 'Jonah')]);
    expect([...pairProposals(parts(denied) as never, { isLast: true, busy: false }).values()][0]?.status).toBe('cancelled');
    const reloaded = msg('a', 'assistant', [proposal('k1', 'Jonah'), { type: 'data-action-receipt', id: 'receipt-k1', data: ASK_RECEIPT_DONE }]);
    const v = [...pairProposals(parts(reloaded) as never, { isLast: false, busy: false }).values()][0];
    expect(v?.status).toBe('confirmed');
    expect(v?.receipt?.status).toBe('completed');
  });
});

describe('buildTurns: a thread as it is drawn', () => {
  it("strips the visible [Context: ...] prefix from the coach's line, and skips a turn with no text", () => {
    const turns = buildTurns([msg('u', 'user', [{ type: 'text', text: '[Context: player Jonah]\nWhy is he missing putts?' }]), msg('u2', 'user', [{ type: 'text', text: '  ' }])], { busy: false });
    expect(turns).toEqual([{ role: 'user', id: 'u', text: 'Why is he missing putts?' }]);
  });
  it('steps come from data-progress; a raw tool name is never shown', () => {
    expect(stepLabel('get_player_metrics')).toBe('Working');
    expect(stepLabel('Reading your roster')).toBe('Reading your roster');
    expect(stepLabel(undefined)).toBe('Working');
    const t = asst(buildTurns(ASK_MSGS_ANSWER, { busy: false }));
    expect(t.steps.map((s) => s.label)).toEqual(['Reading your roster', 'Reading the last 38 recorded rounds', 'Comparing putting by distance', 'Ranking the team']);
  });
  it('the first text block is the takeaway; later ones are body; Copy gets plain text without bold markers', () => {
    const t = asst(buildTurns(ASK_MSGS_ANSWER, { busy: false }));
    const texts = t.blocks.filter((b) => b.kind === 'text');
    expect(texts.map((b) => b.kind === 'text' && b.lead)).toEqual([true, false, false]);
    expect(t.answerText).toContain('Most of it is downhill putts from 4 to 6 feet.');
    expect(t.answerText).not.toContain('**');
  });
  it('a rejected turn keeps its note and its action cards, and hides its prose and evidence', () => {
    const t = asst(buildTurns(ASK_MSGS_REJECTED, { busy: false }));
    expect(t.note).toBe(REJECTED_TURN_NOTE);
    expect(t.blocks.map((b) => b.kind)).toEqual(['proposal']);
    expect(t.envelopes).toEqual([]);
    expect(t.answerText).toBe(t.note);
  });
  it('a rejected turn keeps its steps (they fold above the note) and still hides what it claimed', () => {
    // Staging, 2026-11-07: "What's on this week?" lost its whole list of steps along with the answer.
    const m = msg('a', 'assistant', [
      { type: 'data-progress', id: 'progress-1', data: { tool: 'get_team_travel', label: 'Checking team travel', done: 'Checked team travel', state: 'done' } },
      { type: 'data-progress', id: 'progress-2', data: { tool: 'get_open_tasks', label: 'Reading your tasks', state: 'done' } },
      { type: 'data-evidence', id: 'evidence-1', data: { ref: 'e1', tool: 'get_team_travel', envelope: { summary: 'No trips.', measurements: [], series: [], coverage: 'empty', coverage_note: null, as_of: '2026-11-08T02:15:22.123Z' } } },
      { type: 'text', text: 'Nothing is on the calendar.' },
      { type: 'data-grounding-flag', id: 'turn-verdict', data: { note: REJECTED_TURN_NOTE, reason: 'ungrounded_claims', unmatched_tokens: ['November 15'] } },
    ]);
    const t = asst(buildTurns([m], { busy: false }));
    expect(t.steps.map((s) => s.label)).toEqual(['Checking team travel', 'Reading your tasks']);
    expect(t.note).toBe(REJECTED_TURN_NOTE);
    expect(t.envelopes).toEqual([]);
    expect(t.blocks).toEqual([]);
    expect(t.answerText).toBe(t.note);
  });
  it('a verdict part with no note still says it, with the production sentence', () => {
    const m = msg('a', 'assistant', [{ type: 'text', text: 'made up' }, { type: 'data-turn-incomplete', id: 'x', data: {} }]);
    expect(asst(buildTurns([m], { busy: false })).note).toBe(REJECTED_TURN_NOTE);
  });
  it('only the last turn, while busy, is active', () => {
    const turns = buildTurns(ASK_MSGS_ACTION, { busy: true });
    expect(turns.filter((t) => t.role === 'assistant').map((t) => t.role === 'assistant' && t.active)).toEqual([false, true]);
  });
  it('a receipt pairs with its card by part id and shows as its own block', () => {
    const t = asst(buildTurns(ASK_MSGS_RECEIPT, { busy: false }));
    const card = t.blocks.find((b) => b.kind === 'proposal');
    expect(card?.kind === 'proposal' && card.view.status).toBe('confirmed');
    expect(t.blocks.some((b) => b.kind === 'receipt')).toBe(true);
  });
});

describe('a turn that ends at a card answers with the card', () => {
  const calendar = { summary: '1 event in the next 60 days.', measurements: [], series: [], coverage: 'complete', detail: [{ title: 'Short game practice', when: 'Dec 24, 3 PM' }] };
  const read = (ref: string, name: string, envelope: unknown) => ({ type: 'data-evidence', id: `ev-${ref}`, data: { ref, tool: name, envelope } });
  const drawn = (ps: unknown[], busy = false) => asst(buildTurns([msg('u1', 'user', [{ type: 'text', text: 'Reply to the next event, I’m going' }]), msg('a1', 'assistant', ps)], { busy })).blocks.map((b) => (b.kind === 'evidence' ? `evidence ${b.ref}` : b.kind));

  it('the list it read to find the thing is a source, not a second card under the first', () => {
    const ps = [read('e1', 'get_schedule', calendar), proposal('k1', 'Jackson')];
    expect(drawn(ps)).toEqual(['proposal']);
    const t = asst(buildTurns([msg('a1', 'assistant', ps)], { busy: false }));
    expect(t.reads?.map((r) => r.ref)).toEqual(['e1']);
    expect(drawn([...ps, { type: 'data-action-receipt', id: 'receipt-k1', data: ASK_RECEIPT_DONE }])).not.toContain('evidence e1');
  });

  it('without a card the list is the answer', () => {
    expect(drawn([read('e1', 'get_schedule', calendar)])).toEqual(['evidence e1']);
  });

  it('figures read on the way to a card still show: they are why the card says what it says', () => {
    expect(drawn([read('e1', 'get_player_stats', ASK_EV_JONAH), proposal('k1', 'Jonah')])).toEqual(['evidence e1', 'proposal']);
  });
});

describe('followUpsFor: only what the evidence supports, at most three', () => {
  it('nothing without evidence, and nothing from a failed read', () => {
    expect(followUpsFor([])).toEqual([]);
    expect(followUpsFor([ASK_EV_FAILED])).toEqual([]);
    // Even with figures on it: a read that failed supports nothing.
    expect(followUpsFor([{ ...ASK_EV_RANKING, coverage: 'unavailable' as const }])).toEqual([]);
  });
  it("a player's putting evidence offers a focus area and a practice for that player", () => {
    expect(followUpsFor([ASK_EV_RANKING])).toEqual(['Create a focus area for Jonah Okafor on putting', 'Build a putting practice for Jonah Okafor']);
  });
  it('de-duplicates across envelopes and stops at three', () => {
    const envs = [ASK_EV_RANKING, ASK_EV_JONAH, { ...ASK_EV_PARTIAL, measurements: ASK_EV_RANKING.measurements.map((m) => ({ ...m, entity: { ...m.entity, label: 'Eli Brandt' } })), coverage: 'complete' as const }];
    const out = followUpsFor(envs);
    expect(out.length).toBeLessThanOrEqual(3);
    expect(new Set(out).size).toBe(out.length);
  });
  it('a card in the turn replaces the follow-ups', () => {
    expect(asst(buildTurns(ASK_MSGS_ACTION, { busy: false })).followUps).toEqual([]);
    expect(asst(buildTurns(ASK_MSGS_ANSWER, { busy: false })).followUps.length).toBeGreaterThan(0);
  });
});

describe('failedAnswerChangedNothing: only say "Nothing was changed." when it is true', () => {
  it('true when the last message is the coach, or an answer with no write', () => {
    expect(failedAnswerChangedNothing([msg('u', 'user', [{ type: 'text', text: 'hi' }])])).toEqual({ changedNothing: true, unconfirmedWrite: false });
    expect(failedAnswerChangedNothing(ASK_MSGS_ANSWER).changedNothing).toBe(true);
    expect(failedAnswerChangedNothing(ASK_MSGS_ACTION).changedNothing).toBe(true);
  });
  it('false when the last turn holds a receipt', () => {
    expect(failedAnswerChangedNothing(ASK_MSGS_RECEIPT_FAILED).changedNothing).toBe(false);
  });
  it('false, and flagged, when the coach confirmed and no receipt came: the write may have run', () => {
    expect(failedAnswerChangedNothing(ASK_MSGS_CONFIRMED)).toEqual({ changedNothing: false, unconfirmedWrite: true });
  });
});

describe('evidenceBlocks: the shape decides the drawing, and nothing is dropped', () => {
  it('a failed read is "could not read this", never "no data"; an empty read is its own thing', () => {
    expect(evidenceBlocks(ASK_EV_FAILED)).toEqual([{ kind: 'unavailable', note: 'The rounds query failed.' }]);
    expect(evidenceBlocks(ASK_EV_EMPTY)[0]?.kind).toBe('empty');
  });
  it('a bucket series is bars with the sample beside each, the weak side flagged amber', () => {
    const [b] = evidenceBlocks(ASK_EV_SLOPE);
    expect(b?.kind).toBe('bars');
    if (b?.kind !== 'bars') return;
    expect(b.rows.map((r) => [r.label, r.display, r.of, r.tone])).toEqual([
      // The chart redesign (2026-12-03): green is a gain against something, and a plain rate is none; only the flagged weak side
      // is inked, amber. The others are plain ink.
      ['Uphill', '76%', 'of 51', 'neutral'],
      ['Level', '81%', 'of 44', 'neutral'],
      ['Downhill', '58%', 'of 31', 'loss'],
    ]);
    expect(b.table.columns).toEqual(['Range', 'Rate', 'Sample']);
    expect(b.source).toBe('126 attempts · Sep 1 to Sep 29 · computed Sep 29');
  });
  it('three players on one metric are a ranking; two players are a comparison table', () => {
    const [r] = evidenceBlocks(ASK_EV_RANKING);
    expect(r?.kind).toBe('ranking');
    if (r?.kind === 'ranking') expect(r.rows.map((x) => [x.rank, x.label, x.display, x.of])).toEqual([[1, 'Jonah Okafor', '6', 'of 9'], [2, 'Eli Brandt', '4', 'of 8'], [3, 'Sofia Alvarez', '2', 'of 7']]);
    // P013 D7: the footer's sample is the total the rows list (9 + 8 + 7), not the first row's.
    if (r?.kind === 'ranking') {
      const listed = r.rows.reduce((sum, x) => sum + Number(x.of?.replace(/^of /, '')), 0);
      expect(listed).toBe(24);
      expect(r.source).toBe(`${listed} attempts · Sep 1 to Sep 29 · computed Sep 29`);
    }
    const two = { ...ASK_EV_RANKING, measurements: ASK_EV_RANKING.measurements.slice(0, 2) };
    expect(evidenceBlocks(two)[0]?.kind).toBe('compare');
  });
  it('fewer than three rounds is a table, three or more is a trend with a reference', () => {
    const s = ASK_EV_JONAH.series[0]!;
    const few = { ...ASK_EV_JONAH, measurements: [], series: [{ ...s, points: s.points.slice(0, 2) }] };
    expect(evidenceBlocks(few)[0]?.kind).toBe('table');
    const [t] = evidenceBlocks({ ...ASK_EV_JONAH, measurements: [] });
    expect(t?.kind).toBe('trend');
    if (t?.kind === 'trend') expect(t.reference?.label).toBe('Average');
  });
  it("a rate's trend averages by its sample, as the panel's made count does, and is titled for its player", () => {
    const [t] = evidenceBlocks({ ...ASK_EV_JONAH, measurements: [] });
    if (t?.kind !== 'trend') throw new Error('not a trend');
    // 1 + 0 + 1 + 1 + 0 made of 2, 1, 2, 2, 2 putts: 3 of 9, never the 30% of the five rounds' rates averaged plainly.
    expect(t.reference?.value).toBeCloseTo(100 / 3, 5);
    expect(t.title).toBe('Make rate by round, Jonah Okafor');
    expect(t.table.columns).toEqual(['Round', 'Rate', 'Sample']);
    // A series with no samples is averaged plainly; a count keeps its metric as the column.
    const s = ASK_EV_JONAH.series[0]!;
    const bare = { ...s, unit: 'count' as const, points: s.points.map((p) => ({ ...p, sample_size: 0 })) };
    const [c] = evidenceBlocks({ ...ASK_EV_JONAH, measurements: [], series: [bare] });
    if (c?.kind !== 'trend') throw new Error('not a trend');
    expect(c.reference?.value).toBeCloseTo(30, 5);
    expect(c.table.columns[1]).toBe(s.metric_label);
  });
  it('strokes gained by leg is a diverging chart; a true minus and a plus', () => {
    const sg = { ...ASK_EV_PARTIAL, coverage: 'complete' as const, coverage_note: null, measurements: [
      { ...ASK_EV_PARTIAL.measurements[0]!, metric_id: 'sg_putting', metric_label: 'Strokes gained: putting', unit: 'strokes' as const, value: -1.9 },
      { ...ASK_EV_PARTIAL.measurements[0]!, metric_id: 'sg_approach', metric_label: 'Strokes gained: approach', unit: 'strokes' as const, value: 0.3 },
    ] };
    const [b] = evidenceBlocks(sg);
    expect(b?.kind).toBe('legs');
    if (b?.kind === 'legs') {
      expect(b.rows.map((r) => [r.label, r.display])).toEqual([['putting', '−1.9'], ['approach', '+0.3']]);
      expect(b.takeaway).toBe('Largest loss: Strokes gained: putting at −1.9.');
    }
  });
  it('a leg that prints as 0.0 is no loss: the takeaway does not name it (A2)', () => {
    const sg = { ...ASK_EV_PARTIAL, coverage: 'complete' as const, coverage_note: null, measurements: [
      { ...ASK_EV_PARTIAL.measurements[0]!, metric_id: 'sg_putting', metric_label: 'Strokes gained: putting', unit: 'strokes' as const, value: -0.04 },
      { ...ASK_EV_PARTIAL.measurements[0]!, metric_id: 'sg_approach', metric_label: 'Strokes gained: approach', unit: 'strokes' as const, value: 0.3 },
    ] };
    const [b] = evidenceBlocks(sg);
    if (b?.kind !== 'legs') throw new Error('expected legs');
    expect(b.rows[0]?.display).toBe('0.0');
    expect(b.takeaway).toBe('No leg is below zero.');
  });
  it('a single team figure is a tile; a partial read keeps its note', () => {
    const [b] = evidenceBlocks(ASK_EV_PARTIAL);
    expect(b?.kind).toBe('tiles');
    expect(b && 'note' in b ? b.note : null).toBe('6 of 8 players have a round in the last 30 days. The other 2 are left out.');
  });
  it('a benchmark shows only with its source and version, and never when it is omitted for the cohort', () => {
    const m = ASK_EV_PARTIAL.measurements[0]!;
    const withBench = { ...ASK_EV_PARTIAL, coverage: 'complete' as const, measurements: [{ ...m, benchmark: { source: 'PGA Tour expected strokes', version: '2026-06-06', value: 29, omitted_for_cohort: false } }] };
    expect(evidenceBlocks(withBench)[0] && 'bench' in evidenceBlocks(withBench)[0]! ? (evidenceBlocks(withBench)[0] as { bench: string | null }).bench : null).toBe('PGA Tour expected strokes (2026-06-06): 29');
    const omitted = { ...withBench, measurements: [{ ...withBench.measurements[0]!, benchmark: { ...withBench.measurements[0]!.benchmark!, omitted_for_cohort: true } }] };
    expect((evidenceBlocks(omitted)[0] as { bench: string | null }).bench).toBeNull();
  });
  it('a kind with no chart (a list of records) is its table; an envelope with nothing drawable draws nothing, not a placeholder table (QA-2)', () => {
    const records = { summary: '2 open signals for Jonah.', measurements: [], series: [], coverage: 'complete' as const, coverage_note: null, as_of: '2026-09-29T00:00:00.000Z', detail: { player: { name: 'Jonah' }, insights: [{ insight_id: 'x', title: 'Downhill putts', value_display: '58%', created_at: '2026-09-01' }, { insight_id: 'y', title: 'Lag putting', value_display: '2.1', created_at: '2026-09-02' }] } };
    const [t] = evidenceBlocks(records);
    expect(t?.kind).toBe('table');
    if (t?.kind === 'table') expect(t.table).toEqual({ caption: '2 open signals for Jonah.', columns: ['Title', 'Value display'], rows: [['Downhill putts', '58%'], ['Lag putting', '2.1']] });
    const nothing = { ...records, detail: undefined };
    expect(evidenceBlocks(nothing)).toEqual([]);
  });
  it('a team figure is the line the players read against, not one more player in the table or the ranking (QA-3)', () => {
    const m = (kind: string, id: string, label: string, value: number) => ({ entity: { kind, id, label }, metric_id: 'season_scoring_average', metric_label: 'Scoring average', value, unit: 'strokes', sample_size: 8, sample_unit: 'rounds', direction: 'lower_better' }) as never;
    const ms = [m('player', 'a', 'Cole', 74.2), m('team', 't', 'Demo University Golf', 75.1), m('player', 'b', 'Eli', 76)];
    const t = measurementTable(ms, 'Scoring average, this season');
    expect(t.rows.map((r) => r[0])).toEqual(['Cole', 'Eli']);
    expect(t.caption).toContain('Demo University Golf');
    expect(rankRows(ms).rows).toHaveLength(2);
  });
  it('a ranking shares a place on a tie, as the reads say it, and gives a rate its count only when one count makes that rate', () => {
    const m = (id: string, value: number, denominator: number | null, sample_unit = 'holes') => ({ entity: { kind: 'player', id, label: id }, metric_id: 'bounce_back', metric_label: 'Bounce back', value, unit: 'percent', denominator, sample_size: denominator ?? 9, sample_unit, direction: 'higher_better', coverage: 'complete', coverage_note: null }) as never;
    const ms = [m('ethan', 17.8, 45), m('cole', 12.2, 49), m('jackson', 12.2, 49), m('dylan', 5.3, 38)];
    expect(rankRows(ms).rows.map((r) => [r.rank, r.id, r.of])).toEqual([[1, 'ethan', '8 of 45'], [2, 'cole', '6 of 49'], [2, 'jackson', '6 of 49'], [4, 'dylan', '2 of 38']]);
    const card = evidenceBlocks({ summary: 'Bounce back.', measurements: ms, series: [], coverage: 'complete', coverage_note: null } as never).find((b) => b.kind === 'ranking');
    expect(card?.kind === 'ranking' && card.table.rows.map((r) => r[0])).toEqual(['1', '2', '2', '4']);
    // 57% of 240 is 136 or 137, an average of nine rounds' rates is no count, and with nothing it is out of the sample is in words.
    expect(rankRows([m('a', 57, 240), m('b', 58.3, 9), m('c', 40, null, 'rounds')]).rows.map((r) => r.of)).toEqual(['of 240', 'of 9', '9 rounds']);
  });
  it('detailTable leaves ids, raw timestamps and the timezone out, and caps rows', () => {
    const t = detailTable({ rows: Array.from({ length: 12 }, (_, i) => ({ id: i, player_id: 'p', created_at: 'x', timezone: 'UTC', name: `N${i}` })) }, 'cap');
    expect(t?.columns).toEqual(['Name']);
    expect(t?.rows).toHaveLength(8);
    expect(detailTable(null, 'c')).toBeNull();
  });
  it('values use a true minus and an em dash for none', () => {
    expect(formatValue(-3, 'score')).toBe('−3');
    expect(formatValue(-0.5, 'strokes')).toBe('−0.5');
    expect(formatValue(0.42, 'strokes')).toBe('+0.4');
    expect(formatValue(58.4, 'percent')).toBe('58%');
    expect(formatValue(null, 'percent')).toBe('—');
    expect(formatValue(12, 'feet')).toBe('12 ft');
  });
});

describe('buildEvidencePanel: the figures behind an action card', () => {
  it("draws the player's tiles with the made count, the team figure beside them, and a trend against the team line", () => {
    const m = buildEvidencePanel(ASK_MSGS_ACTION, ASK_FOCUS_JONAH);
    expect(m.empty).toBe(false);
    expect(m.tiles.map((t) => [t.label, t.value, t.sub])).toEqual([
      ['Downhill, 4 to 6 feet', '33%', '3 of 9'],
      ['Team, Downhill, 4 to 6 feet', '58%', '18 of 31'],
      ['Level, 4 to 6 feet', '78%', '7 of 9'],
    ]);
    expect(m.trend?.reference).toEqual({ label: 'Team 58%', value: 58 });
    expect(m.table?.rows[0]).toEqual(['Sep 5', '50%', '2']);
  });
  it('says so when the sample is small, at the threshold and under it, and not above it', () => {
    expect(SMALL_SAMPLE_MAX).toBe(12);
    expect(buildEvidencePanel(ASK_MSGS_ACTION, ASK_FOCUS_JONAH).smallSample).toBe('Small sample: 9 attempts. Treat it as a direction, not a verdict.');
    const big = structuredClone(ASK_MSGS_ACTION);
    const ev = (parts(big[1]!) as Array<{ type: string; data?: { envelope: typeof ASK_EV_JONAH } }>).find((p) => p.type === 'data-evidence' && p.data?.envelope.summary.startsWith('Jonah'));
    ev!.data!.envelope.measurements[0]!.sample_size = SMALL_SAMPLE_MAX;
    expect(buildEvidencePanel(big, ASK_FOCUS_JONAH).smallSample).toBe('Small sample: 12 attempts. Treat it as a direction, not a verdict.');
    ev!.data!.envelope.measurements[0]!.sample_size = SMALL_SAMPLE_MAX + 1;
    expect(buildEvidencePanel(big, ASK_FOCUS_JONAH).smallSample).toBeNull();
  });
  it('is empty for a player the conversation has no figures for, and only reads up to the card', () => {
    const other = { ...ASK_FOCUS_JONAH, playerId: 'p-ava', label: 'Ava Lindqvist' };
    expect(buildEvidencePanel(ASK_MSGS_ACTION, other).empty).toBe(true);
    expect(evidenceAvailable(ASK_MSGS_ACTION, other)).toBe(false);
    expect(evidenceAvailable(ASK_MSGS_ACTION, ASK_FOCUS_JONAH)).toBe(true);
    // The same card pointed at the first turn: the later evidence does not count.
    expect(buildEvidencePanel(ASK_MSGS_ACTION, { ...ASK_FOCUS_JONAH, messageId: 'u1' }).tiles).toHaveLength(0);
  });
  it('matches by name when the card carries no player id, and later evidence for a metric replaces earlier', () => {
    const byName = buildEvidencePanel(ASK_MSGS_ACTION, { messageId: 'a2', key: 'k', label: 'Jonah Okafor, downhill' });
    expect(byName.tiles.length).toBeGreaterThan(0);
    const later = msg('a9', 'assistant', [{ type: 'data-evidence', id: 'e9', data: { envelope: { ...ASK_EV_JONAH, series: [], measurements: [{ ...ASK_EV_JONAH.measurements[0]!, value: 40, denominator: 10, sample_size: 10 }] } } }]);
    const m = buildEvidencePanel([...ASK_MSGS_ACTION, later], { ...ASK_FOCUS_JONAH, messageId: 'a9' });
    expect(m.tiles[0]).toMatchObject({ value: '40%', sub: '4 of 10' });
  });
});

describe('prose: paragraphs, lists, bold and roster names', () => {
  it('splits paragraphs and lists; a heading is a heading and a numbered list stays numbered (ASK-7)', () => {
    expect(parseProse('## Heading\nline two\n\n- one\n- two\n\n1. first\n2. second\n\nLast')).toEqual([
      { kind: 'heading', text: 'Heading' },
      { kind: 'paragraph', text: 'line two' },
      { kind: 'list', items: ['one', 'two'] },
      { kind: 'list', items: ['first', 'second'], ordered: true },
      { kind: 'paragraph', text: 'Last' },
    ]);
  });
  it('a quote reads as its words and a rule is a gap; ">40 feet" keeps its sign', () => {
    expect(parseProse('Before.\n> Write it down\n> after practice.\n---\nAfter.\n>40 feet is the gap.')).toEqual([
      { kind: 'paragraph', text: 'Before.' },
      { kind: 'paragraph', text: 'Write it down after practice.' },
      { kind: 'paragraph', text: 'After. >40 feet is the gap.' },
    ]);
  });
  it('a numbered list that goes on after a gap or a paragraph keeps its numbers', () => {
    expect(parseProse('1. first\n\n2. second\n   more on it\n\n3. third\n4. fourth')).toEqual([
      { kind: 'list', items: ['first'], ordered: true },
      { kind: 'list', items: ['second'], ordered: true, start: 2 },
      { kind: 'paragraph', text: 'more on it' },
      { kind: 'list', items: ['third', 'fourth'], ordered: true, start: 3 },
    ]);
  });
  it('code ticks, single-star italics and links read as their words (ASK-7)', () => {
    expect(splitInline('Use `putts` and *only* [the chart](https://x.test/a)', [])).toEqual([{ text: 'Use putts and only the chart', bold: false }]);
  });
  it('bold first, then roster names: longest first, on word boundaries', () => {
    expect(splitInline('**Nick Rini** and Nicky and Nick', ['Nick', 'Nick Rini'])).toEqual([
      { text: 'Nick Rini', bold: true, mention: 'Nick Rini' },
      { text: ' and Nicky and ', bold: false },
      { text: 'Nick', bold: false, mention: 'Nick' },
    ]);
  });
  it('a name that is not on the roster is text, and a lone asterisk is a character', () => {
    expect(splitInline('Wake Forest shot 3* under', ['Jonah Okafor'])).toEqual([{ text: 'Wake Forest shot 3* under', bold: false }]);
  });
  it('finds an accented name at either end, and not inside a longer word', () => {
    expect(splitInline('Chloé and Élodie', ['Chloé', 'Élodie'])).toEqual([
      { text: 'Chloé', bold: false, mention: 'Chloé' },
      { text: ' and ', bold: false },
      { text: 'Élodie', bold: false, mention: 'Élodie' },
    ]);
    expect(splitInline('**Élodie** putted; Chloéa did not', ['Chloé', 'Élodie'])).toEqual([
      { text: 'Élodie', bold: true, mention: 'Élodie' },
      { text: ' putted; Chloéa did not', bold: false },
    ]);
    expect(splitInline('MÉlodie', ['Élodie', 'Mélodie'])).toEqual([{ text: 'MÉlodie', bold: false }]);
  });
  it('an @mention in the coach\'s line is found, longest name first, and "@Jonah" alone is not "@Jonah Okafor"', () => {
    expect(splitAtMentions('Create a focus area for @Jonah Okafor on putts', ['Jonah', 'Jonah Okafor'])).toEqual([
      { text: 'Create a focus area for ' },
      { text: '@Jonah Okafor', mention: 'Jonah Okafor' },
      { text: ' on putts' },
    ]);
    expect(splitAtMentions('hello', [])).toEqual([{ text: 'hello' }]);
  });
});

import { answerNeverCame } from '../data/coachhelm-chat-thread';

describe('answerNeverCame', () => {
  const user = (text = 'Who should play?') => ({ id: 'u1', role: 'user', parts: [{ type: 'text', text }] }) as never;
  const assistant = (...parts: unknown[]) => ({ id: 'a1', role: 'assistant', parts }) as never;
  it('is true when the question is the last thing: the stream died before an answer was stored', () => {
    expect(answerNeverCame([user()])).toBe(true);
    expect(answerNeverCame([user('One'), assistant({ type: 'text', text: 'Done.' }), user('Two')])).toBe(true);
  });
  it('is true for an answer that holds only progress steps, false once it holds anything to show', () => {
    expect(answerNeverCame([user(), assistant()])).toBe(true);
    expect(answerNeverCame([user(), assistant({ type: 'data-progress', id: 's', data: {} }, { type: 'step-start' })])).toBe(true);
    expect(answerNeverCame([user(), assistant({ type: 'data-progress', id: 's', data: {} }, { type: 'text', text: 'Owen is 6th.' })])).toBe(false);
    expect(answerNeverCame([user(), assistant({ type: 'data-evidence', id: 'e', data: {} })])).toBe(false);
    expect(answerNeverCame([user(), assistant({ type: 'data-action-proposal', id: 'p', data: {} })])).toBe(false);
  });
  it('is false for an empty thread and a question with no text (an approval resubmit)', () => {
    expect(answerNeverCame([])).toBe(false);
    expect(answerNeverCame([{ id: 'u', role: 'user', parts: [] } as never])).toBe(false);
  });
});
