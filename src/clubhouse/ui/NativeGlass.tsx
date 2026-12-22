'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { GLASS_EVENT, hasNativeGlass, postGlass } from '@/lib/native/helm-glass';

const never = () => () => {};
let made = 0;

/**
 * The layer Apple's glass is drawn in (src/lib/native/helm-glass.ts). Put it first inside a control that already has CSS glass:
 * once native has drawn, the control carries `data-glass-native` and its CSS glass steps aside. Renders nothing on the web and
 * in builds without the native side.
 */
export function NativeGlass() {
  const able = useSyncExternalStore(never, hasNativeGlass, () => false);
  return able ? <GlassLayer /> : null;
}

function GlassLayer() {
  const layer = useRef<HTMLSpanElement>(null);
  // The content height is how native tells one layer from another, so each has its own.
  const [id] = useState(() => (made = (made + 1) % 900));
  const height = 4100 + id;

  useEffect(() => {
    const el = layer.current;
    const control = el?.parentElement;
    if (!el || !control) return;
    const root = document.documentElement;
    let sent = '';
    const send = () => {
      if (el.offsetWidth === 0) {
        sent = '';
        control.removeAttribute('data-glass-native');
        postGlass({ id, on: false });
        return;
      }
      const r = parseFloat(getComputedStyle(control).borderTopLeftRadius) || 0;
      const dark = root.getAttribute('data-fw-theme') === 'dark';
      const { offsetWidth: w, offsetHeight: tall } = el;
      const now = `${w} ${tall} ${r} ${dark}`;
      if (now === sent) return;
      sent = now;
      postGlass({ id, on: true, h: height, box: [w, tall], r, dark });
    };
    const heard = (e: Event) => {
      const d = (e as CustomEvent<{ id: number; on: boolean }>).detail;
      if (d?.id === id) control.toggleAttribute('data-glass-native', d.on);
    };
    window.addEventListener(GLASS_EVENT, heard);
    const size = new ResizeObserver(send);
    size.observe(el);
    const theme = new MutationObserver(send);
    theme.observe(root, { attributes: true, attributeFilter: ['data-fw-theme'] });
    return () => {
      window.removeEventListener(GLASS_EVENT, heard);
      size.disconnect();
      theme.disconnect();
      control.removeAttribute('data-glass-native');
      postGlass({ id, on: false });
    };
  }, [id, height]);

  return (
    <span ref={layer} className="ch-nglass" aria-hidden="true">
      <span style={{ height }} />
    </span>
  );
}
