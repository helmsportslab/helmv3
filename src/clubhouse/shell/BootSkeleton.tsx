'use client';

import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';

/** The empty page frame: no title bar or rows, which were the shape of no page. */
function BootPage() {
  return <main className="ch-boot-page" aria-busy="true" aria-label="Loading" />;
}

/**
 * Home's skeleton, fetched only where Home is on its way (ALL-C28). It carries Home's stylesheet (160 KB), and this
 * module is in the root loading boundary and the dashboard layout, whose sheets must all arrive before a phone paints
 * anything: a static import made every page wait for Home's. The empty frame stands in until it is there.
 */
const HomeSkeleton = dynamic(() => import('../screens/home/HomeSkeleton').then((m) => m.HomeSkeleton), { loading: BootPage });

/**
 * What an entry draws before its page is known: a cold one inside the shell's silhouette (`/golf/loading.tsx`, above the
 * dashboard layout), and one in the shell whose route has no loading file of its own (`dashboard/loading.tsx`). Home gets
 * its own skeleton. Every other route gets the empty page frame: Home's cards, or a generic title bar and rows, were the
 * shape of another page or of none, so the route's own page or loading boundary jumped over them when it landed
 * (STAT-C23). No route skeleton is imported statically here: each carries its page's stylesheet (see AliasSkeleton).
 */
export function BootSkeleton() {
  return usePathname() === '/golf/dashboard' ? <HomeSkeleton /> : <BootPage />;
}
