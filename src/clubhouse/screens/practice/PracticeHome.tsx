'use client';

import type { PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { PracticeTabs } from './PracticeTabs';
import { CalendarDays, ChevronRight, Plus } from 'lucide-react';
import Link from 'next/link';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ChPlayerComingRow, ChPracticeHome, ChPracticeRow, ChPracticeState, ChPracticeTile } from '../../data/practice-home-shape';
import { NoData } from '../../ui/NoData';
import { pluralWord } from '../../lib/plural';
import { useChPhone } from '../../lib/use-phone';
import { PhoneTop } from '../../shell/phone-chrome';
import { PhoneIconAction } from '../../ui/PhoneBar';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { LargeTitle } from '../../ui/LargeTitle';
import { EmptyState } from '../../ui/States';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { Badge, type BadgeTone } from '../../ui/Badge';
import { DayLegend, DayStrip, type DaySeg } from './DayStrip';
import { fmtMinutes } from './builder/builder-model';
import { onCalendarWords, wholeFacts } from './facts';
import { NewPlanSheet, type NewPlanStart } from './NewPlanSheet';
import { OnNowCard } from './OnNowCard';
import { AreaSeat, seatOfBlock } from './AreaSeat';
import { groupLabel } from '@/lib/golf/group-label';
import { useLastShown, useOpenKey } from './use-open-key';
import { RainSwitch } from './RainSwitch';
import { reviewHref, upNextKeys } from './up-next';

/** The state's word and tone. A past plan reads "Ended" (05 S-PRC.past); the tone never carries the meaning alone. */
const STATE: Record<ChPracticeState, { word: string; tone: BadgeTone; dot?: boolean }> = {
  'No plan': { word: 'No plan', tone: 'neutral' },
  Draft: { word: 'Draft', tone: 'neutral', dot: true },
  Published: { word: 'Published', tone: 'positive' },
  'Edits not published': { word: 'Edits not published', tone: 'warning' },
  Done: { word: 'Ended', tone: 'neutral' },
  Cancelled: { word: 'Cancelled', tone: 'neutral' },
};

/** `narrow`: a day's tile, a seventh of the page, has room for the first word of "Edits not published"; the rest is still read out. */
export function StateChip({ state, narrow = false }: { state: ChPracticeState; narrow?: boolean }) {
  const s = STATE[state];
  return (
    <Badge tone={s.tone} dot={s.dot}>
      {narrow && state === 'Edits not published' ? (
        <span>
          Edits<span className="ch-sr-only"> not published</span>
        </span>
      ) : (
        s.word
      )}
    </Badge>
  );
}

/**
 * The states a player's Practice draws. A player sees only published plans, so "Published" says nothing to them and is left
 * off (audit 1 Dec 2026, screenshot 08); "Ended" still says something.
 */
const shows = (state: ChPracticeState, player: boolean) => !(player && state === 'Published');

