import { readRouteCacheEntry, readSegmentCacheEntryForNavigation, segmentCacheMap, type RouteTree } from 'next/dist/client/components/segment-cache/cache';
import { createCacheKey } from 'next/dist/client/components/segment-cache/cache-key';

/**
 * `EntryStatus.Fulfilled` and `Completeness.FullyComplete` (next 16.5, segment-cache/cache-map and types). Const enums,
 * which one file can't take from another here, so their numbers; __tests__/held-page.test.ts reads them from Next.
 */
const FULFILLED = 2;
const WHOLE = 2;

/**
 * Whether Next holds all of `href`, so opening it asks the server for nothing: the tabs and rows fetched ahead
 * (shell/use-prefetch-tabs.ts) are, for five minutes or until a refresh. Asked of Next's own cache, the way its router
 * reads it when a link is tapped (next 16.5, app-router-state.js `navigateImpl` and render-tree.js), because the times
 * this app keeps for its own fetches don't know about a refresh or a save that emptied it, or a fetch the signal cut off.
 * What can't be read counts as not held: the page on screen is then kept, never thrown away.
 */
export function pageHeld(href: string): boolean {
  try {
    const now = Date.now();
    const route = readRouteCacheEntry(now, createCacheKey(new URL(href, location.href).href as Parameters<typeof createCacheKey>[0], location.pathname));
    if (!route || (route.status as number) !== FULFILLED || !('root' in route) || !route.root) return false;
    const whole = (node: RouteTree<null>): boolean => {
      const entry = readSegmentCacheEntryForNavigation(now, segmentCacheMap, node.varyPath);
      return (entry?.status as number | undefined) === FULFILLED && (entry?.completeness as number | undefined) === WHOLE;
    };
    // The page itself is the last part of every branch. The layouts around it are on screen already, or came with it.
    const pages = (node: RouteTree<null>): boolean => (node.slots?.size ? [...node.slots.values()].every(pages) : whole(node));
    const root = route.root as { tree: RouteTree<null>; head: RouteTree<null> };
    return pages(root.tree) && whole(root.head);
  } catch {
    return false;
  }
}
