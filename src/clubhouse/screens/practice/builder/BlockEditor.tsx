'use client';

import { groupLabel } from '@/lib/golf/group-label';
import { ChevronLeft, ChevronRight, Copy, GripVertical, Plus, Target, Trash2, TriangleAlert, User, Users } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { autoGrid, evenTurns, stationsLen, turnStart, type CourseBlock, type DrillRef, type OwnBlock, type PlanBlock, type PlanBodyV2, type PlanStation, type StationsBlock } from '@/lib/coachhelm/v3/practice-plan/model';
import type { ChBankDrill } from '../../../data/practice-home-shape';
import { haptic } from '../../../lib/haptics';
import { CH_DUR_MS, CH_EASE_OUT, CH_FADE_MS } from '../../../lib/motion';
import { plural } from '../../../lib/plural';
import { useChMotionMode, type ChMotionMode } from '../../../lib/reduced-motion';
import { Button } from '../../../ui/Button';
import { ActionSheet } from '../../../ui/FormSheet';
import { Icon } from '../../../ui/Icon';
import { Input, Textarea } from '../../../ui/Input';
import { PillGroup } from '../../../ui/Segmented';
import { Stepper } from '../../../ui/Stepper';
import { Switch } from '../../../ui/Switch';
import { holesTitle, KIND_TITLE, keyOfDrill, moveStationTo, refOf, setHoles, setStationCount, setStationsLen, setTurnMin, turnsGap, turnsWords } from './builder-model';
import type { LayoutKey } from './builder-model';
import { chipsForBlock, layoutOf } from './call-sheet-model';
import { BankList, kindLabel, MinutesChips, NAME_HINT, WHERE_CHIPS, WhereChips } from './Sheets';
import { useRowReorder } from './useRowReorder';
import '../../../styles/practice-builder-editor.css';

/**
 * The block editor (RD-001): what a block is made of, one section per thing the kind has, drawn the same way in the phone's block sheet
 * (BlockSheet, a draft that Done keeps) and the desk's inspector (live: every edit goes straight to `onChange`). It is presentation and
 * callbacks: it owns no plan state, only which page is open inside it.
 *
 * Sections, in order, by kind (spec: Block sheet states):
 *   Team      Name, Length, Drill, Where, Coach, Note for players
 *   Stations  Name, Length (chips; the turns that fit follow), Turns, Stations, Groups (the split switch), Who goes where, Move between turns
 *   Course    Name, Length, Holes, Format, Groups on the course, Note for players
 *   Break     Name, Length, Where, Note for players
 *   Own       Name, Length, Lines
 * then the errors that belong to the block, and Duplicate and Delete. Errors sit under the field they are about.
 *
 * Pages. The Drill row (BankList), a station row (phone) and the groups rows push a page inside the editor: it slides in from the right over
 * CH_DUR_MS.base, with Back reading the block's name; Reduce Motion fades it. Whatever changes on a page goes through the same callbacks as
 * the rest, so on the phone it is part of the sheet's draft.
 *
 * Props:
 *   mode          'sheet': the phone's sheet (and the desk's Modal for a new block). 'inspector': the desk's panel (A_d_edit): the block's
 *                 name and its clock as the heading, then the Name field; the stations as one compact list (drag a grip to reorder, a row
 *                 opens that station's Place, Drill, Coach and Note as a page); the split one group a line; Delete block a text row.
 *   block, body   the block as it is now, and the plan it belongs to (groups, players, the places used). In a sheet both are the draft's.
 *   layout        which layout the block is in, for "places already used"; the dry plan by default.
 *   onChange      every edit, the whole block. The caller decides whether that is a draft or the plan.
 *   clockRange    "4:40 to 4:55 PM", at the right of Length. `clock(m)` is the clock (no AM or PM) m minutes into the block, for the turns' times.
 *   coaches       the team's coaches, for the Coach rows (plus "Any coach", which stores null).
 *   drills        the bank, for the Drill rows and BankList. Absent: no Drill row on a Team block. `bankNote` sits above the list (part of the
 *                 bank didn't load).
 *   onNewDrill    New drill in the bank page; the caller opens its sheet and calls `use` with the saved drill to put it on this block or station.
 *   problems      errors and warnings for this block (call-sheet-model's problemsByBlock). Errors show under their field; a late warning
 *                 is the row's line, so it is not drawn here.
 *   onSplit       "Split 9 players into 3 groups" (a plan with no groups). Called with the station count (2 to 6).
 *   renderGroups  the Who's coming panel. Given, the groups rows push it as a page here; absent, `onOpenGroups` is called (the desk sends the
 *                 coach to Plan details instead). With neither, the row says how many groups and opens nothing.
 *   onDuplicate, onDelete   the two buttons at the end; the caller does the work (and the Undo for Delete). Delete asks first here:
 *                 "Delete Putting rotation?" with Delete and Cancel. Absent (a block not yet added): not drawn.
 *   fresh         a new block: its empty Name says nothing until the coach has had a chance to type.
 */
export interface BlockEditorProps {
  mode: 'sheet' | 'inspector';
  block: PlanBlock;
  body: PlanBodyV2;
  layout?: LayoutKey;
  onChange: (next: PlanBlock) => void;
  clockRange?: string;
  clock?: (minutes: number) => string;
  coaches?: readonly string[];
  drills?: readonly ChBankDrill[];
  bankNote?: ReactNode;
  onNewDrill?: (use: (d: ChBankDrill) => void) => void;
  problems?: ReadonlyArray<{ code: string; message: string; level?: 'error' | 'warning' }>;
  onSplit?: (n: number) => void;
  renderGroups?: () => ReactNode;
  onOpenGroups?: () => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
  fresh?: boolean;
  /** Player id to name, for the split written out under the groups switch ("A: Sofia, Maya, Lena."). */
  playerNames?: ReadonlyMap<string, string>;
}

