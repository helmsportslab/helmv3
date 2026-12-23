import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** ALL-C10: what a person opens now and then is fetched apart from the page, and a fetch that failed is asked for again. */

const report = vi.hoisted(() => vi.fn());
vi.mock('../track', () => ({ chReport: report }));

import { chLater, useChLater, type ChLater } from '../later';

const Cards = ({ open }: { open: boolean }) => <p>{open ? 'cards, open' : 'cards'}</p>;

function Host({ later, open, ahead = true }: { later: ChLater<{ open: boolean }>; open: boolean; ahead?: boolean }) {
  const { Part, failed } = useChLater(later, open, ahead);
  if (Part) return <Part open={open} />;
  return <p>{failed ? 'failed' : 'loading'}</p>;
}

const idle: { run: (() => void) | null } = { run: null };
beforeEach(() => {
  report.mockClear();
  idle.run = null;
  vi.stubGlobal('requestIdleCallback', (cb: () => void) => {
    idle.run = cb;
    return 1;
  });
  vi.stubGlobal('cancelIdleCallback', () => {
    idle.run = null;
  });
  return () => vi.unstubAllGlobals();
});

describe('a part fetched after the page', () => {
  it('is not asked for with the page, only once it is idle', async () => {
    const fetchPart = vi.fn(() => Promise.resolve(Cards));
    render(<Host later={chLater('cards', fetchPart)} open={false} />);
    expect(fetchPart).not.toHaveBeenCalled();
    await act(async () => idle.run?.());
    expect(fetchPart).toHaveBeenCalledTimes(1);
    expect(screen.getByText('cards')).toBeInTheDocument();
  });

  it('is asked for at once when it is opened first, and draws in the same frame every time after', async () => {
    const later = chLater('cards', () => Promise.resolve(Cards));
    const { unmount } = render(<Host later={later} open />);
    expect(screen.getByText('loading')).toBeInTheDocument();
    expect(await screen.findByText('cards, open')).toBeInTheDocument();
    unmount();
    render(<Host later={later} open />);
    expect(screen.getByText('cards, open')).toBeInTheDocument();
  });

  it('is never fetched ahead on a device that does not open it', () => {
    render(<Host later={chLater('cards', () => Promise.resolve(Cards))} open={false} ahead={false} />);
    expect(idle.run).toBeNull();
  });

  it('says a fetch failed, and opening it again asks again', async () => {
    const fetchPart = vi.fn<() => Promise<typeof Cards>>().mockRejectedValueOnce(new Error('no signal')).mockResolvedValue(Cards);
    const later = chLater('cards', fetchPart);
    const { rerender } = render(<Host later={later} open />);
    expect(await screen.findByText('failed')).toBeInTheDocument();
    expect(report).toHaveBeenCalledTimes(1);
    rerender(<Host later={later} open={false} />);
    rerender(<Host later={later} open />);
    expect(await screen.findByText('cards, open')).toBeInTheDocument();
    expect(fetchPart).toHaveBeenCalledTimes(2);
  });
});
