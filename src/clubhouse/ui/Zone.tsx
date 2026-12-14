import { useId, type ReactNode } from 'react';
import { DigitRoll } from './DigitRoll';

/**
 * A zone: one area of a page, set off from the next by a hairline. On the left what the area is, in a sentence, and one
 * reading; on the right the picture that fits it. No numeral, stripe or accent dash on the head (#2925): a review is not a
 * sequence, and the title's size and the figure's weight carry the hierarchy. Player stats (Overview, Rounds, Development) and the round review share it, so a page of zones
 * reads as one family. Wrap a page's zones in `Zones` (it sets the width the columns collapse at).
 */
export function Zones({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={'ch-zns' + (className ? ` ${className}` : '')}>{children}</div>;
}

export function Zone({
  title,
  def,
  wide = false,
  read,
  children,
}: {
  title: string;
  def?: ReactNode;
  /** The picture needs the full width (a table): the sentence moves above it. */
  wide?: boolean;
  read?: ReactNode;
  children: ReactNode;
}) {
  const id = `ch-zn-${zoneId(title)}-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <section className={'ch-zn' + (wide ? ' ch-zn--wide' : '')} aria-labelledby={id}>
      <div className="ch-zn__id">
        <h2 id={id}>{title}</h2>
        {def && <p className="ch-zn__def">{def}</p>}
        {read && <div className="ch-zn__read">{read}</div>}
      </div>
      <div className="ch-zn__vis">{children}</div>
    </section>
  );
}

/**
 * A titled picture inside a zone. Give it an id to name a region (the heading carries it); `region={false}` keeps the id
 * but names no region, for a block whose title repeats its zone's, so two landmarks never share a name (F-0064).
 */
export function ZoneBlock({ title, note, id, region = true, children }: { title: string; note?: ReactNode; id?: string; region?: boolean; children: ReactNode }) {
  return (
    <section className="ch-znb" aria-labelledby={region ? id : undefined}>
      <h3 id={id}>{title}</h3>
      {note && <p>{note}</p>}
      {children}
    </section>
  );
}

/**
 * The zone's one big reading. `tone` colours it: good is green, bad is gold (D-42: losses are amber, never red). A new value
 * shows at once (MOTION-AND-VISUAL 3.6), unless `roll`: a named hero figure (a player's SG total, the team scoring average;
 * motion audit 2026-12-03, decision 3, W12, "Earned change") rolls its changed digits once (DigitRoll). Key the zone by the
 * subject (the player) so another subject is a new figure, not a change.
 */
export function ZoneBig({ value, unit, tone, roll = false }: { value: string; unit?: string; tone?: 'good' | 'bad'; roll?: boolean }) {
  return (
    <span className={'ch-znbig ch-num' + (tone ? ` is-${tone === 'good' ? 'gain' : 'loss'}` : '')}>
      {roll ? <DigitRoll value={value} /> : value}
      {/* A dash has no unit: "— %" read as a figure that had lost its number. */}
      {unit && /\d/.test(value) && <small>{unit}</small>}
    </span>
  );
}

export function ZoneNote({ children }: { children: ReactNode }) {
  return <p className="ch-znmiss">{children}</p>;
}

function zoneId(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}
