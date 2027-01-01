// The skeleton is on screen before the page's own module is (loading.tsx), so it brings the sheets it is drawn with, in the page's order.
import "../../../styles/coachhelm-ask.css";
import "../../../styles/coachhelm-ask-v2.css";
import "../../../styles/coachhelm-ask-a.css";
import "../../../styles/coachhelm-ask-board.css";
import { CalendarDays, ChartNoAxesColumn, Flag, MessageCircleQuestion, TrendingUp } from "lucide-react";
import type { ReactNode } from "react";
import { SkelLine, Skeleton } from "../../../ui/States";
import { BrassSeat } from "../../../ui/Brass";
import { HelmGlyph } from "../../../ui/HelmGlyph";
import { TileLoading } from "../../../ui/Tile";
import { AskLoadingTop } from "./AskBack";

/**
 * The Ask view on its way (CH-13420): the chats, the greeting lines and the composer, in place, so nothing
 * moves when the data arrives. `aria-busy`, no spinner. The route shows it while the chat context, the pulse and the chats
 * read (a Suspense boundary inside the route: `coachhelm/loading.tsx` cannot read `?view=`, so it stays the Board's shape).
 * It draws on the server. `chained`: it follows the route's own skeleton (see CoachHelmSkeleton).
 *
 * The switch is not drawn here: it is the route's, above the view (SwitchFrame, N13C-67), and loading.tsx holds it in that place.
 * Desktop is drawn in the loaded page's own classes (WebKit 1280 and 1440, 2026-10-29), so the existing layout places it: the
 * chats panel's head, New chat, search and two groups of rows (a coach's; a player has no chats column,
 * `is-solo`); the chat's "New chat" head, then the new chat's home (HomeA.tsx) in its own classes: the seat, the greeting, the
 * box and the cards. A phone draws the same three over the box's capsule.
 *
 * It wears the look the page will have (`ch-ask-a`), so the phone's top bar is paper from the first frame: without it the shell's
 * forest bar stood over the skeleton and turned to paper as the page landed (review, 21 Dec 2026).
 *
 * `thread`: the address opens a saved chat (`?c=`), so the wait is drawn as that chat, not as the new chat's home: the question
 * at the right, three lines of the answer and its chart between two hairlines, and the composer docked under it. A coach opening a
 * chat from History saw the empty home, then the thread replaced it (#6, preview 12 Nov).
 */
function ThreadShape() {
  return (
    <>
      <div
        className="ch-ask-scroll is-thread ch-ask-sk__thread"
        aria-hidden="true"
      >
        <div className="ch-ask-sk__q">
          <Skeleton width="52%" height={44} radius={22} />
        </div>
        <div className="ch-ask-sk__leaf">
          <SkelLine line={26} bar={14} width="96%" />
          <SkelLine line={26} bar={14} width="92%" />
          <SkelLine line={26} bar={14} width="48%" />
          <div className="ch-ask-sk__chart">
            <Skeleton width="100%" height={154} radius={12} shape="solid" />
          </div>
        </div>
      </div>
      <div className="ch-ask-sk__dock" aria-hidden="true">
        <Skeleton width="100%" height={60} radius={26} />
      </div>
    </>
  );
}

const SCORING = { title: 'Scoring', icon: ChartNoAxesColumn };

/**
 * The cards on their way. Also the open page's own, while a team's rounds are still being read (AskHomeBoard): `between` is what the page
 * already has for the place between the two rows.
 */
