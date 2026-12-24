/**
 * Name chips (RD-003 PR 3): who has and who hasn't, two to a row on a phone. A player who is out (not yet, not traveling)
 * has a dashed coin and says why in words, so the state never rests on the drawing alone.
 */
import { initials } from '../../../lib/hub-tab-logic';

export interface PersonChip {
  name: string;
  /** "Not yet", "Not traveling"; absent for a player who is in. */
  out?: string;
}

export function PeopleChips({ people, label }: { people: ReadonlyArray<PersonChip>; label: string }) {
  if (!people.length) return null;
  return (
    <ul className="ch-ws-chips" aria-label={label}>
      {people.map((p, i) => (
        <li key={`${p.name}-${i}`} className={'ch-ws-chip' + (p.out ? ' is-out' : '')}>
          <i aria-hidden="true">{initials(p.name)}</i>
          <span>
            <b>{p.name}</b>
            {p.out ? <em>{p.out}</em> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
