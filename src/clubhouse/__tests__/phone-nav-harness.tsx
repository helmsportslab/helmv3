import type { ChShellData } from '../data/shell';
import { AccountSheet } from '../shell/AccountSheet';
import { MenuButton } from '../shell/MenuButton';
import type { ChRole } from '../shell/nav';
import { SectionMenu } from '../shell/SectionMenu';
import { SectionMenuProvider } from '../shell/section-menu-state';
import { SectionSwitchProvider, useSectionSwitch } from '../shell/section-switch';
import type { ChTeamSwitch } from '../shell/team-switch';

/**
 * The phone navigation as the frame mounts it (docs/clubhouse/section-menu): the switch's provider, the menu's, the
 * section's plain title, the top bar's menu button, the section menu and the account sheet. The tests' stand-in for the
 * strip and the tab bar that were.
 *
 * The strip's Account pill went with the strip; the sheet's opener on the phone is the dock's (section-menu/PLACEMENT.md).
 * `AccountOpener` stands in for it here, so the sheet's own behaviour stays tested: it only opens the sheet.
 */
export function PhoneNav({
  pathname,
  shell,
  role,
  user = { name: 'Coach Rivera' },
  teamSwitch = null,
  title = 'Home',
}: {
  pathname: string;
  shell: ChShellData;
  role: ChRole;
  user?: { name: string; teamName?: string | null; headCoach?: boolean };
  teamSwitch?: ChTeamSwitch | null;
  title?: string;
}) {
  return (
    <SectionSwitchProvider pathname={pathname} role={role} shell={shell}>
      <SectionMenuProvider role={role} shell={shell} pathname={pathname}>
        <span className="ch-topbar__title">{title}</span>
        <MenuButton />
        <SectionMenu />
        <AccountOpener />
        <AccountSheet pathname={pathname} role={role} user={user} teamSwitch={teamSwitch} />
      </SectionMenuProvider>
    </SectionSwitchProvider>
  );
}

function AccountOpener() {
  const sw = useSectionSwitch();
  return (
    <button type="button" aria-haspopup="dialog" aria-expanded={sw?.accountOpen ?? false} aria-controls="ch-account" onClick={() => sw?.setAccountOpen(true)}>
      Account
    </button>
  );
}
