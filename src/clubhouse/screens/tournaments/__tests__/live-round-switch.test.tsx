// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { Suspense, use, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tourFixture } from '../../../preview/fixtures-tournaments';
import { LiveRound } from '../LiveRound';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push, replace: vi.fn() }), usePathname: () => '/golf/dashboard/tournaments', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/app/golf/actions/tournaments', () => ({ enterTournamentScore: vi.fn(), setTournamentRoundStatus: vi.fn() }));
vi.mock('@/app/golf/actions/tournaments-holes', () => ({ saveTournamentHole: vi.fn() }));

afterEach(() => {
  cleanup();
  push.mockClear();
});

/**
 * The round switch (R1, R2, R3) changes only the address's query, so the route shows no loading state while the next round
 * is read, and the switch took its choice from the page's data: a tap showed nothing until the server answered. The switch
 * answers at once, and follows the page's round when the page lands.
 */
describe('the live round switch', () => {
  const data = tourFixture('live').live;
  const group = (c: HTMLElement) => c.querySelector('.ch-tour-live-rounds [role="radiogroup"], .ch-tour-live-rounds [role="tablist"]');

  it('selects the tapped round before the page answers, and asks for it', () => {
    const { container } = render(<LiveRound data={data} load="ready" phone={false} />);
    const on = () => container.querySelector('.ch-tour-live-rounds .is-on')?.textContent ?? '';
    expect(group(container)).not.toBeNull();
    const buttons = [...container.querySelectorAll<HTMLButtonElement>('.ch-tour-live-rounds .ch-seg__b')];
    const other = buttons.find((b) => !b.classList.contains('is-on'))!;
    const first = on();
    act(() => {
      fireEvent.click(other);
    });
    expect(on()).toBe(other.textContent);
    expect(on()).not.toBe(first);
    expect(push).toHaveBeenCalledTimes(1);
    expect(String(push.mock.calls[0]![0])).toContain('round=');
  });

  it('dims the round on screen and takes no press until the picked one lands, then fades that one in', async () => {
    // The router's push is a transition that waits on the server: this one never answers.
    let wait: (p: Promise<void>) => void = () => {};
    const Router = () => {
      const [p, set] = useState<Promise<void> | null>(null);
      wait = set;
      if (p) use(p);
      return null;
    };
    push.mockImplementationOnce(() => wait(new Promise(() => {})));
    const page = (round: string) => (
      <Suspense>
        <Router />
        <LiveRound data={{ ...data, round: { ...data.round, roundEventId: round } }} load="ready" phone={false} />
      </Suspense>
    );
    const { container } = render(page('one'));
    const body = () => container.querySelector<HTMLElement>('.ch-tour-live-body')!;
    expect(body().hasAttribute('inert')).toBe(false);
    expect(body().dataset.turned).toBeUndefined();
    await act(async () => void fireEvent.click([...container.querySelectorAll<HTMLButtonElement>('.ch-tour-live-rounds .ch-seg__b')].find((b) => !b.classList.contains('is-on'))!));
    expect(body().hasAttribute('inert')).toBe(true);
    expect(container.querySelector('.ch-tour-live-keys')!.hasAttribute('inert')).toBe(true);
    cleanup();
    const next = render(<LiveRound data={data} load="ready" phone={false} />);
    next.rerender(<LiveRound data={{ ...data, round: { ...data.round, roundEventId: 'two' } }} load="ready" phone={false} />);
    expect(next.container.querySelector<HTMLElement>('.ch-tour-live-body')!.dataset.turned).toBe('true');
  });
});
