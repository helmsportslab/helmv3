'use client';

import { useId, useState } from 'react';
import { Gauge, Info } from 'lucide-react';
import { Icon } from '../../ui/Icon';
import type { ChReviewHole } from '../../data/round-review-shape';
import type { ChUsualWords } from '../../data/round-history-shape';
import { bigNumbers, bounceBack, closingThree, holesInPlayOrder, puttsPerGir, ROUND_MIN_GREENS, type ChPlayHole } from '../../data/stats-extra';

/** From this many greens the tile shows a rate; under it, the count ("5 on 3 greens"), since a rate of 3 says little. */
export const RATE_MIN_GREENS = 10;
import { formatFixed, formatToPar } from '../../lib/format';
import { NoData } from '../../ui/NoData';
import { holeLabel } from '../../data/hole-label';
import { SwapFade } from './course-motion';
import { PieceCard } from './PieceCard';

/**
 * P-7 4.5.3: "What the round says", four figures the round's holes say beyond its score, each with the player's usual
 * when there is one. No colour and no arrows: one round against twenty is noise most of the time (owner call 7). A figure
 * the round cannot support says why in words, never a dash read aloud.
 */

export interface ChSaysFigure {
  id: 'bounce' | 'ppg' | 'closing' | 'big';
  label: string;
  /** The round's value; null draws the no-data mark with `missing` read instead. */
  value: string | null;
  missing?: string;
  caption: string;
  about: string;
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const withUsual = (lead: string, usual: string | null | undefined) => (usual ? `${lead} · ${lowerFirst(usual)}` : lead);

/** "Holes 16 to 18", or the holes named when the three wrap past the last hole ("Holes 17, 18 and 1"). */
export function holesWords(h: readonly [number, number, number]): string {
  const [a, b, c] = h.map((n) => holeLabel(n));
  return h[1] === h[0] + 1 && h[2] === h[1] + 1 ? `Holes ${a} to ${c}` : `Holes ${a}, ${b} and ${c}`;
}

/** The four figures for a round, from its holes, its start hole and the player's usual (null when that read is missing). */
export function saysFigures(input: { holes: readonly ChReviewHole[]; startHole: number | null; usual: ChUsualWords | null; nine: boolean; who: string | null }): ChSaysFigure[] {
  const plays: ChPlayHole[] = input.holes.filter((h) => h.par != null).map((h) => ({ n: h.n, par: h.par as number, score: h.score, putts: h.putts, gir: h.gir, fairway: h.fairway }));
  const scored = plays.some((h) => h.score != null);
  const order = holesInPlayOrder(plays, input.startHole);
  const b = bounceBack(order);
  const p = puttsPerGir(plays);
  const c = closingThree(order);
  const u = input.usual;
  const your = input.who ? `${input.who}’s` : 'Your';
  const out: ChSaysFigure[] = [
    {
      id: 'bounce',
      label: 'Bounce-back',
      value: b.chances ? `${b.made} of ${b.chances}` : null,
      missing: 'No bogeys to bounce back from',
      caption: b.chances ? withUsual('Par or better after a bogey', u?.bounce) : 'No bogeys to bounce back from',
      about: 'A bounce-back is a par or better on the hole after a bogey or worse.',
    },
    {
      id: 'ppg',
      label: 'Putts per green hit',
      value: p.value == null ? null : p.greens >= RATE_MIN_GREENS ? formatFixed(p.value, 2) : `${p.putts} on ${p.greens} greens`,
      missing: `Needs ${ROUND_MIN_GREENS} greens hit`,
      caption: p.value == null ? `Needs ${ROUND_MIN_GREENS} greens hit` : (u?.ppg ?? 'Greens hit in regulation with putts recorded'),
      about: 'Putts on holes where the green was hit in regulation, divided by those holes.',
    },
  ];
  if (scored && c) {
    out.push({
      id: 'closing',
      label: 'Closing three',
      value: formatToPar(c.toPar),
      // A nine is stored 1 to 9 whichever nine was played, so its holes are not named (P-7 4.1.2).
      caption: withUsual(input.nine ? 'Last three holes' : holesWords(c.holes), u?.closing),
      about: `${your} score to par on the last three holes played.`,
    });
  }
  if (scored) {
    out.push({
      id: 'big',
      label: 'Big numbers',
      value: String(bigNumbers(plays)),
      // A nine-hole round still shows the 18-hole usual, worded per round ("usually 1.4 a round"), never halved.
      caption: withUsual('Double bogey or worse', u?.big),
      about: 'Holes scored double bogey or worse.',
    });
  }
  return out;
}

/** Facts in a row, read as a sentence: a dot between them could start or end a wrapped line. */
const commas = (s: string) => s.replaceAll(' · ', ', ');

function SaysTile({ f }: { f: ChSaysFigure }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  // The player's usual stands on its own line, by the brass mark that means it on a round.
  const facts = f.caption.split(' · ');
  const from = facts.findIndex((x) => /^usually\b/i.test(x));
  const said = from < 0 ? facts : facts.slice(0, from);
  const usual = from < 0 ? null : facts.slice(from).join(', ');
  return (
    <figure className="ch-says__tile">
      <figcaption>
        <span className="ch-says__label">{f.label}</span>
        <span className="ch-says__value">
          <span className="ch-num">{f.value ?? <NoData label={f.missing ?? 'None'} />}</span>
        </span>
        {said.length > 0 && <span className="ch-says__cap">{commas(said.join(' · '))}</span>}
        {usual && (
          <span className="ch-says__usual ch-num">
            <i aria-hidden="true" />{' '}
            {usual.charAt(0).toUpperCase() + usual.slice(1)}
          </span>
        )}
      </figcaption>
      <button data-ctl="CTL-P011-043" type="button" className="ch-says__info" aria-label={`About ${lowerFirst(f.label)}`} aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <Icon icon={Info} size={18} />
      </button>
      <SwapFade swap={open}>
        <p id={id} className="ch-says__about" hidden={!open}>
          {f.about}
        </p>
      </SwapFade>
    </figure>
  );
}

export function RoundSays({ figures }: { figures: ChSaysFigure[] }) {
  if (!figures.length) return null;
  return (
    <PieceCard className="ch-says-card" icon={Gauge} title={<span id="ch-rv-says-h">What the round says</span>}>
      <div className="ch-says">
        {figures.map((f) => (
          <SaysTile key={f.id} f={f} />
        ))}
      </div>
    </PieceCard>
  );
}
