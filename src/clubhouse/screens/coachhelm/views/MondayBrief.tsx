'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { ArrowRight, BookOpenCheck, ChevronRight, Users } from 'lucide-react';
import { COACH_BOARD_HREF } from '../../../data/coachhelm-track-record-shape';
import type { ChBriefRow, ChMondayBrief } from '../../../data/coachhelm-monday-brief-shape';
import type { ChViewLoad } from '../../../data/coachhelm-views-shape';
import { useChPhone } from '../../../lib/use-phone';
import { PhoneTop } from '../../../shell/phone-chrome';
import { Avatar } from '../../../ui/Avatar';
import { Icon } from '../../../ui/Icon';
import { EmptyState, Skeleton, SkelLine } from '../../../ui/States';
import { plural, pluralWord } from '../../../lib/plural';
import { StatFigure } from '../../../ui/Brass';
import { Tile, TileLoading } from '../../../ui/Tile';
import { BackLink } from '../../../ui/Section';
import '../../../styles/coachhelm-views.css';
import '../../../styles/coachhelm-brief.css';
import { LargeTitle } from '../../../ui/LargeTitle';
import { Figures } from './Figures';

/** The page's context line is its scope, one line on a phone (#2902). */
const LINE = 'This week, before practice';

/**
 * On the phone a pushed screen's bar (back to CoachHelm, "Monday brief"); on desktop a back link above the page's own header.
 * `wait`: the same frame in waiting (MondayBriefSkeleton), its head whole (the title and the line are known before the brief is).
 */
function BriefFrame({ sub, children, wait }: { sub?: string; children: ReactNode; wait?: { chained: boolean } }) {
  const phone = useChPhone();
  const router = useRouter();
  // The page's code stays written on its main (the clickable map reads it there for the back link); in waiting it comes off.
  const mark = wait ? ({ 'aria-busy': true, 'aria-label': 'Loading Monday brief', 'data-skel': wait.chained ? 'chained' : undefined, 'data-ch-code': undefined } as const) : ({ 'aria-labelledby': 'ch-hmb-title' } as const);
  return (
    <main className={'ch-hl ch-hmb' + (phone ? ' is-phone' : '')} data-ch-code="CH-13932" {...mark} data-canopy={phone ? undefined : ''}>
      {phone && <PhoneTop back={{ label: 'CoachHelm', onBack: () => router.push(COACH_BOARD_HREF) }} title="Monday brief" titleId={wait ? undefined : 'ch-hmb-title'} />}
      {/* One title (G12): no "Coach" eyebrow over it, and on the phone, under the pushed screen's bar, no double rule
          either (the tight head, coachhelm.css). The desk keeps the coach's full head on the sheet. */}
      <header className="ch-hl-h ch-head--home ch-hmb-h" data-canopy-head={phone ? 'tight' : ''}>
        {!phone && (
          <BackLink data-ctl="CTL-P013-286" href={COACH_BOARD_HREF}>CoachHelm</BackLink>
        )}
        {phone ? (
          <LargeTitle as="p" className="ch-hl-h__t">
            Monday brief
          </LargeTitle>
        ) : (
          <h1 id={wait ? undefined : 'ch-hmb-title'} className="ch-hl-h__t">
            Monday brief
          </h1>
        )}
        <p>{sub ?? LINE}</p>
      </header>
      {children}
    </main>
  );
}

/**
 * One player's row: who, the read, its ladder word and the strokes a round. The whole row is the one target, with a chevron at
 * its end (fix wave 2026-11-11: five raised "Open" keys down the page read as five primary actions).
 */
