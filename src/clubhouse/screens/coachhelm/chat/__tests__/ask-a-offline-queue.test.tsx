import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useOfflineQueue } from '../offline-queue';

const Probe = ({ send, online, busy, onReady }: { send: (t: string) => void; online: boolean; busy: boolean; onReady: (q: ReturnType<typeof useOfflineQueue>) => void }) => {
  const q = useOfflineQueue(send, online, busy);
  onReady(q);
  return null;
};

afterEach(cleanup);

describe('the offline queue (option A, BUILD step 6)', () => {
  it('holds a question while offline and sends it once, in order, when the connection is back', () => {
    const send = vi.fn();
    let q!: ReturnType<typeof useOfflineQueue>;
    const grab = (x: typeof q) => {
      q = x;
    };
    const view = render(<Probe send={send} online={false} busy={false} onReady={grab} />);
    act(() => q.hold('Who is putting best?'));
    act(() => q.hold('And chipping?'));
    expect(q.queued).toEqual(['Who is putting best?', 'And chipping?']);
    expect(send).not.toHaveBeenCalled();
    view.rerender(<Probe send={send} online busy={false} onReady={grab} />);
    // One at a time: the second waits until the first is answered (busy), then goes.
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenLastCalledWith('Who is putting best?');
    view.rerender(<Probe send={send} online busy onReady={grab} />);
    expect(send).toHaveBeenCalledTimes(1);
    view.rerender(<Probe send={send} online busy={false} onReady={grab} />);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith('And chipping?');
    expect(q.queued).toEqual([]);
  });
});
