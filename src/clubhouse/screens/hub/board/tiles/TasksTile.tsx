'use client';

/**
 * Tasks / To do (RD-003, tile 4). Coach: "Tasks" with "1 late" in brass once in the header, then up to three tasks in the
 * order the hub reads them, each with a meter, done of assigned ("4/6"). Player: "To do" with "3 open", up to three tasks with
 * a circle tick (the hub's one TaskTick), late first. A tick acts in place and never opens the workspace.
 */
import { Hourglass, ListTodo } from 'lucide-react';
import type { ChHubTask, ChTeamHub } from '../../../../data/hub';
import { TaskTick } from '../../next/home';
import { HubFigure } from '../../next/HubFigure';
import type { HubNextProps } from '../../next/types';
import { useBoardArrival } from '../arrival';
import { waitingLine, waitingOn } from '../../detail/model';
import { TileFoot } from '../../detail/TileFoot';
import { meterShare, taskSub, tasksAside } from '../board-model';
import { Tile, TileFailed, type OpenTile } from './Tile';

const ROWS = 3;

export function TasksTile({
  tasks,
  ledger,
  also,
  role,
  covered,
  open,
  isDone,
  isPending,
  onToggle,
  late,
  openCount,
  onAssign,
}: {
  tasks: ChTeamHub['tasks'];
  ledger?: ChTeamHub['ledger'];
  /** A player's other open things, in words: "2 events to accept · 1 post to sign". */
  also?: string | null;
  role: ChTeamHub['role'];
  covered: boolean;
  open: OpenTile;
  isDone: (t: ChHubTask) => boolean;
  isPending: (t: ChHubTask) => boolean;
  onToggle: HubNextProps['onToggle'];
  late: number;
  openCount: number;
  onAssign?: () => void;
}) {
  const coach = role === 'coach';
  const { first } = useBoardArrival();
  const title = coach ? 'Tasks' : 'To do';
  const waiting = coach ? waitingOn(ledger) : null;
  const owing = waitingLine(waiting, 'player');
  // Replies and sign offs stand on their own: they show with no tasks, and when the tasks did not load.
  const foot = (
    <>
      {owing ? <TileFoot names={waiting?.rows.map((r) => r.name)}>{owing}</TileFoot> : null}
      {!coach && also ? <TileFoot icon={Hourglass}>{`Also waiting: ${also}`}</TileFoot> : null}
    </>
  );
  const aside = tasksAside({ coach, late, open: openCount });
  if (tasks.error) {
    return (
      <Tile index={3} tab="tasks" icon={ListTodo} title={title} open={open} className="is-failed">
        <TileFailed what={coach ? 'tasks' : 'your tasks'} code="CH-10203" covered={covered} />
        {coach ? null : foot}
      </Tile>
    );
  }
  if (!tasks.rows.length) {
    return (
      <Tile index={3} tab="tasks" icon={ListTodo} title={title} open={open} className="is-empty">
        <div className="ch-sl-empty is-left">
          <b>{coach || also ? 'No tasks right now' : 'Nothing to do'}</b>
          {coach ? <span>Tasks you assign land on each player’s calendar as a deadline.</span> : null}
          {coach && onAssign ? (
            <button data-ctl="CTL-P010-113" type="button" className="ch-sl-btn" data-slips-act onClick={onAssign}>
              New task
            </button>
          ) : null}
        </div>
        {waiting?.rows.length || also ? foot : null}
      </Tile>
    );
  }
  // The open ones first, as the hub orders them (late first); a player's done tasks follow so a tick stays where it was.
  const rows = [...tasks.rows.filter((t) => !isDone(t)), ...tasks.rows.filter((t) => isDone(t))].slice(0, ROWS);
  return (
    <Tile
      index={3}
      tab="tasks"
      icon={ListTodo}
      title={title}
      aside={aside ? <span className={aside.late ? 'ch-sl-late' : undefined}>{aside.word}</span> : undefined}
      open={open}
      className="ch-sl-tasks"
    >
      <ul className="ch-sl-tasklist">
        {rows.map((t) => {
          const sub = taskSub(t);
          return (
            <li key={t.id} className={isDone(t) ? 'is-done' : t.status === 'overdue' ? 'is-late' : undefined}>
              {coach ? null : (
                <span data-slips-act className="ch-sl-tasklist__tick">
                  <TaskTick t={t} done={isDone(t)} pending={isPending(t)} onToggle={onToggle} />
                </span>
              )}
              <span className="ch-sl-tasklist__t">
                <b>{t.title}</b>
                {sub ? <span>{sub}</span> : null}
              </span>
              {coach && t.done ? (
                <span className="ch-sl-tasklist__n">
                  <span className="ch-num">
                    <HubFigure value={t.done[0]} slips={{ tile: 3, first }} />
                    <small>/{t.done[1]}</small>
                  </span>
                  <span className="ch-sl-meter" aria-hidden="true">
                    <i style={{ width: `${meterShare(t) * 100}%` }} />
                  </span>
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      {foot}
    </Tile>
  );
}
