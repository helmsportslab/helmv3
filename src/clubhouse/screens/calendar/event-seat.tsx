import { Ban } from 'lucide-react';
import { BrassSeat } from '../../ui/Brass';
import { Icon } from '../../ui/Icon';
import type { ChCalType } from './model';
import { TYPE_ICON } from './type-icon';

/** Each page's stylesheet draws its own seat: the List's and Practice hours'. */
type SeatBase = 'ch-ag__seat' | 'ch-hrs-seat';

/**
 * The seat an event's picture sits in: brass for a competition, green for practice, plain for the rest. The kind is also
 * written beside it, so the picture is never the only word.
 */
export function EventSeat({ base, type, cancelled = false }: { base: SeatBase; type: ChCalType; cancelled?: boolean }) {
  if (!cancelled && (type === 'tournament' || type === 'qualifier')) return <BrassSeat icon={TYPE_ICON[type]} />;
  return (
    <span className={`${base} is-${!cancelled && type === 'practice' ? 'green' : 'plain'}`} aria-hidden="true">
      <Icon icon={cancelled ? Ban : TYPE_ICON[type]} size={16} />
    </span>
  );
}
