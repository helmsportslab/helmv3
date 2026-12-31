'use client';

import { useEffect, useState } from 'react';
import { readUsageShare, saveUsageShare, useUsageShare } from '@/lib/observability/usage-share';
import { Row, SettingSwitch, useInstantSave } from './parts';
import { Group, SwitchRow } from './phone/ui';

/**
 * Settings › Account › Privacy: "Share how I use the app" (CH-8032). Off until the person turns it on. Desktop and phone
 * share the hook. The demo's shared sign-in has no such choice to make, so the row is not drawn there.
 */
const LABEL = 'Share how I use the app';
const USAGE_SHARE_HELP = 'Sends which pages you open and what you tap to the services that help us improve GolfHelm. Crash reports are always sent.';

function useUsageShareSwitch() {
  const share = useUsageShare();
  const save = useInstantSave('privacy');
  /** Where the switch was just put, while its save is on the way. The tools wait for the save itself. */
  const [asked, setAsked] = useState<boolean | null>(null);
  useEffect(() => {
    void readUsageShare();
  }, []);
  if (share === 'shared-login') return null;
  return {
    checked: asked ?? share === 'on',
    disabled: share === 'reading',
    busy: save.pending.has('usage_share'),
    saved: save.saved.has('usage_share'),
    onChange: (on: boolean) =>
      void save.run({ key: 'usage_share', apply: () => setAsked(on), rollback: () => setAsked(null), write: () => saveUsageShare(on), failed: 'Couldn’t change usage sharing', code: 'CH-8032' }),
  };
}

/** Desktop: a row in the Privacy card. */
export function UsageShareRow() {
  const s = useUsageShareSwitch();
  if (!s) return null;
  return (
    <Row label={LABEL} help={USAGE_SHARE_HELP} saved={s.saved}>
      <SettingSwitch label={LABEL} hideLabel checked={s.checked} disabled={s.disabled} busy={s.busy} onChange={s.onChange} />
    </Row>
  );
}

/** Phone: its own group under Privacy, with what it does as the note. */
export function UsageShareGroup() {
  const s = useUsageShareSwitch();
  if (!s) return null;
  return (
    <Group note={USAGE_SHARE_HELP}>
      <SwitchRow label={LABEL} checked={s.checked} disabled={s.disabled} busy={s.busy} saved={s.saved} onChange={s.onChange} />
    </Group>
  );
}
