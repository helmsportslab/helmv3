'use client';

import { useGolfTheme } from '@/lib/golf/theme';
import { CLOCK_OPTIONS, DISTANCE_OPTIONS, THEME_OPTIONS, type ChDevice, type ChSettingsData } from '../model';
import { useDevicePrefs } from '../hooks';
import { haptic } from '../../../lib/haptics';
import { ActionRow, Group, InfoRow, PickerRow, SwitchRow } from './ui';
import { SECTION_ICON } from '../section-look';
import { ReadsLead } from '../widgets';
import { SETTLE_OPTIONS, useMotionLab } from '../motion-lab';

/** Preferences on the phone: what is kept on this device (appearance, animations, the distance unit, the clock and, in the app, haptics). */
export function PreferencesPhone({ data, device }: { data: ChSettingsData; device: ChDevice }) {
  const { animations, setAnimations, distance, setDistance, clock, setClock, haptics, setHaptics } = useDevicePrefs();
  const { theme, setTheme } = useGolfTheme();
  const lab = useMotionLab();
  return (
    <>
    <ReadsLead next={data.facts?.next} clock={clock} distance={distance} icon={SECTION_ICON.preferences} />
    <Group title="This device" note="Saved on this device only. Changes apply right away.">
      <PickerRow label="Appearance" value={theme} options={THEME_OPTIONS} onPick={setTheme} />
      <SwitchRow label="Animations" help="Transitions when pages, panels and sheets open. Off makes every change instant." checked={animations} onChange={setAnimations} />
      {lab.shown && <PickerRow label="Gesture curve (testing)" value={lab.pick} options={SETTLE_OPTIONS} onPick={lab.setPick} />}
      <PickerRow label="Shot entry units" value={distance} options={DISTANCE_OPTIONS} onPick={setDistance} />
      <PickerRow label="Time format" value={clock} options={CLOCK_OPTIONS} onPick={setClock} />
      {device.native && <SwitchRow label="Haptics" help="Taps you feel on buttons, switches and saves." checked={haptics} onChange={setHaptics} />}
      {/* P008-C3: feel what the switch controls, once. */}
      {device.native && <ActionRow data-ctl="CTL-P008-068" label="Try it" disabled={!haptics} onClick={() => haptic('success')} />}
      {/* P008-C1: Clubhouse follows the iPhone's Text Size; nothing to set here. */}
      {device.native && <InfoRow label="Text size" value="Automatic" help="Follows your iPhone’s text size." />}
    </Group>
    </>
  );
}
