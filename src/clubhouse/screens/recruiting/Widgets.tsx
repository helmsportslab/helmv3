'use client';

import { CalendarPlus, CalendarRange, ChevronRight, CircleHelp, GraduationCap, ListTodo } from 'lucide-react';
import type { CSSProperties } from 'react';
import { CH_STAGES, dayLabelOf, isNextStepLate, stageMeta } from '../../data/recruiting-shape';
import { classLines, dayAway, daysSince, daysUntil, noteLog, plateOf, seasonTrack, upNext, visitAhead, type ChClassLine, type ChUpNext } from '../../data/recruiting-widgets';
import { localDay, type ChPeriodKind } from '../../data/recruiting-calendar';
import { haptic } from '../../lib/haptics';
import { plural } from '../../lib/plural';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { Tile } from '../../ui/Tile';
import type { RecCtx } from './ctx';
import { CalendarLine } from './parts';

/**
 * Recruiting's cards, over the list they lead into: whom the coach owes something next, the classes being built, and the
 * recruiting calendar. Every figure is worked out from the page's own prospects (data/recruiting-widgets.ts), and each card
 * opens the thing it speaks of.
 */

// ── Up next ────────────────────────────────────────────────────────────────

const UP_NEXT_DESK = 4;
const UP_NEXT_PHONE = 3;

export function UpNext({ c, phone = false }: { c: RecCtx; phone?: boolean }) {
  const all = upNext(c.prospects, c.now, c.tz);
  const rows = all.slice(0, phone ? UP_NEXT_PHONE : UP_NEXT_DESK);
  const late = all.filter((x) => x.kind === 'dated' && x.late).length;
  const open = all.filter((x) => x.kind === 'unplanned').length;
  // One fact beside the title, the more pressing one: both wouldn't fit beside See all.
  const meta = late ? `${late} overdue` : open && !phone ? `${open} with nothing planned` : '';
  const more = all.length - rows.length;
  return (
    <Tile
      className="ch-rec-w ch-rec-up-next ch-br-green"
      rank="lead"
      icon={ListTodo}
      title="Up next"
      list
      meta={meta || undefined}
      action={
        more > 0 ? (
          <Button data-ctl="CTL-P014-044" variant="ghost" size="sm" onClick={() => c.showSteps()}>
            See all {all.length}
          </Button>
        ) : undefined
      }
    >
      {rows.length ? (
        <ul className="ch-rec-un">
          {/* A step that is saved, moved or done leaves in place and the rest close up. */}
          <ListPresence>
            {rows.map((x) => (
              <PresenceRow as="li" key={x.p.id}>
                <UpNextRow x={x} c={c} />
              </PresenceRow>
            ))}
          </ListPresence>
        </ul>
      ) : (
        <p className="ch-rec-w__none">Nobody is waiting on you. Set a next step on a prospect and it shows here by its day.</p>
      )}
    </Tile>
  );
}

function UpNextRow({ x, c }: { x: ChUpNext; c: RecCtx }) {
  const late = x.kind === 'dated' && x.late;
  const plan = x.kind === 'unplanned' && c.nextStepEditable;
  return (
    <button
      data-ctl="CTL-P014-045"
      type="button"
      className={`ch-rec-un__row is-${x.kind}` + (late ? ' is-late' : '')}
      onClick={() => (plan ? c.startEdit(x.p, 'nextLabel') : c.reveal(x.p.id))}
    >
      <DatePlate x={x} />
      <span className="ch-rec-un__t">
        <span className="ch-rec-un__what">{x.kind === 'unplanned' ? 'No next step yet' : x.label}</span>
        <span className="ch-rec-un__who">
          {x.p.name}
          {/* The dot stays with the name, so a wrapped line never starts on it. */}
          <span className="ch-rec-un__stage">{'\u00a0'}· {stageMeta(x.p.stage).label}</span>
        </span>
      </span>
      <span className="ch-rec-un__when ch-num">{x.kind === 'dated' ? dayAway(x.days) : x.kind === 'undated' ? 'No day set' : plan ? 'Plan one' : ''}</span>
      <Icon icon={ChevronRight} size={16} className="ch-rec-un__go" />
    </button>
  );
}

