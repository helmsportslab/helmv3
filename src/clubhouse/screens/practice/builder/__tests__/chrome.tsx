import type { ReactNode } from 'react';
import { DeskSlot, PhoneChromeProvider, usePhoneChromeState } from '../../../../shell/phone-chrome';

function PhoneSlot() {
  const { setSlot } = usePhoneChromeState();
  return <div ref={setSlot} data-testid="phone-top" />;
}

/**
 * The shell's top bar for a builder test: the builder puts its Back, More and Publish in the phone bar and its save status, Print, Preview and
 * Publish in the desk's, both by portal, so a test mounts both slots (and the provider that finds them) above the page.
 */
export function ChromeHost({ children }: { children: ReactNode }) {
  return (
    <PhoneChromeProvider>
      <PhoneSlot />
      <DeskSlot />
      {children}
    </PhoneChromeProvider>
  );
}
