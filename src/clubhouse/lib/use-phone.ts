'use client';

import { createContext, createElement, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { CH_PHONE_COOKIE } from './phone-cookie';
import { CH_PHONE_QUERY } from './phone-query';

export { CH_PHONE_QUERY } from './phone-query';

function subscribe(onChange: () => void) {
  const mql = window.matchMedia(CH_PHONE_QUERY);
  mql.addEventListener('change', onChange);
  return () => mql.removeEventListener('change', onChange);
}

const PhoneHint = createContext(false);

/**
 * Supplies the server's guess (from the cookie) as the hydration snapshot, and
 * keeps the cookie current with the real width. The guess and the hydration
 * frame agree, so there is no mismatch; a wrong guess (a resized window)
 * corrects itself right after hydration, as it did before.
 */
export function ChPhoneHintProvider({ phone, children }: { phone: boolean; children: ReactNode }) {
  useEffect(() => rememberLayout(), []);
  return createElement(PhoneHint.Provider, { value: phone }, children);
}

/** Records the current layout in the cookie; also refreshed when the width crosses the breakpoint. */
export function rememberLayout(): () => void {
  const mql = window.matchMedia(CH_PHONE_QUERY);
  const write = () => {
    document.cookie = `${CH_PHONE_COOKIE}=${mql.matches ? '1' : '0'}; path=/; max-age=31536000; samesite=lax`;
  };
  write();
  mql.addEventListener('change', write);
  return () => mql.removeEventListener('change', write);
}

/** The server's own guess, whatever the width is now: for a part whose media query is its own (the top bar's search). */
export function useChPhoneHint(): boolean {
  return useContext(PhoneHint);
}

/**
 * True on the phone layout (see phone-query), for a page whose phone structure differs from desktop
 * (a sheet instead of a panel). Layout-only differences stay in CSS. The
 * server snapshot is the device's last layout (ChPhoneHintProvider), desktop
 * when unknown.
 */
export function useChPhone(): boolean {
  const hint = useContext(PhoneHint);
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(CH_PHONE_QUERY).matches,
    () => hint,
  );
}
