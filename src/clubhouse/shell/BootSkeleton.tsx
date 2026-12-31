'use client';

import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { useState, useSyncExternalStore, type ComponentType } from 'react';

/** The empty page frame: no title bar or rows, which were the shape of no page. */
function BootPage() {
  return <main className="ch-boot-page" aria-busy="true" aria-label="Loading" />;
}

/**
 * Home's skeleton, fetched only where Home is on its way (ALL-C28). It carries Home's stylesheet (160 KB), and this
 * module is in the root loading boundary and the dashboard layout, whose sheets must all arrive before a phone paints
 * anything: a static import made every page wait for Home's.
 *
 * Two of them. The server's has no `loading`, so no boundary: with one, React sent the empty frame in the first markup and
 * the shapes behind it, to swap in later, and a cold Home stood empty for half a second (31 Dec 2026). The browser's own
 * has one, for the case where the shapes are not there yet.
 */
const ServerHome = dynamic(() => import('../screens/home/HomeSkeleton').then(keepHome));
const BrowserHome = dynamic(() => import('../screens/home/HomeSkeleton').then(keepHome), { loading: BootPage });

/** Home's skeleton once it has been fetched, for a later mount to draw at once. */
let loadedHome: ComponentType | null = null;

function keepHome(m: { HomeSkeleton: ComponentType }): ComponentType {
  loadedHome = m.HomeSkeleton;
  return m.HomeSkeleton;
}

// A page opened on Home fetches it at once, so the shapes are here if the browser has to draw this file itself while Home is
// still loading. Any other page fetches nothing. Written out again: Next reads the import inside `dynamic` for its stylesheet.
if (typeof window !== 'undefined' && window.location.pathname === '/golf/dashboard') {
  import('../screens/home/HomeSkeleton').then(keepHome).catch(() => {});
}

const never = () => () => {};

/** One of the three for the life of the mount, so the shapes never swap for themselves. A mount that takes over the server's markup draws what the server did. */
function HomeOnItsWay() {
  const fromServer = useSyncExternalStore(never, () => false, () => true);
  const [Home] = useState(() => (fromServer ? ServerHome : loadedHome ?? BrowserHome));
  return <Home />;
}

/**
 * What an entry draws before its page is known: a cold one inside the shell's silhouette (`/golf/loading.tsx`, above the
 * dashboard layout), and one in the shell whose route has no loading file of its own (`dashboard/loading.tsx`). Home gets
 * its own skeleton. Every other route gets the empty page frame: Home's cards, or a generic title bar and rows, were the
 * shape of another page or of none, so the route's own page or loading boundary jumped over them when it landed
 * (STAT-C23). No route skeleton is imported statically here: each carries its page's stylesheet (see AliasSkeleton).
 */
export function BootSkeleton() {
  return usePathname() === '/golf/dashboard' ? <HomeOnItsWay /> : <BootPage />;
}
