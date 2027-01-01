'use client';

import { SearchCheck, NotebookPen } from 'lucide-react';
import { Avatar } from '../../ui/Avatar';
import { InlineNotice } from '../../ui/Notices';
import { EmptyState } from '../../ui/States';
import { pluralWord } from '../../lib/plural';
import { useRefresh } from '../../lib/use-refresh';
import { andList, tourRange } from './format';
import { HEAD_LINE, TourCard, TourCrumb, TourFailed, tourGate, TourHead, TourLoading, TourMain, TourPhoneTop, useTourPhone } from './parts';
import { EventFacts, FieldCard, fieldCardShows, RoundsCard, ScoresCard, teamRoundsIn } from './DeskWidgets';
import { TourBars } from './TourBars';
import { useTourPaths } from './paths';
import { eventFacts } from './season-model';
import type { ChTourReviewData, ReviewProps } from './types';
import '../../styles/tournaments-review.css';

const TITLE_ID = 'ch-tour-rev-title';
const KIND = { coach: 'Coach note', reflection: 'Player reflection' } as const;

/**
 * An event's review (board `Review`): what the rounds show as layers (an observation, the evidence under it, then a
 * possible reason, said as only possible), and the notes and reflections that came with them. Coach only. It is the page's
 * own view, and the desk's Review tab (`embedded`: no head, no page root). The leak table, the per-player debrief lines and
 * Make it a focus have no board and are not drawn.
 */
export function Review({ data, load, phone: forced, embedded = false }: ReviewProps) {
  const phone = useTourPhone(forced);
  const e = data.event;
  if (embedded) {
    return (
      <div className={'ch-tour-rev' + (phone ? ' is-phone' : '')} data-ch-tour-view="review">
        {tourGate(load, {
          loading: () => (
            <div className="ch-tour-rev-body" role="status" aria-busy="true" aria-label="Loading the review" data-ch-code="CH-16401">
              <TourBars view="review" phone={phone} />
            </div>
          ),
          failed: () => <EmptyState size="page" tone="danger" code="CH-16201" title="Tournaments didn’t load" body="Nothing is lost. Your events and scores are still saved; try again." />,
          ready: () => <ReviewBody data={data} phone={phone} />,
        })}
      </div>
    );
  }
  return tourGate(load, {
    loading: () => (
      <TourLoading view="review" phone={phone} title="Review" className="ch-tour-rev">
        <TourBars view="review" phone={phone} />
      </TourLoading>
    ),
    failed: () => <TourFailed view="review" phone={phone} id={TITLE_ID} eyebrow={e.name} title="Review" className="ch-tour-rev" />,
    ready: () => <ReviewPage data={data} phone={phone} />,
  });
}

function ReviewPage({ data, phone }: { data: ChTourReviewData; phone: boolean }) {
  const paths = useTourPaths();
  const e = data.event;
  return (
    <TourMain view="review" phone={phone} labelledBy={TITLE_ID} className={'ch-tour-rev'}>
      <TourPhoneTop phone={phone} title="Review" back={{ label: e.short, href: paths.desk(e.id) }} />
      <TourHead tightAlways id={TITLE_ID} phone={phone} crumb={phone ? undefined : <TourCrumb data-ctl="CTL-P016-103" href={paths.desk(e.id)}>{e.name}</TourCrumb>} eyebrow={`${tourRange(e.startDate, e.endDate)} · ${e.name}`} title="Review" line={HEAD_LINE.review} />
      <ReviewBody data={data} phone={phone} />
    </TourMain>
  );
}

/** The review’s sections, shared by the page and the desk’s tab. */
export function ReviewBody({ data, phone }: { data: ChTourReviewData; phone: boolean }) {
  const { refresh, refreshing } = useRefresh();
  const r = data.review;
  const e = data.event;
  const paths = useTourPaths();
  if (data.errors.review)
    return <InlineNotice code="CH-16235" title="The review didn’t load" body="Nothing has changed. Try again." onRetry={refresh} retrying={refreshing} />;
  const facts = eventFacts(e).length > 0;
  const said = !!r && (facts || r.layers.length > 0);
  if (!r || (r.open && !said && r.notes.length === 0)) return <EmptyState compact kind="first-run" code="CH-16336" title="Nothing to review yet" body="The review is written once the event has scores." />;
  if (!r.open) return <EmptyState compact kind="first-run" code="CH-16335" title="The review opens when every round is final" body="Until then the scores can still change, so nothing is concluded from them." />;
  const missing = r.missingReflections.map((id) => data.players.find((p) => p.id === id)?.first ?? '').filter(Boolean);
  const names = andList(missing);
  const rounds = (n: number | 'all') => {
    const base = paths.desk(e.id, 'counted');
    return n === 'all' ? base : `${base}${base.includes('?') ? '&' : '?'}round=${n}`;
  };
  // What stands beside the rounds: the field, then the rounds or a single round's scores. With none of them the notes do.
  const beside = fieldCardShows(e) || teamRoundsIn(e).length > 0;
  const notes = (
      <TourCard id="ch-tour-rev-notes" icon={NotebookPen} title="Notes and reflections" note="Private to coaches until you share">
        {r.notes.length === 0 ? (
          <EmptyState compact kind="first-run" code="CH-16337" title="No notes or reflections yet" body="A coach’s note or a player’s reflection shows here once it is written." />
        ) : (
          <ul className="ch-tour-rev-notes">
            {r.notes.map((n) => (
              <li key={n.id} className="ch-tour-rev-note">
                <div className="ch-tour-rev-note__w">
                  {!phone && <Avatar name={n.author} size="sm" />}
                  <div>
                    <div className="ch-tour-rev-note__n">{n.author}</div>
                    <div className="ch-tour-rev-note__k">{KIND[n.kind]}</div>
                  </div>
                </div>
                <p>{n.text}</p>
              </li>
            ))}
          </ul>
        )}
        {missing.length > 0 && <p className="ch-tour-rev-missing">{names} {missing.length === 1 ? 'hasn’t' : 'haven’t'} added {pluralWord(missing.length, 'a reflection', 'reflections')}.</p>}
      </TourCard>
  );
  return (
    <div className={'ch-tour-cols' + (said || beside ? ' is-two is-table' : '')}>
    <div className="ch-tour-col">
      {said && <TourCard id="ch-tour-rev-layers" icon={SearchCheck} rank="lead" title="What the rounds show" note={r.layers.length ? 'Observation, evidence, then a possible explanation' : 'From the scores themselves'}>
        <EventFacts event={e} players={data.players} to={rounds} />
        {r.layers.length > 0 && <div className="ch-tour-rev-layers">
          {r.layers.map((l) => (
            <article key={l.id} className="ch-tour-rev-layer">
              <dl>
                <div>
                  <dt>Observation</dt>
                  <dd className="ch-tour-rev-layer__ob">{l.observation}</dd>
                </div>
                {l.evidence && (
                  <div>
                    <dt>Evidence</dt>
                    <dd className="ch-tour-rev-layer__ev">{l.evidence}</dd>
                  </div>
                )}
                {l.hypothesis && (
                  <div className="is-hyp">
                    <dt>Possible reason</dt>
                    <dd>{l.hypothesis}</dd>
                  </div>
                )}
              </dl>
            </article>
          ))}
        </div>}
      </TourCard>}
      {(beside || !said) && notes}
    </div>
    <div className="ch-tour-col">
      <FieldCard event={e} />
      <RoundsCard event={e} phone={phone} to={rounds} />
      <ScoresCard event={e} players={data.players} phone={phone} to={rounds} />
      {!beside && said && notes}
    </div>
    </div>
  );
}
