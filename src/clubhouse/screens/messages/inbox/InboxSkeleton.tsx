/**
 * The inbox before its conversations arrive (MSG-112, MSG-126): the same card, the same rows, so nothing moves when the
 * real ones land. Widths are the artifact's, per row (percent of the text column). One host with `role="status"` and the
 * words VoiceOver reads; the shapes are hidden. The pulse (MOT-X-15) and its Reduce Motion stop are in messages-inbox.css.
 * Plain markup with no hooks, so the server-rendered route skeleton (MessagesSkeleton) draws it too.
 */
export const INBOX_SKELETON_WIDTHS = [
  [46, 78],
  [38, 64],
  [52, 82],
  [34, 58],
  [44, 70],
] as const;

function Rows({ from, to }: { from: number; to: number }) {
  return (
    <>
      {INBOX_SKELETON_WIDTHS.slice(from, to).map(([name, preview], i) => (
        <div key={i} className="ch-ms-row ch-inb-skrow" aria-hidden="true">
          <span className="ch-inb-sk__face" />
          <span className="ch-ms-row__main">
            <span className="ch-inb-sk" style={{ width: `${name}%` }} />
            <span className="ch-inb-sk is-small" style={{ width: `${preview}%` }} />
          </span>
        </div>
      ))}
    </>
  );
}

/**
 * Two lists, as the loaded inbox has: Pinned, which always holds the team's channel (`pinnedThreads`), then Recent. `card`: the phone's
 * two cards with their header bars. `rail`: the desktop's two labelled lists. The green card isn't drawn: most days nothing is waiting.
 */
export function InboxSkeleton({ layout, code = 'CH-7402' }: { layout: 'card' | 'rail'; code?: string }) {
  const lists = [
    { from: 0, to: 1 },
    { from: 1, to: INBOX_SKELETON_WIDTHS.length },
  ];
  return (
    <div className={'ch-inb-skel' + (layout === 'rail' ? ' is-rail' : '')} role="status" aria-label="Loading conversations" data-ch-code={code}>
      {lists.map((l) =>
        layout === 'card' ? (
          <div key={l.from} className="ch-msv-card">
            <div className="ch-msv-card__h" aria-hidden="true">
              <span className="ch-inb-sk is-bar" />
            </div>
            <Rows {...l} />
          </div>
        ) : (
          <div key={l.from} className="ch-ms-sec">
            <div className="ch-ms-sec__l" aria-hidden="true">
              <span className="ch-inb-sk is-label" />
            </div>
            <div className="ch-ms-sec__card">
              <Rows {...l} />
            </div>
          </div>
        ),
      )}
    </div>
  );
}
