import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const replace = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }) }));

import { BackLink } from '../../ui/Section';
import { chPageBefore, chTrailLeft, chTrailShown, useBackTo } from '../back-to';

const D = '/golf/dashboard';
const LIST = `${D}/qualifiers`;
const DETAIL = `${LIST}/q1`;

/** jsdom's history grows as a browser's does; the page frame then reports the page. */
const open = (page: string) => {
  window.history.pushState({}, '', page);
  chTrailShown(window.location.pathname, false);
};
let go: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  chTrailLeft();
  go = vi.spyOn(window.history, 'go').mockImplementation(() => {});
});
let clock = Date.now();
beforeEach(() => {
  // Past the last test's double-tap window.
  clock += 60_000;
  vi.spyOn(Date, 'now').mockImplementation(() => clock);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  replace.mockClear();
  delete (window as { navigation?: unknown }).navigation;
});

function Back({ any }: { any?: boolean }) {
  const back = useBackTo(LIST, { any });
  return <button onClick={back}>Back</button>;
}
const press = () => fireEvent.click(screen.getByRole('button', { name: 'Back' }));

describe('one Back for every page (practice-25, qualifiers-25)', () => {
  it('steps back to the list when the list was the page before', () => {
    open(LIST);
    open(DETAIL);
    render(<Back />);
    press();
    expect(go).toHaveBeenCalledWith(-1);
    expect(replace).not.toHaveBeenCalled();
  });

  it('opened from outside, with somebody else’s pages in the history, it goes to the list and not out of the app', () => {
    window.history.pushState({}, '', DETAIL);
    expect(window.history.length).toBeGreaterThan(1);
    chTrailShown(DETAIL, false);
    render(<Back any />);
    press();
    expect(go).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith(LIST);
  });

  it('a Back that names a page doesn’t go to another one; a plain Back goes to the one before', () => {
    open(D);
    open(DETAIL);
    const { rerender } = render(<Back />);
    press();
    expect(go).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith(LIST);
    rerender(<Back any />);
    press();
    expect(go).toHaveBeenCalledWith(-1);
  });

  it('after a Back, the page opened next still knows the list, and the list knows nothing before it', () => {
    open(LIST);
    open(DETAIL);
    window.history.replaceState({}, '', LIST);
    chTrailShown(LIST, true);
    expect(chPageBefore()).toBeNull();
    window.history.replaceState({}, '', `${LIST}/q2`);
    chTrailShown(`${LIST}/q2`, false);
    expect(chPageBefore()).toEqual({ path: LIST, steps: 1 });
  });

  it('a page that took another’s place doesn’t name the one it replaced', () => {
    open(LIST);
    open(`${LIST}/new`);
    window.history.replaceState({}, '', DETAIL);
    chTrailShown(DETAIL, false);
    expect(chPageBefore()).toEqual({ path: LIST, steps: 1 });
  });

  it('says it doesn’t know once the page has added entries of its own', () => {
    open(LIST);
    open(DETAIL);
    window.history.pushState({}, '', `${DETAIL}?tab=rounds`);
    expect(chPageBefore()).toBeNull();
  });

  it('where the browser lists our pages, it is asked: a tab in the address and an open pop up are the same page', () => {
    window.history.replaceState({}, '', `${DETAIL}?tab=rounds`);
    const at = (path: string) => ({ url: `${window.location.origin}${path}` });
    Object.assign(window, { navigation: { entries: () => [at(LIST), at(DETAIL), at(`${DETAIL}?tab=rounds`), at(D)], currentEntry: { index: 2 } } });
    expect(chPageBefore()).toEqual({ path: LIST, steps: 2 });
  });

  it('signed in from a link, Back goes to the parent and never to the sign-in or a public page', () => {
    const nav = (urls: string[]) =>
      Object.assign(window, { navigation: { entries: () => urls.map((url) => ({ url: new URL(url, location.origin).href })), currentEntry: { index: urls.length - 1 } } });
    window.history.pushState({}, '', DETAIL);
    for (const before of ['/golf/login?redirect=x', '/golf', '/', '/golf/dashboards', '/golf/join/x']) {
      nav([D, before, DETAIL]);
      expect(chPageBefore(), before).toBeNull();
    }
    nav(['/golf/login', LIST, DETAIL]);
    expect(chPageBefore()).toEqual({ path: LIST, steps: 1 });
  });

  it('a double tap is one Back', () => {
    open(LIST);
    open(DETAIL);
    render(<Back />);
    press();
    press();
    expect(go).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
  });

  it('the desk’s back link steps back on a plain click and leaves a new-tab click to the browser', () => {
    open(LIST);
    open(DETAIL);
    render(<BackLink href={LIST}>Qualifiers</BackLink>);
    const link = screen.getByRole('link', { name: 'Qualifiers' });
    link.addEventListener('click', (e) => e.metaKey && e.preventDefault());
    fireEvent.click(link, { metaKey: true });
    expect(go).not.toHaveBeenCalled();
    fireEvent.click(link);
    expect(go).toHaveBeenCalledWith(-1);
  });
});
