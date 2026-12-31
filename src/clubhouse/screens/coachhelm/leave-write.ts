/**
 * A write waiting behind its Undo is sent as the page closes, and a server action's request is dropped with the page: a reload or a
 * hard link lost some of them, with the notice already saying it was done. From here on each request asks the browser to deliver it
 * after the page is gone (`keepalive`); a page kept and shown again (back and forward) goes back to plain requests.
 */
export function deliverAfterLeaving(): void {
  const plain = window.fetch;
  const kept: typeof fetch = (input, init) => plain.call(window, input, { ...init, keepalive: true });
  window.fetch = kept;
  window.addEventListener(
    'pageshow',
    () => {
      if (window.fetch === kept) window.fetch = plain;
    },
    { once: true },
  );
}
