import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { ChCourseLeg, ChCourseParts, ChLegKey } from '../../data/course-insights';
import { formatFixed, formatSigned } from '../../lib/format';
import { plural } from '../../lib/plural';
import { GolfGlyph, type GolfGlyphName } from '../../ui/golf-glyphs';
import { Icon } from '../../ui/Icon';
import { PieceCard } from './PieceCard';

/**
 * Each part of the game here (1 Jan 2027): strokes gained a round as a bar from zero, with a brass tick where the player's
 * other courses put it. The line under the title names a part only when the gap is past its own noise.
 */

const PART: Record<ChLegKey, { label: string; glyph: GolfGlyphName }> = {
  tee: { label: 'Off the tee', glyph: 'tee' },
  approach: { label: 'Approach', glyph: 'target' },
  around: { label: 'Around the green', glyph: 'chip' },
  putting: { label: 'Putting', glyph: 'putt' },
};
/** The bars' half width is never less than a shot, so a tenth is not drawn as a cliff. */
const SCALE_MIN = 1;

const gapOf = (l: ChCourseLeg) => formatFixed(Math.abs(l.here - l.elsewhere), 1);

function summary(p: ChCourseParts): string {
  const worst = p.legs.find((l) => l.key === p.worst);
  const best = p.legs.find((l) => l.key === p.best);
  const lost = worst && `${PART[worst.key].label} costs ${gapOf(worst)} a round more here than at other courses.`;
  const won = best && `${PART[best.key].label} gains ${gapOf(best)} a round more here than at other courses.`;
  if (p.legs.every((l) => l.early)) return 'Early read: too few rounds to say what is different here.';
  return [lost, won].filter(Boolean).join(' ') || 'No part is clearly different here from other courses yet.';
}

/** "Around the green and Putting need 5 rounds here and elsewhere." */
function missingWords(missing: ChCourseParts['missing']): string {
  return `${missing.map((m) => PART[m.key].label).join(' and ')} ${missing.length === 1 ? 'needs' : 'need'} ${Math.max(...missing.map((m) => m.needs))} tracked rounds on each side`;
}

export function CourseParts({ parts: p, statsHref }: { parts: ChCourseParts; statsHref: string }) {
  const most = Math.max(SCALE_MIN, ...p.legs.flatMap((l) => [Math.abs(l.here), Math.abs(l.elsewhere)]));
  return (
    <PieceCard
      className="ch-cpart"
      title="Strokes gained here"
      sub={summary(p)}
      foot={
        <Link data-ctl="CTL-P011-284" prefetch={false} className="ch-ch-foot" href={statsHref}>
          Open statistics <Icon icon={ChevronRight} size={16} />
        </Link>
      }
    >
      <ul className="ch-cpart__rows">
        {p.legs.map((l) => (
          <li key={l.key}>
            {/* BrassSeat takes a Lucide icon; the parts of the game have their own glyphs, in the same seat. */}
            <span className="ch-br-seat ch-br-seat--wash ch-br-seat--md" aria-hidden="true">
              <GolfGlyph name={PART[l.key].glyph} size={18} />
            </span>
            <span className="ch-cpart__l">{PART[l.key].label}</span>{' '}
            <b className="ch-cpart__v ch-num">{formatSigned(l.here, 1)}</b>{' '}
            <span className="ch-sr-only">{`against ${formatSigned(l.elsewhere, 1)} at other courses${l.tone === 'is-loss' ? ', clearly lower here' : l.tone === 'is-gain' ? ', clearly higher here' : ''}`}</span>
            <span className={`ch-cpart__b${l.here < 0 ? ' is-neg' : ''} ${l.tone}`} style={{ '--ch-cp-v': Math.abs(l.here) / most, '--ch-cp-u': l.elsewhere / most } as CSSProperties} aria-hidden="true">
              <i className="ch-cpart__f" />
              <i className="ch-cpart__u" />
            </span>
          </li>
        ))}
      </ul>
      <ul className="ch-cscore__key">
        <li>
          <i className="is-tick" aria-hidden="true" />
          Other courses
        </li>
        {p.missing.length > 0 && <li>{missingWords(p.missing)}</li>}
        <li className="ch-num">{`A round, from ${plural(p.here, 'tracked round')} here and ${p.elsewhere} elsewhere`}</li>
      </ul>
    </PieceCard>
  );
}