/** A brass calendar leaf with the step's day on it; an outline where there is no day to show. */
function DatePlate({ x }: { x: ChUpNext }) {
  if (x.kind !== 'dated') {
    return (
      <span className="ch-rec-leaf is-blank" aria-hidden="true">
        <Icon icon={x.kind === 'undated' ? CircleHelp : CalendarPlus} size={18} />
      </span>
    );
  }
  const d = plateOf(x.day);
  return (
    <span className="ch-rec-leaf">
      <span>{d.month}</span> <b className="ch-num">{d.day}</b>
      <span className="ch-sr-only">, </span>
    </span>
  );
}

// ── Classes ────────────────────────────────────────────────────────────────

const MARKS = 8;
const MAX_CLASSES = 4;

export function Classes({ c }: { c: RecCtx }) {
  const { lines, unknown } = classLines(c.prospects, c.leaving, c.now, c.tz);
  // The soonest classes, and always the one the list is showing.
  const shown = lines.filter((l, i) => i < MAX_CLASSES || l.year === c.classYear);
  const rest = lines.length - shown.length;
  return (
    <Tile className="ch-rec-w ch-rec-cls" icon={GraduationCap} title="Classes" list>
      {shown.length ? (
        <>
          <ul className="ch-rec-cl">
            {shown.map((l) => (
              <li key={l.year}>
                <ClassRow l={l} c={c} />
              </li>
            ))}
          </ul>
          <p className="ch-rec-cl__key" aria-hidden="true">
            {[...CH_STAGES].reverse().map((s) => (
              <span key={s.value}>
                <i className={`ch-rec-mark is-${s.value}`} />
                {s.label}
              </span>
            ))}
          </p>
        </>
      ) : null}
      {(unknown > 0 || rest > 0) && (
        <p className="ch-rec-w__foot">{[rest > 0 ? `${plural(rest, 'more class', 'more classes')}` : null, unknown > 0 ? `${unknown} with no class year` : null].filter(Boolean).join(' · ')}</p>
      )}
    </Tile>
  );
}

function ClassRow({ l, c }: { l: ChClassLine; c: RecCtx }) {
  const on = c.classYear === l.year;
  const body = (
    <>
      <b className="ch-rec-cl__y ch-num">{l.year}</b>
      <span className="ch-rec-cl__b">
        <span className="ch-rec-cl__m" aria-hidden="true">
          {l.stages.slice(0, l.stages.length > MARKS ? MARKS - 1 : MARKS).map((s, i) => (
            <i key={i} className={`ch-rec-mark is-${s}`} />
          ))}
          {l.stages.length > MARKS && <span className="ch-num">+{l.stages.length - MARKS + 1}</span>}
          {l.total === 0 && <i className="ch-rec-cl__gap" />}
        </span>
        <span className="ch-rec-cl__f ch-num">
          {l.total > 0 && <span className="ch-sr-only">{plural(l.total, 'prospect')}, </span>}
          {l.committed ? <b>{l.committed} committed</b> : <span>{l.total ? '0 committed' : 'Nobody yet'}</span>}
          {!!l.leaving && (
            <>
              <span className="ch-rec-cl__dot"> · </span>
              <span>{l.leaving} graduating</span>
            </>
          )}
        </span>
      </span>
    </>
  );
  if (!l.total) return <div className="ch-rec-cl__row is-none">{body}</div>;
  return (
    <button
      data-ctl="CTL-P014-046"
      type="button"
      className={'ch-rec-cl__row' + (on ? ' ch-br-chosen' : '')}
      aria-pressed={on}
      onClick={() => {
        haptic('select');
        c.showClass(on ? null : l.year);
      }}
    >
      {body}
    </button>
  );
}

// ── The recruiting calendar ────────────────────────────────────────────────

const PERIOD: Record<ChPeriodKind, string> = { contact: 'Contact', quiet: 'Quiet', dead: 'Dead' };

/** Nothing sourced to say (a program the rule books don't answer for) draws no card, as the line drew none. */
export const hasCalendar = (c: RecCtx) => !!c.calendar.line || !c.calendar.fromTeam;

