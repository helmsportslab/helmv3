import Link from 'next/link';
import { ChevronRight, Download } from 'lucide-react';
import { Icon } from '../../ui/Icon';
import { Card } from './parts';
import { TEAM_DATA } from './team-data';
import { Group } from './phone/ui';

const TITLE = 'Your team’s data';

/** Team, on the desk: every file a coach can take with them, each a link to the page that exports it (settings-76). */
export function TeamDataCard() {
  return (
    <Card id="set-data" title={TITLE} description="Each opens the page with its Export button. The files open in Excel or Google Sheets.">
      <div className="ch-set-links">
        {TEAM_DATA.map((d) => (
          <Link key={d.href} data-ctl="CTL-P008-140" className="ch-set-link" href={d.href}>
            <Icon icon={Download} size={16} />
            <span>
              <b>{d.label}</b>
              <span>{d.holds}</span>
            </span>
          </Link>
        ))}
      </div>
    </Card>
  );
}

/** The same list on the phone. The roster's Export is only on the computer's Roster page, so the note says where it is. */
export function TeamDataGroup() {
  return (
    <Group title={TITLE} note="Each opens the page with its Export button. Open a qualifier or a tournament to export it. The roster exports from GolfHelm on a computer.">
      {TEAM_DATA.filter((d) => d.phone).map((d) => (
        <Link key={d.href} data-ctl="CTL-P008-141" className="ch-setm-row is-nav" href={d.href}>
          <span className="ch-setm-row__l">{d.label}</span>
          <Icon icon={ChevronRight} size={16} className="ch-setm-chev" />
        </Link>
      ))}
    </Group>
  );
}
