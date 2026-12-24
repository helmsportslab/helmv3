/**
 * The face of the boarding pass (RD-003): Leaves and Plays, the perforation, then days to go, who travels and where the team
 * stays. The board's tile and the Travel workspace draw this one face, so the trip reads the same in both.
 */
import { Bus, Check } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ChHubTrip } from '../../../data/hub';
import { initials } from '../../../lib/hub-tab-logic';
import { Icon } from '../../../ui/Icon';
import { keepTokens } from '../next/cards';
import { tripStay } from '../hub-summary';

export function PassFace({ t, coach, count }: { t: ChHubTrip; coach: boolean; count: ReactNode }) {
  return (
    <>
    {/* The box the rail measures itself against: at a large text size Leaves and Plays stack (RD-003). */}
    <div className="ch-sl-pass__railbox">
    <dl className="ch-sl-pass__rail">
      <div>
        <dt>Leaves</dt>
        <dd>
          <b>{t.from ?? 'Not set'}</b>
          <em>{t.depart ? keepTokens(t.depart) : 'Not set'}</em>
        </dd>
      </div>
      <span className="ch-sl-pass__way" aria-hidden="true">
        <Icon icon={Bus} size={18} />
      </span>
      <div className="is-end">
        <dt>Plays</dt>
        <dd>
          <b>{t.destination ?? 'Not set'}</b>
          <em>{t.dates ? keepTokens(t.dates) : 'Not set'}</em>
        </dd>
      </div>
    </dl>
    </div>
    <div className="ch-sl-pass__perf" aria-hidden="true" />
    <div className="ch-sl-pass__foot">
      <span className="ch-sl-pass__left">
        {count}
        {coach && t.travelers && t.travelers.length ? (
          <span className="ch-sl-faces is-forest" aria-hidden="true">
            {t.travelers.slice(0, 3).map((n, k) => (
              <i key={`${n}-${k}`}>{initials(n)}</i>
            ))}
          </span>
        ) : null}
      </span>
      <span className="ch-sl-pass__right">
        {coach ? (
          t.travelers && t.travelers.length ? <b>{`${t.travelerCount ?? t.travelers.length} traveling`}</b> : null
        ) : t.mine ? (
          <b className="ch-sl-pass__you">
            <Icon icon={Check} size={15} />
            You’re traveling
          </b>
        ) : null}
        <span>{t.hotel ? `Stays at ${t.hotel}` : tripStay(t)}</span>
      </span>
    </div>
    </>
  );
}
