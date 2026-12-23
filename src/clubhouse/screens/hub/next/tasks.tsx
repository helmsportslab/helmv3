'use client';

/**
 * Team Hub "Next up", Tasks (docs/clubhouse/team-hub SPEC 7). Coach: the board's three figures and its track, then each
 * task with its done meter, expanding to who hasn't done it and Delete. Player: To do (overdue first, then by due) and
 * Done; a tick says "… done" (useTaskSave's toast) and the row moves.
 */
import { CircleCheck, ClipboardList, Pencil, Trash2, ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ChHubTask } from '../../../data/hub';
import { isProvisional } from '../../../data/hub-shape';
import { Button } from '../../../ui/Button';
import { EmptyState } from '../../../ui/States';
import { Icon } from '../../../ui/Icon';
import { InlineNotice } from '../../../ui/Notices';
import { ListPresence, PresenceRow } from '../../../ui/ListPresence';
import { useChReducedMotion } from '../../../lib/reduced-motion';
import { notDoneBy } from '../../../lib/hub-tab-logic';
import { noOneLeft, untouchedLine } from '../hub-summary';
import { HubCard, HubFailed, HubQuiet, HubStep } from './cards';
import { HubFigure } from './HubFigure';
import { TaskSaving, TaskTick } from './home';
import type { HubNextProps } from './types';

/** How many finished tasks a player's Done card opens with; the rest are one press away. */
const DONE_SHOWN = 5;

function dueWords(t: ChHubTask, done: boolean, lastSeason = false): { text: string; warn: boolean } {
  // A tick made on this visit has no saved day yet: it says Done until the page reads again.
  if (done) return { text: t.finished ? `Done ${t.finished.on}` : 'Done', warn: false };
  if (noOneLeft(t)) return { text: 'No one left to do this', warn: false };
  if (lastSeason) return { text: `Was due ${t.due ?? ''}`.trim(), warn: false };
  if (t.status === 'overdue') return { text: `Overdue · ${t.due ?? ''}`.trim(), warn: true };
  return { text: t.due ?? 'No date', warn: false };
}

function Board({ p }: { p: HubNextProps }) {
  const f = p.figures;
  if (!f) return null;
  const total = f.done + f.left;
  const line = untouchedLine(f);
  return (
    <HubCard title="This season’s tasks" id="ch-hn-board">
      <div className="ch-hn-sum">
        <span>
          <HubFigure value={f.open} />
          <span>open</span>
        </span>
        <span className={f.overdue ? 'is-warn' : undefined}>
          <HubFigure value={f.overdue} />
          <span>overdue</span>
        </span>
        <span>
          <HubFigure value={f.complete} />
          <span>complete</span>
        </span>
      </div>
      {total > 0 && (
        <>
          <p className="ch-hn-meta ch-num">
            Player assignments: {f.done} of {total} done
          </p>
          <span className="ch-hn-track" aria-hidden="true">
            <i style={{ transform: `scaleX(${f.done / total})` }} />
          </span>
        </>
      )}
      {line ? <p className="ch-hn-meta is-warn">{line}</p> : null}
    </HubCard>
  );
}

/** A task a notification names (`?task=`) scrolls into view once, then the link is spent. */
function useTaskFocus(t: ChHubTask, p: HubNextProps) {
  const row = useRef<HTMLDivElement>(null);
  const reduced = useChReducedMotion();
  useEffect(() => {
    if (p.taskToFocus !== t.id) return;
    row.current?.scrollIntoView?.({
      block: 'center',
      behavior: reduced ? 'auto' : 'smooth',
    });
    p.onTaskFocused();
    // Once, when a link names this task.
  }, [p.taskToFocus]); // eslint-disable-line react-hooks/exhaustive-deps
  return row;
}

/** A task the coach just assigned, before the server answers (F-0045): it says so, and offers nothing to change yet. */
function Assigning({ className }: { className?: string }) {
  return (
    <span className={className} role="status" data-ch-code="CH-10404">
      Assigning…
    </span>
  );
}

/** What the task is for: its category as a small word, then all the coach wrote, with its line breaks. */
function TaskWords({ t }: { t: ChHubTask }) {
  return (
    <>
      {t.category ? <span className="ch-hn-k">{t.category}</span> : null}
      {t.description ? <span className="ch-hn-words">{t.description}</span> : null}
    </>
  );
}

