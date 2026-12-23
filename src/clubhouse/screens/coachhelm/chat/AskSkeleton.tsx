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
 * `is-solo`); the chat's "New chat" head, then the new chat's home (HomeA.tsx) in its own classes: the mark, the greeting, the
 * box and the one line. A phone draws the same three over the box's capsule.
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

/** The home on its way (RD-010): the helm, the greeting, the box on a desk, and the one line, where HomeA puts them. */
function HomeShape({ desk }: { desk?: boolean }) {
  const mark = desk ? 52 : 44;
  return (
    <div className={'ch-aka-home' + (desk ? ' is-desk' : '')}>
      <div className="ch-aka-home__hi">
        <Skeleton width={mark} height={mark} radius={mark / 2} />
        <Skeleton width={desk ? 320 : 220} height={28} radius={8} />
      </div>
      {desk && (
        <div className="ch-aka-home__box">
          <Skeleton width="100%" height={150} radius={20} shape="solid" />
        </div>
      )}
      <div className="ch-ask-sk__line">
        <Skeleton width={180} height={16} radius={8} />
      </div>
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
                <HomeShape desk />
              </div>
              {/* The phone's shape (CSS shows one or the other), over the capsule of the box. */}
              <div className="ch-ask-sk__ph" aria-hidden="true">
                <HomeShape />
                <Skeleton width="100%" height={56} radius={28} />
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
