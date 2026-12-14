import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { hits, ratchet, ROOT, walk, type Hit } from './_scan';

/**
 * CONS-11: an empty state says which honest state it is. An `EmptyState` names its `kind` (first run, filtered,
 * restricted…) or draws a `shape`, or is a whole-page state (`size="page"`, or the route error's `size="canvas"`). The legacy section form (none of these)
 * is ratcheted per file and moves as each screen is read; the hand-rolled empty classes may only fall too.
 */
type Attr = (name: string) => ts.JsxAttribute | undefined;

/** Every `<EmptyState …>` in the source, with a reader for its attributes and a literal string attribute's text. */
function empties(test: (attr: Attr, literal: (name: string) => string | null, source: (name: string) => string) => boolean): Hit[] {
  const out: Hit[] = [];
  for (const file of walk(ROOT, /\.tsx$/)) {
    const text = readFileSync(file, 'utf8');
    if (!text.includes('<EmptyState')) continue;
    const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node: ts.Node) => {
      const open = ts.isJsxSelfClosingElement(node) ? node : ts.isJsxElement(node) ? node.openingElement : null;
      if (open && open.tagName.getText(src) === 'EmptyState') {
        const attr: Attr = (name) => open.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText(src) === name) as ts.JsxAttribute | undefined;
        const literal = (name: string) => {
          const v = attr(name)?.initializer;
          return v && ts.isStringLiteral(v) ? v.text : null;
        };
        const source = (name: string) => attr(name)?.initializer?.getText(src) ?? '';
        if (test(attr, literal, source)) out.push({ file: relative(ROOT, file), line: src.getLineAndCharacterOfPosition(open.getStart(src)).line + 1, text: '' });
      }
      ts.forEachChild(node, visit);
    };
    visit(src);
  }
  return out;
}

// A whole-page state is `size="page"`, or `size="canvas"`: the route error's full canvas (shell/NotFound.tsx, W19 B).
const legacy = () => empties((attr, literal) => !attr('kind') && !attr('shape') && literal('size') !== 'page' && literal('size') !== 'canvas');

const ALLOW_LEGACY: Record<string, number> = {
  'preview/ComponentGallery.tsx': 1,
  'screens/calendar/Calendar.tsx': 1,
  'screens/calendar/CalendarPhone.tsx': 2,
  'screens/classes/ImportSchedule.tsx': 2,
  'screens/coachhelm/views/DeepDive.tsx': 4,
  'screens/coachhelm/views/TrackRecord.tsx': 1,
  'screens/home/PlayerGame.tsx': 2,
  'screens/home/TeamLegs.tsx': 1,
  'screens/home/Week.tsx': 1,
  'screens/messages/MessagesView.tsx': 3,
  'screens/qualifiers/CoursePicker.tsx': 1,
  'screens/qualifiers/QualifierDetail.tsx': 1,
  'screens/qualifiers/QualifierDetailPhone.tsx': 1,
  'screens/qualifiers/QualifierForm.tsx': 1,
  'screens/qualifiers/QualifierSelection.tsx': 2,
  'screens/qualifiers/QualifiersList.tsx': 1,
  'screens/roster/Roster.tsx': 1,
  'screens/rounds/RoundReview.tsx': 1,
  'screens/rounds/TeamRounds.tsx': 1,
  'screens/stats/GameDetail.tsx': 6,
  'screens/stats/OverviewZones.tsx': 1,
  'screens/stats/RoundTrend.tsx': 1,
  'screens/stats/StatsPlayer.tsx': 3,
  'screens/stats/StatsTeam.tsx': 2,
  'screens/stats/StatsTeamIslands.tsx': 2,
  'screens/stats/StatsTeamPhone.tsx': 3,
  'screens/stats/TeamRank.tsx': 1,
  'shell/Bell.tsx': 1,
};

const ALLOW_HAND_ROLLED: Record<string, number> = {
  'screens/home/HomePhone.tsx': 1,
  'screens/qualifiers/QualifiersList.tsx': 2,
  'screens/recruiting/parts.tsx': 1,
  'screens/rounds/track/RoundTracking.tsx': 1,
  // 11: player Home was reverted to its 2026-10-28 version by the owner (2026-11-07), with that day's empty classes.
  'styles/home.css': 11,
  'styles/qualifiers.css': 2,
  'styles/recruiting.css': 10,
  'styles/rounds-track.css': 1,
  'styles/shell.css': 2,
};

