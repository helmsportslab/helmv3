'use client';

import { useState, type ReactNode } from 'react';
import { CalendarDays, Check, ChevronRight, ListChecks, Repeat2, Sparkles, Target, Users, type LucideIcon } from 'lucide-react';
import { areasOf, playersOf, startHere, type ChWhatsNew, type ChWhatsNewFocus, type ChWhatsNewItem, type ChWhatsNewStep } from '../../data/whats-new-shape';
import { playerFileHref } from '../../data/coachhelm-views-shape';
import type { ChReadArea } from '../../data/coachhelm-classify';
import { TERMS } from '../../lib/glossary';
import { plural, pluralWord } from '../../lib/plural';
import { rebuiltHref } from '../../shell/nav';
import { Avatar } from '../../ui/Avatar';
import { Meter, StatFigure } from '../../ui/Brass';
import { Button } from '../../ui/Button';
import { GolfGlyph, type GolfGlyphName } from '../../ui/golf-glyphs';
import { Icon } from '../../ui/Icon';
import { FeatureCard, LedgerList, LedgerRow } from '../../ui/Ledger';
import { RefreshNotice } from '../../ui/RefreshNotice';
import { EmptyState } from '../../ui/States';
import { Tile } from '../../ui/Tile';

export const AREA_NAME: Record<ChReadArea, string> = { scoring: 'Scoring', tee: 'Off the tee', approach: 'Approach', short: TERMS.shortGame.long, putting: 'Putting' };
const AREA_GLYPH: Record<ChReadArea, GolfGlyphName> = { scoring: 'flag', tee: 'tee', approach: 'target', short: 'chip', putting: 'putt' };
const STEP_ICON: Record<ChWhatsNewStep, LucideIcon> = { new: Sparkles, matured: Sparkles, resolved: Check, pattern: Repeat2, started: ListChecks, finished: Check };

/** The mark at a row's start: the part of the game an insight is about, else what happened. Decorative: the row says both in words. It wears the shared seat's classes: BrassSeat takes lucide icons only, and these are the app's golf marks. */
export function Seat({ it, picked = false }: { it: Pick<ChWhatsNewItem, 'area' | 'step'>; /** The part the list is showing. */ picked?: boolean }) {
  return (
    <span className={`ch-br-seat ch-br-seat--md ch-br-seat--${picked ? 'green' : 'wash'}`} aria-hidden="true">
      {picked ? <Icon icon={Check} size={16} /> : it.area ? <GolfGlyph name={AREA_GLYPH[it.area]} size={16} /> : <Icon icon={STEP_ICON[it.step]} size={16} />}
    </span>
  );
}

/** "1.7 strokes a round", with the figure leading: a line of its own on the phone, the row's end on a desk. */
export function Worth({ strokes, end = false }: { strokes: string; end?: boolean }) {
  return (
    <span className={'ch-wn-worth' + (end ? ' is-end' : '')}>
      <b className="ch-num">{strokes}</b> {strokes === '1.0' ? 'stroke' : 'strokes'} a round
    </span>
  );
}

/** Is there an insight the coach has not acted on, and whom is it about? Nothing to draw when there is none. */
export function pickStart(data: ChWhatsNew) {
  const order = startHere(data);
  return order.length > 0 ? { first: order[0]!, others: order.length - 1 } : null;
}

/**
 * Start here: the one insight of the week to open first (`startHere`), with what it is worth when CoachHelm has a real estimate. The
 * figure leads; the card opens the read, where a focus area is made from it.
 */
export function StartCard({ first, others, to, line, settledKnown }: { first: ChWhatsNewItem & { day: string }; others: number; to?: string; line?: string; settledKnown: boolean }) {
  return (
    <FeatureCard
      data-ctl="CTL-P013-420"
      className="ch-wn-start ch-br-green ch-br-frame ch-br-press"
      kicker="Start here"
      chip={first.area ? AREA_NAME[first.area] : first.what}
      title={
        <span className="ch-wn-start__head">
          {first.worth && <StatFigure size="lg" label="To gain" value={first.worth} unit={first.worth === '1.0' ? 'stroke a round' : 'strokes a round'} />}{' '}
          <span className="ch-wn-start__title">{first.title}</span>
        </span>
      }
      line={line}
      foot={
        <>
          <Avatar name={first.player} id={first.playerId} size="sm" ring />
          <span className="ch-wn-start__who">
            <b>{first.player}</b>{' '}
            <span>
              {settledKnown ? 'No focus area from this yet' : `${first.what}, ${/^(Today|Yesterday)$/.test(first.day) ? first.day.toLowerCase() : first.day}`}
              {others > 0 && `. ${plural(others, 'other player')} waiting too`}
            </span>
          </span>
          {to && (
            <span className="ch-wn-start__go">
              Open insight <Icon icon={ChevronRight} size={16} />
            </span>
          )}
        </>
      }
      href={to}
    />
  );
}