export function Calendar({ c }: { c: RecCtx }) {
  const { division, gender } = c.calendar;
  const track = seasonTrack(division, gender, c.now, c.tz);
  const visit = c.nextStep ? visitAhead(c.prospects, division, gender, c.now, c.tz) : null;
  if (!hasCalendar(c)) return null;
  return (
    <Tile className="ch-rec-w ch-rec-season" icon={CalendarRange} title="Contact periods">
      <CalendarLine c={c} />
      {track && (
        <>
          <div className="ch-rec-tr" aria-hidden="true">
            <div className="ch-rec-tr__bar">
              {track.parts.map((p) => (
                <i key={p.from} className={`is-${p.kind}`} style={{ left: `${p.from}%`, width: `${p.width}%` } as CSSProperties} />
              ))}
            </div>
            <i className="ch-rec-tr__now" style={{ left: `${track.today}%` } as CSSProperties} />
            <div className="ch-rec-tr__x">
              {track.months.map((m) => (
                <span key={m.label} style={{ left: `${m.at}%` } as CSSProperties}>
                  {m.label}
                </span>
              ))}
            </div>
          </div>
          {/* What changes next, each beside the mark it has on the season above, so the list is the key too. */}
          {track.coming.length > 0 && (
            <ul className="ch-rec-coming" aria-label="Coming up">
              {track.coming.map((p) => (
                <li key={p.from}>
                  <i className={`is-${p.kind}`} aria-hidden="true" />
                  <span>
                    {PERIOD[p.kind]}
                    <span className="ch-rec-coming__p"> period</span>{' '}
                  </span>
                  <span className="ch-num">{dayLabelOf(p.from, c.now, c.tz)}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {visit && (
        <button data-ctl="CTL-P014-048" type="button" className={'ch-rec-visit' + (visit.period === 'dead' ? ' is-dead' : '')} onClick={() => c.reveal(visit.p.id)}>
          <span>
            <b>
              {visit.label} <span className="ch-num">{dayLabelOf(visit.day, c.now, c.tz).replace(' ', '\u00a0')}</span>
            </b>{' '}
            <span>
              {visit.p.name}, {visit.period === 'dead' ? 'in a dead period' : `in the ${visit.period} period`}
            </span>
          </span>
          <Icon icon={ChevronRight} size={16} />
        </button>
      )}
    </Tile>
  );
}

/** A first visit's picture: the four stages a prospect moves through, in the marks the page uses, ending on the brass one. */
export function StagePath() {
  return (
    <span className="ch-rec-path" aria-hidden="true">
      {CH_STAGES.map((s) => (
        <span key={s.value}>
          <i className={`ch-rec-mark is-${s.value}`} />
          {s.label}
        </span>
      ))}
    </span>
  );
}

// ── A prospect at a glance ─────────────────────────────────────────────────

/** Three facts under the stage: how far off the next step is, when somebody last wrote a note, how long they've been followed. */
export function Glance({ p, c }: { p: NonNullable<RecCtx['open']>; c: RecCtx }) {
  const today = localDay(c.now, c.tz).day;
  const day = p.nextStepDate;
  // A committed prospect's step whose day has passed is over, not owed: it gives its day.
  const step = day ? (p.stage === 'committed' && day < today ? dayLabelOf(day, c.now, c.tz) : dayAway(daysUntil(day, c.now, c.tz))) : p.nextStepLabel?.trim() ? 'No day set' : null;
  const note = noteLog(p.notes).find((n) => n.day);
  const since = daysSince(p.createdAt, c.now, c.tz);
  // Only what there is to say: a prospect with nothing yet has sections below that ask for it.
  const facts: Array<{ k: string; v: string; late?: boolean }> = [
    ...(c.nextStep && step ? [{ k: 'Next step', v: step, late: isNextStepLate(p, c.now, c.tz) }] : []),
    ...(note ? [{ k: 'Last note', v: note.day!.replace(`, ${today.slice(0, 4)}`, '') }] : []),
    ...(since > 0 ? [{ k: 'On your list', v: since < 60 ? plural(since, 'day') : plural(Math.round(since / 30.4), 'month') }] : []),
  ];
  // One fact alone would only repeat the section under it.
  if (facts.length < 2) return null;
  return (
    <dl className="ch-rec-gl">
      {facts.map((f) => (
        <div key={f.k} className={f.late ? 'is-late' : undefined}>
          <dt>{f.k}</dt>
          <dd className="ch-num">{f.v}</dd>
        </div>
      ))}
    </dl>
  );
}
