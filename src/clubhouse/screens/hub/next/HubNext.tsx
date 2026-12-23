'use client';

/**
 * Team Hub "Next up" (docs/clubhouse/team-hub, owner pick 2026-12-13): the shown tab's
 * body. TeamHub keeps the head, the tab bar, the page notice and every sheet; this draws what each tab holds.
 */
import { HubRiseContext } from './cards';
import { HubDocs } from './docs';
import { HubPosts } from './posts';
import { HubTasks } from './tasks';
import { HubTravel } from './travel';
import { RoundsWorkspace, WeekWorkspace } from '../board/workspaces';
import type { HubNextProps } from './types';
import '../../../styles/team-hub.css';

export type { HubNextProps } from './types';

export function HubNext(p: HubNextProps) {
  return (
    <HubRiseContext.Provider value={p.rise}>
      <div className={'ch-hn' + (p.phone ? ' is-phone' : '')} data-role={p.data.role}>
        {p.tab === 'rounds' && <RoundsWorkspace data={p.data} covered={p.covered} />}
        {p.tab === 'week' && <WeekWorkspace p={p} />}
        {p.tab === 'ann' && <HubPosts p={p} />}
        {p.tab === 'travel' && <HubTravel p={p} />}
        {p.tab === 'docs' && <HubDocs p={p} />}
        {p.tab === 'tasks' && <HubTasks p={p} />}
      </div>
    </HubRiseContext.Provider>
  );
}
