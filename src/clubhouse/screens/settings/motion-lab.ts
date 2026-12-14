'use client';

import { useCallback, useEffect, useState } from 'react';
import { areSignatureHapticsEnabled, setSignatureHapticsEnabled } from '@/lib/utils/haptics-pref';
import { CH_SETTLE_KEY } from '../../lib/motion';

/**
 * The motion lab (motion audit 2026-12-03, task 11): one testing row, "Gesture curve (testing)", that picks how a gesture's
 * settle runs on this device (lib/motion chSettleMode): Auto, the sampled spring (`linear`) or the iOS curve (`cubic`). It
 * writes `localStorage['ch-motion-settle']`, which chSettleMode reads on the next gesture.
 *
 * It is a tester's switch, not a preference: hidden unless this device opted in. The opt-in is read where the row lives,
 * so open Settings › Preferences with it once: `/golf/dashboard/settings?section=preferences&chMotionLab=1` (stored under
 * CH_MOTION_LAB_KEY; `&chMotionLab=0` hides it again). A device that already picked a curve with `?chSettle=linear|cubic`
 * shows it too. Platform admins have no client-side flag (the allowlist is a server env var), so the device
 * opt-in is the gate.
 */
export const CH_MOTION_LAB_KEY = 'ch-motion-lab';
export type ChSettlePick = 'auto' | 'linear' | 'cubic';
export const SETTLE_OPTIONS = [
  { value: 'auto', label: 'Auto' },
  { value: 'linear', label: 'Spring' },
  { value: 'cubic', label: 'iOS curve' },
] as const satisfies ReadonlyArray<{ value: ChSettlePick; label: string }>;
export const MOTION_LAB_HELP = 'How a swipe or a sheet settles when you let go, on this device only. For testing feel on iPhone; Auto is the default.';

function store(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readPick(s: Storage | null): ChSettlePick {
  const v = s?.getItem(CH_SETTLE_KEY);
  return v === 'linear' || v === 'cubic' ? v : 'auto';
}

/** Whether this device shows the lab row, the curve it has picked, and the setter. Read after mount (storage is client-only). */
export function useMotionLab(): { shown: boolean; pick: ChSettlePick; setPick: (v: ChSettlePick) => void } {
  const [state, setState] = useState<{ shown: boolean; pick: ChSettlePick }>({ shown: false, pick: 'auto' });
  useEffect(() => {
    const s = store();
    if (!s) return;
    try {
      const asked = new URLSearchParams(window.location?.search ?? '').get('chMotionLab');
      if (asked === '1') s.setItem(CH_MOTION_LAB_KEY, '1');
      else if (asked === '0') s.removeItem(CH_MOTION_LAB_KEY);
      const pick = readPick(s);
      setState({ shown: s.getItem(CH_MOTION_LAB_KEY) === '1' || pick !== 'auto', pick });
    } catch {
      // Storage blocked (a private window): the row stays hidden.
    }
  }, []);
  const setPick = useCallback((v: ChSettlePick) => {
    try {
      store()?.setItem(CH_SETTLE_KEY, v);
    } catch {
      return;
    }
    setState((x) => ({ ...x, pick: v }));
  }, []);
  return { ...state, setPick };
}

/**
 * The second tester's switch, shown with the lab: "Signature haptics (testing)", off by default. On, this device plays the
 * two Core Haptics signatures (`holed` when a hole's save lands with the ball holed, `posted` when a round posts) in the
 * iPhone app builds that ship them (haptics v2); off, or on an older build, those moments play the stock success. They
 * are not approved for everyone until the owner's on-device pass (lib/haptics.ts).
 */
export const SIGNATURE_HAPTICS_HELP = 'Plays GolfHelm’s own haptics when a putt drops and a round posts, on this device only. For testing feel on iPhone; off plays the standard success.';

export function useSignatureHaptics(): { on: boolean; set: (v: boolean) => void } {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(areSignatureHapticsEnabled()), []);
  const set = useCallback((v: boolean) => {
    setSignatureHapticsEnabled(v);
    setOn(v);
  }, []);
  return { on, set };
}
