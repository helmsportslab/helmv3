'use client';

import { Clock, Keyboard, Ruler, SunMoon, Sparkle, Type, Vibrate } from 'lucide-react';
import { Button } from '../../ui/Button';
import { haptic } from '../../lib/haptics';
import { useGolfTheme } from '@/lib/golf/theme';
import { Icon } from '../../ui/Icon';
import { useCommandDesktop } from '../../shell/command/palette-open';
import { isApple, modKey } from '../../shell/command/shortcuts';
import { Segmented } from '../../ui/Segmented';
import { CLOCK_OPTIONS, DISTANCE_OPTIONS, THEME_OPTIONS, type ChDevice } from './model';
import { useDevicePrefs } from './hooks';
import { Card, Row, SettingSwitch } from './parts';
import { MOTION_LAB_HELP, SETTLE_OPTIONS, SIGNATURE_HAPTICS_HELP, useMotionLab, useSignatureHaptics } from './motion-lab';

/**
 * Preferences saved on this device. Only the ones Clubhouse honours are
 * shown: appearance (light, dark or the system's), animations (every Clubhouse
 * transition), the distance unit (the shot screen), the clock (every time, 12 or
 * 24 hours), one-key shortcuts (desk, where the command layer runs; WCAG 2.1.4) and haptics (the native app).
 */
export function PreferencesSection({ device }: { device: ChDevice }) {
  const { animations, setAnimations, distance, setDistance, clock, setClock, oneKey, setOneKey, haptics, setHaptics } = useDevicePrefs();
  const desk = useCommandDesktop();
  const { theme, setTheme } = useGolfTheme();
  const lab = useMotionLab();
  const signatures = useSignatureHaptics();
  return (
    <Card id="set-prefs" title="This device" description="Saved on this device only. Changes apply right away.">
      <Row label={<><Icon icon={SunMoon} size={15} /> Appearance</>} help="System follows this device’s light or dark setting.">
        <Segmented label="Appearance" size="sm" value={theme} options={THEME_OPTIONS} onChange={setTheme} />
      </Row>
      <Row label={<><Icon icon={Sparkle} size={15} /> Animations</>} help="Transitions when pages, panels and sheets open. Off makes every change instant.">
        <SettingSwitch label="Animations" hideLabel checked={animations} onChange={setAnimations} />
      </Row>
      {lab.shown && (
        <Row label={<><Icon icon={Sparkle} size={15} /> Gesture curve (testing)</>} help={MOTION_LAB_HELP}>
          <Segmented label="Gesture curve (testing)" size="sm" value={lab.pick} options={SETTLE_OPTIONS} onChange={lab.setPick} />
        </Row>
      )}
      <Row label={<><Icon icon={Ruler} size={15} /> Distance units</>} help="How far a shot or a hole is shown. What you enter and what is stored don’t change.">
        <Segmented label="Distance units" size="sm" value={distance} options={DISTANCE_OPTIONS} onChange={setDistance} />
      </Row>
      <Row
        code="CH-8980"
        label={<><Icon icon={Clock} size={15} /> Time format</>}
        help={clock === '24' ? 'Times read 15:30. In your team’s time zone; what is stored doesn’t change.' : 'Times read 3:30 PM. In your team’s time zone; what is stored doesn’t change.'}
      >
        <Segmented label="Time format" size="sm" value={clock} options={CLOCK_OPTIONS} onChange={setClock} />
      </Row>
      {desk && (
        // #2874 (WCAG 2.1.4): the same preference as the switch at the top of the Keyboard shortcuts sheet.
        <Row label={<><Icon icon={Keyboard} size={15} /> One-key shortcuts</>} help={`G, /, ?, and page letters such as N and T. Off leaves ${modKey(isApple(navigator))} shortcuts working.`}>
          <SettingSwitch label="One-key shortcuts" hideLabel checked={oneKey} onChange={setOneKey} />
        </Row>
      )}
      {device.native && (
        <Row label={<><Icon icon={Vibrate} size={15} /> Haptics</>} help="Taps you feel on buttons, switches and saves.">
          <span className="ch-set-pair">
            {/* P008-C3: feel what the switch controls, once. */}
            <Button data-ctl="CTL-P008-025" size="sm" disabled={!haptics} onClick={() => haptic('success')}>
              Feel it
            </Button>
            <SettingSwitch label="Haptics" hideLabel checked={haptics} onChange={setHaptics} />
          </span>
        </Row>
      )}
      {device.native && lab.shown && (
        // Haptics v2: the signatures stay off until the owner's on-device pass; a tester switches them on here.
        <Row label={<><Icon icon={Vibrate} size={15} /> Signature haptics (testing)</>} help={SIGNATURE_HAPTICS_HELP}>
          <SettingSwitch label="Signature haptics (testing)" hideLabel checked={signatures.on} onChange={signatures.set} />
        </Row>
      )}
      {device.native && (
        // P008-C1: Clubhouse follows the iPhone's Text Size (lib/dynamic-type.ts); there is nothing to set here.
        <Row label={<><Icon icon={Type} size={15} /> Text size</>} help="Follows your iPhone’s text size. Change it in Settings › Display & Brightness.">
          <span className="ch-set-na">Automatic</span>
        </Row>
      )}
    </Card>
  );
}
