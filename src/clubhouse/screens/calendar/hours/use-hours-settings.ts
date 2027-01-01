'use client';

import { useEffect, useRef, useState } from 'react';
import { saveHoursSettings } from '@/app/golf/actions/hours';
import type { ChHoursData } from '../../../data/hours';
import type { ChHoursSettings } from './rules';

export type ChHoursStored = { settings: ChHoursSettings; untimedHours: number | null };
/** Only what someone changed; the rest stays as the team has it when the save goes out. */
export type ChHoursPatch = { settings?: Partial<ChHoursSettings>; untimedHours?: number | null };

/**
 * The team's settings are one row, and three places on the page save all of it: Limits, the season question and the
 * untimed one. Each sends only what it changed. The saves go out one after another, and each is laid over what the last
 * one landed, so a quick second answer, a late answer or an old notice's Try again never puts back what another saved.
 */
export function useHoursSettings(data: ChHoursData) {
  const [landed, setLanded] = useState<(ChHoursStored & { over: ChHoursData }) | null>(null);
  const shown = useRef(data);
  const latest = useRef<ChHoursStored>(data);
  const last = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    shown.current = data;
    latest.current = data;
  }, [data]);
  const send = (patch: ChHoursPatch) => {
    const go = async () => {
      const from = latest.current;
      const next: ChHoursStored = {
        settings: { ...from.settings, ...patch.settings },
        untimedHours: patch.untimedHours === undefined ? from.untimedHours : patch.untimedHours,
      };
      const res = await saveHoursSettings({ teamId: data.teamId, ...next });
      if (res.success) {
        latest.current = next;
        setLanded({ ...next, over: shown.current });
      }
      return res;
    };
    const sent = last.current.then(go);
    last.current = sent.catch(() => undefined);
    return sent;
  };
  // A newer read of the page always wins over what was sent from here.
  const from = landed?.over === data ? landed : data;
  return { settings: from.settings, untimedHours: from.untimedHours, send };
}

/** What `next` changes in `from`. */
export function settingsPatch(from: ChHoursStored, next: ChHoursStored): ChHoursPatch {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const changed = Object.entries(next.settings).filter(([k, v]) => !same(v, from.settings[k as keyof ChHoursSettings]));
  return { settings: Object.fromEntries(changed) as Partial<ChHoursSettings>, ...(next.untimedHours !== from.untimedHours && { untimedHours: next.untimedHours }) };
}
