'use client';

import { ArrowRight, ChevronRight, Flag, History, Layers, ListChecks, PencilLine } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { TRACK_RECORD_MIN_RECHECKED, TRACK_RECORD_RUNGS } from '@/lib/coachhelm/v3/track-record/track-record';
import { COACH_BOARD_HREF, RUNG_WORD, TRACK_NOT_ENOUGH, type ChTrackCheck, type ChTrackFamily, type ChTrackMarks, type ChTrackRecord, type ChTrackRung } from '../../../data/coachhelm-track-record-shape';
import type { ChViewLoad } from '../../../data/coachhelm-views-shape';
import { useChPhone } from '../../../lib/use-phone';
import { PhoneTop } from '../../../shell/phone-chrome';
import { Avatar } from '../../../ui/Avatar';
import { Button } from '../../../ui/Button';
import { Icon } from '../../../ui/Icon';
import { EmptyState, Skeleton, SkelLine } from '../../../ui/States';
import { Tile, TileLoading } from '../../../ui/Tile';
import { BackLink } from '../../../ui/Section';
import { LargeTitle } from '../../../ui/LargeTitle';
// Its own sheet, as MondayBrief carries its own, so the page's skeleton (drawn by the route's loading.tsx) is styled on a first load.
import '../../../styles/coachhelm-views.css';
import '../../../styles/coachhelm-track.css';
import { Figures } from './Figures';

/** The page's context line is its scope, one line on a phone (#2902). */
const LINE = 'Each read against the rounds that followed';
/** What the levels card counts, said as its first line. */
const LEVELS = 'How often reads at each level were not wrong on the next rounds.';
/** Said only while a level draws its bar, and so its target. */
const TARGET = ' The brass line is the target.';
/** The most marks drawn one by one; past it a row is a bar. */
const MARKS_MAX = 24;
/** The board's own, where the marks are the picture. */
const BOARD_MAX = 120;

/**
 * The page the Track record is drawn in: on the phone a pushed screen's bar (back to CoachHelm, "Track record"), on desktop a back
 * link above the page's own header. The main landmark is labelled by the page's title. `wait`: the same frame in waiting
 * (TrackRecordSkeleton), its head whole (the title and the line are known before the record is).
 */
function TrackFrame({ children, wait }: { children: ReactNode; wait?: { chained: boolean } }) {
  const phone = useChPhone();
  const router = useRouter();
  // The page's code stays written on its main (the clickable map reads it there for the back link); in waiting it comes off.
  const mark = wait ? ({ 'aria-busy': true, 'aria-label': 'Loading Track record', 'data-skel': wait.chained ? 'chained' : undefined, 'data-ch-code': undefined } as const) : ({ 'aria-labelledby': 'ch-htr-title' } as const);
  return (
    <main className={'ch-hl ch-htr' + (phone ? ' is-phone' : '')} data-ch-code="CH-13960" {...mark} data-canopy={phone ? undefined : ''}>
      {phone && <PhoneTop back={{ label: 'CoachHelm', onBack: () => router.push(COACH_BOARD_HREF) }} title="Track record" titleId={wait ? undefined : 'ch-htr-title'} />}
      {/* One title (G12): no "Coach" eyebrow over it, and on the phone, under the pushed screen's bar, no double rule
          either (the tight head, coachhelm.css). The desk keeps the coach's full head on the sheet. */}
      <header className="ch-hl-h ch-head--home ch-htr-h" data-canopy-head={phone ? 'tight' : ''}>
        {!phone && (
          <BackLink data-ctl="CTL-P013-302" href={COACH_BOARD_HREF}>CoachHelm</BackLink>
        )}
        {phone ? (
          <LargeTitle as="p" className="ch-hl-h__t">
            Track record
          </LargeTitle>
        ) : (
          <h1 id={wait ? undefined : 'ch-htr-title'} className="ch-hl-h__t">
            Track record
          </h1>
        )}
        <p>{LINE}</p>
      </header>
      {children}
    </main>
  );
}

/** A count that is not there yet: a dash in the figure's place, with the words for a screen reader, so a row with nothing to judge reads quieter than one with a count. */
function NotEnough() {
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="ch-sr-only">{TRACK_NOT_ENOUGH}</span>
    </>
  );
}

/** Reads as marks: brass once rechecked, hollow until then. The words beside them say the same counts. */
function Marks({ m }: { m: ChTrackMarks }) {
  if (m.shown === 0 || m.shown > MARKS_MAX) return null;
  return (
    <span className="ch-htr-marks" aria-hidden="true">
      {Array.from({ length: m.shown }, (_, i) => (
        <i key={i} className={i < m.rechecked ? 'is-checked' : undefined} />
      ))}
    </span>
  );
}

