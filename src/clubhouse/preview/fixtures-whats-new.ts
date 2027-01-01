import type { WhatsNewItem } from '@/app/golf/actions/whats-new';
import { openFocus, toWhatsNew, WHATS_NEW_FAILED, WHATS_NEW_NO_TEAM, type ChWhatsNew, type ChWhatsNewFocusRow } from '../data/whats-new-shape';

/** What's new sample data: a week of the fixture team’s CoachHelm activity, read at 4 pm Eastern on 14 October 2026. */
const NOW = Date.UTC(2026, 9, 14, 20, 0);
const ZONE = 'America/New_York';
const at = (day: number, h: number, m: number) => new Date(Date.UTC(2026, 9, day, h, m)).toISOString();

const ITEMS: WhatsNewItem[] = [
  { type: 'insight_resolved', occurredAt: at(14, 17, 42), playerId: 'jonah', playerName: 'Jonah Okafor', title: 'Short putts inside six feet', description: 'Jonah has made 9 of his last 10 putts inside six feet over four rounds, up from 6 of 10. The pattern behind this insight has not shown up since October 5.', insightId: 'i1', category: 'putting' },
  { type: 'insight_detected', occurredAt: at(14, 14, 5), playerId: 'priya', playerName: 'Priya Nair', title: 'Approach shots from 150 to 175 yards', description: 'Priya has missed the green short on 7 of her last 11 approaches from this range.', insightId: 'i2', category: 'approach', priority: 'high', open: true, impact: { strokes_impact: 1.72, strokes_impact_method: 'sg_baseline' } },
  { type: 'focus_area_created', occurredAt: at(14, 13, 20), playerId: 'theo', playerName: 'Theo Marchetti', title: 'Tee shots on par 4s', focusAreaId: 'f1' },
  { type: 'pattern_validated', occurredAt: at(13, 22, 10), playerId: 'eli', playerName: 'Eli Brooks', title: 'Back-nine scoring slips', description: 'Eli has scored 2.4 strokes worse on the back nine in five of his last six rounds.', patternId: 'p1' },
  { type: 'insight_matured', occurredAt: at(13, 15, 30), playerId: 'sam', playerName: 'Sam Whitfield', title: 'Bunker saves', insightId: 'i3', category: 'short_game', open: true, impact: { strokes_impact: 0.64, strokes_impact_method: 'sg_baseline' }, description: 'Sam got up and down from 2 of 9 greenside bunkers this month. It has now held for three weeks and moves to the coach’s list.' },
  { type: 'focus_area_completed', occurredAt: at(11, 19, 0), playerId: 'priya', playerName: 'Priya Nair', title: 'Three-putt avoidance', focusAreaId: 'f2' },
  { type: 'insight_detected', occurredAt: at(9, 16, 45), playerId: 'jonah', playerName: 'Jonah Okafor', title: 'Pace on long lag putts', insightId: 'i4', category: 'putting', open: true, impact: { strokes_impact: 0.9, strokes_impact_method: 'sg_baseline' }, description: 'Jonah leaves lag putts from 30 feet or more an average of 4 feet short.' },
];

const focus = (id: string, player_id: string, title: string, status: string, started: string, target_date: string | null): ChWhatsNewFocusRow => ({ id, player_id, title, status, created_at: started, started_at: status === 'proposed' ? null : started, target_date, from_insight_id: null });
const FOCUS: ChWhatsNewFocusRow[] = [
  focus('f1', 'theo', 'Tee shots on par 4s', 'active', at(14, 13, 20), '2026-11-04'),
  focus('f3', 'eli', 'Hold the pace on the back nine', 'active', at(2, 15, 0), '2026-10-23'),
  focus('f4', 'jonah', 'Lag putts from 30 feet and out', 'proposed', at(10, 15, 0), null),
  focus('f5', 'maya', 'Wedges from 80 to 100 yards', 'active', new Date(Date.UTC(2026, 8, 20, 15)).toISOString(), '2026-10-11'),
];
const NAMES = new Map([['theo', 'Theo Marchetti'], ['eli', 'Eli Brooks'], ['jonah', 'Jonah Okafor'], ['maya', 'Maya Lindqvist'], ['priya', 'Priya Nair'], ['sam', 'Sam Whitfield'], ['cole', 'Cole Abrams'], ['nina', 'Nina Castellanos'], ['rhys', 'Rhys Dolan']]);
const SIDE: ChWhatsNew['side'] = { roster: NAMES.size, focus: { open: openFocus(FOCUS, NAMES, { nowMs: NOW, zone: ZONE }), madeFrom: [], declined: [] } };

export const PREVIEW_WHATS_NEW: ChWhatsNew = { ...toWhatsNew(ITEMS, { nowMs: NOW, zone: ZONE }), side: SIDE };
export const PREVIEW_WHATS_NEW_TRUNCATED: ChWhatsNew = { ...toWhatsNew(ITEMS, { nowMs: NOW, zone: ZONE, truncated: true }), side: { roster: NAMES.size, focus: { open: [], madeFrom: ['i2', 'i3', 'i4'], declined: [] } } };
export const PREVIEW_WHATS_NEW_EMPTY: ChWhatsNew = toWhatsNew([], { nowMs: NOW, zone: ZONE });
export const PREVIEW_WHATS_NEW_FAILED: ChWhatsNew = WHATS_NEW_FAILED;
/** Patterns didn't load; insights and focus areas did (GAP-S-02, CH-13285), and what is in progress didn't either (CH-13234). */
export const PREVIEW_WHATS_NEW_PARTIAL: ChWhatsNew = {
  ...toWhatsNew(
    ITEMS.filter((i) => i.type !== 'pattern_validated'),
    { nowMs: NOW, zone: ZONE, failed: ['patterns'] },
  ),
  side: { roster: NAMES.size, focus: null },
};
/** A coach with no active team (GAP-S-36, CH-13385). */
export const PREVIEW_WHATS_NEW_NO_TEAM: ChWhatsNew = WHATS_NEW_NO_TEAM;