export function Row({ r }: { r: ChBriefRow }) {
  return (
    <li className={'ch-hmb-row is-' + r.kind} data-ch-code={r.kind === 'team_pattern' ? 'CH-13934' : 'CH-13933'}>
      <Link data-ctl="CTL-P013-287" className="ch-hmb-row__a" href={r.href}>
        {r.kind !== 'team_pattern' && <Avatar name={r.who} size="md" />}
        <span className="ch-hmb-row__main">
          <span className="ch-hmb-row__who">{r.who}</span>
          <b className="ch-hmb-row__t ch-num">
            <Figures text={r.title} />
          </b>
          <span className="ch-hmb-row__m">
            {r.level && (
              <span className="ch-hmb-sure" aria-hidden="true">
                {[1, 2, 3].map((n) => (
                  <i key={n} className={n <= (r.level ?? 0) ? 'is-full' : undefined} />
                ))}
              </span>
            )}
            <em>{r.tag}</em>
          </span>
          {r.next && (
            <span className="ch-hmb-row__n">
              <b>Practice block.</b> {r.next}
            </span>
          )}
          {r.behind && <span className="ch-hmb-row__b">{r.behind}</span>}
        </span>
        {r.amount && (
          <span className="ch-hmb-row__v">
            <b className="ch-num">{r.amount}</b> <small>{r.amount === '1.0' ? 'stroke' : 'strokes'} a round</small>
            {r.against && ' '}
            {r.against && <small>{r.against}</small>}
          </span>
        )}
        <Icon icon={ChevronRight} size={16} />
        {r.pct > 0 && (
          <span className="ch-hmb-row__bar" aria-hidden="true">
            <i style={{ width: `${r.pct}%` }} />
          </span>
        )}
      </Link>
    </li>
  );
}

/** The pattern's players: their coins, and their first names in one line. */
function Members({ names }: { names: readonly string[] }) {
  if (names.length === 0) return null;
  const first = names.map((n) => n.split(' ')[0] ?? n);
  return (
    <div className="ch-hmb-who">
      <span aria-hidden="true">
        {names.slice(0, 6).map((n, i) => (
          <Avatar key={`${n}${i}`} name={n} size="sm" />
        ))}
      </span>
      <p>{first.length > 1 ? `${first.slice(0, -1).join(', ')} and ${first.at(-1)}` : first[0]}</p>
    </div>
  );
}