/** One claim level: its word, how many of those rechecked were not wrong (or a dash), the bar with the target, and what that stands on. */
function RungRow({ r }: { r: ChTrackRung }) {
  return (
    <li className={'ch-htr-rung is-' + r.tone + (r.bar ? '' : ' is-none')} data-ch-code={r.bar ? 'CH-13961' : 'CH-13962'}>
      <span className="ch-htr-rung__w">{r.word}</span>
      <b className={r.bar ? 'ch-htr-rung__l ch-num' : 'ch-sr-only'}>{r.bar ? r.line : <NotEnough />}</b>
      {r.bar && (
        <span className="ch-htr-bar" aria-hidden="true">
          <i className="ch-htr-bar__fill" style={{ width: `${(r.bar.judged / r.bar.of) * 100}%` }} />
          {r.bar.target != null && <i className="ch-htr-bar__target" style={{ left: `${r.bar.target * 10}%` }} />}
        </span>
      )}
      {!r.bar && <Marks m={r.marks} />}
      <span className="ch-htr-rung__s ch-num">{r.sub}</span>
    </li>
  );
}

function FamilyRow({ f }: { f: ChTrackFamily }) {
  const none = f.line === TRACK_NOT_ENOUGH;
  return (
    <li className={'ch-htr-fam' + (none ? ' is-none' : '')}>
      <span className="ch-htr-fam__n">{f.label}</span>
      <b className={none ? 'ch-sr-only' : 'ch-htr-fam__l ch-num'}>{none ? <NotEnough /> : f.line}</b>
      <span className="ch-htr-fam__bar" aria-hidden="true">
        <span style={{ width: `${f.pct}%` }}>
          <i style={{ width: `${f.marks.shown > 0 ? (f.marks.rechecked / f.marks.shown) * 100 : 0}%` }} />
        </span>
      </span>
      <span className="ch-htr-fam__s ch-num">{f.sub}</span>
    </li>
  );
}

type Season = Extract<ChTrackRecord, { state: 'ready' }>;

/**
 * The board: the season's one figure, and every read shown as a mark. Until there are enough checks for a score the figure is how many
 * are in, a checked read is only checked, and how the checks went is not split (CH-C61).
 */
