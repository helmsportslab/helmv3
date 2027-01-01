'use client';

import type { CSSProperties } from 'react';
import Link from 'next/link';
import { ChevronRight, Flag, Grid3x3, MapPin, ShieldAlert } from 'lucide-react';
import type { ChSaveKey, ChStrokesToSave, ChToParOver } from '../../../data/stats-ledger-detail';
import { statsHref, withCourses, type ChFilter, type ChRoundKind } from '../../../data/stats-filter';
import type { ChTeamStats } from '../../../data/stats-team';
import { formatFixed, formatToPar, printedDelta } from '../../../lib/format';
import { haptic } from '../../../lib/haptics';
import { plural } from '../../../lib/plural';
import { LinkPending } from '../../../shell/LinkPending';
import { Avatar } from '../../../ui/Avatar';
import { Icon } from '../../../ui/Icon';
import { legDetailHref, teamPlayerHref } from '../links';
import { LEGS_LIST } from '../legs';
import { ScoreMixBar } from '../ScoreMixBar';
import { CardHead } from './LedgerParts';
import { LEDGER_PILLARS, type OpenPillar } from './ledger-pillars';

const KIND: Record<ChRoundKind, string> = { tournament: 'Tournaments', qualifier: 'Qualifying', practice: 'Practice' };
const SAVE: Record<ChSaveKey, { label: string; one: string }> = {
  threePutts: { label: 'Three-putts', one: 'three-putts' },
  doubles: { label: 'Doubles or worse', one: 'doubles or worse' },
  penalties: { label: 'Penalty strokes', one: 'penalty strokes' },
};
const SCORING = LEDGER_PILLARS.find((p) => p.kind.type === 'score')!;

/** Whole rounds, a nine as half: "12 rounds", "1.5 rounds". */
const rounds = (n: number) => (Number.isInteger(n) ? plural(n, 'round') : `${formatFixed(n)} rounds`);

/**
 * How the team scores, in three cards from the window's own rounds: when and where, what a round is made of, and the strokes it gives
 * away. A card with nothing behind it is left out, and with none the whole part is.
 */
export function LedgerScoring({ data, onPillar, phone = false }: { data: ChTeamStats; onPillar: OpenPillar; phone?: boolean }) {
  const d = data.detail;
  const cards = [d?.kinds && <WhenWhere key="when" data={data} />, d?.mix && <RoundMadeOf key="mix" data={data} onPillar={onPillar} />, d?.saves && <StrokesToSave key="save" saves={d.saves} filter={data.filter} />].filter(Boolean);
  if (!cards.length) return null;
  return (
    <>
      {phone && <h2 className="ch-shs-sech">Scoring</h2>}
      <div className="ch-stl-row4" data-ch-ledger-scoring={cards.length}>
        {cards}
      </div>
    </>
  );
}

/** To par by round type and course, each bar drawn from the team's own average: left of it is better, right of it is worse. */
function WhenWhere({ data }: { data: ChTeamStats }) {
  const { kinds = [], courses = [] } = data.detail!;
  const avg = data.team.toParMean ?? null;
  // At least a stroke each way, so a tenth never fills the rail.
  const most = avg == null ? 1 : Math.max(1, ...[...kinds, ...courses].map((r) => Math.abs(r.toPar - avg)));
  const row = (r: ChToParOver, name: string, href: string | null) => {
    // As the two figures print, so the difference is the one a coach would work out from them.
    const off = avg == null ? null : printedDelta(printedDelta(r.toPar, 1) - printedDelta(avg, 1), 1);
    const against = off == null ? '' : off === 0 ? 'level with the average' : `${formatFixed(Math.abs(off))} ${off < 0 ? 'better' : 'worse'}`;
    const half = off == null ? 0 : (Math.abs(off) / most) * 50;
    const body = (
      <>
        <span className="ch-stl-when__name">
          <b>{name}</b>
          <span>{[rounds(r.rounds), against].filter(Boolean).join(', ')}</span>
        </span>
        {off != null && (
          <span className="ch-stl-when__rail">
            {off !== 0 && <span style={{ left: `${off < 0 ? 50 - Math.min(50, half) : 50}%`, width: `${Math.min(50, half)}%` }} />}
            <i />
          </span>
        )}
        <span className="ch-stl-when__v ch-num">{formatToPar(r.toPar, 1)}</span>
        {href ? <Icon icon={ChevronRight} size={16} className="ch-stl-when__chev" /> : <span />}
      </>
    );
    const words = `${name}: ${formatToPar(r.toPar, 1)} a round against par, ${rounds(r.rounds)}${against ? `, ${against}${off === 0 ? '' : ' than the average'}` : ''}`;
    return (
      <li key={name}>
        {href ? (
          <Link data-ctl="CTL-P004-045" href={href} className="ch-stl-when__row" aria-label={`${words}. Narrow the page to ${name}`}>
            {body}
            <LinkPending />
          </Link>
        ) : (
          <div className="ch-stl-when__row" role="img" aria-label={words}>
            {body}
          </div>
        )}
      </li>
    );
  };
  // A row narrows the page to its rounds; one the page is already narrowed to has nowhere to go.
  const base = '/golf/dashboard/stats';
  const kindHref = (kind: ChRoundKind) => (kinds.length > 1 ? statsHref(base, { ...data.filter, types: [kind] }) : null);
  const courseHref = (name: string) => (data.filter.courses.length === 1 ? null : statsHref(base, withCourses(data.filter, [name])));
  return (
    <section className="ch-stl-card ch-stl-when" data-ch-ledger-card="" aria-labelledby="ch-stl-when-t">
      <CardHead icon={Flag} id="ch-stl-when-t" title="When and where" sub="Strokes to par a round" />
      <div className="ch-stl-when__cols">
      <ul>{kinds.map((k) => row(k, KIND[k.kind], kindHref(k.kind)))}</ul>
      {courses.length > 0 && (
        <div>
          <h3 className="ch-stl-when__part">
            <Icon icon={MapPin} size={16} />
            Courses played most
          </h3>
          <ul>{courses.map((c) => row(c, c.name, courseHref(c.name)))}</ul>
        </div>
      )}
      </div>
      {avg != null && (
        <p className="ch-stl-when__key">
          <i aria-hidden="true" />
          Team average {formatToPar(avg, 1)}. Bars to its left are better.
        </p>
      )}
    </section>
  );
}

