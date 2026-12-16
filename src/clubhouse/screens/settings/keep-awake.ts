'use client';

import { useCallback, useEffect, useState } from 'react';
import { hasShellCapability, keepAwakeWhileScoring } from '@/lib/native/helm-shell';
import { haptic } from '../../lib/haptics';

/** Settings › This device: what "Keep screen on while scoring" does. */
export const KEEP_AWAKE_HELP = 'While you keep score, your iPhone won’t lock between shots. Never in Low Power Mode.';

/**
 * "Keep screen on while scoring" (native premium pass, 2026-12-16). The setting lives in the app, not the page
 * (ios/App/App/GolfBridgeViewController.swift, on by default), so the row reads it from there and shows only on a build
 * that has it. `on` is null until the app answers; the switch stays put while it does.
 */
export function useKeepAwakeSetting(): { shown: boolean; on: boolean | null; set: (next: boolean) => void } {
  const [shown] = useState(() => hasShellCapability('keepAwakeV1'));
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    if (!shown) return;
    let live = true;
    void keepAwakeWhileScoring().then((v) => {
      if (live && v !== null) setOn(v);
    });
    return () => {
      live = false;
    };
  }, [shown]);
  const set = useCallback((next: boolean) => {
    setOn(next);
    void keepAwakeWhileScoring(next).then((v) => {
      if (v === null) {
        // The app didn't take it: show what it still has.
        setOn(!next);
        haptic('error');
      } else {
        setOn(v);
      }
    });
  }, []);
  return { shown, on, set };
}