export function AskCardsLoading({ desk = false, player = false, inPage = false, between }: { desk?: boolean; player?: boolean; /** In the open page it says it is loading. In the skeleton the whole page does. */ inPage?: boolean; between?: ReactNode }) {
  return (
    <div className="ch-akb is-arriving" {...(inPage ? { role: 'status', 'aria-busy': true, 'aria-label': 'Loading your team’s figures' } : {})}>
      <div className="ch-akb__row is-lead">
        <div className="ch-akb-sg ch-br-green ch-br-frame is-loading">
          <header>
            <h3>Where the strokes go</h3>
            {/* A phone puts the coach's longer window on a line of its own. */}
            <SkelLine line={18} bar={10} width={desk || player ? 120 : 220} />
          </header>
          <div className="ch-akb-sg__total">
            <SkelLine line={18} bar={10} width={76} />
            <SkelLine line={48} bar={32} width={104} />
          </div>
          <ul>
            {(['tee', 'target', 'chip', 'putt'] as const).map((g) => (
              <li key={g}>
                <BrassSeat icon={g} size={36} tone="quiet" />
                <SkelLine line={40} bar={12} width={140} />
              </li>
            ))}
          </ul>
          <footer>
            <SkelLine line={18} bar={10} width={130} />
          </footer>
        </div>
        <div className="ch-akb__side">
          {player ? (
            <>
              <TileLoading title="Last round" icon={Flag} rank="rim" level={3} rows={2} />
              <TileLoading title="Your focus" level={3} rows={2} />
            </>
          ) : (
            <TileLoading title="Worth a look" rank="rim" level={3} rows={3} lead />
          )}
        </div>
      </div>
      {between}
      {desk && (
        <div className="ch-akb__row">
          {(player ? [SCORING, { title: 'Good questions', icon: MessageCircleQuestion }] : [{ title: 'Next up', icon: CalendarDays }, { title: 'On the move', icon: TrendingUp }, SCORING]).map((t) => (
            <TileLoading key={t.title} {...t} level={3} rows={3} />
          ))}
        </div>
      )}
    </div>
  );
}

/** The home on its way: the helm and the cards are already themselves, with bars only where the words and figures land (HomeA, HomeBoard). */
function HomeShape({ desk = false, player = false }: { desk?: boolean; player?: boolean }) {
  return (
    <div className={'ch-aka-home' + (desk ? ' is-desk' : '')}>
      <div className="ch-aka-home__hi">
        <span className="ch-aka-home__mark">
          <HelmGlyph size={desk ? 36 : 30} />
        </span>
        <div>
          <SkelLine line={desk ? 41 : 34} bar={desk ? 26 : 22} width={desk ? 320 : 220} />
          <SkelLine line={20} bar={12} width={desk ? 420 : 260} />
          {!desk && <SkelLine line={20} bar={12} width={150} />}
        </div>
      </div>
      {desk && (
        <div className="ch-aka-home__box">
          <div className="ch-akb-skbox">
            <Skeleton width={180} height={26} radius={13} />
            <SkelLine line={44} bar={14} width={150} />
          </div>
        </div>
      )}
      <AskCardsLoading desk={desk} player={player} />
    </div>
  );
}

export function AskSkeleton({
  chained,
  player,
  thread,
}: { chained?: boolean; player?: boolean; thread?: boolean } = {}) {
  return (
    <main
      className="ch-ask ch-ask-sk ch-ask-a"
      aria-busy="true"
      aria-label="Loading Ask CoachHelm"
      data-skel={chained ? "chained" : undefined}
      data-ch-code="CH-13420"
    >
      <AskLoadingTop />
      {/* The screen's one h1 while it loads, for the page outline (P013 D8). */}
      <h1 className="ch-sr-only">Ask CoachHelm</h1>
      <div className={'ch-ask-body ' + (player ? 'is-solo' : 'has-panel')}>
        {!player && (
          <aside className="ch-ask-hist" aria-hidden="true">
            <div className="ch-ask-hist__head">
              <Skeleton width={84} height={14} />
              <Skeleton width={40} height={40} radius={10} />
            </div>
            <Skeleton width="100%" height={44} radius={22} />
            <Skeleton width="100%" height={40} radius={10} />
            {[
              [44, [62, 60]],
              [52, [74, 82, 70]],
            ].map(([label, rows], g) => (
              <div key={g} className="ch-ask-sk__lines">
                <SkelLine line={30} bar={10} width={label as number} />
                {(rows as number[]).map((w, i) => (
                  <SkelLine key={i} line={45} bar={13} width={`${w}%`} />
                ))}
              </div>
            ))}
          </aside>
        )}
        <section className="ch-ask-main">
          <header className="ch-ask-head ch-ask-sk__desk" aria-hidden="true">
            <SkelLine line={22} bar={13} width={thread ? 260 : 64} />
          </header>
          {thread ? (
            <ThreadShape />
          ) : (
            <>
              <div
                className="ch-ask-scroll is-home ch-ask-sk__desk"
                aria-hidden="true"
              >
                <HomeShape desk player={player} />
              </div>
              {/* The phone's shape (CSS shows one or the other), over the capsule of the box. */}
              <div className="ch-ask-sk__ph" aria-hidden="true">
                <HomeShape player={player} />
                <Skeleton width="100%" height={56} radius={28} />
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