function RoundMadeOf({ data, onPillar }: { data: ChTeamStats; onPillar: OpenPillar }) {
  const mix = data.detail!.mix!;
  const a = (n: number) => n / mix.rounds;
  const c = mix.counts;
  return (
    <section className="ch-stl-card ch-stl-made" data-ch-ledger-card="" aria-labelledby="ch-stl-made-t">
      <CardHead icon={Grid3x3} id="ch-stl-made-t" title="What a round is made of" sub={`Every hole from ${rounds(mix.rounds)}`} />
      <ScoreMixBar label="The team’s holes by result" counts={c} triple={mix.triple} perRound={{ eagle: a(c.eagle), birdie: a(c.birdie), par: a(c.par), bogey: a(c.bogey), double: a(c.double) }} />
      <button
        data-ctl="CTL-P004-046"
        type="button"
        className="ch-stl-more"
        data-ch-opens="mix"
        onClick={() => {
          haptic('press');
          onPillar(SCORING, 'mix');
        }}
      >
        Open team scoring
        <Icon icon={ChevronRight} size={16} />
      </button>
    </section>
  );
}

/** Each way a round gives strokes away, and who does it most. The bar is that player against the team, on the card's one scale. */
function StrokesToSave({ saves, filter }: { saves: ChStrokesToSave[]; filter: ChFilter }) {
  const top = Math.max(1, ...saves.flatMap((s) => [s.perRound, s.most?.perRound ?? 0]));
  return (
    <section className="ch-stl-card ch-stl-save" data-ch-ledger-card="" aria-labelledby="ch-stl-save-t">
      <CardHead icon={ShieldAlert} id="ch-stl-save-t" title="Strokes to save" sub="How many a round, and who has the most" />
      <ul>
        {saves.map((s) => {
          const w = SAVE[s.key];
          return (
            <li key={s.key} className="ch-stl-save__i">
              <span className="ch-stl-save__top">
                <b>{w.label}</b>
                <span className="ch-num">{formatFixed(s.perRound)}</span>
              </span>
              {s.perRound > 0 && <span className="ch-stl-save__rail" style={{ '--ch-stl-at': `${(s.perRound / top) * 100}%` } as CSSProperties} aria-hidden="true">
                <span />
                {s.most && <i style={{ left: `${(s.most.perRound / top) * 100}%` }} />}
              </span>}
              {s.most ? (
                <Link
                  data-ctl="CTL-P004-047"
                  href={s.key === 'threePutts' ? legDetailHref(s.most.playerId, filter, LEGS_LIST[3]!) : teamPlayerHref(s.most.playerId, filter)}
                  className="ch-stl-mrow"
                  aria-label={`${s.most.name} has the most ${w.one}, ${formatFixed(s.most.perRound)} a round. Open their stats`}
                >
                  <Avatar name={s.most.name} id={s.most.playerId} size="sm" />
                  <span className="ch-stl-save__who" aria-hidden="true">
                    {s.most.name}
                  </span>
                  <span className="ch-stl-save__most ch-num" aria-hidden="true">
                    {formatFixed(s.most.perRound)}
                  </span>
                  <LinkPending />
                </Link>
              ) : (
                <p className="ch-stl-sub">{s.perRound === 0 ? 'None in these rounds.' : 'No player with three rounds has any.'}</p>
              )}
            </li>
          );
        })}
      </ul>
      <p className="ch-stl-when__key">
        <i aria-hidden="true" />
        The player with the most
      </p>
    </section>
  );
}
