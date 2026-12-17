'use client';

import { CalendarDays, Clock, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import type { ChBuilderData } from '../../../data/practice-home-shape';
import { formatWith } from '../../../lib/dates';
import { plural } from '../../../lib/plural';
import { Segmented } from '../../../ui/Segmented';
import { FormSheet } from '../../../ui/FormSheet';
import { Icon } from '../../../ui/Icon';
import { Input, Textarea } from '../../../ui/Input';
import { PracticeSheet } from '../PracticeSheet';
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
  /** CoachHelm is on for the team: "Change with CoachHelm" shows. */
  onChangeWithHelm?: () => void;
  onPublishLater?: () => void;
  onDelete?: () => void;
  /** Counts up each time something asks for Day and time (Extend, a late row's line): the time popover opens. */
  openTime?: number;
}

/**
 * Plan details (RD-001, the desk's inspector with nothing selected): when, where, the focus, who is coming and the rain plan. Each edits the
 * plan as it changes, like a block in the inspector; only Day and time waits for its own Save (it moves the calendar's event, once).
 */
export function PlanDetails({ data, body, setBody, time, rain, onChangeWithHelm, onPublishLater, onDelete, openTime = 0 }: DetailsProps) {
  const dateRef = useRef<HTMLButtonElement | null>(null);
  const timeRef = useRef<HTMLButtonElement | null>(null);
  const [pop, setPop] = useState<'date' | 'time' | null>(null);
  // "Move the calendar event too" sits here on a desk (A_d_loaded), so both popovers read the one switch. On is the only way a time changes today.
  const [moveEvent, setMoveEvent] = useState(true);
  const start = new Date(data.start);
  const end = data.end ? new Date(data.end) : null;
  const dateWords = formatWith(start, { weekday: 'short', month: 'short', day: 'numeric', timeZone: data.zone });
  const closePop = () => setPop(null);
  useEffect(() => {
    if (openTime > 0) setPop('time');
  }, [openTime]);
  return (
    <div className="ch-prb-pd" data-ch="plan-details">
      <div className="ch-prb-pd__head">
        <h2>Plan details</h2>
        {onChangeWithHelm && (
          <button data-ctl="CTL-P017-208" type="button" className="ch-prb-pd__helm" onClick={onChangeWithHelm}>
            <Icon icon={Sparkles} size={16} />
            Change with CoachHelm
          </button>
        )}
      </div>
      <Field label="Day and time">
        <div className={'ch-prb-pd__when ' + TIME_POPOVER_HOST}>
          <button data-ctl="CTL-P017-209" ref={dateRef} type="button" className="ch-prb-pd__fld" aria-haspopup="dialog" aria-expanded={pop === 'date'} onClick={() => setPop(pop === 'date' ? null : 'date')}>
            <Icon icon={CalendarDays} size={16} />
            {dateWords}
          </button>
          <button data-ctl="CTL-P017-210" ref={timeRef} type="button" className="ch-prb-pd__fld" aria-haspopup="dialog" aria-expanded={pop === 'time'} onClick={() => setPop(pop === 'time' ? null : 'time')}>
            <Icon icon={Clock} size={16} />
            {rangeText(start, end, data.zone)}
          </button>
          <TimePopover {...time} moveEvent={moveEvent} mode="date" open={pop === 'date'} onClose={closePop} anchorRef={dateRef} />
          <TimePopover {...time} moveEvent={moveEvent} mode="time" open={pop === 'time'} onClose={closePop} anchorRef={timeRef} />
        </div>
        <MoveEventRow desk on={moveEvent} onChange={setMoveEvent} seriesLine={calendarLine(!!data.inSeries)} />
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
        <WhoPanel body={body} roster={data.roster} setBody={setBody} />
      </section>
      <RainPlanSwitch {...rain} desk />
      {(onPublishLater || onDelete) && (
        <div className="ch-prb-pd__quiet">
          {onPublishLater && (
            <button data-ctl="CTL-P017-211" type="button" onClick={onPublishLater}>
              Publish later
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
  return (
    <>
      <TextSheet key={`place:${open === 'place'}`} open={open === 'place'} onClose={onClose} title="Where" value={body.place} onDone={(place) => setBody((b) => ({ ...b, place }))} />
      <TextSheet key={`focus:${open === 'focus'}`} open={open === 'focus'} onClose={onClose} title="Focus" value={body.focus} multiline onDone={(focus) => setBody((b) => ({ ...b, focus }))} />
      <WhoSheet key={`who:${open === 'who'}`} open={open === 'who'} onClose={onClose} data={data} body={body} setBody={setBody} />
      <AskSheet key={`helm:${open === 'helm'}`} open={open === 'helm'} onClose={onClose} onAsk={onAsk} />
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
      <WhoPanel body={draft} roster={data.roster} setBody={(fn) => setDraft(fn)} />
    </FormSheet>
  );
}

/** The groups panel with its Split evenly sheet: who is in the practice and which group each player is in. */
export function WhoPanel({ body, roster, setBody }: { body: PlanBodyV2; roster: ChBuilderData['roster']; setBody: (next: (b: PlanBodyV2) => PlanBodyV2) => void }) {
  const [split, setSplit] = useState(false);
  return (
    <>
      <GroupsPanel body={body} roster={roster} hasStations={body.variants.main.blocks.some((b) => b.kind === 'stations')} setBody={setBody} onSplitEvenly={() => setSplit(true)} />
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
    <PracticeSheet open={open} onClose={onClose} title="Change with CoachHelm" actionLabel="Send" actionDisabled={!ask.trim()} onAction={() => { onClose(); onAsk(ask); }}>
      <div className="ch-prc-fields">
        <Input kind="text" enterKeyHint="send" className="ch-input" aria-label="What you want" maxLength={280} value={ask} placeholder="More pressure, finish on the course…" onChange={(e) => setAsk(e.target.value)} />
      </div>
    </PracticeSheet>
  );
}
