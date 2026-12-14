import { cleanup, render, screen } from '@testing-library/react';
import { Users } from 'lucide-react';
import { afterEach, describe, expect, it } from 'vitest';
import { EmptyState } from '../States';

afterEach(cleanup);

/**
 * #2922: a page-size empty names where its next step is (its `action`, `next="page"` when the page already holds it, or
 * `next="none"` when the viewer cannot act). The type holds it, so `npm run typecheck` fails a page empty that says
 * none of them: each `@ts-expect-error` below stops compiling (and so fails typecheck) if the rule is ever loosened.
 * Section empties, a failed page and a restricted one are exempt.
 */
describe('EmptyState: a page empty names its next step (#2922)', () => {
  it('types: a page empty needs action or next; the exempt forms compile', () => {
    // @ts-expect-error a page empty with neither an action nor `next` is a dead end by default
    const deadEnd = <EmptyState size="page" title="No players on the team yet" />;
    // @ts-expect-error `next` and an action are one choice, not two
    const both = <EmptyState size="page" title="No rounds yet" next="page" action={<button type="button">Add</button>} />;
    // @ts-expect-error `next` is a page empty's: a section stays free to say "nothing yet" and stop
    const sectionNext = <EmptyState title="No putts logged" next="none" />;
    const ok = [
      <EmptyState key="a" size="page" title="No players yet" action={<button type="button">Invite players</button>} />,
      <EmptyState key="b" size="page" title="No announcements yet" next="page" />,
      <EmptyState key="c" size="page" title="Nothing new this week" next="none" />,
      <EmptyState key="d" size="page" tone="danger" title="Rounds didn’t load" />,
      <EmptyState key="e" size="page" kind="restricted" title="CoachHelm is off for your team" />,
      <EmptyState key="f" title="No putts logged in this window" />,
      <EmptyState key="g" size="canvas" title="Not found" />,
    ];
    expect([deadEnd, both, sectionNext, ...ok]).toHaveLength(10);
  });

  it('next draws nothing of its own: the page empty renders as it did', () => {
    const { container, rerender } = render(<EmptyState size="page" icon={Users} title="No one on the roster yet" body="Teammates show up as they join." next="none" />);
    const marked = container.innerHTML;
    rerender(<EmptyState size="page" icon={Users} title="No one on the roster yet" body="Teammates show up as they join." action={undefined} />);
    expect(container.innerHTML).toBe(marked);
    expect(screen.getByRole('heading', { name: 'No one on the roster yet' })).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
