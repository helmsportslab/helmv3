// The skeleton is on screen before the page's own module is (loading.tsx), so it brings the sheets it is drawn with, in the page's order.
import "../../../styles/coachhelm-ask.css";
import "../../../styles/coachhelm-ask-v2.css";
import "../../../styles/coachhelm-ask-a.css";
import { SkelLine, Skeleton } from "../../../ui/States";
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
 * `is-solo`); the chat's "New chat" head, then the new chat's home (HomeA.tsx) in its own classes. It leads with what changed: the
 * mark and the greeting on one line, the box, the cards and the chips; on the phone, the greeting line, one card of three lines, and
 * the question rows over the composer. A player's has the line that says who reads it under the greeting, their focus, the week's
 * Ask word and one question.
 *
 * It wears the look the page will have (`ch-ask-a`), so the phone's top bar is paper from the first frame: without it the shell's
 * forest bar stood over the skeleton and turned to paper as the page landed (review, 21 Dec 2026).
 *
 * `thread`: the address opens a saved chat (`?c=`), so the wait is drawn as that chat, not as the new chat's home: the question
 * at the right, the answer's leaf (its two-line lead, the body and a card) and the composer docked under it. A coach opening a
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
          <SkelLine line={30} bar={20} width="90%" />
          <SkelLine line={30} bar={20} width="62%" />
          <SkelLine line={24} bar={13} width="96%" />
          <SkelLine line={24} bar={13} width="92%" />
          <SkelLine line={24} bar={13} width="48%" />
          <Skeleton width="100%" height={176} radius={16} shape="solid" />
        </div>
      </div>
      <div className="ch-ask-sk__dock" aria-hidden="true">
        <Skeleton width="100%" height={60} radius={24} />
      </div>
    </>
  );
}

/** The mark and the greeting on one line; a player's has the line that says who reads it under them. */
function Greeting({ player, width, mark, bar }: { player?: boolean; width: number; mark: number; bar: number }) {
  const lead = (
    <div className="ch-ask-sk__lead">
      <Skeleton width={mark} height={mark} radius={mark / 2} />
      <Skeleton width={width} height={bar} radius={7} />
    </div>
  );
  if (!player) return lead;
  return (
    <div className="ch-ask-sk__group">
      {lead}
      <SkelLine line={22} bar={13} width="70%" />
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
                <SkelLine line={18} bar={10} width={label as number} />
                {(rows as number[]).map((w, i) => (
                  <SkelLine key={i} line={34} bar={13} width={`${w}%`} />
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
                <div className="ch-aka-home is-desk">
                  <Greeting player={player} width={600} mark={36} bar={30} />
                  <Skeleton width="100%" height={170} radius={26} shape="solid" />
                  <div className="ch-ask-sk__group">
                    <SkelLine line={19} bar={12} width={player ? 80 : 150} />
                    <div className="ch-ask-sk__cards">
                      {(player ? [0, 1] : [0, 1, 2]).map((i) => (
                        <Skeleton key={i} width="100%" height={player ? 56 : 136} radius={22} shape="solid" />
                      ))}
                    </div>
                  </div>
                  {player && <Skeleton width="100%" height={54} radius={22} shape="solid" />}
                  <div className="ch-ask-sk__pills">
                    {(player ? [178] : [230, 332, 252, 180]).map((w) => (
                      <Skeleton key={w} width={w} height={44} radius={22} />
                    ))}
                  </div>
                </div>
              </div>
              {/* The phone's shape (CSS shows one or the other): the opener and its three question rows at the foot, over the
              composer, as the new chat draws them. */}
              <div className="ch-ask-sk__ph" aria-hidden="true">
                <Greeting player={player} width={214} mark={28} bar={20} />
                <div className="ch-ask-sk__group">
                  <SkelLine line={19} bar={12} width={player ? 80 : 150} />
                  <Skeleton width="100%" height={player ? 130 : 292} radius={22} shape="solid" />
                </div>
                {player && <Skeleton width="100%" height={58} radius={22} shape="solid" />}
                <ul className="ch-ask-sk__phrows">
                  {(player ? [24] : [56, 88, 62, 44]).map((w, i) => (
                    <li key={i}>
                      <Skeleton width={`${w}%`} height={14} />
                    </li>
                  ))}
                </ul>
                <Skeleton width="100%" height={60} radius={24} />
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
