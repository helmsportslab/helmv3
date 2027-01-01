import type { ChTeamStats } from '../../../data/stats-team';
import { formatSigned } from '../../../lib/format';
import { NoData } from '../../../ui/NoData';
import { sgTone } from './ledger-model';
import { puttBandViews, puttCount, puttGraded } from '../putt-bands';

/**
 * Every distance's putts beside the rings: made and tried, the rate on its own track with the Tour's mark in brass, and how far off
 * the Tour it is, in whole percents as both print. A distance on too few putts to grade shows its rate and no difference.
 */
export function PuttTable({ bands }: { bands: NonNullable<ChTeamStats['putting']>['bands'] }) {
  // A team whose Tour has no make rates read has no mark to explain and nothing to be measured against.
  const tour = bands.some((b) => b.bench != null);
  return (
    <table className="ch-stl-putts">
      <caption className="ch-sr-only">Putts by distance</caption>
      <thead>
        <tr>
          <th scope="col">Distance</th>
          <th scope="col">Made</th>
          <th scope="col">
            <span className="ch-stl-putts__key">
              Make rate
              {tour && (
                <>
                  <i aria-hidden="true" /> Tour
                </>
              )}
            </span>
          </th>
          {tour && <th scope="col">vs Tour</th>}
        </tr>
      </thead>
      <tbody>
        {puttBandViews(bands).map((b) => {
          const off = puttGraded(b) && b.rate != null && b.bench != null ? Math.round(b.rate) - Math.round(b.bench) : null;
          return (
            <tr key={b.label}>
              <th scope="row">{b.label}</th>
              <td className="ch-num">{puttCount(b)}</td>
              <td>
                <span className="ch-stl-putts__rate">
                  <b className="ch-num">{b.rate == null ? <NoData /> : `${Math.round(b.rate)}%`}</b>
                  <span className="ch-stl-meter" aria-hidden="true">
                    {b.rate != null && <span className="ch-stl-meter__fill" style={{ width: `${b.rate}%` }} />}
                    {b.bench != null && <span className="ch-stl-meter__tour" style={{ left: `${Math.min(100, b.bench)}%` }} />}
                  </span>
                  {b.bench != null && <span className="ch-sr-only">, Tour {Math.round(b.bench)}%</span>}
                </span>
              </td>
              {tour && <td className={'ch-num' + (off ? ` is-${sgTone(off)}` : '')}>{off == null ? <NoData label="Not compared" /> : off === 0 ? 'Level' : `${formatSigned(off, 0)} pts`}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