interface CoachRowProps {
  t: ChHubTask;
  p: HubNextProps;
  names?: string[];
  /** Due before August 1: it says the day it was due and is not called overdue. */
  lastSeason?: boolean;
  open: boolean;
  onOpen: () => void;
}

function CoachRow({ t, p, names, lastSeason, open, onOpen }: CoachRowProps) {
  const done = p.taskDone(t);
  const due = dueWords(t, done, lastSeason);
  const nobody = noOneLeft(t);
  const row = useTaskFocus(t, p);
  const provisional = isProvisional(t.id);
  return (
    <PresenceRow as="div" ref={row} className={'ch-hn-trow' + (open ? ' is-open' : '')}>
      <button data-ctl="CTL-P010-094" type="button" className="ch-hn-row" aria-expanded={open} onClick={onOpen}>
        <span className="ch-hn-row__b">
          <b>{t.title}</b>
          {provisional ? <Assigning /> : <span className={due.warn ? 'is-warn' : undefined}>{due.text}</span>}
        </span>
        {t.done && !nobody ? (
          <span className="ch-hn-meter ch-num">
            <span className="ch-hn-meter__bar" aria-hidden="true">
              <i
                style={{
                  transform: `scaleX(${t.done[1] ? t.done[0] / t.done[1] : 0})`,
                }}
              />
            </span>
            {t.done[0]} of {t.done[1]}
          </span>
        ) : null}
        <Icon icon={ChevronDown} size={16} className="ch-hn-cv" />
      </button>
      <div className="ch-hn-more" data-open={open || undefined}>
        <div>
          {open && (
            <div className="ch-hn-det">
              <TaskWords t={t} />
              {nobody ? (
                <p className="ch-hn-meta">Everyone it was given to has left the team.</p>
              ) : names && names.length ? (
                <>
                  <span className="ch-hn-k">Not done yet</span>
                  <p className="ch-hn-names-line">{names.join(', ')}</p>
                </>
              ) : t.done && t.done[0] >= t.done[1] ? (
                <p className="ch-hn-meta">Everyone has done it.</p>
              ) : null}
              <div className="ch-hn-acts">
                {p.onEditTask && t.given && !provisional ? (
                  <Button data-ctl="CTL-P010-120" size="sm" variant="ghost" leftIcon={Pencil} onClick={() => p.onEditTask!(t)}>
                    Edit task
                  </Button>
                ) : null}
                {p.onDeleteTask && !provisional ? (
                  <Button data-ctl="CTL-P010-095" size="sm" variant="ghost" leftIcon={Trash2} onClick={() => p.onDeleteTask!(t)}>
                    Delete task
                  </Button>
                ) : null}
              </div>
            </div>
          )}
        </div>
      </div>
    </PresenceRow>
  );
}

function PlayerRow({ t, p }: { t: ChHubTask; p: HubNextProps }) {
  const done = p.taskDone(t);
  const due = dueWords(t, done);
  const pending = p.taskPending(t);
  const row = useTaskFocus(t, p);
  return (
    <PresenceRow as="div" ref={row} className={'ch-hn-qi' + (done ? ' is-done' : '')}>
      <TaskTick t={t} done={done} pending={pending} onToggle={p.onToggle} />
      <span className="ch-hn-row__b">
        <b>{t.title}</b>
        <TaskWords t={t} />
      </span>
      {pending ? <TaskSaving t={t} className="ch-hn-st ch-num" /> : <span className={'ch-hn-st ch-num' + (due.warn ? ' is-warn' : '')}>{due.text}</span>}
    </PresenceRow>
  );
}