/** This week: seven tiles, Monday to Sunday in the team's zone. A tile with a plan opens it; one without starts New plan on that practice. */
export function WeekStrip({ week, onPlan, player = false }: { week: ChPracticeTile[]; onPlan?: (eventId: string) => void; player?: boolean }) {
  const strip = useRef<HTMLDivElement>(null);
  // A phone's strip scrolls: today starts in view, on the page's edge (the strip's own padding: 16, or 20 from 414 wide), without
  // moving the page. Late in the week the strip rests at its end instead, where its last three tiles fill the width edge to edge.
  useEffect(() => {
    const box = strip.current;
    const today = box?.querySelector<HTMLElement>('.is-today');
    if (!box || !today || box.scrollWidth <= box.clientWidth) return;
    const edge = parseFloat(getComputedStyle(box).paddingLeft) || 0;
    box.scrollLeft = Math.max(0, today.offsetLeft - box.offsetLeft - edge);
  }, []);
  return (
    // A scrolling region takes focus so a keyboard can scroll it (axe scrollable-region-focusable, L-028).
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- the strip scrolls; it is a region, not a control
    <div ref={strip} className="ch-prc-week" role="list" aria-label="This week" tabIndex={0}>
      {week.map((t) => (
        <div key={t.key} role="listitem" className={'ch-prc-tile' + (t.today ? ' is-today' : '') + (t.items.length || t.away ? '' : ' is-off')} aria-current={t.today ? 'date' : undefined}>
          <span className="ch-prc-tile__d ch-num">
            <span>{t.day}</span>
            <b className="ch-num">{t.date}</b>
          </span>
          {/* A quiet dash, not six lines of "No practice" (W15); a reader still hears the words. F-0026: the shared no-data mark. */}
          {/* EAR-C51: a day the team is on the road says so, in place of the dash or above a practice there. */}
          {t.away && (
            <span className="ch-prc-tile__none is-away" title={t.away}>
              <span>Away</span>
              <span className="ch-sr-only">: {t.away}</span>
            </span>
          )}
          {t.items.length === 0 && !t.away && (
            <span className="ch-prc-tile__none">
              <NoData label="No practice" />
            </span>
          )}
          {t.items.map((it, i) => {
            const inner = (
              <>
                <span className="ch-num">{it.time}</span>
                {shows(it.state, player) && <StateChip state={it.state} narrow />}
              </>
            );
            return it.href ? (
              <Link data-ctl="CTL-P017-041" key={i} className="ch-prc-tile__it" href={it.href}>
                {inner}
              </Link>
            ) : it.eventId && onPlan ? (
              <button data-ctl="CTL-P017-042" key={i} type="button" className="ch-prc-tile__it" onClick={() => onPlan(it.eventId!)}>
                {inner}
              </button>
            ) : (
              <span key={i} className="ch-prc-tile__it">
                {inner}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/**
 * PRAC-8 (owner pick A, 3 Dec 2026): a coach row's one quiet line, so follow-up starts on the list: Seen by on a coming published
 * plan, own work done on one that is over. What still needs someone is champagne (attention), never red; a
 * count that didn't read isn't there.
 */
export function followParts(f: NonNullable<ChPracticeRow['follow']>): Array<{ text: string; attention: boolean }> {
  const parts: Array<{ text: string; attention: boolean }> = [];
  if (f.seen) parts.push({ text: `Seen by ${f.seen.n} of ${f.seen.of}`, attention: f.seen.n < f.seen.of });
  if (f.ownWork) parts.push({ text: `Own work ${f.ownWork.done} of ${f.ownWork.of} done`, attention: f.ownWork.done < f.ownWork.of });
  return parts;
}

function FollowLine({ follow }: { follow: NonNullable<ChPracticeRow['follow']> }) {
  const parts = followParts(follow);
  if (!parts.length) return null;
  return (
    <span className="ch-prc-row__f ch-num" data-ch="row-follow">
      {parts.map((p, i) => (
        <Fragment key={p.text}>
          {i > 0 && ' · '}
          <span className={p.attention ? 'is-attention' : undefined}>{p.text}</span>
        </Fragment>
      ))}
    </span>
  );
}

export function PlanRows({ rows, label, player = false }: { rows: ChPlayerComingRow[]; label: string; player?: boolean }) {
  return (
    <ul className="ch-prc-rows" aria-label={label}>
      {rows.map((r) => {
        const words = (
          <span className="ch-prc-row__m">
            <span className="ch-prc-row__top">
              <b>{r.title}</b>
              {/* A player's practice with no plan says so in its own line. */}
              {r.href && shows(r.state, player) && <StateChip state={r.state} />}
            </span>
            <span className="ch-prc-row__w ch-num">{wholeFacts([r.day, r.time, r.place].filter(Boolean).join(' · '))}</span>
            {r.onCalendar && <span className="ch-prc-row__c ch-num">{onCalendarWords(r.onCalendar)}</span>}
            {r.line && <span className="ch-prc-row__l ch-num">{r.line}</span>}
            {!player && r.follow && <FollowLine follow={r.follow} />}
          </span>
        );
        return (
          <li key={r.id}>
            {r.href ? (
              <Link data-ctl="CTL-P017-043" href={r.href} className="ch-prc-row" data-ch-press=".97">
                {words}
                <Icon icon={ChevronRight} size={16} />
              </Link>
            ) : (
              <div className="ch-prc-row">{words}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Who and when, in four facts at most: when players are due, who is in it, how it is split, who has read it. A fact that isn't
 * known isn't there, and somebody left out or not reached yet is the one in brass.
 */
function UpNextFacts({ up }: { up: NonNullable<ChPracticeHome['upNext']> }) {
  const facts: Array<{ k: string; v: string; todo?: boolean }> = [];
  if (up.beThere) facts.push({ k: 'Be there', v: up.beThere });
  if (up.inPlan) facts.push({ k: 'In the plan', v: `${up.inPlan.n} of ${up.inPlan.of}`, todo: up.inPlan.n < up.inPlan.of });
  if (up.groups?.length) facts.push({ k: pluralWord(up.groups.length, 'Group'), v: up.groups.length > 3 ? String(up.groups.length) : up.groups.map((g) => groupLabel(g).replace(/^Group /, '')).join(', ') });
  if (up.seen) facts.push({ k: 'Seen by', v: `${up.seen.n} of ${up.seen.of}`, todo: up.seen.n < up.seen.of });
  if (!facts.length) return null;
  return (
    <dl className="ch-prc-lead__f">
      {facts.map((f) => (
        <div key={f.k} data-todo={f.todo || undefined}>
          <dt>{f.k}</dt>
          <dd className="ch-num">{f.v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** On the history step whose New plan link has been used. */
const TAKEN = 'chNewPlanTaken';
const linkTaken = () => typeof window !== 'undefined' && !!(window.history.state as Record<string, unknown> | null)?.[TAKEN];

/** A phone's Up next lists the first blocks and says how many more; a desk has the room for the whole day. */
const UP_NEXT_ROWS = 4;

/**
 * Practice, the coach's tab (S-PRC.home): the week, what's up next, and every plan. New plan is the page's one primary action; on a phone it is the
 * bar's plus. With no plan ever made, one card with the ways to start (S-PRC.home-first-run), and no empty headers. New plan makes the
 * practice too when there is none to plan (Q7, owner, 12 Nov), so it is always there; the calendar stays a quiet link.
 */
export function PracticeHome({ data, openNew = false, previewSheet = false, template = null, templateFailed = false, newEvent = null, newCopy = null, templates = [], templatesFailed = false, savedGroups = [], waiting = null, widgets = null }: { /** Where the time goes, planned hours and the last practice, after the plans. Streamed by the route, so a plan never waits for strokes gained. */ widgets?: ReactNode; /** Scores kept on this phone that were never sent (WaitingScores). */ waiting?: ReactNode; newEvent?: string | null; /** Use for another practice, on a cancelled practice's plan: New plan opens on a copy of it. */ newCopy?: string | null; template?: { name: string; body: PlanBodyV2; minutes?: number | null } | null; templateFailed?: boolean; data: ChPracticeHome; openNew?: boolean; previewSheet?: boolean; /** The team's session templates, for New plan (RULES R3). */ templates?: Array<{ id: string; name: string; minutes: number | null; body: PlanBodyV2 }>; templatesFailed?: boolean; /** The team's saved groups, which fill a new plan's groups (R7). */ savedGroups?: Array<{ id: string; name: string; playerIds: string[] }> }) {
  const phone = useChPhone();
  // A link that opens New plan opens it once: the address drops its instructions, so a reload or Back to Practice shows the page.
  const [sheet, setSheet] = useState<{ event: string | null; start?: NewPlanStart; copy?: string | null; linked?: boolean } | null>(openNew && !linkTaken() ? { event: newEvent, copy: newCopy, linked: true } : null);
  // The template the link named is that opening's alone, and it outlives the plain address (a refresh reads the page without it).
  const [linkedTemplate] = useState(template);
  useEffect(() => {
    // A template that didn't load keeps its address, so a reload tries it again.
    if (!openNew || templateFailed) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has('new')) return;
    for (const p of ['new', 'template', 'event', 'copy']) url.searchParams.delete(p);
    window.history.replaceState({ [TAKEN]: true }, '', url.pathname + url.search + url.hash);
  }, [openNew, templateFailed]);
  // The sheet keeps what it opened on while it leaves, and starts fresh at the next opening.
  const shown = useLastShown(sheet);
  const sheetKey = useOpenKey(!!sheet);
  const [pastOpen, setPastOpen] = useState(false);
  const [pastShown, setPastShown] = useState(20);
  const newPlan = (start?: NewPlanStart) => setSheet({ event: null, start });
  const up = data.upNext;
  // The day to scale: each block as wide as its minutes. A plan read without lengths draws no strip rather than a guessed one.
  // Coloured by kind of work as the builder's is, when the plan was read with its drills; else a stretch a row, plain.
  // A rotation's stations keep their block's id ("block:station"), so the strip's words count it once.
  const segs: DaySeg[] = up?.day ? up.day.map((d, i) => ({ ...d, id: d.id ?? String(i) })) : up && up.rows.every((r) => typeof r.min === 'number') ? up.rows.map((r, i) => ({ id: String(i), min: r.min ?? 0 })) : [];
  // The plan Up next draws is not listed again under Drafts or Published: its name, day and blocks are already on the page, with the key that opens it.
  const drafts = up?.editHref ? data.drafts.filter((r) => r.href !== up.editHref) : data.drafts;
  const published = up?.planHref ? data.published.filter((r) => r.href !== up.planHref) : data.published;
  const calledOff = data.calledOff ?? [];
  const listed = !data.firstRun && drafts.length + published.length + data.past.length + calledOff.length > 0;
  const rowsShown = up ? (phone ? up.rows.slice(0, UP_NEXT_ROWS) : up.rows) : [];
  const more = up ? up.rows.length - rowsShown.length : 0;
  // EAR-C33: with nothing ahead the empty state carries New plan, so the head doesn't say it a second time.
  const emptyAhead = !data.firstRun && !up;
  const upHref = up?.planHref ?? up?.editHref ?? null;
  const capped = data.plansRead && data.plansRead.total > data.plansRead.shown ? data.plansRead : null;
  // W13, W52 then Q7 (owner, 12 Nov): with no practice on the calendar New plan's sheet asks the day and times and makes one, so
  // New plan is the page's one primary whatever the calendar holds. Every other key on the page is secondary or quieter.
  const calendar = (
    <Button data-ctl="CTL-P017-044" variant="ghost" href="/golf/dashboard/calendar">
      Open the calendar
    </Button>
  );
  const insights = (
    <Button data-ctl="CTL-P017-153" variant="ghost" href="/golf/dashboard/practice/insights" className={phone ? 'ch-btn--on-green' : undefined}>
      Insights and planned hours
    </Button>
  );
  return (
    <main className={'ch-page ch-prc' + (phone ? ' is-phone' : '')} data-ch="practice" aria-labelledby="ch-prc-title">
      {phone && <PhoneTop start heading={false} title="Practice" action={emptyAhead ? undefined : <PhoneIconAction data-ctl="CTL-P017-045" icon={Plus} label="New plan" onClick={() => newPlan()} />} />}
      <header className="ch-prc-h">
        <div>
          <LargeTitle id="ch-prc-title">Practice</LargeTitle>
          {data.weekLine && <p className="ch-prc-h__line ch-num">{data.weekLine}</p>}
          {/* On a phone the head stands on the bar's green (contrast option C, practice.css), where the ghost's own green would vanish. */}
          {phone && insights}
        </div>
        {!phone && (
          <div className="ch-prc-h__a">
            {insights}
            <Button data-ctl="CTL-P017-046" href="/golf/dashboard/practice/format">Plan format</Button>
            {!emptyAhead && (
              <Button data-ctl="CTL-P017-047" variant="primary" leftIcon={Plus} onClick={() => newPlan()}>
                New plan
              </Button>
            )}
          </div>
        )}
      </header>

      {/* The tabs sit under the head on all four of their pages, at both widths, so switching tabs never moves them (they were
          under Up next on a phone here and under the title on Drills, Groups and Templates). Plans' own week follows them. */}
      <PracticeTabs active="plans" />
      {waiting}

      {/* Each section that draws its own read fails on its own (GAP-S-10): the rest of Practice keeps working. */}
      <section aria-label="This week">
        <SectionBoundary surface="practice.week" label="This week" code="CH-13204">
          <WeekStrip week={data.week} onPlan={(event) => setSheet({ event })} />
        </SectionBoundary>
      </section>

      <div className={'ch-prc-home' + (listed ? ' has-plans' : '')}>
      {data.firstRun ? (
        <section className="ch-prc-card ch-prc-first" data-ch-code="CH-13396" aria-labelledby="ch-prc-first">
          <h2 id="ch-prc-first">Plan your first practice</h2>
          <p>Build it block by block, start from a template, or let CoachHelm draft it from your team’s data. Players see a plan only when you publish it.</p>
          {/* With nothing on the calendar each start asks the day and times first, and makes the practice with the plan. */}
          <ul className="ch-prc-starts">
            <li>
              <button data-ctl="CTL-P017-048" type="button" className="ch-prc-start" data-ch-press=".97" onClick={() => newPlan('ask')}>
                <span>
                  <b>Ask CoachHelm</b>
                  <span>You keep what you like.</span>
                </span>
                <Icon icon={ChevronRight} size={16} />
              </button>
            </li>
            <li>
              <Link data-ctl="CTL-P017-049" className="ch-prc-start" data-ch-press=".97" href="/golf/dashboard/practice/templates">
                <span>
                  <b>Start from a template</b>
                  <span>Six starters from GolfHelm, ready to change.</span>
                </span>
                <Icon icon={ChevronRight} size={16} />
              </Link>
            </li>
            <li>
              <button data-ctl="CTL-P017-050" type="button" className="ch-prc-start" data-ch-press=".97" onClick={() => newPlan('blank')}>
                <span>
                  <b>Start blank</b>
                  <span>Add blocks yourself.</span>
                </span>
                <Icon icon={ChevronRight} size={16} />
              </button>
            </li>
          </ul>
          {data.open.length === 0 && <div className="ch-prc-first__a">{calendar}</div>}
        </section>
      ) : (
        <>
          {up ? (
            <SectionBoundary surface="practice.next" label="Up next" code="CH-13204">
            {(() => {
              const keys = upNextKeys(up);
              const card = (
            <section className="ch-prc-card ch-prc-next ch-prc-lead ch-br-frame" aria-labelledby="ch-prc-next">
              {/* The green half says when, who and what for, with the next step on it; the white half is the day itself. */}
              <div className="ch-prc-lead__g ch-br-green">
              <div className="ch-prc-next__k">
                <span>Up next</span>
                {up.state ? <StateChip state={up.state} /> : <StateChip state="No plan" />}
              </div>
              <h2 id="ch-prc-next">{up.title}</h2>
              <p className="ch-prc-next__w ch-num">{wholeFacts(up.when)}</p>
              {up.onCalendar && <p className="ch-prc-next__c ch-num">{onCalendarWords(up.onCalendar)}</p>}
              {/* PRAC-C8: the blocks beside this are what players have. The edits only the coach has are named with their own length. */}
              {up.draftMinutes != null && (
                <p className="ch-prc-next__edits ch-num">
                  {up.minutes != null && <span>Players have {fmtMinutes(up.minutes)}.</span>} <span>Your edits: {fmtMinutes(up.draftMinutes)}.</span>
                </p>
              )}
              {up.focus && <p className="ch-prc-lead__focus">{up.focus}</p>}
              <UpNextFacts up={up} />
              {/* PRAC-7: the lead key is the step the plan is waiting for, in the plan page's words, filled; the rest are text keys.
                  Review and publish and Publish edits go to the builder's Review: Home never publishes (R9, R11). */}
              <div className="ch-prc-next__a" data-lead={keys.lead ?? undefined}>
                {keys.lead === 'blocks' && up.editHref && (
                  <Button data-ctl="CTL-P017-273" variant="primary" href={up.editHref}>
                    Add blocks
                  </Button>
                )}
                {keys.lead === 'finish' && up.editHref && (
                  <Button data-ctl="CTL-P017-274" variant="primary" href={up.editHref}>
                    Finish the plan
                  </Button>
                )}
                {keys.lead === 'review' && up.editHref && (
                  <Button data-ctl="CTL-P017-172" variant="primary" href={reviewHref(up.editHref)}>
                    Review and publish
                  </Button>
                )}
                {keys.lead === 'publishEdits' && up.editHref && (
                  <Button data-ctl="CTL-P017-173" variant="primary" href={reviewHref(up.editHref)}>
                    Publish edits
                  </Button>
                )}
                {keys.lead === 'build' && (
                  <Button data-ctl="CTL-P017-053" variant="primary" onClick={() => setSheet({ event: up.eventId })}>
                    Build plan
                  </Button>
                )}
                {(keys.lead === 'open' || keys.open) && up.planHref && (
                  <Button data-ctl="CTL-P017-051" variant={keys.lead === 'open' ? 'primary' : 'ghost'} className={keys.lead === 'open' ? undefined : 'ch-btn--on-green'} href={up.planHref}>
                    Open plan
                  </Button>
                )}
                {keys.edit && up.editHref && (
                  <Button data-ctl="CTL-P017-052" variant="ghost" className="ch-btn--on-green" href={up.editHref}>
                    {up.planHref ? 'Edit' : 'Keep building'}
                  </Button>
                )}
                {up.rain && <RainSwitch rain={up.rain} variant="ghost" onGreen />}
              </div>
              </div>
              <div className="ch-prc-lead__d">
              {up.rows.length > 0 ? (
                <>
                  <div className="ch-prc-next__day">
                    <DayStrip segs={segs} from={up.from} to={up.to} />
                    <DayLegend segs={segs} />
                  </div>
                  <ol className="ch-prc-next__rows">
                    {rowsShown.map((r, i) => (
                      <li key={i}>
                        <span className="ch-num">{r.time}</span>
                        <AreaSeat part={seatOfBlock(r.kind, r.parts)} />
                        <span className="ch-prc-lead__b">
                          <b>{r.title}</b>
                          {(r.place || !!r.parts?.length) && <span>{[r.place, ...(r.parts ?? [])].filter(Boolean).join('\u00a0· ')}</span>}
                        </span>
                        {typeof r.min === 'number' && <span className="ch-prc-lead__m ch-num">{fmtMinutes(r.min)}</span>}
                      </li>
                    ))}
                  </ol>
                  {more > 0 &&
                    (upHref ? (
                      <Link data-ctl="CTL-P017-154" href={upHref} className="ch-prc-next__more ch-num">
                        {more} more {pluralWord(more, 'block')} in the plan
                        <Icon icon={ChevronRight} size={16} />
                      </Link>
                    ) : (
                      <p className="ch-prc-next__more ch-num">and {more} more {pluralWord(more, 'block')}</p>
                    ))}
                </>
              ) : (
                <p className="ch-prc-next__none">{up.eventId ? 'No plan for this practice yet.' : up.liveUnread ? 'The plan players have didn’t load. Open the plan to see it.' : 'This plan has no blocks yet.'}</p>
              )}
              {/* PRAC-C34: the strip ends at the last block and the heading at the practice's end: what is between them, said once. */}
              {up.openMin != null && up.editHref && (
                <Link data-ctl="CTL-P017-275" href={up.editHref} className="ch-prc-next__more ch-num">
                  {fmtMinutes(up.openMin)} still open. Add a block
                  <Icon icon={ChevronRight} size={16} />
                </Link>
              )}
              </div>
            </section>
              );
              // PRAC-1: on the day, the card is On now (Run's window), and Up next again once the plan is over.
              return up.run ? <OnNowCard up={{ ...up, run: up.run }} fallback={card} /> : card;
            })()}
            </SectionBoundary>
          ) : (
            // The week's tiles already say there is no practice on each day: this says only what to do about it.
            <div className="ch-br-empty">
            <EmptyState
              compact
              size="page"
              icon={CalendarDays}
              shape="week"
              title="No practice on the calendar in the next two weeks"
              body="New plan puts one on the calendar and plans it."
              action={
                <Button data-ctl="CTL-P017-054" variant="primary" leftIcon={Plus} onClick={() => newPlan()}>
                  New plan
                </Button>
              }
              secondaryAction={calendar}
              code="CH-13396"
            />
            </div>
          )}
        </>
      )}

      {listed && (
        <div className="ch-prc-home__plans">
          {/* Home reads the newest edits first, up to a cap: past it, the page says so instead of stopping unsaid. */}
          {capped && (
            <p className="ch-prc-none ch-num" data-ch-code="CH-13204">
              Showing the {capped.shown} most recently edited of {capped.total} plans.
            </p>
          )}
          {drafts.length > 0 && (
            <section className="ch-prc-sec" aria-labelledby="ch-prc-drafts">
              <h2 id="ch-prc-drafts">Drafts</h2>
              <SectionBoundary surface="practice.drafts" label="Drafts" code="CH-13204">
                <PlanRows rows={drafts} label="Drafts" />
              </SectionBoundary>
            </section>
          )}
          {published.length > 0 && (
            <section className="ch-prc-sec" aria-labelledby="ch-prc-pub">
              <h2 id="ch-prc-pub">Published</h2>
              <SectionBoundary surface="practice.published" label="Published" code="CH-13204">
                <PlanRows rows={published} label="Published" />
              </SectionBoundary>
            </section>
          )}
          {calledOff.length > 0 && (
            <section className="ch-prc-sec" aria-labelledby="ch-prc-off">
              <h2 id="ch-prc-off">Cancelled</h2>
              <SectionBoundary surface="practice.cancelled" label="Cancelled" code="CH-13204">
                <PlanRows rows={calledOff} label="Cancelled" />
              </SectionBoundary>
            </section>
          )}
          {data.past.length > 0 && (
            <section className="ch-prc-sec">
              <button data-ctl="CTL-P017-055" type="button" className="ch-prc-open ch-num" aria-expanded={pastOpen} onClick={() => setPastOpen((v) => !v)}>
                Past plans ({data.past.length})
                <Icon icon={ChevronRight} size={16} />
              </button>
              {pastOpen && (
                <SectionBoundary surface="practice.past" label="Past plans" code="CH-13204">
                  <PlanRows rows={data.past.slice(0, pastShown)} label="Past plans" />
                </SectionBoundary>
              )}
              {pastOpen && data.past.length > pastShown && <Button data-ctl="CTL-P017-056" onClick={() => setPastShown((n) => n + 20)}>Show more</Button>}
            </section>
          )}
        </div>
      )}
      {!data.firstRun && widgets}
      </div>
      {phone && (
        <Link data-ctl="CTL-P017-057" href="/golf/dashboard/practice/format" className="ch-prc-open">
          Plan format
          <Icon icon={ChevronRight} size={16} />
        </Link>
      )}
      <NewPlanSheet key={sheetKey} template={shown?.linked ? linkedTemplate : null} templateFailed={!!shown?.linked && templateFailed} templates={templates} templatesFailed={templatesFailed} savedGroups={savedGroups} open={!!sheet} onClose={() => setSheet(null)} events={data.open} copies={data.copies} roster={data.roster} zone={data.zone} helper={data.helperOn ?? false} initialEvent={shown?.event} initialStart={shown?.start} initialCopy={shown?.copy} preview={previewSheet} />
    </main>
  );
}
