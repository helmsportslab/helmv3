import type { ReactNode } from 'react';
import { PageHeader } from './Header';
import '../styles/tile.css';

/**
 * A route's loading page (30 Dec 2026): the finished page with only its words missing. Draw the same head and the same cards
 * in the same places; say what is known already (the page's title, each card's title) and leave bars for the rest. No
 * spinner. The page that takes its place fades in (shell/RouteFrame.tsx), which finds this frame by its
 * `aria-busy` and its "Loading ..." label, so both are set here and nowhere else.
 *
 * `className` is the loaded page's own class on `main`, so the page's layout rules place the frame too.
 */
export function PageLoading({
  name,
  title,
  eyebrow,
  meta,
  toolbar,
  head,
  code,
  className,
  canopy = true,
  children,
}: {
  /** What is loading, in a sentence: "qualifiers" is read out as "Loading qualifiers". */
  name: string;
  /** The page's title, when it is known before the read. */
  title?: ReactNode;
  /** Known words, or a `SkelLine` in their place. */
  eyebrow?: ReactNode;
  meta?: ReactNode;
  toolbar?: ReactNode;
  /** A page that keeps its own head draws it here instead. */
  head?: ReactNode;
  code?: string;
  className?: string;
  /** False when the loaded page's own `main` has no `data-canopy` (Classes), so both take the same rules. */
  canopy?: boolean;
  children?: ReactNode;
}) {
  return (
    <main className={className} aria-busy="true" aria-label={`Loading ${name}`} data-ch-code={code} data-canopy={canopy ? '' : undefined}>
      {head ?? <PageHeader look="home" title={title} eyebrow={eyebrow} meta={meta} toolbar={toolbar} />}
      {children}
    </main>
  );
}
