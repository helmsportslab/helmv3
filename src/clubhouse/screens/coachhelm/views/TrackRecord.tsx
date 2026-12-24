'use client';

import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { COACH_BOARD_HREF, TRACK_NOT_ENOUGH, type ChTrackFamily, type ChTrackRecord, type ChTrackRung } from '../../../data/coachhelm-track-record-shape';
import type { ChViewLoad } from '../../../data/coachhelm-views-shape';
import { useChPhone } from '../../../lib/use-phone';
import { PhoneTop } from '../../../shell/phone-chrome';
import { RefreshNotice } from '../../../ui/RefreshNotice';
import { EmptyState, SkelLine, SkelRows } from '../../../ui/States';
import { Surface } from '../../../ui/Surface';
import { BackLink } from '../../../ui/Section';
import { LargeTitle } from '../../../ui/LargeTitle';
// Its own sheet, as MondayBrief carries its own, so the page's skeleton (drawn by the route's loading.tsx) is styled on a first load.
import '../../../styles/coachhelm-track.css';

/** The page's context line is its scope, one line on a phone (#2902). */
const LINE = 'Each read against the rounds that followed';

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
      <header className="ch-hl-h ch-htr-h" data-canopy-head={phone ? 'tight' : ''}>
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
    <div className="ch-htr-body">
      <div className="ch-htr-col">
        <Surface id="ch-htr-prog" title="This season">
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
        </Surface>
        <Surface id="ch-htr-rungs" title="By level" subtitle="How often reads at each level were not wrong on the next rounds. The thin line is the target.">
          <ol className="ch-htr-rungs">
            {d.rungs.map((r) => (
              <RungRow key={r.id} r={r} />
            ))}
          </ol>
        </Surface>
      </div>
      <div className="ch-htr-col">
        <Surface id="ch-htr-fams" title="By subject">
          <ul className="ch-htr-fams" data-ch-code="CH-13964">
            {d.families.map((f) => (
              <FamilyRow key={f.id} f={f} />
            ))}
          </ul>
        </Surface>
        <Surface id="ch-htr-corr" title="Your corrections">
          <p className="ch-htr-corr ch-num" data-ch-code="CH-13963">
            {d.corrections ?? 'Corrections are not recorded yet, so Not this and Good read are not counted here.'}
          </p>
        </Surface>
      </div>
    </div>
  );
}

/**
 * The Track record in waiting (`?view=track-record`): the page's own frame and head, then its two columns of Surfaces (the season
 * and its levels; the subjects and the corrections), so the page keeps its shape when the record lands. It stood in for the board's
 * skeleton, a different page. `chained`: the route's Suspense draws it after `loading.tsx` in the same place.
 */
export function TrackRecordSkeleton({ chained = false }: { chained?: boolean }) {
  return (
    <TrackFrame wait={{ chained }}>
      <div className="ch-htr-body" aria-hidden="true">
        <div className="ch-htr-col">
          <Surface title="This season">
            <SkelLine line={40} bar={28} width={120} />
            <SkelLine line={22} bar={13} width="82%" />
          </Surface>
          <Surface title="By level" subtitle="How often reads at each level were not wrong on the next rounds. The thin line is the target.">
            <SkelRows rows={5} trail />
          </Surface>
        </div>
        <div className="ch-htr-col">
          <Surface title="By subject">
            <SkelRows rows={4} trail />
          </Surface>
          <Surface title="Your corrections">
            <SkelLine line={22} bar={13} width="88%" />
            <SkelLine line={22} bar={13} width="54%" />
          </Surface>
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
        <RefreshNotice code="CH-13966" title="The track record didn’t load" body="Nothing is lost. Your players’ reads are not affected; try again." />
      </TrackFrame>
    );
  }
  const d = load.data;
  if (d.state === 'unavailable') {
    return (
      <TrackFrame>
        <EmptyState
          size="section"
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
          size="section"
          code="CH-13968"
          shape="rows"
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
