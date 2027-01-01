'use client';

import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';

/**
 * A guest pass: the team someone has been asked onto, printed on the app's own green card with the program's seal on it,
 * and a stub under it that names who it is made out to. The invitation, the team code's answer and "you're on" are all
 * this one object, so what was offered is plainly what was joined: accepting presses a brass seal on it.
 */
export function Pass({ school, team, logoUrl, seal, fields, children, stamped = false, flat = false }: { /** The program, over the team's name; absent when it is the same. */ school?: string | null; team: string; logoUrl?: string | null; /** In the seal's place of initials, where the pass is for a role and not a team. */ seal?: ReactNode; /** Only what is known: an empty value is left out, never drawn as a dash. */ fields: Array<[label: string, value: string | null | undefined]>; /** The stub: who it is made out to. */ children?: ReactNode; stamped?: boolean; /** One short fact: it sits on the name's row, and the pass stays a strip. */ flat?: boolean }) {
  const known = fields.filter((f): f is [string, string] => !!f[1]);
  return (
    <div className="ch-au-pass" data-stamped={stamped ? '' : undefined} data-flat={flat ? '' : undefined}>
      <div className="ch-au-pass__face">
        <span className="ch-au-pass__seal">
          {logoUrl ? <img src={logoUrl} alt="" width={40} height={40} /> : seal ?? <Avatar name={school ?? team} size="lg" />}
        </span>
        <div className="ch-au-pass__who">
          {school && school !== team && <span>{school}</span>}
          <b>{team}</b>
        </div>
        {known.length > 0 && (
          <dl className="ch-au-pass__fields">
            {known.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      {children && <div className="ch-au-pass__stub">{children}</div>}
      {stamped && (
        <span className="ch-au-pass__stamp" aria-hidden="true">
          <Icon icon={Check} size={20} />
        </span>
      )}
    </div>
  );
}