/** Rounds by day, Monday to Sunday: what the week's reads were made from. Each day's count is on its column. */
function Week({ d }: { d: ChMondayBrief }) {
  if (d.days.length === 0) return null;
  return (
    <div className="ch-hmb-wk">
      <p className="ch-hmb-wk__n">
        <b className="ch-num">{d.rounds}</b> {pluralWord(d.rounds, 'round')} played last week
      </p>
      <ol>
        {d.days.map((x) => (
          <li key={x.day} className={x.rounds > 0 ? undefined : 'is-none'}>
            <span className="ch-sr-only">
              {x.day}: {x.rounds > 0 ? plural(x.rounds, 'round') : 'no rounds'}
            </span>
            <span className="ch-hmb-wk__c" aria-hidden="true">
              {x.rounds > 0 && (
                <i style={{ height: `${x.pct}%` }}>
                  <b className="ch-num">{x.rounds}</b>
                </i>
              )}
            </span>
            <em aria-hidden="true">
              {x.short.slice(0, 1)}
              <span>{x.short.slice(1)}</span>
            </em>
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * The week's board: what the whole team needs (the pattern enough players share, who they are, and the practice block for it) beside
 * the rounds it was read from. With no pattern the player with the most strokes at stake leads, and the board says there is none.
 */
function Board({ d, lead, first }: { d: ChMondayBrief; lead: ChBriefRow | null; first: ChBriefRow | null }) {
  return (
    <section className="ch-hmb-board ch-scoreboard ch-br-frame" aria-labelledby="ch-hmb-week">
      <div className="ch-hmb-board__w">
        <h2 id="ch-hmb-week" className="ch-num">
          {d.week}
        </h2>
        {lead ? (
          <div className="ch-hmb-lead" data-ch-code="CH-13934">
            <span className="ch-hmb-lead__k">{lead.who}</span>
            <h3 className="ch-hmb-lead__t ch-num">
              <Figures text={lead.title} />
            </h3>
            <p className="ch-hmb-lead__m ch-num">
              {lead.tag}
              {lead.strokes && <>, {lead.strokes}</>}
            </p>
            <Members names={lead.members} />
            {lead.next && (
              <div className="ch-hmb-lead__n">
                <b>Practice block</b>
                <span className="ch-num">{lead.next}</span>
              </div>
            )}
            <div className="ch-hmb-lead__a">
              <Link data-ctl="CTL-P013-288" href={lead.href}>
                Open the pattern
                <Icon icon={ArrowRight} size={16} />
              </Link>
            </div>
          </div>
        ) : first ? (
          <div className="ch-hmb-lead">
            <span className="ch-hmb-lead__k">Start with {first.who}</span>
            <h3 className="ch-hmb-lead__t ch-num">
              <Figures text={first.title} />
            </h3>
            {first.amount && (
              <div className="ch-hmb-lead__f ch-br-green">
                <StatFigure size="lg" label="Worth" value={first.amount} unit={first.amount === '1.0' ? 'stroke a round' : 'strokes a round'} context={first.against} />
              </div>
            )}
            <div className="ch-hmb-lead__a">
              <Link data-ctl="CTL-P013-388" href={first.href}>
                Open the read
                <Icon icon={ArrowRight} size={16} />
              </Link>
            </div>
            <p className="ch-hmb-lead__m">No team pattern this week: no read is shared by enough players to call one.</p>
          </div>
        ) : (
          <div className="ch-hmb-lead">
            <h3 className="ch-hmb-lead__t">No team pattern this week</h3>
            <p className="ch-hmb-lead__m">No read is shared by enough players to call one.</p>
          </div>
        )}
      </div>
      <div className="ch-hmb-board__d">
        <Week d={d} />
        <p className="ch-hmb-team ch-num">{d.days.length > 0 ? d.squad : d.team}</p>
      </div>
    </section>
  );
}

/** The week's four counts as figures, then what cleared and what is out of date, each under the count it explains. */
function Reads({ d }: { d: ChMondayBrief }) {
  return (
    <Tile title="Reads this week" icon={BookOpenCheck} className="ch-hmb-also">
      <dl className="ch-hmb-counts" data-ch-code="CH-13939">
        {d.tally.map((t) => (
          <div key={t.id} className={'is-' + t.id + (t.n === 0 ? ' is-none' : '')}>
            <dt>{t.label}</dt>
            <dd className="ch-num">{t.n}</dd>
          </div>
        ))}
      </dl>
      {d.cleared.length > 0 && (
        <>
          <h3 className="ch-hmb-sub">Cleared this week</h3>
          <ul className="ch-hmb-cleared">
            {d.cleared.map((c, i) => (
              <li key={`${c}-${i}`}>
                <Figures text={c} />
              </li>
            ))}
          </ul>
        </>
      )}
      {d.outOfDate && <p className="ch-hmb-ood ch-num">{d.outOfDate}</p>}
      <Link data-ctl="CTL-P013-386" className="ch-hmb-all" href={COACH_BOARD_HREF}>
        All open reads
        <Icon icon={ArrowRight} size={16} />
      </Link>
    </Tile>
  );
}

/**
 * The week's board across the page, then the players to talk to, most strokes first, beside the week's counts. The phone is one column
 * in that order.
 */
function Ready({ d }: { d: ChMondayBrief }) {
  const lead = d.rows.find((r) => r.kind === 'team_pattern') ?? null;
  const players = d.rows.filter((r) => r !== lead);
  return (
    <div className="ch-hmb-body ch-tiles is-split">
      <Board d={d} lead={lead} first={players[0] ?? null} />
      <div className="ch-hmb-players">
        {d.rows.length === 0 ? (
          <Tile title="By player" icon={Users} rank="rim" className="ch-br-empty">
            <EmptyState
              size="section"
              code="CH-13935"
              shape="rows"
              title="Nothing to raise this week"
              body="No read reached Likely or above for any player, and no read is shared by enough players to call a team pattern."
            />
          </Tile>
        ) : (
          <Tile title="By player" icon={Users} rank="rim" meta={players.length > 1 ? 'Most strokes first' : undefined} flush>
            {players.length > 0 ? (
              <ol className="ch-hmb-rows">
                {players.map((r) => (
                  <Row key={r.id} r={r} />
                ))}
              </ol>
            ) : (
              <p className="ch-hmb-quiet is-rows">No read reached Likely or above for any player this week.</p>
            )}
          </Tile>
        )}
      </div>
      <Reads d={d} />
    </div>
  );
}

/**
 * The Monday brief in waiting (`?view=monday-brief`): the page's own frame and head, then the split it lands in (the week and its
 * lead on the left, the players' rows on the right; one column on the phone), so the page keeps its shape when the brief lands. It
 * stood in for the board's skeleton, a different page. `chained`: the route's Suspense draws it after `loading.tsx` in the same place.
 */
export function MondayBriefSkeleton({ chained = false }: { chained?: boolean }) {
  return (
    <BriefFrame wait={{ chained }}>
      <div className="ch-hmb-body ch-tiles is-split" aria-hidden="true">
        <div className="ch-hmb-board ch-scoreboard ch-br-frame ch-sk-on-green">
          <div className="ch-hmb-board__w">
            <SkelLine line={20} bar={12} width={120} />
            <div className="ch-hmb-lead">
              <SkelLine line={20} bar={12} width={96} />
              <SkelLine line={34} bar={22} width="78%" />
              <SkelLine line={20} bar={12} width="62%" />
              <SkelLine line={28} bar={28} width={150} />
              <span className="ch-hmb-lead__n">
                <SkelLine line={18} bar={11} width={92} />
                <SkelLine line={20} bar={12} width="84%" />
              </span>
              <SkelLine line={44} bar={13} width={128} />
            </div>
          </div>
          <div className="ch-hmb-board__d">
            <SkelLine line={41} bar={28} width={210} />
            <SkelLine line={150} bar={96} width="100%" />
            <SkelLine line={20} bar={12} width="82%" />
          </div>
        </div>
        <div className="ch-hmb-players">
          <TileLoading title="By player" icon={Users} rank="rim" flush>
            <ol className="ch-hmb-rows">
              {[0, 1, 2, 3].map((i) => (
                <li key={i} className="ch-hmb-row">
                  <span className="ch-hmb-row__sk">
                    <Skeleton width={36} height={36} radius={18} />
                    <span className="ch-hmb-row__main">
                      <SkelLine line={19} bar={11} width={80 + (i % 2) * 24} />
                      <SkelLine line={20} bar={13} width={`${70 - (i % 3) * 10}%`} />
                      <SkelLine line={19} bar={11} width={`${44 + (i % 2) * 8}%`} />
                    </span>
                    <Skeleton width={16} height={16} radius={4} />
                  </span>
                </li>
              ))}
            </ol>
          </TileLoading>
        </div>
        <TileLoading title="Reads this week" icon={BookOpenCheck} className="ch-hmb-also">
          <div className="ch-hmb-counts">
            {[0, 1, 2, 3].map((i) => (
              <div key={i}>
                <SkelLine line={41} bar={28} width={28} />
                <SkelLine line={18} bar={11} width={64} />
              </div>
            ))}
          </div>
        </TileLoading>
      </div>
    </BriefFrame>
  );
}

/**
 * The coach's Monday brief (P013, `?view=monday-brief`; CoachHelm task chs-28, supercharge 04
 * §4 and Layout 1): the team line, up to five rows (the team pattern first when one exists, then one read per player at Likely or
 * above, most strokes first), the week's counts, and below them what cleared and what is out of date. Read only.
 */
export function MondayBrief({ load }: { load: ChViewLoad<ChMondayBrief> }) {
  if (load.status === 'off') {
    return (
      <BriefFrame>
        <div className="ch-br-empty">
          <EmptyState
            size="page"
            code="CH-13936"
            kind="restricted"
            title="CoachHelm is off for your team"
            body={load.reason ? `It was turned off: “${load.reason}”. The Monday brief comes back when CoachHelm does.` : 'The Monday brief comes back when CoachHelm is turned on again.'}
          />
        </div>
      </BriefFrame>
    );
  }
  if (load.status === 'failed') {
    return (
      <BriefFrame>
        <EmptyState tone="danger" size="page" code="CH-13937" title="The Monday brief didn’t load" body="Nothing is lost, and your players’ reads are not affected." />
      </BriefFrame>
    );
  }
  return (
    <BriefFrame>
      <Ready d={load.data} />
    </BriefFrame>
  );
}
