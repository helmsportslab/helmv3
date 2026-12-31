import { afterEach, describe, expect, it, vi } from 'vitest';
import { deliverAfterLeaving } from '../leave-write';

const real = window.fetch;
afterEach(() => {
  window.dispatchEvent(new Event('pageshow'));
  window.fetch = real;
});

describe('a write sent as the page closes', () => {
  it('is asked to outlive the page, as it was written; a page shown again goes back to plain requests', async () => {
    const plain = vi.fn(async () => new Response('ok'));
    window.fetch = plain as never;
    deliverAfterLeaving();
    await window.fetch('/x', { method: 'POST', body: '[1]' });
    expect(plain).toHaveBeenLastCalledWith('/x', { method: 'POST', body: '[1]', keepalive: true });
    window.dispatchEvent(new Event('pageshow'));
    expect(window.fetch).toBe(plain);
  });

  it('two holds on one page: the second call changes nothing, and one return puts plain requests back', async () => {
    const plain = vi.fn(async () => new Response('ok'));
    window.fetch = plain as never;
    deliverAfterLeaving();
    const once = window.fetch;
    deliverAfterLeaving();
    expect(window.fetch).toBe(once);
    window.dispatchEvent(new Event('pageshow'));
    expect(window.fetch).toBe(plain);
  });
});