const TALLY: ReadonlyArray<[ChWhatsNewStep, string, string]> = [
  ['new', 'new insight', 'new insights'],
  ['matured', 'matured', 'matured'],
  ['resolved', 'resolved', 'resolved'],
  ['pattern', 'pattern', 'patterns'],
  ['started', 'focus area started', 'focus areas started'],
  ['finished', 'focus area finished', 'focus areas finished'],
];

/** "Tue", or its first letter where the words are too large for their column. */
const Day = ({ name }: { name: string }) => (
  <span className="ch-wn-bars__d">
    {name[0]}
    <span className="ch-wn-bars__rest">{name.slice(1)}</span>
  </span>
);

/** The week, a bar for each day with today in brass; a day with updates jumps to its card. Under it, what the updates were. */
export function WeekCard({ data, onDay, note }: { data: ChWhatsNew; onDay: (key: string) => void; note?: ReactNode }) {
  const most = Math.max(1, ...data.week.map((d) => d.count));
  const items = data.days.flatMap((d) => d.items);
  const tally = TALLY.flatMap(([step, one, other]) => {
    const n = items.filter((i) => i.step === step).length;
    return n > 0 ? [{ step, n, word: n === 1 ? one : other }] : [];
  });
  return (
    <Tile title="The week" icon={CalendarDays} rank="rim" className="ch-wn-week">
      <ol className="ch-wn-bars" aria-label="Updates each day">
        {data.week.map((d) => {
          const face = (
            <>
              <span className="ch-wn-bars__bar" style={{ ['--ch-wn-h' as string]: d.count / most }}>
                {/* Drawn, not text: the button's name starts with the day it shows. */}
                <span className="ch-wn-bars__n ch-num" data-n={d.count || ''} />
              </span>
              <Day name={d.today ? 'Today' : d.short} />
            </>
          );
          const cls = 'ch-wn-bars__c' + (d.today ? ' is-today' : '') + (d.count === 0 ? ' is-none' : '');
          return (
            <li key={d.key}>
              {d.count > 0 ? (
                <button type="button" className={cls} data-ctl="CTL-P013-421" aria-label={`${d.today || d.label.startsWith(d.short) ? d.label : `${d.short}, ${d.label}`}, ${plural(d.count, 'update')}. Go to this day`} onClick={() => onDay(d.key)}>
                  {face}
                </button>
              ) : (
                <span className={cls}>
                  <span aria-hidden="true" className="ch-wn-bars__face">
                    {face}
                  </span>
                  <span className="ch-sr-only">{d.label}, no updates</span>
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <ul className="ch-wn-tally">
        {tally.map((t) => (
          <li key={t.step}>
            <b className="ch-num">{t.n}</b> {t.word}
          </li>
        ))}
      </ul>
      {note && <p className="ch-wn-week__note">{note}</p>}
    </Tile>
  );
}

const FEW = 4;

/** What a card shows first, and the rest on the coach's ask. */
function useFew<T>(all: readonly T[], few: number): { shown: readonly T[]; more: ReactNode } {
  const [open, setOpen] = useState(false);
  // One left over is shown: a button to see a single row costs the room of the row.
  const extra = all.length - few > 1 ? all.length - few : 0;
  return {
    shown: open || extra <= 0 ? all : all.slice(0, few),
    more:
      extra > 0 ? (
        <Button data-ctl="CTL-P013-425" variant="ghost" size="sm" className="ch-wn-all" aria={{ expanded: open }} onClick={() => setOpen((o) => !o)}>
          {open ? 'Show fewer' : `Show all ${all.length}`}
        </Button>
      ) : null,
  };
}

/** One focus area still open. The line under it fills as its days run toward the check date. */
function FocusRow({ f }: { f: ChWhatsNewFocus }) {
  return (
    <LedgerRow
      data-ctl="CTL-P013-422"
      title={f.title}
      meta={
        <span className="ch-wn-side">
          <span>{f.player}</span>{' '}
          <span className={'ch-wn-side__when' + (f.due ? ' is-due' : '')}>{f.check ? `${f.since}. ${f.check}` : f.since}</span>
          {f.ran != null && (
            // The line above says it in words, so the meter is only for the eye: its tick is the check date.
            <span className={'ch-wn-run' + (f.due ? ' is-due' : '')} aria-hidden="true">
              <Meter value={f.ran * 100} benchmark={100} label="" />
            </span>
          )}
        </span>
      }
      href={rebuiltHref(`/golf/dashboard/stats?player=${f.playerId}&tab=dev`, 'coach') ?? undefined}
    />
  );
}

/** In progress: the team's open focus areas, the ones past their check date first. */
export function InProgress({ focus, alone }: { focus: NonNullable<ChWhatsNew['side']>['focus']; /** The rest of the week loaded. */ alone: boolean }) {
  const { shown, more } = useFew(focus?.open ?? [], FEW);
  if (!focus)
    return (
      <Tile title="In progress" icon={ListChecks}>
        <RefreshNotice code="CH-13234" title="Focus areas didn’t load" body={alone ? 'The rest of the week is complete. Try again.' : 'Nothing saved is lost. Try again.'} />
      </Tile>
    );
  if (focus.open.length === 0)
    return (
      <Tile title="In progress" icon={ListChecks}>
        <div className="ch-br-empty">
          <EmptyState compact kind="first-run" code="CH-13334" title="No focus areas running" body="Open an insight to start one with a player." />
        </div>
      </Tile>
    );
  return (
    <Tile list title="In progress" icon={ListChecks} meta={plural(focus.open.length, 'focus area')}>
      <LedgerList label="Focus areas in progress">
        {shown.map((f) => (
          <FocusRow key={f.id} f={f} />
        ))}
      </LedgerList>
      {more}
    </Tile>
  );
}

/** Players: who the week was about, the most news first, and how many had none. */
export function Players({ data }: { data: ChWhatsNew }) {
  const all = playersOf(data.days);
  const { shown, more } = useFew(all, FEW);
  if (all.length === 0) return null;
  const quiet = data.side?.roster != null && data.failed.length === 0 && !data.truncated ? data.side.roster - all.length : 0;
  return (
    <Tile list title="Players" icon={Users} meta={data.side?.roster != null ? `${all.length} of ${data.side.roster}` : plural(all.length, 'player')}>
      <LedgerList label="Players with updates">
        {shown.map((p) => (
          <LedgerRow
            key={p.id}
            data-ctl="CTL-P013-423"
            lead={<Avatar name={p.name} id={p.id} size="md" />}
            title={p.name}
            meta={
              <span className="ch-wn-side">
                <span>
                  {p.newest.what}: {p.newest.title}
                </span>
              </span>
            }
            trail={
              <>
                {p.count}
                <span className="ch-sr-only"> {pluralWord(p.count, 'update')}</span>
              </>
            }
            href={rebuiltHref(playerFileHref(p.id), 'coach') ?? undefined}
          />
        ))}
      </LedgerList>
      {more}
      {quiet > 0 && <p className="ch-wn-quiet">{plural(quiet, 'player')} had nothing new.</p>}
    </Tile>
  );
}

/** By part of the game: the week's open insights by part of the game. A part is a switch: it shows only its insights in the list. */
export function WherePoints({ data, area, onArea }: { data: ChWhatsNew; area: ChReadArea | null; onArea: (next: ChReadArea | null) => void }) {
  const areas = areasOf(data.days);
  if (areas.length === 0) return null;
  const most = areas[0]!.count;
  return (
    <Tile title="By part of the game" icon={Target} className="ch-wn-where">
      <ul className="ch-wn-areas">
        {areas.map((a) => (
          <li key={a.area}>
            <button type="button" className={'ch-wn-area' + (area === a.area ? ' ch-br-chosen' : '')} data-ctl="CTL-P013-424" aria-pressed={area === a.area} onClick={() => onArea(area === a.area ? null : a.area)}>
              <Seat it={{ area: a.area, step: 'new' }} picked={area === a.area} />
              <span className="ch-wn-area__txt">
                <span className="ch-wn-area__name">{AREA_NAME[a.area]}</span>{' '}
                <span className="ch-wn-area__who">{a.players.length > 2 ? `${a.players[0]} and ${a.players.length - 1} others` : a.players.join(' and ')}</span>
                {/* One each has no shape to draw. */}
                {most > 1 && (
                  <span className="ch-wn-area__bar" aria-hidden="true">
                    <Meter value={a.count} max={most} label="" />
                  </span>
                )}
              </span>{' '}
              <span className="ch-wn-area__n ch-num">
                {a.count}
                <span className="ch-sr-only"> {pluralWord(a.count, 'open insight')}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Tile>
  );
}
