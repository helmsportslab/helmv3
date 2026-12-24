'use client';

import { useGolfTheme } from '@/lib/golf/theme';
import { CLOCK_OPTIONS, DISTANCE_OPTIONS, THEME_OPTIONS, type ChDevice } from '../model';
import { useDevicePrefs } from '../hooks';
import { haptic } from '../../../lib/haptics';
import { ActionRow, Group, InfoRow, PickerRow, SwitchRow } from './ui';
import { SETTLE_OPTIONS, useMotionLab } from '../motion-lab';
import { KEEP_AWAKE_HELP, useKeepAwakeSetting } from '../keep-awake';

/** Preferences on the phone: what is kept on this device (appearance, animations, the distance unit, the clock and, in the app, haptics). */
export function PreferencesPhone({ device }: { device: ChDevice }) {
  const { animations, setAnimations, distance, setDistance, clock, setClock, haptics, setHaptics } = useDevicePrefs();
  const { theme, setTheme } = useGolfTheme();
  const lab = useMotionLab();
  const keepAwake = useKeepAwakeSetting();
  return (
    <Group title="This device" note="Saved on this device only. Changes apply right away.">
      <PickerRow label="Appearance" value={theme} options={THEME_OPTIONS} onPick={setTheme} />
      <SwitchRow label="Animations" help="Transitions when pages, panels and sheets open. Off makes every change instant." checked={animations} onChange={setAnimations} />
      {lab.shown && <PickerRow label="Gesture curve (testing)" value={lab.pick} options={SETTLE_OPTIONS} onPick={lab.setPick} />}
      <PickerRow label="Shot entry units" value={distance} options={DISTANCE_OPTIONS} onPick={setDistance} />
      <PickerRow label="Time format" value={clock} options={CLOCK_OPTIONS} onPick={setClock} />
      {device.native && <SwitchRow label="Haptics" help="Taps you feel on buttons, switches and saves." checked={haptics} onChange={setHaptics} />}
      {/* P008-C3: feel what the switch controls, once. */}
      {device.native && <ActionRow data-ctl="CTL-P008-068" label="Try it" disabled={!haptics} onClick={() => haptic('success')} />}
      {/* Native premium pass (2026-12-16): the app keeps the screen on during a round; this turns it off. */}
      {device.native && keepAwake.shown && <SwitchRow label="Keep screen on while scoring" help={KEEP_AWAKE_HELP} checked={keepAwake.on ?? true} onChange={keepAwake.set} />}
      {/* P008-C1: Clubhouse follows the iPhone's Text Size; nothing to set here. */}
      {device.native && <InfoRow label="Text size" value="Automatic" help="Follows your iPhone’s text size." />}
    </Group>
  );
}
