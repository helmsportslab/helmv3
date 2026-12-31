'use client';

import { History } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { TRACK_RECORD_RUNGS } from '@/lib/coachhelm/v3/track-record/track-record';
import { COACH_BOARD_HREF, RUNG_WORD, TRACK_NOT_ENOUGH, type ChTrackFamily, type ChTrackRecord, type ChTrackRung } from '../../../data/coachhelm-track-record-shape';
import type { ChViewLoad } from '../../../data/coachhelm-views-shape';
import { useChPhone } from '../../../lib/use-phone';
import { PhoneTop } from '../../../shell/phone-chrome';
import { EmptyState, SkelLine } from '../../../ui/States';
import { Tile, TileLoading } from '../../../ui/Tile';
import { BackLink } from '../../../ui/Section';
import { LargeTitle } from '../../../ui/LargeTitle';
// Its own sheet, as MondayBrief carries its own, so the page's skeleton (drawn by the route's loading.tsx) is styled on a first load.
import '../../../styles/coachhelm-track.css';

/** The page's context line is its scope, one line on a phone (#2902). */
const LINE = 'Each read against the rounds that followed';
/** What the levels card counts, said as its first line. */
const LEVELS = 'How often reads at each level were not wrong on the next rounds.';
/** Said only while a level draws its bar, and so its target. */
const TARGET = ' The thin line is the target.';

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

/** One claim level: its word, how many of those rechecked were not wrong (or a dash), the bar with the target, and what that stands on. */
function RungRow({ r }: { r: ChTrackRung }) {
  return (
    <li className={'ch-htr-rung is-' + r.tone + (r.bar ? '' : ' is-none')} data-ch-code={r.bar ? 'CH-13961' : 'CH-13962'}>
      <span className="ch-htr-rung__w">{r.word}</span>
      <b className="ch-htr-rung__l ch-num">{r.bar ? r.line : <NotEnough />}</b>
      {r.bar && (
        <span className="ch-htr-bar" aria-hidden="true">
          <i className="ch-htr-bar__fill" style={{ width: `${(r.bar.judged / r.bar.of) * 100}%` }} />
          {r.bar.target != null && <i className="ch-htr-bar__target" style={{ left: `${r.bar.target * 10}%` }} />}
        </span>
      )}
      <span className="ch-htr-rung__s ch-num">{r.sub}</span>
    </li>
  );
}

function FamilyRow({ f }: { f: ChTrackFamily }) {
  const none = f.line === TRACK_NOT_ENOUGH;
  return (
    <li className={'ch-htr-fam' + (none ? ' is-none' : '')}>
      <span className="ch-htr-fam__n">{f.label}</span>
      <b className="ch-htr-fam__l ch-num">{none ? <NotEnough /> : f.line}</b>
      <span className="ch-htr-fam__s ch-num">{f.sub}</span>
    </li>
  );
}

/** Desktop: two columns (the season and its levels; the subjects and the staff's corrections). The phone is one column in that order. */
function Ready({ d }: { d: Extract<ChTrackRecord, { state: 'ready' }> }) {
  return (
    <div className="ch-htr-body ch-tiles">
      <div className="ch-htr-col ch-tiles">
        <Tile title="This season">
          {/* The season's one figure, as the Team view's record card says it; the sentence under it carries the rest. */}
          {d.score && (
            <p className="ch-htr-fig">
              <b className="ch-num">
                {d.score.notWrong} of {d.score.rechecked}
              </b>
              <span>reads were not wrong when rechecked</span>
            </p>
          )}
          <p className={'ch-htr-prog ch-num' + (d.score ? ' is-under' : '')}>{d.program}</p>
          {d.unrated && <p className="ch-htr-note ch-num">{d.unrated}</p>}
        </Tile>
        <Tile title="By level">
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
        <Tile title="By subject">
          <ul className="ch-htr-fams" data-ch-code="CH-13964">
            {d.families.map((f) => (
              <FamilyRow key={f.id} f={f} />
            ))}
          </ul>
        </Tile>
        <Tile title="Your corrections">
          <p className="ch-htr-corr ch-num" data-ch-code="CH-13963">
            {d.corrections ?? 'Corrections are not recorded yet, so Not this and Good read are not counted here.'}
          </p>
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
        <div className="ch-htr-col ch-tiles">
          <TileLoading title="This season">
            <div className="ch-htr-fig">
              <SkelLine line={41} bar={28} width={120} />
              <SkelLine line={21} bar={13} width={240} />
            </div>
            <div className="ch-htr-prog">
              <SkelLine line={21} bar={13} width="88%" />
              <SkelLine line={21} bar={13} width="82%" />
              <SkelLine line={21} bar={13} width="34%" />
            </div>
          </TileLoading>
          <TileLoading title="By level">
            <p className="ch-htr-lead">{LEVELS}</p>
            <ol className="ch-htr-rungs">
              {TRACK_RECORD_RUNGS.map((r, i) => (
                <li key={r} className={'ch-htr-rung' + (i < 3 ? '' : ' is-none')}>
                  <span className="ch-htr-rung__w">{RUNG_WORD[r]}</span>
                  <span className="ch-htr-rung__l">
                    <SkelLine line={21} bar={13} width={96} />
                  </span>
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
          <TileLoading title="By subject">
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
          <TileLoading title="Your corrections">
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
        <EmptyState
          size="page"
          code="CH-13965"
          kind="restricted"
          title="CoachHelm is off for your team"
          body={load.reason ? `It was turned off: “${load.reason}”. The track record comes back when CoachHelm does.` : 'The track record comes back when CoachHelm is turned on again.'}
        />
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
        <EmptyState
          size="page"
          next="none"
          icon={History}
          code="CH-13967"
          title="The track record isn’t switched on yet"
          body="CoachHelm is not counting how its reads held for your team yet. Nothing is wrong with your players’ reads."
        />
      </TrackFrame>
    );
  }
  if (d.empty) {
    return (
      <TrackFrame>
        <EmptyState
          size="page"
          next="none"
          icon={History}
          code="CH-13968"
          title={`No reads shown since ${d.since}`}
          body="The track record starts once CoachHelm has shown your players reads and their next rounds come in."
        />
      </TrackFrame>
    );
  }
  return (
    <TrackFrame>
      <Ready d={d} />
    </TrackFrame>
  );
}
