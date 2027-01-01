import { Skeleton } from '../../ui/States';

/** One text line's box at its measured height, with the bar centred in it. */
export function SkelLine({ h, w, sh, r }: { h: number; w: number | string; sh: number; r?: number }) {
  return (
    <span style={{ display: 'flex', alignItems: 'center', height: h }}>
      <Skeleton width={w} height={sh} radius={r} />
    </span>
  );
}