/**
 * #2912: an empty schedule's title comes from `EMPTY_COPY.noEvents` ("No events today", "No events this week"…) and an
 * empty feed's from `EMPTY_COPY.feedEmpty` (ui/Notices.tsx), so no screen writes its own "Nothing scheduled" or
 * "You’re all caught up". The two left are lines another open change rewrites (Calendar's phone list and the
 * inspector's Today title, #2964); they move to `EMPTY_COPY` once it lands. Counts may only fall.
 */
const LITERAL_NO_EVENTS = /['">`]\s*(Nothing scheduled|Nothing on (the|this) (team )?(calendar|day)|No events scheduled|No upcoming events|You’re all caught up)/;
const ALLOW_LITERAL_NO_EVENTS: Record<string, number> = {
  'screens/calendar/CalendarPhone.tsx': 1,
  'screens/calendar/inspector.tsx': 1,
  // CoachHelm Ask's studio (`screens/coachhelm/chat/**`), another open change's area.
  'screens/coachhelm/chat/studio/components.tsx': 1,
};

/**
 * #2908: empty and failed states come from ui/States (EmptyState) and ui/Notices (InlineNotice). A screen does not draw
 * its own glyph tile for one, so a new `*-empty__ic`, `*-none__ic`, `*-ste__ic` or `.empty__ic` outside ui.css and
 * shell.css fails. The two left are ratcheted and may only fall.
 */
const ALLOW_STATE_TILE: Record<string, number> = {
  'screens/recruiting/parts.tsx': 1,
  'styles/recruiting.css': 2,
};

describe('honest empty states (CONS-11)', () => {
  it('no-events and empty-feed titles come from EMPTY_COPY, never a literal (#2912)', () => {
    expect(LITERAL_NO_EVENTS.test('title="Nothing scheduled"')).toBe(true);
    expect(LITERAL_NO_EVENTS.test("title={'Nothing on the calendar this week'}")).toBe(true);
    expect(LITERAL_NO_EVENTS.test('<b>You’re all caught up</b>')).toBe(true);
    expect(LITERAL_NO_EVENTS.test("title={EMPTY_COPY.noEvents('today')}")).toBe(false);
    const r = ratchet(hits(LITERAL_NO_EVENTS, walk(ROOT, /\.tsx?$/)), ALLOW_LITERAL_NO_EVENTS);
    expect(r.over).toEqual([]);
    expect(r.stale).toEqual([]);
  });

  it('EmptyState always says which honest state it is', () => {
    const r = ratchet(legacy(), ALLOW_LEGACY);
    expect(r.over).toEqual([]);
    expect(r.stale).toEqual([]);
  });

  /** Auditor on #2361: `icon={Flag}` on the phone's shaped first-run empties never drew, because a first run dropped its
   *  glyph. W19 B (owner, 12 Nov 2026: every empty reads as Tournaments' first run) draws it on a page: the caller's icon
   *  is the medallion's tile, else the shape's own glyph (ui/States.tsx; `ui/__tests__/empty-state-b.test.tsx` renders
   *  it). So an icon given to a shaped first run belongs on a page empty, where it is drawn; anywhere else it needs its
   *  own render check first. */
  it('a shaped first-run empty given an icon is a page empty, where it is drawn', () => {
    expect(empties((attr, literal) => !!attr('shape') && (literal('kind') ?? 'first-run') === 'first-run' && !!attr('icon') && literal('size') !== 'page')).toEqual([]);
  });

  /** Auditor on #2361: the Stats page filter empty had no kind; a page state was exempt from the guard. A state that
   *  says nothing matches is a filtered one at any size. */
  it('an empty that says nothing matches is kind="filtered", page states included', () => {
    // Read from the source, so a title or kind chosen by a condition (a search, else a first run) is seen too.
    expect(empties((_, __, source) => /\bmatch(es)?\b/i.test(source('title')) && !/['"]filtered['"]/.test(source('kind')))).toEqual([]);
  });

  it('no new hand-rolled empty classes', () => {
    const r = ratchet(hits(/ch-(rec|bst|hm|qf)-empty\b|ch-rt--empty/, walk(ROOT, /\.(tsx|css)$/)), ALLOW_HAND_ROLLED);
    expect(r.over).toEqual([]);
    expect(r.stale).toEqual([]);
  });

  it('no screen-local state tiles outside ui.css and shell.css (#2908)', () => {
    const files = walk(ROOT, /\.(tsx|css)$/).filter((f) => !/styles\/(ui|shell)\.css$/.test(f));
    const r = ratchet(hits(/(empty|none|ste)__ic\b/, files), ALLOW_STATE_TILE);
    expect(r.over).toEqual([]);
    expect(r.stale).toEqual([]);
  });
});
