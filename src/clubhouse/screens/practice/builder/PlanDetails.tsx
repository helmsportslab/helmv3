'use client';

import { groupLabel } from '@/lib/golf/group-label';
import { ChevronLeft, Users } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { activeBody, type PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import type { ChBuilderData } from '../../../data/practice-home-shape';
import { formatWith } from '../../../lib/dates';
import { firstName } from '../../../lib/names';
import { plural } from '../../../lib/plural';
import { Segmented } from '../../../ui/Segmented';
import { FormSheet } from '../../../ui/FormSheet';
import { Icon } from '../../../ui/Icon';
import { Input, Textarea } from '../../../ui/Input';
import { PracticeSheet } from '../PracticeSheet';
import { areaOfWord } from '../AreaSeat';
import { PlanParts } from '../PracticeWidgets';
import { bucketsOf, planMix } from '../../../data/practice-widgets-shape';
import { useOpenKey } from '../use-open-key';
import { splitGroups } from './builder-model';
import { clockWithMeridiem } from './call-sheet-model';
import { GroupsPanel } from './GroupsPanel';
import { RainPlanSwitch, type RainPlanSwitchProps } from './RainPlan';
import { TimePopover, TIME_POPOVER_HOST } from './TimePopover';
import { calendarLine, MoveEventRow, type TimeDraftConfig } from './TimeSheet';
import '../../../styles/practice-builder-frame.css';

/** "2:00 to 5:00 PM": the meridiem once when both ends share it. */
export function rangeText(start: Date, end: Date | null, zone: string): string {
  const s = clockWithMeridiem(start, zone);
  if (!end) return s;
  const e = clockWithMeridiem(end, zone);
  return s.slice(-2) === e.slice(-2) ? `${s.slice(0, -3)} to ${e}` : `${s} to ${e}`;
}

interface DetailsProps {
  data: ChBuilderData;
  body: PlanBodyV2;
  setBody: (next: (b: PlanBodyV2) => PlanBodyV2) => void;
  time: TimeDraftConfig;
  rain: Pick<RainPlanSwitchProps, 'on' | 'activeVariant' | 'onTurnOn' | 'onTurnOff'>;
  /** The save caption at the right of the heading ("Saved"), as drawn (A_d_loaded). The top bar's caption is the one announced. */
  saveWords?: string;
  onPublishLater?: () => void;
  onSaveTemplate?: () => void;
  onDelete?: () => void;
  /** Counts up each time something asks for Day and time (Extend, a late row's line): the time popover opens. */
  openTime?: number;
  /** The groups page is open in place of the details (Who's coming in the header, a row here, a block's groups row), and its Back. */
  who?: boolean;
  onWho?: (open: boolean) => void;
}

/**
 * Plan details (RD-001, the desk's inspector with nothing selected, A_d_loaded): when, where, the focus, who is coming and the rain plan. Each
 * edits the plan as it changes, like a block in the inspector; only Day and time waits for its own Save (it moves the calendar's event, once).
 * Who's coming is a compact list, a row a group; a row opens the groups (GroupsPanel) as a page in the inspector, with Back to Plan details.
 */
export function PlanDetails({ data, body, setBody, time, rain, saveWords, onPublishLater, onSaveTemplate, onDelete, openTime = 0, who = false, onWho = () => {} }: DetailsProps) {
  const dateRef = useRef<HTMLButtonElement | null>(null);
  const timeRef = useRef<HTMLButtonElement | null>(null);
  const [pop, setPop] = useState<'date' | 'time' | null>(null);
  // "Move the calendar event too" sits here on a desk (A_d_loaded), so both popovers read the one switch. On is the only way a time changes today.
  const [moveEvent, setMoveEvent] = useState(true);
  const start = new Date(data.start);
  const end = data.end ? new Date(data.end) : null;
  const dateWords = formatWith(start, { weekday: 'short', month: 'short', day: 'numeric', timeZone: data.zone });
  const closePop = () => setPop(null);
  const whoRows = useRef<HTMLDivElement | null>(null);
  const whoTitle = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => {
    if (who) whoTitle.current?.focus({ preventScroll: true });
  }, [who]);
  useEffect(() => {
    if (openTime > 0) {
      onWho(false);
      setPop('time');
    }
    // Only a new ask for the time opens it, not a new callback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openTime]);
  const backFromWho = () => {
    onWho(false);
    requestAnimationFrame(() => whoRows.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }));
  };
  /** Each drill's part of the game, so what the plan trains is worked out again as its blocks change. */
  const areas = useMemo(() => new Map(data.drills.map((d) => [d.ref, areaOfWord(d.area)])), [data.drills]);
  if (who) {
    return (
      // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Escape from any control in the page goes back to Plan details.
      <div className="ch-prb-pd ch-prb-pd--page" data-ch="plan-details-groups" onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); backFromWho(); } }}>
        <div className="ch-prb-pd__pagebar">
          <button data-ctl="CTL-P017-262" type="button" className="ch-prb-pd__back" onClick={backFromWho}>
            <Icon icon={ChevronLeft} size={18} />
            <span>Plan details</span>
          </button>
          <h2 ref={whoTitle} tabIndex={-1}>
            Who’s coming
          </h2>
        </div>
        <WhoPanel body={body} roster={data.roster} saved={data.savedGroups} setBody={setBody} />
      </div>
    );
  }
  return (
    <div className="ch-prb-pd" data-ch="plan-details">
      <div className="ch-prb-pd__head">
        <h2>Plan details</h2>
        {saveWords && (
          <span className="ch-prb-pd__save ch-num" aria-hidden="true">
            {saveWords}
          </span>
        )}
      </div>
      <Field label="Day and time">
        <div className={'ch-prb-pd__when ' + TIME_POPOVER_HOST}>
          {/* Two plain fields, no icons (A_d_loaded): the day, and the time without its AM or PM, which the name still says. */}
          <button data-ctl="CTL-P017-209" ref={dateRef} type="button" className="ch-prb-pd__fld" aria-haspopup="dialog" aria-expanded={pop === 'date'} onClick={() => setPop(pop === 'date' ? null : 'date')}>
            {dateWords}
          </button>
          <button data-ctl="CTL-P017-210" ref={timeRef} type="button" className="ch-prb-pd__fld ch-num" aria-label={rangeText(start, end, data.zone)} aria-haspopup="dialog" aria-expanded={pop === 'time'} onClick={() => setPop(pop === 'time' ? null : 'time')}>
            {rangeText(start, end, data.zone).replace(/\s?[AP]M$/, '')}
          </button>
          <TimePopover {...time} moveEvent={moveEvent} mode="date" open={pop === 'date'} onClose={closePop} anchorRef={dateRef} />
          <TimePopover {...time} moveEvent={moveEvent} mode="time" open={pop === 'time'} onClose={closePop} anchorRef={timeRef} />
        </div>
        <MoveEventRow desk on={moveEvent} onChange={setMoveEvent} seriesLine={calendarLine(!!data.inSeries)} planTime={!!(data.planTimeReady && data.planId)} />
      </Field>
      <Field label="Where" htmlFor="ch-prb-where">
        <Input kind="text" id="ch-prb-where" className="ch-input" maxLength={80} value={body.place} onChange={(e) => { const place = e.target.value; setBody((b) => ({ ...b, place })); }} />
      </Field>
      <Field label="Focus" htmlFor="ch-prb-focus">
        <Textarea kind="notes" id="ch-prb-focus" className="ch-textarea" rows={2} maxLength={140} value={body.focus} onChange={(e) => { const focus = e.target.value; setBody((b) => ({ ...b, focus })); }} />
      </Field>
      <section className="ch-prb-pd__who" aria-label="Who’s coming">
        <div className="ch-prb-pd__whohead">
          <h3>Who’s coming</h3>
          <span className="ch-num">{plural(body.players.length, 'player')}{data.coaches.length ? `, ${plural(data.coaches.length, 'coach', 'coaches')}` : ''}</span>
        </div>
        <WhoRows ref={whoRows} body={body} roster={data.roster} onOpen={() => onWho(true)} />
      </section>
      <RainPlanSwitch {...rain} desk />
      <PlanParts mix={planMix(bucketsOf(activeBody(body, rain.activeVariant).variants.main.blocks, (ref) => areas.get(`${ref.src}:${ref.id}`) ?? null))} />
      {(onPublishLater || onSaveTemplate || onDelete) && (
        <div className="ch-prb-pd__quiet">
          {onPublishLater && (
            <button data-ctl="CTL-P017-211" type="button" onClick={onPublishLater}>
              Publish later
            </button>
          )}
          {onSaveTemplate && (
            <button data-ctl="CTL-P017-267" type="button" onClick={onSaveTemplate}>
              Save as template
            </button>
          )}
          {onDelete && (
            <button data-ctl="CTL-P017-212" type="button" className="is-danger" onClick={onDelete}>
              Delete draft
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const TILE_TONES = 'ABCDEF';

/**
 * Who's coming on a desk (A_d_loaded): one row a group, its letter and its players' first names; then anyone in no group. Every row opens the
 * groups page. With no groups yet, one row says so and opens it too (Split evenly and Add group are there).
 */
function WhoRows({ ref, body, roster, onOpen }: { ref: Ref<HTMLDivElement>; body: PlanBodyV2; roster: ChBuilderData['roster']; onOpen: () => void }) {
  const names = new Map(roster.map((p) => [p.id, p.name]));
  const listOf = (ids: readonly string[]) => (ids.length ? ids.map((p) => firstName(names.get(p) ?? '') || 'A player').join(', ') : 'No players yet');
  const loose = body.players.filter((p) => !body.groups.some((g) => g.players.includes(p)));
  const row = (key: string, lead: ReactNode, words: string, label: string) => (
    <button data-ctl="CTL-P017-263" key={key} type="button" className="ch-prb-pd__wrow" aria-label={label} onClick={onOpen}>
      {lead}
      <span className="ch-prb-pd__wnames">{words}</span>
    </button>
  );
  return (
    <div ref={ref} className="ch-prb-pd__card ch-prb-pd__wlist">
      {body.groups.map((g, i) =>
        row(
          g.id,
          <span className={`ch-prb-pd__tile ch-prc-disc g-${TILE_TONES[i % TILE_TONES.length]}`} aria-hidden="true">
            {g.name}
          </span>,
          listOf(g.players),
          `${groupLabel(g.name)}: ${listOf(g.players)}. Edit groups`,
        ),
      )}
      {body.groups.length > 0 && loose.length > 0 && row('loose', <Icon icon={Users} size={16} className="ch-prb-pd__wico" />, `Not in a group: ${listOf(loose)}`, `Not in a group: ${listOf(loose)}. Edit groups`)}
      {body.groups.length === 0 && row('none', <Icon icon={Users} size={16} className="ch-prb-pd__wico" />, 'No groups yet', 'No groups yet. Edit groups')}
    </div>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="ch-field">
      {htmlFor ? (
        <label className="ch-field__label" htmlFor={htmlFor}>
          {label}
        </label>
      ) : (
        <span className="ch-field__label">{label}</span>
      )}
      {children}
    </div>
  );
}

/* ------------------------------------------------------------- phone sheets */

export type HeaderSheetId = 'place' | 'focus' | 'who' | 'helm';

interface SheetsProps {
  open: HeaderSheetId | null;
  onClose: () => void;
  data: ChBuilderData;
  body: PlanBodyV2;
  setBody: (next: (b: PlanBodyV2) => PlanBodyV2) => void;
  /** Change with CoachHelm's Send. */
  onAsk: (words: string) => void;
}

/**
 * The phone's Place, Focus, Who's coming and Change with CoachHelm sheets. Each holds a draft like the block sheet: Done applies it to the
 * plan (which then autosaves); Cancel, or a drag down with changes, asks "Discard your changes?" (FormSheet's own ask).
 */
export function HeaderSheets({ open, onClose, data, body, setBody, onAsk }: SheetsProps) {
  const place = useOpenKey(open === 'place');
  const focus = useOpenKey(open === 'focus');
  const who = useOpenKey(open === 'who');
  const helm = useOpenKey(open === 'helm');
  return (
    <>
      <TextSheet key={`place:${place}`} open={open === 'place'} onClose={onClose} title="Where" value={body.place} onDone={(place) => setBody((b) => ({ ...b, place }))} />
      <TextSheet key={`focus:${focus}`} open={open === 'focus'} onClose={onClose} title="Focus" value={body.focus} multiline onDone={(focus) => setBody((b) => ({ ...b, focus }))} />
      <WhoSheet key={`who:${who}`} open={open === 'who'} onClose={onClose} data={data} body={body} setBody={setBody} />
      <AskSheet key={`helm:${helm}`} open={open === 'helm'} onClose={onClose} onAsk={onAsk} />
    </>
  );
}

function TextSheet({ open, onClose, title, value, multiline, onDone }: { open: boolean; onClose: () => void; title: string; value: string; multiline?: boolean; onDone: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  const id = `ch-prb-sheet-${title.toLowerCase()}`;
  return (
    <FormSheet open={open} onClose={onClose} title={title} actionLabel="Done" dirty={draft !== value} onAction={() => { onDone(draft.trim()); onClose(); }}>
      <div className="ch-prc-fields">
        {multiline ? (
          <Textarea kind="notes" id={id} className="ch-textarea" aria-label={title} rows={3} maxLength={140} value={draft} onChange={(e) => setDraft(e.target.value)} />
        ) : (
          <Input kind="text" id={id} className="ch-input" aria-label={title} maxLength={80} value={draft} onChange={(e) => setDraft(e.target.value)} />
        )}
      </div>
    </FormSheet>
  );
}

function WhoSheet({ open, onClose, data, body, setBody }: Omit<SheetsProps, 'onAsk' | 'open'> & { open: boolean }) {
  const [draft, setDraft] = useState(body);
  const dirty = JSON.stringify([draft.groups, draft.players]) !== JSON.stringify([body.groups, body.players]);
  return (
    <FormSheet open={open} onClose={onClose} title="Who’s coming" actionLabel="Done" dirty={dirty} full onAction={() => { setBody((b) => ({ ...b, groups: draft.groups, players: draft.players })); onClose(); }}>
      <WhoPanel body={draft} roster={data.roster} saved={data.savedGroups} setBody={(fn) => setDraft(fn)} />
    </FormSheet>
  );
}

/** The groups panel with its Split evenly sheet: who is in the practice and which group each player is in. */
export function WhoPanel({ body, roster, saved, setBody }: { body: PlanBodyV2; roster: ChBuilderData['roster']; saved?: ChBuilderData['savedGroups']; setBody: (next: (b: PlanBodyV2) => PlanBodyV2) => void }) {
  const [split, setSplit] = useState(false);
  return (
    <>
      <GroupsPanel body={body} roster={roster} hasStations={body.variants.main.blocks.some((b) => b.kind === 'stations')} setBody={setBody} saved={saved} onSplitEvenly={() => setSplit(true)} />
      <SplitSheet open={split} onClose={() => setSplit(false)} body={body} onSplit={(n) => setBody((b) => splitGroups(b, n))} />
    </>
  );
}

/** Split evenly: the number of groups, then the players dealt into them. Replaces the groups the plan has. */
function SplitSheet({ open, onClose, body, onSplit }: { open: boolean; onClose: () => void; body: PlanBodyV2; onSplit: (n: number) => void }) {
  const [n, setN] = useState(3);
  return (
    <PracticeSheet open={open} onClose={onClose} title="Split evenly" actionLabel="Split" onAction={() => { onSplit(n); onClose(); }} code="CH-13582" note={body.groups.some((g) => g.players.length) ? 'This replaces the groups you have.' : undefined}>
      <div className="ch-prc-fields">
        <Segmented label="Number of groups" value={String(n)} options={[2, 3, 4, 5, 6].map((v) => ({ value: String(v), label: String(v) }))} onChange={(v) => setN(Number(v))} />
        <p className="ch-prc-note">{plural(body.players.length, 'player')} into {n} groups.</p>
      </div>
    </PracticeSheet>
  );
}

function AskSheet({ open, onClose, onAsk }: { open: boolean; onClose: () => void; onAsk: (words: string) => void }) {
  const [ask, setAsk] = useState('');
  return (
    <PracticeSheet open={open} onClose={onClose} title="Change with CoachHelm" actionLabel="Send" actionDisabled={!ask.trim()} dirty={!!ask.trim()} onAction={() => { onClose(); onAsk(ask); }}>
      <div className="ch-prc-fields">
        <Input kind="text" enterKeyHint="send" className="ch-input" aria-label="What you want" maxLength={280} value={ask} placeholder="More pressure, finish on the course…" onChange={(e) => setAsk(e.target.value)} />
      </div>
    </PracticeSheet>
  );
}