function Board({ d }: { d: Season }) {
  const t = d.tally;
  const groups = (
    t.split
      ? [
          { id: 'held', n: t.split.held, word: 'Still true' },
          { id: 'cleared', n: t.split.cleared, word: 'Got better' },
          { id: 'contradicted', n: t.split.contradicted, word: 'Was wrong' },
          { id: 'waiting', n: t.waiting, word: 'Not rechecked yet' },
        ]
      : [
          { id: 'held', n: t.rechecked, word: 'Rechecked' },
          { id: 'waiting', n: t.waiting, word: 'Not rechecked yet' },
        ]
  ).filter((g) => g.n > 0);
  return (
    <section className="ch-htr-board ch-scoreboard ch-br-frame" aria-labelledby="ch-htr-season">
      <div className="ch-htr-board__w">
        <h2 id="ch-htr-season">This season</h2>
        <p className="ch-htr-fig">
          <b className="ch-num">{d.score ? `${d.score.notWrong} of ${d.score.rechecked}` : `${t.rechecked} of ${TRACK_RECORD_MIN_RECHECKED}`}</b>
          <span>{d.score ? 'reads were not wrong when rechecked' : 'checks in before this record has a score'}</span>
        </p>
        <p className="ch-htr-prog ch-num">{t.rechecked === 0 ? d.program : d.shownLine}</p>
        {d.unrated && <p className="ch-htr-note ch-num">{d.unrated}</p>}
      </div>
      <div className="ch-htr-board__m">
        {t.shown <= BOARD_MAX ? (
          <div className="ch-htr-pegs" aria-hidden="true">
            {groups.flatMap((g) => Array.from({ length: g.n }, (_, i) => <i key={`${g.id}${i}`} className={'is-' + g.id} />))}
          </div>
        ) : (
          <div className="ch-htr-run" aria-hidden="true">
            {groups.map((g) => (
              <i key={g.id} className={'is-' + g.id} style={{ flexGrow: g.n }} />
            ))}
          </div>
        )}
        <ul className="ch-htr-key">
          {groups.map((g) => (
            <li key={g.id}>
              <i className={'is-' + g.id} aria-hidden="true" />
              <b className="ch-num">{g.n}</b> {g.word}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The newest checks by name, each opening its player's file. */
function CheckRow({ c }: { c: ChTrackCheck }) {
  return (
    <li>
      <Link data-ctl="CTL-P013-384" className="ch-htr-check" href={c.href}>
        <Avatar name={c.who} size="md" />
        <span className="ch-htr-check__b">
          <span>{c.who}</span>
          <b className="ch-num">
            <Figures text={c.title} />
          </b>
        </span>
        <span className={'ch-htr-check__w is-' + (c.tone === 'good' ? 'gain' : c.tone)}>
          <b>{c.word}</b>
          <span className="ch-num">{c.when}</span>
        </span>
        <Icon icon={ChevronRight} size={16} />
      </Link>
    </li>
  );
}

/** What the staff said about these reads, by kind, and what became of the ones they called wrong. */
function Corrections({ d }: { d: Season }) {
  return (
    <div className="ch-htr-corr" data-ch-code="CH-13963">
      {d.marked === null ? (
        <p>Corrections are not recorded yet, so Not this and Good read are not counted here.</p>
      ) : d.marked.length === 0 ? (
        <>
          <p>{d.corrections}</p>
          <Button data-ctl="CTL-P013-385" variant="secondary" size="sm" href={COACH_BOARD_HREF} rightIcon={ArrowRight}>
            Open the reads
          </Button>
        </>
      ) : (
        <>
          <dl>
            {d.marked.map((m) => (
              <div key={m.id}>
                <dt>{m.label}</dt>
                <dd className="ch-num">{m.n}</dd>
              </div>
            ))}
          </dl>
          {d.later && <p className="ch-num">{d.later}</p>}
        </>
      )}
    </div>
  );
}

/** The season's board across the page; then the levels and the newest checks, beside the subjects and the staff's corrections. The phone is one column in that order. */
function Ready({ d }: { d: Season }) {
  return (
    <div className="ch-htr-body ch-tiles">
      <Board d={d} />
      <div className="ch-htr-col ch-tiles">
        {d.checks.length > 0 && (
          <Tile title="Latest checks" icon={ListChecks} rank="rim" flush list>
            <ul className="ch-htr-checks">
              {d.checks.map((c) => (
                <CheckRow key={c.id} c={c} />
              ))}
            </ul>
          </Tile>
        )}
        <Tile title="By level" icon={Layers}>
          <p className="ch-htr-lead">
            {LEVELS}
            {d.rungs.some((r) => r.bar?.target != null) && TARGET}
          </p>
          <ol className="ch-htr-rungs">
            {d.rungs.map((r) => (
              <RungRow key={r.id} r={r} />
            ))}
          </ol>
        </Tile>
      </div>
      <div className="ch-htr-col ch-tiles">
        <Tile title="By subject" icon={Flag}>
          <p className="ch-htr-lead">Each bar is the reads shown, the brass part the ones rechecked.</p>
          <ul className="ch-htr-fams" data-ch-code="CH-13964">
            {d.families.map((f) => (
              <FamilyRow key={f.id} f={f} />
            ))}
          </ul>
        </Tile>
        <Tile title="Your corrections" icon={PencilLine}>
          <Corrections d={d} />
        </Tile>
      </div>
    </div>
  );
}

/**
 * The Track record in waiting (`?view=track-record`): the page's own frame and head, then its two columns of cards (the season
 * and its levels; the subjects and the corrections), so the page keeps its shape when the record lands. It stood in for the board's
 * skeleton, a different page. `chained`: the route's Suspense draws it after `loading.tsx` in the same place.
 */
export function TrackRecordSkeleton({ chained = false }: { chained?: boolean }) {
  return (
    <TrackFrame wait={{ chained }}>
      <div className="ch-htr-body ch-tiles" aria-hidden="true">
        <div className="ch-htr-board ch-scoreboard ch-br-frame ch-sk-on-green">
          <div className="ch-htr-board__w">
            <SkelLine line={20} bar={12} width={92} />
            <SkelLine line={41} bar={30} width={150} />
            <SkelLine line={21} bar={13} width="62%" />
            <SkelLine line={21} bar={13} width="88%" />
            <SkelLine line={21} bar={13} width="74%" />
          </div>
          <div className="ch-htr-board__m">
            <SkelLine line={72} bar={54} width="100%" />
            <SkelLine line={20} bar={12} width="70%" />
          </div>
        </div>
        <div className="ch-htr-col ch-tiles">
          <TileLoading title="Latest checks" icon={ListChecks} rank="rim" flush list>
            <ul className="ch-htr-checks">
              {[150, 190, 168, 204, 176].map((w) => (
                <li key={w} className="ch-htr-check">
                  <Skeleton width={38} height={38} radius={19} />
                  <span className="ch-htr-check__b">
                    <SkelLine line={18} bar={11} width={84} />
                    <SkelLine line={20} bar={13} width={w} />
                  </span>
                  <span className="ch-htr-check__w">
                    <SkelLine line={20} bar={12} width={62} />
                    <SkelLine line={18} bar={11} width={44} />
                  </span>
                </li>
              ))}
            </ul>
          </TileLoading>
          <TileLoading title="By level" icon={Layers}>
            <p className="ch-htr-lead">{LEVELS}</p>
            <ol className="ch-htr-rungs">
              {TRACK_RECORD_RUNGS.map((r, i) => (
                <li key={r} className={'ch-htr-rung' + (i < 3 ? '' : ' is-none')}>
                  <span className="ch-htr-rung__w">{RUNG_WORD[r]}</span>
                  {i < 3 && (
                    <span className="ch-htr-rung__l">
                      <SkelLine line={21} bar={13} width={96} />
                    </span>
                  )}
                  {i < 3 && <span className="ch-htr-bar" />}
                  <span className="ch-htr-rung__s">
                    <SkelLine line={18} bar={11} width="70%" />
                  </span>
                </li>
              ))}
            </ol>
          </TileLoading>
        </div>
        <div className="ch-htr-col ch-tiles">
          <TileLoading title="By subject" icon={Flag}>
            <ul className="ch-htr-fams">
              {[92, 74, 88, 62, 80].map((w) => (
                <li key={w} className="ch-htr-fam">
                  <SkelLine line={21} bar={13} width={w} />
                  <SkelLine line={21} bar={13} width={96} />
                  <span className="ch-htr-fam__s">
                    <SkelLine line={18} bar={11} width="60%" />
                  </span>
                </li>
              ))}
            </ul>
          </TileLoading>
          <TileLoading title="Your corrections" icon={PencilLine}>
            <SkelLine line={21} bar={13} width="88%" />
            <SkelLine line={21} bar={13} width="84%" />
            <SkelLine line={21} bar={13} width="40%" />
          </TileLoading>
        </div>
      </div>
    </TrackFrame>
  );
}

/**
 * The coach's Track record (P013, `?view=track-record`; supercharge 02 §9, 03 §7.3): the
 * program line, the five-level strip with the target drawn as a thin line, the staff's corrections and one row per subject. Read
 * only; words and counts, never a percent, and "Not enough yet" below the minimum.
 */
export function TrackRecord({ load }: { load: ChViewLoad<ChTrackRecord> }) {
  if (load.status === 'off') {
    return (
      <TrackFrame>
        <div className="ch-br-empty">
          <EmptyState
            size="page"
            code="CH-13965"
            kind="restricted"
            title="CoachHelm is off for your team"
            body={load.reason ? `It was turned off: “${load.reason}”. The track record comes back when CoachHelm does.` : 'The track record comes back when CoachHelm is turned on again.'}
          />
        </div>
      </TrackFrame>
    );
  }
  if (load.status === 'failed') {
    return (
      <TrackFrame>
        <EmptyState tone="danger" size="page" code="CH-13966" title="The track record didn’t load" body="Nothing is lost, and your players’ reads are not affected." />
      </TrackFrame>
    );
  }
  const d = load.data;
  if (d.state === 'unavailable') {
    return (
      <TrackFrame>
        <div className="ch-br-empty">
          <EmptyState
            size="page"
            next="none"
            icon={History}
            code="CH-13967"
            title="The track record isn’t switched on yet"
            body="CoachHelm is not counting how its reads held for your team yet. Nothing is wrong with your players’ reads."
          />
        </div>
      </TrackFrame>
    );
  }
  if (d.empty) {
    return (
      <TrackFrame>
        <div className="ch-br-empty">
          <EmptyState
            size="page"
            next="none"
            icon={History}
            code="CH-13968"
            title={`No reads shown since ${d.since}`}
            body="The track record starts once CoachHelm has shown your players reads and their next rounds come in."
          />
        </div>
      </TrackFrame>
    );
  }
  return (
    <TrackFrame>
      <Ready d={d} />
    </TrackFrame>
  );
}
