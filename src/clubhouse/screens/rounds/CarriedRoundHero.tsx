'use client';

import { usePathname } from 'next/navigation';
import { Ellipsis, Printer, Share } from 'lucide-react';
import { useRef } from 'react';
import { useBackTo } from '../../lib/back-to';
import { useCarried, type ChCarriedRound } from '../../lib/carry';
import { useChPhone } from '../../lib/use-phone';
import { PhoneTop } from '../../shell/phone-chrome';
import { Button, IconButton } from '../../ui/Button';
import { Segmented } from '../../ui/Segmented';
import { RoundsBarTitle, RoundsHead } from './frame/RoundsHead';

const LIST = '/golf/dashboard/rounds';

/** What the row wrote in one line ("Dylan Brooks · Sat Sep 26 · Qualifier"), as the masthead says it. */
export function carriedWords(r: ChCarriedRound): { player: string | null; day: string } {
  const bits = r.kicker.split(' · ');
  const at = bits.findIndex((b) => /^[A-Z][a-z]{2} [A-Z][a-z]{2} \d+$/.test(b));
  const player = at > 0 ? bits.slice(0, at).join(' · ') : null;
  const day = at < 0 ? null : bits[at]!.slice(4);
  const type = at < 0 ? null : bits[at + 1]?.toLowerCase();
  return { player, day: [day, type, r.nine ? '9 holes' : null].filter(Boolean).join(', ') };
}

const HOLES = Array.from({ length: 18 }, (_, i) => i + 1);
const FIGURES = ['Fairways', 'Greens', 'Putts'].map((label) => ({ label, value: '', note: '' }));
const UNDER = [
  { value: 'none', label: 'None' },
  { value: 'average', label: 'Average here' },
  { value: 'best', label: 'Best here' },
];

/** "Draw under this round" before the other rounds here are known: in its place, and off. */
export function WaitingUnder({ phone }: { phone: boolean }) {
  return (
    <>
      {!phone && (
        <span className="ch-rv-under" aria-hidden="true">
          Draw under this round
        </span>
      )}
      <div inert className="ch-rv-waitview">
        <Segmented on="green" block={phone} label="Draw under this round" value="none" onChange={() => {}} options={UNDER} />
      </div>
    </>
  );
}

/**
 * The round's masthead while it loads (E-1, audit 2026-11-19). Opened from a row it is drawn with what that row showed: the
 * course, the day, the score and its par, in the page's own place, so the push lands on the round itself. Opened any other
 * way (a deep link, a notification) the title says Round, with bars where the words go. The score is the end the row's
 * score travels to over the push (E-6, lib/share-morph.ts). Its keys and its switch are drawn, and off.
 */
export function CarriedRoundHero({ coach = false }: { coach?: boolean }) {
  const phone = useChPhone();
  const r = useCarried(usePathname(), 'round');
  const back = useBackTo(LIST);
  const head = useRef<HTMLElement>(null);
  const words = r && carriedWords(r);
  const title = words?.player ?? r?.course ?? 'Round';
  const even = r?.toPar === 'E';
  const nine = r?.nine ? ', 9 holes' : '';
  return (
    <>
      {phone && <PhoneTop heading={false} title={<RoundsBarTitle rest="Round" title={title} head={head} />} back={{ label: 'Rounds', onBack: back }} />}
      <RoundsHead
        headRef={head}
        titleId="ch-rv-wait-t"
        loading
        travel={!!r}
        className="ch-rv-waithead ch-br-green ch-br-seg"
        back={{ label: 'Rounds', href: LIST, onBack: back }}
        title={title}
        sub={words ? <span className="ch-rv-day">{words.player ? `${r!.course}, ${words.day}` : words.day}</span> : undefined}
        actions={
          phone ? (
            <>
              <IconButton data-ctl="CTL-P011-231" variant="secondary" icon={Share} label="Share card" disabled />
              <IconButton data-ctl="CTL-P011-232" variant="secondary" icon={Ellipsis} label="More" disabled />
            </>
          ) : (
            <>
              <Button data-ctl="CTL-P011-233" leftIcon={Printer} disabled>
                Print
              </Button>
              <Button data-ctl="CTL-P011-234" leftIcon={Share} disabled>
                Share card
              </Button>
              <IconButton data-ctl="CTL-P011-235" variant="secondary" icon={Ellipsis} label="More" disabled />
            </>
          )
        }
        figures={phone ? undefined : FIGURES}
        lead={r ? { value: r.score, /* A nine has no usual, so no line is held for one. */ line: <>{even ? `Level par${nine}` : nine ? `${r.toPar}${nine}` : `${r.toPar} to par`}{!nine && <span className="ch-rv-vs">{'\u00a0'}</span>}</> } : undefined}
        joined={!coach && !words?.player}
        chart={
          <div className="ch-rv-waitline ch-num" aria-hidden="true">
            <i />
            <span>
              {(r?.nine ? HOLES.slice(0, 9) : HOLES).map((n) => (
                <b key={n}>{n}</b>
              ))}
            </span>
          </div>
        }
        view={
          r?.nine ? undefined : (
            <WaitingUnder phone={phone} />
          )
        }
      />
    </>
  );
}

/**
 * The masthead of a round that isn't on the page: it didn't load, or it isn't here. It keeps the page's title and its way
 * back, on a desk too. `named`: a round opened from its row still says which one it was.
 */
export function RoundPlainHead({ titleId, coach, fromRounds = false, fromHome = false, named = false }: { titleId: string; coach: boolean; fromRounds?: boolean; fromHome?: boolean; named?: boolean }) {
  const phone = useChPhone();
  const carried = useCarried(usePathname(), 'round');
  const r = named ? carried : null;
  const words = r && carriedWords(r);
  const to = fromHome ? { label: 'Home', href: '/golf/dashboard' } : coach && !fromRounds && !carried ? { label: 'Stats', href: '/golf/dashboard/stats' } : { label: 'Rounds', href: LIST };
  const back = useBackTo(to.href);
  const head = useRef<HTMLElement>(null);
  const title = words?.player ?? r?.course ?? 'Round';
  return (
    <>
      {phone && <PhoneTop heading={false} title={<RoundsBarTitle rest="Round" title={title} head={head} />} back={{ label: to.label, onBack: back }} />}
      <RoundsHead headRef={head} titleId={titleId} back={{ ...to, onBack: back }} title={title} sub={words ? (words.player ? `${r!.course}, ${words.day}` : words.day) : undefined} />
    </>
  );
}
