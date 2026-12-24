/** A small count at the end of a row: drawn as `shown`, said as `said` after the row's own words ("Women, 2 unread messages"). */
export function CountPill({ shown, said }: { shown: string; said: string }) {
  return (
    <>
      <span className="ch-more__count ch-num" aria-hidden="true">
        {shown}
      </span>
      <span className="ch-sr-only">{`, ${said}`}</span>
    </>
  );
}
