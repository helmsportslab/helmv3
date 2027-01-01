'use client';

import type { CSSProperties } from 'react';
import { ChevronRight } from 'lucide-react';
import type { ChTeamStats } from '../../../data/stats-team';
import { formatFixed, formatSigned } from '../../../lib/format';
import { haptic } from '../../../lib/haptics';
import { Icon } from '../../../ui/Icon';
import { LEDGER_LEG_PILLARS, type LedgerPillar } from './ledger-pillars';
import { noParts, pillarBest, pillarChange, pillarKey, pillarSeries, pillarValue, sgTone } from './ledger-model';
import { LedgerChip, LedgerDot, LedgerSpark } from './LedgerParts';
import { LedgerFigure } from './LedgerHero';

/**
 * One pillar (SPEC 3, Pillar widget): its figure (a leg's strokes gained a round against the Tour, or the scoring average), the
 * weekly line, the change chip and its key stat. The desktop card and the phone row are two layouts of the same facts. The
 * weakest leg wears "Biggest gap" and a loss ring, never a thicker left border. The whole widget opens the team's detail at
 * that leg (OPEN-DECISIONS 6). With no value it says so instead of a figure.
 */
export function PillarWidget({ pillar, data, weakest, variant, onOpen, order = 0 }: { pillar: LedgerPillar; data: ChTeamStats; weakest: boolean; variant: 'card' | 'row'; onOpen: (p: LedgerPillar) => void; order?: number }) {
  const v = pillarValue(pillar, data);
  const sg = pillar.kind.type === 'sg';
  const tone = sg ? sgTone(v) : 'flat';
  const chip = pillarChange(pillar, data);
  const key = pillarKey(pillar, data);
  const series = pillarSeries(pillar, data);
  // With no strokes gained, what the part's holes already say is its figure.
  const stand = v == null ? key : null;
  const best = pillarBest(pillar, data.grid);
  const fmt = (x: number) => (sg ? formatSigned(x) : formatFixed(x));
  const name = `${pillar.name}: ${v == null ? (stand ? `${stand.label} ${stand.value}` : 'no value yet') : `${fmt(v)}${sg ? ' strokes a round vs Tour' : ' scoring average'}`}${weakest ? ', the biggest gap' : ''}. Open details`;
  const open = () => {
    haptic('press');
    onOpen(pillar);
  };
  if (variant === 'row')
    return (
      <button data-ctl="CTL-P004-037" type="button" className={'ch-stl-prow' + (weakest ? ' is-weakest' : '')} onClick={open} aria-label={name} data-ch-ledger-row="" data-ch-pillar={pillar.id}>
        <LedgerDot token={pillar.token} square={!sg} />
        <span className="ch-stl-prow__id" aria-hidden="true">
          <b>{pillar.name}</b>
          {weakest && <span className="ch-stl-badge">Biggest gap</span>}
          <span>{stand ? [stand.label, stand.tour].filter(Boolean).join(' · ') : key ? `${key.label} ${key.value}` : v == null ? pillar.covers : sg ? 'strokes a round vs Tour' : 'scoring average'}</span>
        </span>
        <LedgerSpark values={series} token={pillar.token} zero={sg} width={58} height={22} invert={!sg} />
        <span className="ch-stl-prow__fig" aria-hidden="true">
          <span className={`ch-stl-prow__v is-${tone}`}>{v == null ? (stand?.value ?? '—') : <LedgerFigure value={v} format={fmt} order={order} />}</span>
          {chip && <LedgerChip chip={chip} short />}
        </span>
      </button>
    );
  return (
    <button data-ctl="CTL-P004-038" type="button" className={'ch-stl-card ch-stl-pillar' + (weakest ? ' is-weakest' : '')} onClick={open} aria-label={name} data-ch-ledger-card="" data-ch-pillar={pillar.id} data-ch-press-scale=".98" style={{ '--ch-stl-mark': pillar.token } as CSSProperties}>
      <span className="ch-stl-pillar__head" aria-hidden="true">
        <LedgerDot token={pillar.token} square={!sg} />
        <b>{pillar.name}</b>
        <Icon icon={ChevronRight} size={16} className="ch-stl-pillar__chev" />
      </span>
      {v == null ? (
        stand ? (
          <span className="ch-stl-pillar__v ch-num" aria-hidden="true">
            {stand.value}
          </span>
        ) : (
          <span className="ch-stl-empty" aria-hidden="true">
            {pillar.covers}. {sg ? 'Needs rounds with shots.' : 'No average yet.'}
          </span>
        )
      ) : (
        <span className={`ch-stl-pillar__v ch-num is-${tone}`} aria-hidden="true">
          <LedgerFigure value={v} format={fmt} order={order} />
        </span>
      )}
      {/* The badge takes the unit's line, so the five figures stay level; the units are on the four beside it. */}
      <span className={weakest ? 'ch-stl-badge' : 'ch-stl-pillar__sub'} aria-hidden="true">
        {weakest ? 'Biggest gap' : stand ? [stand.label, stand.tour].filter(Boolean).join(' · ') : v == null ? '' : sg ? 'strokes a round vs Tour' : 'scoring average'}
      </span>
      {stand?.meter && <Meter {...stand.meter} />}
      {stand && (
        <span className="ch-stl-pillar__key" aria-hidden="true">
          {pillar.covers}
        </span>
      )}
      {!stand && <LedgerSpark values={series} token={pillar.token} zero={sg} width={180} height={28} invert={!sg} />}
      {chip && (
        <span className="ch-stl-pillar__chip" aria-hidden="true">
          <LedgerChip chip={chip} />
        </span>
      )}
      {best && (
        <span className="ch-stl-pillar__best" aria-hidden="true">
          <span>Best</span>
          <b>{best.tied > 1 ? `${best.tied} tied` : best.name}</b>
          <span className="ch-num">{fmt(best.value)}</span>
        </span>
      )}
      {key && !stand && (
        <span className="ch-stl-pillar__key" aria-hidden="true">
          <span>{key.label}</span>
          <b>{key.value}</b>
          {key.tour && <small>{key.tour}</small>}
          {key.meter && <Meter {...key.meter} />}
        </span>
      )}
    </button>
  );
}

/** A rate on its whole track, with the Tour's mark when there is one. */
function Meter({ value, tour }: { value: number; tour: number | null }) {
  const at = (v: number) => `${Math.max(0, Math.min(100, v))}%`;
  return (
    <span className="ch-stl-meter">
      <span className="ch-stl-meter__fill" style={{ width: at(value) }} />
      {tour != null && <span className="ch-stl-meter__tour" style={{ left: at(tour) }} />}
    </span>
  );
}

/** No part has a figure of any kind: one card says what shots will show, in place of four that would each only wait. */
export function PartsToCome() {
  return (
    <section className="ch-stl-card ch-stl-tocome" data-ch-ledger-card="" aria-labelledby="ch-stl-tocome-t">
      <h2 id="ch-stl-tocome-t" className="ch-stl-title">
        What rounds with shots will show
      </h2>
      <ul>
        {LEDGER_LEG_PILLARS.map((p) => (
          <li key={p.id}>
            <LedgerDot token={p.token} />
            <b>{p.name}</b>
            <span>{p.covers}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Whether the four parts have nothing to show yet, neither strokes gained nor a figure from their holes. */
export const partsBlank = (data: ChTeamStats): boolean => noParts(data) && LEDGER_LEG_PILLARS.every((p) => pillarKey(p, data) == null);
