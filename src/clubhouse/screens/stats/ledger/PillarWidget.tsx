'use client';

import type { CSSProperties } from 'react';
import { ChevronRight } from 'lucide-react';
import type { ChTeamStats } from '../../../data/stats-team';
import { formatFixed, formatSigned } from '../../../lib/format';
import { haptic } from '../../../lib/haptics';
import { Icon } from '../../../ui/Icon';
import type { LedgerPillar } from './ledger-pillars';
import { pillarChange, pillarKey, pillarSeries, pillarValue, sgTone } from './ledger-model';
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
  const fmt = (x: number) => (sg ? formatSigned(x) : formatFixed(x));
  const name = `${pillar.name}: ${v == null ? 'no value yet' : `${fmt(v)}${sg ? ' strokes a round vs Tour' : ' scoring average'}`}${weakest ? ', the biggest gap' : ''}. Open details`;
  const open = () => {
    haptic('press');
    onOpen(pillar);
  };
  if (variant === 'row')
    return (
      <button data-ctl="CTL-P004-037" type="button" className={'ch-stl-prow' + (weakest ? ' is-weakest' : '')} onClick={open} aria-label={name} data-ch-ledger-row="" data-ch-pillar={pillar.id} data-print-visible="">
        <LedgerDot token={pillar.token} square={!sg} />
        <span className="ch-stl-prow__id" aria-hidden="true">
          <b>{pillar.name}</b>
          {weakest && <span className="ch-stl-badge">Biggest gap</span>}
          <span>{key ? `${key.label} ${key.value}` : sg ? 'strokes a round vs Tour' : 'scoring average'}</span>
        </span>
        <LedgerSpark values={series} token={pillar.token} zero={sg} width={58} height={22} invert={!sg} />
        <span className="ch-stl-prow__fig" aria-hidden="true">
          <span className={`ch-stl-prow__v is-${tone}`}>{v == null ? '—' : <LedgerFigure value={v} format={fmt} order={order} />}</span>
          {chip && <LedgerChip chip={chip} short />}
        </span>
      </button>
    );
  return (
    <button data-ctl="CTL-P004-038" type="button" className={'ch-stl-card ch-stl-pillar' + (weakest ? ' is-weakest' : '')} onClick={open} aria-label={name} data-ch-ledger-card="" data-ch-pillar={pillar.id} data-print-visible="" data-ch-press-scale=".98" style={{ '--ch-stl-mark': pillar.token } as CSSProperties}>
      <span className="ch-stl-pillar__head" aria-hidden="true">
        <LedgerDot token={pillar.token} square={!sg} />
        <b>{pillar.name}</b>
        <Icon icon={ChevronRight} size={16} className="ch-stl-pillar__chev" />
      </span>
      {weakest && (
        <span className="ch-stl-badge" aria-hidden="true">
          Biggest gap
        </span>
      )}
      {v == null ? (
        <span className="ch-stl-empty" aria-hidden="true">
          {sg ? 'Fills in from rounds posted with shots.' : 'No scoring average yet.'}
        </span>
      ) : (
        <span className={`ch-stl-pillar__v ch-num is-${tone}`} aria-hidden="true">
          <LedgerFigure value={v} format={fmt} order={order} />
        </span>
      )}
      <span className="ch-stl-pillar__sub" aria-hidden="true">
        {sg ? 'strokes a round vs Tour' : 'scoring average'}
      </span>
      <LedgerSpark values={series} token={pillar.token} zero={sg} width={180} height={28} invert={!sg} />
      {chip && (
        <span aria-hidden="true">
          <LedgerChip chip={chip} />
        </span>
      )}
      {key && (
        <span className="ch-stl-pillar__key" aria-hidden="true">
          <span>{key.label}</span>
          <b>{key.value}</b>
          {key.tour && <small>{key.tour}</small>}
          {key.meter && (
            <span className="ch-stl-meter">
              <span className="ch-stl-meter__fill" style={{ width: `${Math.max(0, Math.min(100, key.meter.value))}%` }} />
              {key.meter.tour != null && <span className="ch-stl-meter__tour" style={{ left: `${Math.max(0, Math.min(100, key.meter.tour))}%` }} />}
            </span>
          )}
        </span>
      )}
    </button>
  );
}