const LETTERS = 'ABCDEFGH';
const TILE_TONES = 'ABCDEF';
const letterOf = (i: number) => LETTERS[i] ?? String(i + 1);
const FORMATS: ReadonlyArray<{ value: CourseBlock['format']; label: string }> = [
  { value: 'stroke', label: 'Stroke' },
  { value: 'scramble', label: 'Scramble' },
  { value: 'best_ball', label: 'Best ball' },
  { value: 'worst_ball', label: 'Worst ball' },
  { value: 'match', label: 'Match' },
];
const TURN_CHIPS = [15, 20, 30];
const MOVE_CHIPS = [0, 2, 5];
const MAX_STATIONS = 8;
/** An Own work block's Lines: one line each, up to twelve, each as long as the changes list reads. */
export const OWN_LINES_MAX = 12;
const OWN_LINE_CHARS = 140;

const listWords = (items: readonly string[]) => (items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

/** The places the plan already uses, for the Where chips: the plan's own, every block's and every station's, but not the one being edited. */
export function placesUsed(body: PlanBodyV2, layout: LayoutKey, skip: { blockId: string; stationId?: string }): string[] {
  const out: string[] = [body.place];
  for (const b of layoutOf(body, layout).blocks) {
    if (b.kind === 'stations') {
      for (const s of b.stations) if (s.id !== skip.stationId) out.push(s.place);
    } else if (b.kind !== 'course' && !(b.id === skip.blockId && !skip.stationId)) {
      out.push(b.place);
    }
  }
  return out.map((p) => p.trim()).filter(Boolean);
}

/** A station out of a rotation (not just the last one): one turn fewer, the groups that rotate follow the plan's, and the coach's own grid gives way to the automatic one. */
export function removeStationFrom(b: StationsBlock, id: string, body: PlanBodyV2): StationsBlock {
  if (b.stations.length <= 1) return b;
  const stations = b.stations.filter((s) => s.id !== id);
  const next: StationsBlock = { ...evenTurns(b), stations, turns: stations.length, groupIds: body.groups.map((g) => g.id).slice(0, stations.length), grid: null };
  return { ...next, len: stationsLen(next) };
}

/** What Lines shows: the first player's lines (a block written here gives everyone the same). */
export function ownLinesText(b: OwnBlock, players: readonly string[]): string {
  for (const p of players) if (b.lines[p]) return b.lines[p]!;
  return '';
}
/** Lines written here go to every player on the plan, up to twelve lines. Players added to the plan later have none until it is edited again. */
export function withOwnLines(b: OwnBlock, players: readonly string[], text: string): OwnBlock {
  const kept = text.split('\n').slice(0, OWN_LINES_MAX).map((l) => l.slice(0, OWN_LINE_CHARS)).join('\n');
  return { ...b, lines: kept ? Object.fromEntries(players.map((p) => [p, kept])) : {} };
}

/** The drill a row names: its words, or the Archived words when the bank no longer has it (RULES R8: kept and said, never dropped). */
function drillWords(ref: DrillRef | null, drills: readonly ChBankDrill[]): { title: string; sub?: string } {
  if (!ref) return { title: 'Choose a drill' };
  const hit = drills.find((d) => d.ref === keyOfDrill(ref));
  if (!hit) return { title: 'Archived drill', sub: 'Restore or replace' };
  const from = hit.source === 'Your bank' ? 'From your drill bank' : hit.source === 'GolfHelm' ? 'From GolfHelm' : 'Archived. Replace it or keep it';
  return { title: hit.name, sub: `${kindLabel(hit.kind)}. ${from}` };
}

/* ---------------------------------------------------------------------------------------------- small parts */

/** A row in a card: an icon or a letter tile, its words, what it says at the right, and the chevron when it opens something. */
function Row({ lead, title, sub, detail, onClick, className = '', label, 'data-ctl': ctl }: { lead?: ReactNode; title: string; sub?: string; detail?: string; onClick?: () => void; className?: string; label?: string; 'data-ctl'?: string }) {
  const body = (
    <>
      {lead}
      <span className="ch-prb-ed-row__t">
        <b>{title}</b>
        {sub && <span>{sub}</span>}
      </span>
      {detail && <span className="ch-prb-ed-row__d">{detail}</span>}
      {onClick && <Icon icon={ChevronRight} size={16} className="ch-prb-ed-row__c" />}
    </>
  );
  if (!onClick) return <div className={`ch-prb-ed-row ${className}`}>{body}</div>;
  return (
    <button data-ctl="CTL-P017-178" {...(ctl ? { 'data-ctl': ctl } : null)} type="button" className={`ch-prb-ed-row ${className}`} aria-label={label} onClick={onClick}>
      {body}
    </button>
  );
}

const tile = (i: number) => (
  <span className={`ch-prb-ed-tile ch-prc-disc g-${TILE_TONES[i % TILE_TONES.length]}`} aria-hidden="true">
    {letterOf(i)}
  </span>
);

function Section({ label, aside, children, id, className = '' }: { label?: string; aside?: ReactNode; children: ReactNode; id?: string; className?: string }) {
  return (
    <section className={'ch-prb-ed-sec ' + className} aria-labelledby={label ? id : undefined}>
      {label && (
        <div className="ch-prb-ed-head">
          <span id={id} className="ch-prb-ed-label">
            {label}
          </span>
          {aside && <span className="ch-prb-ed-aside ch-num">{aside}</span>}
        </div>
      )}
      {children}
    </section>
  );
}

function ErrorLine({ code, message }: { code?: string; message: string }) {
  return (
    <p className="ch-prb-ed-error" data-ch-code={code}>
      <Icon icon={TriangleAlert} size={14} />
      <span>{message}</span>
    </p>
  );
}

/** The coach picker: a row that is a native select, so the wheel opens on a phone and the list on a desk. "Any coach" stores null. */
function CoachRow({ value, coaches, onChange }: { value: string | null; coaches: readonly string[]; onChange: (coach: string | null) => void }) {
  // A coach who has left the team stays on the block and in the list until it is changed (nothing is dropped silently).
  const names = value && !coaches.includes(value) ? [value, ...coaches] : coaches;
  return (
    <div className="ch-prb-ed-row ch-prb-ed-row--pick">
      <Icon icon={User} size={18} className="ch-prb-ed-row__i" />
      <span className="ch-prb-ed-row__t">
        <b>{value ?? 'Any coach'}</b>
      </span>
      <Icon icon={ChevronRight} size={16} className="ch-prb-ed-row__c" />
      <select
        className="ch-prb-ed-row__native"
        aria-label="Coach"
        value={value ?? ''}
        onChange={(e) => {
          haptic('select');
          onChange(e.target.value || null);
        }}
      >
        <option value="">Any coach</option>
        {names.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
    </div>
  );
}

function DrillRow({ drill, drills, onOpen }: { drill: DrillRef | null; drills: readonly ChBankDrill[]; onOpen: () => void }) {
  const w = drillWords(drill, drills);
  return <Row data-ctl="CTL-P017-179" lead={<Icon icon={Target} size={18} className="ch-prb-ed-row__i" />} title={w.title} sub={w.sub} onClick={onOpen} label={`Drill, ${w.title}`} />;
}

/* ---------------------------------------------------------------------------------------------- pages */

type Aim = { k: 'block' } | { k: 'station'; id: string };
type Page = { k: 'station'; id: string } | { k: 'drill'; aim: Aim } | { k: 'groups' };

/** Plays a page's slide (or its Reduce Motion fade) and calls `done` once it has landed; with no animation to play it calls `done` at once. */
function play(el: HTMLElement | null, dir: 'in' | 'out', mode: ChMotionMode, done: () => void) {
  if (!el || mode === 'off' || typeof el.animate !== 'function') return done();
  const slide = mode === 'full';
  const frames: Keyframe[] =
    dir === 'in' ? (slide ? [{ transform: 'translateX(100%)' }, { transform: 'translateX(0)' }] : [{ opacity: 0 }, { opacity: 1 }]) : slide ? [{ transform: 'translateX(0)' }, { transform: 'translateX(100%)' }] : [{ opacity: 1 }, { opacity: 0 }];
  const anim = el.animate(frames, { duration: slide ? (dir === 'in' ? CH_DUR_MS.standard : CH_DUR_MS.quick) : CH_FADE_MS, easing: `cubic-bezier(${CH_EASE_OUT.join(', ')})`, fill: dir === 'out' ? 'forwards' : 'none' });
  let once = false;
  const finish = () => {
    if (once) return;
    once = true;
    done();
  };
  anim.onfinish = finish;
  anim.oncancel = finish;
}

function scrollParent(el: HTMLElement | null): HTMLElement | null {
  let n = el?.parentElement ?? null;
  while (n) {
    const o = getComputedStyle(n).overflowY;
    if (o === 'auto' || o === 'scroll') return n;
    n = n.parentElement;
  }
  return null;
}

/* ---------------------------------------------------------------------------------------------- the editor */

export function BlockEditor(props: BlockEditorProps) {
  const { mode, block, body, layout = 'main', onChange, clockRange, clock, coaches = [], drills, bankNote, onNewDrill, problems = [], onSplit, renderGroups, onOpenGroups, onDuplicate, onDelete, fresh = false, playerNames } = props;
  const id = useId();
  const motion = useChMotionMode();
  const inspector = mode === 'inspector';
  const sequence = layoutOf(body, layout).blocks;
  const position = inspector ? sequence?.findIndex((item) => item.id === block.id) : undefined;
  const bank = drills ?? [];
  const set = (patch: Partial<PlanBlock>) => onChange({ ...block, ...patch } as PlanBlock);

  /* Pages. Layer 0 is the editor itself; each page is a layer over it, all in one grid cell, so the sheet keeps the height of the tallest until the
     slide has landed, and the layers under the top one are then taken out of the page. */
  const [pages, setPages] = useState<Page[]>([]);
  const [settled, setSettled] = useState(true);
  const [leaving, setLeaving] = useState(false);
  const layers = useRef<Array<HTMLDivElement | null>>([]);
  const root = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const scrolled = useRef(0);
  const seen = useRef(0);
  // The inspector's stations reorder by their grips (as the call sheet's rows do), or Alt+Arrow on a row.
  const stationList = useRef<HTMLDivElement>(null);
  const moveStation = (sid: string, to: number) => {
    if (block.kind === 'stations') onChange(moveStationTo(block, sid, to));
  };
  const stationReorder = useRowReorder({ listRef: stationList, onMove: moveStation });
  const push = (p: Page) => {
    if (leaving) return;
    if (pages.length === 0) {
      opener.current = document.activeElement as HTMLElement | null;
      const sp = scrollParent(root.current);
      scrolled.current = sp?.scrollTop ?? 0;
      if (sp) sp.scrollTop = 0;
    }
    setSettled(false);
    setPages((s) => [...s, p]);
  };
  const pop = () => {
    if (leaving || pages.length === 0) return;
    const last = pages.length === 1;
    setSettled(false);
    setLeaving(true);
    play(layers.current[pages.length] ?? null, 'out', motion, () => {
      setPages((s) => s.slice(0, -1));
      setLeaving(false);
      setSettled(true);
      if (last) {
        const sp = scrollParent(root.current);
        if (sp) sp.scrollTop = scrolled.current;
        opener.current?.focus?.();
      }
    });
  };
  useLayoutEffect(() => {
    if (pages.length > seen.current) {
      const top = layers.current[pages.length] ?? null;
      play(top, 'in', motion, () => {
        setSettled(true);
        top?.querySelector<HTMLElement>('[data-page-title]')?.focus();
      });
    }
    seen.current = pages.length;
    // The slide belongs to a page arriving, not to the motion setting changing under it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages.length]);

  const titleOf = (b: PlanBlock) => b.title.trim() || KIND_TITLE[b.kind];
  const stationAt = (sid: string) => (block.kind === 'stations' ? block.stations.findIndex((s) => s.id === sid) : -1);

  /* Errors under their fields. */
  const errors = problems.filter((p) => (p.level ?? 'error') === 'error');
  type Slot = 'length' | 'drill' | 'coach' | 'stations' | 'groups' | 'holes' | 'other';
  const slotOf = (p: { code: string; message: string }): Slot => {
    if (p.code === 'CH-17114') return 'holes';
    if (p.code === 'CH-17001') return block.kind === 'stations' ? 'stations' : 'drill';
    if (p.code === 'CH-17102') return block.kind === 'stations' ? 'stations' : 'coach';
    if (p.code === 'CH-17109') return /length/i.test(p.message) ? 'length' : 'stations';
    if (['CH-17101', 'CH-17103', 'CH-17104', 'CH-17105'].includes(p.code)) return 'groups';
    return 'other';
  };
  const errs = (slot: Slot) => errors.filter((p) => slotOf(p) === slot);
  const lines = (slot: Slot) => errs(slot).map((p, i) => <ErrorLine key={`${p.code}-${i}`} code={p.code} message={p.message} />);

  /* Name. */
  const [touched, setTouched] = useState(!fresh);
  const nameBad = !block.title.trim();
  const name = (
    <div className="ch-prb-ed-name">
      {inspector && <label className="ch-prb-ed-label" htmlFor={`${id}-name`}>Name</label>}
      <Input
        kind="text"
        className="ch-input"
        id={`${id}-name`}
        aria-label="Name"
        maxLength={80}
        value={block.title}
        placeholder={NAME_HINT[block.kind]}
        aria-invalid={(nameBad && touched) || undefined}
        aria-describedby={nameBad && touched ? `${id}-ne` : undefined}
        onBlur={() => setTouched(true)}
        onChange={(e) => set({ title: e.target.value })}
      />
      {nameBad && touched && (
        <span id={`${id}-ne`} className="ch-field__help is-error" role="alert">
          Name this block.
        </span>
      )}
    </div>
  );

  /* Length. */
  const lengthHead = (
    <div className="ch-prb-ed-head">
      <span id={`${id}-len`} className="ch-prb-ed-label">
        Length
      </span>
      {clockRange && !inspector && <span className="ch-prb-ed-aside ch-num">{clockRange}</span>}
    </div>
  );
  // A Stations length the turns can't fill comes back shorter; the length the coach asked for is kept here to say so.
  const [askedLen, setAskedLen] = useState<number | null>(null);
  const gap = block.kind === 'stations' ? turnsGap(block, askedLen) : null;
  const length =
    block.kind === 'stations' ? (
      <section className="ch-prb-ed-sec" aria-labelledby={`${id}-len`}>
        {lengthHead}
        {/* The length decides the turns: as many turns as fit (setStationsLen), so it always matches them (CH-17109). */}
        <MinutesChips
          label="Length"
          value={block.len}
          chips={chipsForBlock(block)}
          other={{ min: 5, max: 360, step: 5 }}
          onChange={(len) => {
            setAskedLen(len);
            onChange(setStationsLen(block, len));
          }}
        />
        {gap && (
          <p className="ch-prb-ed-note" role="status">
            {gap}
          </p>
        )}
        {lines('length')}
      </section>
    ) : (
      <section className="ch-prb-ed-sec" aria-labelledby={`${id}-len`}>
        {lengthHead}
        <MinutesChips label="Length" value={block.len} chips={chipsForBlock(block)} other={{ min: 5, max: 360, step: 5 }} onChange={(len) => onChange({ ...block, len })} />
        {lines('length')}
      </section>
    );

  /* Drill and groups. */
  const putDrill = (aim: Aim, d: ChBankDrill | null) => {
    const ref = d ? refOf(d.ref) : null;
    if (aim.k === 'block') {
      if (block.kind === 'team') onChange({ ...block, drill: ref });
    } else if (block.kind === 'stations') {
      onChange({ ...block, stations: block.stations.map((s) => (s.id === aim.id ? { ...s, drill: ref } : s)) });
    }
  };
  const drillOf = (aim: Aim): DrillRef | null => (aim.k === 'block' ? (block.kind === 'team' ? block.drill : null) : block.kind === 'stations' ? (block.stations.find((s) => s.id === aim.id)?.drill ?? null) : null);
  const openGroups = () => (renderGroups ? push({ k: 'groups' }) : onOpenGroups?.());
  const groupsOpen = !!(renderGroups || onOpenGroups);

  /* Stations. */
  const stationPatch = (sid: string, patch: Partial<PlanStation>) => {
    if (block.kind !== 'stations') return;
    onChange({ ...block, stations: block.stations.map((s) => (s.id === sid ? { ...s, ...patch } : s)) });
  };
  const stationFields = (b: StationsBlock, s: PlanStation, i: number) => (
    <div className="ch-prb-ed-fields">
      <Section label="Place" id={`${id}-sp${s.id}`}>
        {inspector ? (
          <>
            <Input kind="text" className="ch-input" list={`${id}-pl${s.id}`} aria-label={`Where, station ${letterOf(i)}`} maxLength={40} value={s.place} placeholder="Where" onChange={(e) => stationPatch(s.id, { place: e.target.value })} />
            <datalist id={`${id}-pl${s.id}`}>
              {[...WHERE_CHIPS, ...placesUsed(body, layout, { blockId: b.id, stationId: s.id })].map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </>
        ) : (
          <WhereChips label={`Place, station ${letterOf(i)}`} value={s.place} used={placesUsed(body, layout, { blockId: b.id, stationId: s.id })} onChange={(place) => stationPatch(s.id, { place })} />
        )}
      </Section>
      <Section label="Drill" id={`${id}-sd${s.id}`}>
        <DrillRow drill={s.drill} drills={bank} onOpen={() => push({ k: 'drill', aim: { k: 'station', id: s.id } })} />
      </Section>
      <Section label="Coach" id={`${id}-sc${s.id}`}>
        <CoachRow value={s.coach} coaches={coaches} onChange={(coach) => stationPatch(s.id, { coach })} />
      </Section>
      <Section label="Note for players" id={`${id}-sn${s.id}`}>
        <Textarea kind="notes" className="ch-textarea" rows={2} maxLength={280} aria-label={`Note for players, station ${letterOf(i)}`} value={s.note} onChange={(e) => stationPatch(s.id, { note: e.target.value })} />
      </Section>
    </div>
  );
  const removeStation = (b: StationsBlock, sid: string) => {
    haptic('warning');
    onChange(removeStationFrom(b, sid, body));
  };
  const stationsSection = (b: StationsBlock) => {
    const full = b.stations.length >= MAX_STATIONS;
    const add = (
      <button data-ctl="CTL-P017-180" type="button" className="ch-prb-ed-add" aria-disabled={full || undefined} disabled={full} onClick={() => onChange(setStationCount(b, b.stations.length + 1, body))}>
        <Icon icon={Plus} size={16} />
        <span>Add a station</span>
      </button>
    );
    const bad = errs('stations').length > 0;
    return (
      <Section label={inspector ? 'Stations and drills' : 'Stations'} id={`${id}-st`}>
        {inspector ? (
          // As drawn (A_d_edit): one compact list, a grip, the letter, the place over its drill; a row opens the station's own fields.
          <div ref={stationList} className={'ch-prb-ed-card ch-prb-ed-stlist' + (bad ? ' is-error' : '')} data-dragging={stationReorder.draggingId ? '' : undefined}>
            {b.stations.map((s, i) => {
              const sub = s.drill ? drillWords(s.drill, bank).title : '';
              const onKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
                if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
                e.preventDefault();
                moveStation(s.id, i + (e.key === 'ArrowUp' ? -1 : 1));
              };
              return (
                // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Alt+Arrow from the row's own button bubbles here.
                <div
                  key={s.id}
                  className="ch-prb-ed-strow"
                  data-row-id={s.id}
                  data-lifted={stationReorder.draggingId === s.id ? '' : undefined}
                  style={{ '--ch-prb-shift': `${stationReorder.shiftOf(s.id)}px` } as CSSProperties}
                  onKeyDown={onKeyDown}
                >
                  <span className="ch-prb-ed-grip" aria-hidden="true" {...stationReorder.bind(s.id, i, 'grip')}>
                    <Icon icon={GripVertical} size={16} />
                  </span>
                  <Row data-ctl="CTL-P017-260"
                    lead={tile(i)}
                    title={s.place || `Station ${letterOf(i)}`}
                    sub={sub || undefined}
                    label={`Station ${letterOf(i)}, ${s.place}`}
                    onClick={() => {
                      if (!stationReorder.justDragged()) push({ k: 'station', id: s.id });
                    }}
                  />
                </div>
              );
            })}
            {add}
          </div>
        ) : (
          <div className={'ch-prb-ed-card' + (bad ? ' is-error' : '')}>
            {b.stations.map((s, i) => {
              // As drawn (A_p_edit): the place, and under it the station's drill.
              const sub = s.drill ? drillWords(s.drill, bank).title : '';
              return <Row data-ctl="CTL-P017-182" key={s.id} lead={tile(i)} title={s.place || `Station ${letterOf(i)}`} sub={sub || undefined} label={`Station ${letterOf(i)}, ${s.place}`} onClick={() => push({ k: 'station', id: s.id })} />;
            })}
            {add}
          </div>
        )}
        {lines('stations')}
      </Section>
    );
  };

  /* Groups on a Stations block: one switch row, the split written out under it (A_p_edit, A_d_edit). On, the block rotates the plan's groups
     (made now with onSplit when the plan has none); off, it rotates nobody, and the errors under it say so (R7). The words open Who's coming. */
  const splitSwitch = (b: StationsBlock) => {
    const groups = body.groups;
    const players = body.players.length;
    const on = groups.length > 0 && b.groupIds.length > 0;
    const first = (pid: string) => (playerNames?.get(pid) ?? '').trim().split(/\s+/)[0] || 'A player';
    const splitN = Math.min(6, Math.max(2, b.stations.length));
    const title = groups.some((g) => g.savedGroupId) ? 'Split from saved groups' : 'Split into groups';
    const sub = groups.length
      ? groups.map((g) => `${g.name}: ${g.players.length ? g.players.map(first).join(', ') : 'nobody yet'}.`).join(' ')
      : players
        ? `${plural(players, 'player')} into ${splitN} groups.`
        : 'Add players to the plan, then split them into groups.';
    const flip = (next: boolean) => {
      if (!next) return onChange({ ...b, groupIds: [], grid: null });
      if (!groups.length) return onSplit?.(splitN);
      onChange({ ...b, groupIds: groups.map((g) => g.id).slice(0, b.stations.length), grid: null });
    };
    // The desk writes the split one group a line (A_d_edit); the phone runs it on as one sentence (A_p_edit).
    const words = (
      <span className="ch-prb-ed-row__t">
        <b>{title}</b>
        {inspector && groups.length ? (
          <span className="ch-prb-ed-lines">
            {groups.map((g) => (
              <span key={g.id}>{`${g.name}: ${g.players.length ? g.players.map(first).join(', ') : 'nobody yet'}`}</span>
            ))}
          </span>
        ) : (
          <span>{sub}</span>
        )}
      </span>
    );
    return (
      <Section label="Groups" id={`${id}-g`}>
        <div className="ch-prb-ed-card ch-prb-ed-split">
          {groupsOpen && groups.length ? (
            <button data-ctl="CTL-P017-258" type="button" className="ch-prb-ed-split__w" onClick={openGroups}>
              {words}
            </button>
          ) : (
            <div className="ch-prb-ed-split__w">{words}</div>
          )}
          <Switch checked={on} hideLabel label={title} disabled={!on && !groups.length && !(onSplit && players)} onChange={flip} />
        </div>
        {lines('groups')}
      </Section>
    );
  };

  const groupsSection = (label: string) => {
    const n = body.groups.length;
    const players = body.players.length;
    if (block.kind === 'stations' && n === 0) {
      // RULES R7: a rotation with no groups sends nobody anywhere, so the split is offered here, and only here, while there are none.
      const splitN = Math.min(6, Math.max(2, block.stations.length));
      const words = `Split ${plural(players, 'player')} into ${splitN} groups`;
      return (
        <Section label={label} id={`${id}-g`}>
          {onSplit && players > 0 ? (
            <Row data-ctl="CTL-P017-183" lead={<Icon icon={Users} size={18} className="ch-prb-ed-row__i" />} title={words} onClick={() => onSplit(splitN)} label={words} />
          ) : (
            <p className="ch-prb-ed-note">{players ? 'No groups yet.' : 'No groups yet. Add players to the plan, then split them into groups.'}</p>
          )}
          {lines('groups')}
        </Section>
      );
    }
    const detail = block.kind === 'stations' ? plural(players, 'player') : listWords(body.groups.map((g) => g.name));
    return (
      <Section label={label} id={`${id}-g`}>
        <Row data-ctl="CTL-P017-184" lead={<Icon icon={Users} size={18} className="ch-prb-ed-row__i" />} title={n ? plural(n, 'group') : 'Add groups'} detail={n ? detail : undefined} onClick={groupsOpen ? openGroups : undefined} label={n ? `${plural(n, 'group')}, who’s coming` : 'Add groups, who’s coming'} />
        {lines('groups')}
      </Section>
    );
  };

  /* Who goes where (from option C): a row a turn with its clock, a column a group, each cell the station that group is at. */
  const gridSection = (b: StationsBlock) => {
    if (b.groupIds.length === 0) return null;
    const grid = b.grid ?? autoGrid(b);
    const cols = body.groups.filter((g) => b.groupIds.includes(g.id) || grid.some((row) => row.includes(g.id)));
    const everyOnce = b.groupIds.length === b.stations.length && b.turns === b.stations.length;
    return (
      <Section label="Who goes where" aside={b.moveMin ? `Move ${b.moveMin}\u00a0min` : undefined} id={`${id}-w`}>
        <div className="ch-prb-ed-card ch-prb-ed-grid">
          <table aria-labelledby={`${id}-w`}>
            <thead>
              <tr>
                <td />
                {cols.map((g) => (
                  <th key={g.id} scope="col">
                    {groupLabel(g.name)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grid.map((row, t) => (
                <tr key={t}>
                  <th scope="row">
                    <b>Turn {t + 1}</b>
                    {clock && <span className="ch-num">{clock(turnStart(b, t))}</span>}
                  </th>
                  {cols.map((g) => {
                    const at = row.indexOf(g.id);
                    const st = at >= 0 ? b.stations[at] : undefined;
                    return (
                      <td key={g.id} aria-label={st ? `${groupLabel(g.name)}: station ${letterOf(at)}, ${st.place}` : `${groupLabel(g.name)}: no station`}>
                        {st ? (
                          <span className="ch-prb-ed-grid__c" aria-hidden="true">
                            {tile(at)}
                            <span>{st.place || `Station ${letterOf(at)}`}</span>
                          </span>
                        ) : (
                          <span aria-hidden="true">–</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {everyOnce && <p className="ch-prb-ed-note">Each group sees every station once.</p>}
      </Section>
    );
  };

  /* The kinds. */
  const note = (
    <Section label="Note for players" id={`${id}-n`}>
      <Textarea kind="notes" className="ch-textarea" rows={2} maxLength={280} aria-label="Note for players" value={block.note} onChange={(e) => set({ note: e.target.value })} />
    </Section>
  );
  const where = (b: Extract<PlanBlock, { place: string }>) => (
    <Section label="Where" id={`${id}-wh`}>
      <WhereChips value={b.place} used={placesUsed(body, layout, { blockId: b.id })} onChange={(place) => set({ place })} />
    </Section>
  );
  const holes = (from: number, to: number) => {
    if (block.kind !== 'course') return;
    const next = setHoles(block, from, to);
    // The name follows the holes until the coach writes their own.
    onChange(block.title === holesTitle(block) ? { ...next, title: holesTitle(next) } : next);
  };

  let sections: ReactNode;
  if (block.kind === 'team') {
    sections = (
      <>
        {length}
        {drills && (
          <Section label="Drill" id={`${id}-d`}>
            <DrillRow drill={block.drill} drills={bank} onOpen={() => push({ k: 'drill', aim: { k: 'block' } })} />
            {lines('drill')}
          </Section>
        )}
        {where(block)}
        <Section label="Coach" id={`${id}-c`}>
          <CoachRow value={block.coach} coaches={coaches} onChange={(coach) => set({ coach })} />
          {lines('coach')}
        </Section>
        {note}
      </>
    );
  } else if (block.kind === 'stations') {
    // Turns as drawn: 15, 20 or 30 min (a turn of another length, from a draft or the old sheet, shows as its own choice).
    const turnChips = TURN_CHIPS.includes(block.turnMin) ? TURN_CHIPS : [...TURN_CHIPS, block.turnMin].sort((a, b) => a - b);
    const moves = MOVE_CHIPS.includes(block.moveMin) ? MOVE_CHIPS : [...MOVE_CHIPS, block.moveMin].sort((a, b) => a - b);
    const withLen = (b: StationsBlock): StationsBlock => ({ ...b, len: stationsLen(b) });
    sections = (
      <>
        {length}
        <Section label="Turns" aside={turnsWords(block)} id={`${id}-t`}>
          <MinutesChips
            label="Turns"
            value={block.turnMin}
            chips={turnChips}
            segmented
            onChange={(turnMin) => {
              setAskedLen(null);
              onChange(setTurnMin(block, turnMin));
            }}
          />
        </Section>
        {stationsSection(block)}
        {splitSwitch(block)}
        {/* The desk's picture has no grid: the split under the switch says who starts where, and the call sheet's lines say the rest. */}
        {!inspector && gridSection(block)}
        {/* Not in the desk's picture; kept as one line there (its label, then the chips) so the setting stays at hand without a section. */}
        <Section label="Move between turns" id={`${id}-m`} className={inspector ? 'is-inline' : ''}>
          <MinutesChips label="Move between turns" value={block.moveMin} chips={moves} onChange={(moveMin) => onChange(withLen({ ...block, moveMin }))} />
        </Section>
      </>
    );
  } else if (block.kind === 'course') {
    sections = (
      <>
        {length}
        <Section label="Holes" id={`${id}-h`}>
          <div className="ch-prb-ed-two">
            <div className="ch-prb-ed-step">
              <span aria-hidden="true">From</span>
              <Stepper label="From hole" value={block.holeFrom} min={1} max={block.holeTo} onChange={(n) => holes(n, block.holeTo)} />
            </div>
            <div className="ch-prb-ed-step">
              <span aria-hidden="true">To</span>
              <Stepper label="To hole" value={block.holeTo} min={block.holeFrom} max={18} onChange={(n) => holes(block.holeFrom, n)} />
            </div>
          </div>
          {lines('holes')}
        </Section>
        <Section label="Format" id={`${id}-f`}>
          <PillGroup label="Format" value={block.format} options={FORMATS} onChange={(format) => onChange({ ...block, format })} />
        </Section>
        {groupsSection('Groups on the course')}
        {note}
      </>
    );
  } else if (block.kind === 'break') {
    sections = (
      <>
        {length}
        {where(block)}
        {note}
      </>
    );
  } else {
    const players = body.players;
    sections = (
      <>
        {length}
        <Section label="Lines" id={`${id}-l`}>
          <Textarea
            kind="notes"
            className="ch-textarea"
            rows={5}
            aria-label="Lines"
            aria-describedby={`${id}-lh`}
            disabled={players.length === 0}
            value={ownLinesText(block, players)}
            onChange={(e) => onChange(withOwnLines(block, players, e.target.value))}
          />
          <span id={`${id}-lh`} className="ch-field__help">
            {players.length ? `One line each, up to ${OWN_LINES_MAX}. Every player sees these.` : 'Add players to the plan to write their lines.'}
          </span>
        </Section>
      </>
    );
  }

  /* Duplicate and Delete. */
  const [asking, setAsking] = useState(false);
  const rest = errors.filter((p) => slotOf(p) === 'other');
  const ends =
    onDuplicate || onDelete ? (
      <div className={'ch-prb-ed-ends' + (inspector ? ' is-quiet' : '')}>
        {inspector ? (
          <>
            {onDuplicate && (
              <button data-ctl="CTL-P017-185" type="button" className="ch-prb-ed-quiet" onClick={onDuplicate}>
                <Icon icon={Copy} size={16} /> Duplicate block
              </button>
            )}
            {onDelete && (
              <button data-ctl="CTL-P017-186" type="button" className="ch-prb-ed-quiet is-danger" onClick={() => setAsking(true)}>
                <Icon icon={Trash2} size={16} /> Delete block
              </button>
            )}
          </>
        ) : (
          <>
            {onDuplicate && (
              <Button data-ctl="CTL-P017-187" variant="secondary" leftIcon={Copy} onClick={onDuplicate}>
                Duplicate block
              </Button>
            )}
            {onDelete && (
              <Button data-ctl="CTL-P017-188" variant="secondary" className="ch-prb-ed-danger" leftIcon={Trash2} onClick={() => setAsking(true)}>
                Delete block
              </Button>
            )}
          </>
        )}
      </div>
    ) : null;

  /* A page. */
  const backBar = (title: string, backTo: string) => (
    <div className="ch-prb-ed-pagebar">
      <button data-ctl="CTL-P017-189" type="button" className="ch-prb-ed-back" onClick={pop}>
        <Icon icon={ChevronLeft} size={18} />
        <span>{backTo}</span>
      </button>
      <h3 data-page-title tabIndex={-1}>
        {title}
      </h3>
    </div>
  );
  const pageBody = (p: Page): ReactNode => {
    if (p.k === 'groups') {
      return (
        <>
          {backBar('Who’s coming', titleOf(block))}
          {renderGroups?.()}
        </>
      );
    }
    if (p.k === 'drill') {
      const owner = p.aim.k === 'station' ? `Station ${letterOf(Math.max(0, stationAt(p.aim.id)))}` : titleOf(block);
      const has = drillOf(p.aim);
      return (
        <>
          {backBar('Drill', owner)}
          {bankNote}
          {has && (
            <button data-ctl="CTL-P017-190"
              type="button"
              className="ch-prb-ed-quiet"
              onClick={() => {
                putDrill(p.aim, null);
                pop();
              }}
            >
              No drill
            </button>
          )}
          <BankList
            drills={[...bank]}
            pickLabel="Use"
            onPick={(d) => {
              putDrill(p.aim, d);
              pop();
            }}
            onNew={() =>
              onNewDrill?.((d) => {
                putDrill(p.aim, d);
                pop();
              })
            }
          />
        </>
      );
    }
    if (block.kind !== 'stations') return null;
    const i = stationAt(p.id);
    const s = block.stations[i];
    if (!s) return null;
    return (
      <>
        {backBar(`Station ${letterOf(i)}`, titleOf(block))}
        {stationFields(block, s, i)}
        <button data-ctl="CTL-P017-191"
          type="button"
          className="ch-prb-ed-destructive"
          disabled={block.stations.length <= 1}
          onClick={() => {
            removeStation(block, s.id);
            pop();
          }}
        >
          <Icon icon={Trash2} size={16} /> Remove station
        </button>
      </>
    );
  };

  const top = pages.length;
  return (
    // Escape inside a page goes back one page before it closes the sheet or returns the inspector to Plan details.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      ref={root}
      className={`ch-prb-ed ch-prb-ed--${mode}`}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && top > 0) {
          e.preventDefault();
          e.stopPropagation();
          pop();
        }
      }}
    >
      <div className="ch-prb-ed__stack">
        <div
          ref={(el) => {
            layers.current[0] = el;
          }}
          className="ch-prb-ed__layer"
          hidden={settled && top > 0}
          inert={top > 0}
        >
          <div className="ch-prb-ed__main">
            {inspector && (
              <div className="ch-prb-ed-ihead">
                {sequence && position != null && position >= 0 && (
                  <span className="ch-prb-ed-position ch-num">Block {position + 1} of {sequence.length}</span>
                )}
                <h2>{titleOf(block)}</h2>
                {clockRange && <span className="ch-num">{clockRange}</span>}
              </div>
            )}
            {name}
            {sections}
            {rest.map((p, i) => (
              <ErrorLine key={`${p.code}-${i}`} code={p.code} message={p.message} />
            ))}
            {errors.length > 0 && <p className="ch-prb-ed-note">{inspector ? 'Publish waits until this is fixed.' : 'Done still saves. Publish waits until this is fixed.'}</p>}
            {ends}
          </div>
        </div>
        {pages.map((p, i) => (
          <div
            key={`${i}-${p.k}`}
            ref={(el) => {
              layers.current[i + 1] = el;
            }}
            className="ch-prb-ed__layer ch-prb-ed__page"
            hidden={settled && i + 1 < top}
            inert={i + 1 < top || (leaving && i + 1 === top)}
          >
            <div className="ch-prb-ed__main">{pageBody(p)}</div>
          </div>
        ))}
      </div>
      {onDelete && (
        <ActionSheet
          open={asking}
          onClose={() => setAsking(false)}
          title={`Delete ${block.title.trim() || 'this block'}?`}
          cancelLabel="Cancel"
          actions={[
            {
              label: 'Delete',
              onClick: () => {
                // The confirmed delete: its warning plays now, never as the question opened (Article XX).
                haptic('warning');
                setAsking(false);
                onDelete();
              },
            },
          ]}
        />
      )}
    </div>
  );
}
