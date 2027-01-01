/** The line at a tile's foot: who or what still needs someone, said in words beside the faces it counts. */
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { initials } from '../../../lib/format';
import { Icon } from '../../../ui/Icon';

const FACES = 3;

export function TileFoot({ icon, names, children }: { icon?: LucideIcon; names?: readonly string[]; children: ReactNode }) {
  return (
    <p className="ch-hd-foot">
      {icon ? <Icon icon={icon} size={16} /> : null}
      {names?.length ? (
        <span className="ch-hd-foot__faces" aria-hidden="true">
          {names.slice(0, FACES).map((n, i) => (
            <i key={`${n}-${i}`}>{initials(n)}</i>
          ))}
        </span>
      ) : null}
      <span className="ch-num">{children}</span>
    </p>
  );
}
