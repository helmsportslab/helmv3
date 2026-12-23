'use client';

/**
 * The board (RD-003): six tiles in one scroll, each one object drawn from real data, a tap on a tile opens its workspace.
 * iPhone: Recent rounds, Travel and This week full width, Tasks full width, then Announcements and Documents side by side.
 * Desktop (12 columns): Recent rounds on the left (7), Travel over This week on the right; Tasks, Announcements and Documents
 * in a row of three (4 each). The order here is reading order, which is also the arrival's order (arrival.ts).
 */
import type { ChHubAnnouncement, ChHubTask } from '../../../data/hub';
import type { HubNextProps } from '../next/types';
import { BoardArrivalContext, useBoardArrivalRun, useBoardFirstView } from './arrival';
import { SectionBoundary } from '../../../ui/SectionBoundary';
import { DocsTile } from './tiles/DocsTile';
import { NoticeTile } from './tiles/NoticeTile';
import { PassTile } from './tiles/PassTile';
import { RoundsTile } from './tiles/RoundsTile';
import { TasksTile } from './tiles/TasksTile';
import type { OpenTile } from './tiles/Tile';
import { WeekTile } from './tiles/WeekTile';

export function HubBoard({ p, open, onPlanTrip, onAddFiles, onFocusTrip, onFocusPost }: { p: HubNextProps; open: OpenTile; onPlanTrip?: () => void; onAddFiles?: () => void; onFocusTrip?: (id: string) => void; onFocusPost?: (id: string) => void }) {
  const first = useBoardFirstView();
  const { ref } = useBoardArrivalRun(first);
  const { data } = p;
  const lateCount = p.tasks.rows.filter((t: ChHubTask) => !p.taskDone(t) && t.status === 'overdue').length;
  const openCount = p.tasks.rows.filter((t: ChHubTask) => !p.taskDone(t)).length;
  const names = data.players.map((x) => x.name);
  return (
    <BoardArrivalContext.Provider value={{ first }}>
      <div className="ch-sl-board" ref={ref} data-role={data.role}>
        <SectionBoundary surface="hub.rounds" label="Recent rounds" code="CH-10205">
          <RoundsTile rounds={data.rounds} role={data.role} covered={p.covered} open={open} />
        </SectionBoundary>
        <SectionBoundary surface="hub.trip" label="The next trip" code="CH-10205">
          <PassTile trips={p.upcoming} error={data.trips.error} role={data.role} covered={p.covered} open={open} onPlan={onPlanTrip} onFocusTrip={onFocusTrip} />
        </SectionBoundary>
        <SectionBoundary surface="hub.week" label="This week" code="CH-10205">
          <WeekTile week={data.week} role={data.role} covered={p.covered} open={open} />
        </SectionBoundary>
        <SectionBoundary surface="hub.tasks" label="Tasks" code="CH-10205">
          <TasksTile
            tasks={p.tasks}
            role={data.role}
            covered={p.covered}
            open={open}
            isDone={p.taskDone}
            isPending={p.taskPending}
            onToggle={p.onToggle}
            late={lateCount}
            openCount={openCount}
            onAssign={p.onAssign}
          />
        </SectionBoundary>
        <SectionBoundary surface="hub.announcement" label="Announcements" code="CH-10205">
          <NoticeTile
            anns={p.anns as ChHubAnnouncement[]}
            error={data.announcements.error}
            featured={p.featured}
            role={data.role}
            players={names}
            covered={p.covered}
            open={open}
            isAcked={p.isAcked}
            ackPending={p.ackPending}
            onAck={p.onAck}
            onCompose={p.onCompose}
            onFocusPost={onFocusPost}
          />
        </SectionBoundary>
        <SectionBoundary surface="hub.documents" label="Documents" code="CH-10205">
          <DocsTile docs={p.docs} role={data.role} covered={p.covered} open={open} onAdd={onAddFiles} />
        </SectionBoundary>
      </div>
    </BoardArrivalContext.Provider>
  );
}