export function HubTasks({ p }: { p: HubNextProps }) {
  const coach = p.data.role === 'coach';
  const [open, setOpen] = useState<string | null>(p.taskToFocus);
  const [allDone, setAllDone] = useState(false);
  const notice = p.taskGone ? (
    <InlineNotice code="CH-10390" title="That task was removed" body={coach ? 'It’s no longer on the team’s list.' : 'It’s no longer on your list.'} />
  ) : null;
  if (p.data.tasks.error) return <HubFailed title="Tasks" id="ch-hn-tasks" code="CH-10203" what="tasks" covered={p.covered} />;
  const rows = p.tasks.rows;
  const older = p.tasks.older ?? [];
  if (!rows.length && !older.length) {
    return (
      <div className="ch-hn-stack">
        {notice}
        <EmptyState
          size="page"
          icon={ClipboardList}
          next={coach ? 'page' : 'none'} // #2922: a coach assigns from beside the card; a player's coaches assign
          code="CH-10303"
          shape="rows"
          shapeCount={3}
          title={coach ? 'No tasks assigned' : 'No tasks right now'}
          body={coach ? 'Assign a task and see who has done it.' : 'Tasks your coaches assign show here with their due date.'}
          secondaryAction={
            coach && p.onAssign ? (
              <Button data-ctl="CTL-P010-096" onClick={p.onAssign}>
                Assign a task
              </Button>
            ) : undefined
          }
        />
      </div>
    );
  }
  if (coach) {
    const names = notDoneBy(p.data.ledger);
    const loaded = rows.length + older.length;
    const row = (t: ChHubTask, lastSeason = false) => (
      <CoachRow key={t.id} t={t} p={p} names={names.get(t.id)} lastSeason={lastSeason} open={open === t.id} onOpen={() => setOpen(open === t.id ? null : t.id)} />
    );
    return (
      <div className="ch-hn-stack">
        {notice}
        <HubStep order={0}>
          <Board p={p} />
        </HubStep>
        <HubStep order={1}>
          <HubCard
            title="Tasks"
            id="ch-hn-tasklist"
            aside={
              p.tasks.total != null && p.tasks.total > loaded ? (
                <span className="ch-hn-aside ch-num">
                  {loaded} of {p.tasks.total}
                </span>
              ) : null
            }
          >
            {rows.length ? <ListPresence>{rows.map((t) => row(t))}</ListPresence> : <HubQuiet icon={ClipboardList}>No tasks this season yet.</HubQuiet>}
          </HubCard>
        </HubStep>
        {older.length > 0 && (
          <HubStep order={2}>
            <HubCard title="From last season" id="ch-hn-older">
              <ListPresence>{older.map((t) => row(t, true))}</ListPresence>
            </HubCard>
          </HubStep>
        )}
      </div>
    );
  }
  const rank = (t: ChHubTask) => (t.status === 'overdue' ? 0 : 1);
  const todo = rows.filter((t) => !p.taskDone(t)).sort((a, b) => rank(a) - rank(b) || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'));
  // Newest first; one ticked on this visit has no saved day yet, and is the newest there is.
  const done = rows.filter((t) => p.taskDone(t)).sort((a, b) => (b.finished?.at ?? '9999').localeCompare(a.finished?.at ?? '9999'));
  // A finished task a notification opened the page on is always among the ones shown.
  const doneShown = allDone ? done : done.filter((t, i) => i < DONE_SHOWN || t.id === open);
  return (
    <div className="ch-hn-stack">
      {notice}
      <HubStep order={0}>
        <HubCard title="To do" id="ch-hn-todo" aside={todo.length ? <span className="ch-hn-aside ch-num">{todo.length}</span> : null}>
          {todo.length ? (
            <ListPresence>
              {todo.map((t) => (
                <PlayerRow key={t.id} t={t} p={p} />
              ))}
            </ListPresence>
          ) : (
            <HubQuiet icon={CircleCheck}>All done. You’ve finished every task your coaches assigned.</HubQuiet>
          )}
        </HubCard>
      </HubStep>
      {done.length > 0 && (
        <HubStep order={1}>
          <HubCard title="Done" id="ch-hn-done">
            <ListPresence>
              {doneShown.map((t) => (
                <PlayerRow key={t.id} t={t} p={p} />
              ))}
            </ListPresence>
            {done.length > DONE_SHOWN && (
              <button data-ctl="CTL-P010-113" type="button" className="ch-hn-link" aria-expanded={allDone} onClick={() => setAllDone(!allDone)}>
                {allDone ? 'Show fewer' : `Show all ${done.length}`}
              </button>
            )}
          </HubCard>
        </HubStep>
      )}
    </div>
  );
}
