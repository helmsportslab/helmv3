'use client';

/**
 * Team Hub, Tasks (RD-003 PR 3; docs/clubhouse/team-hub SPEC 7). Coach: how many assignments are done this season, one
 * segment a task, then each task with its done meter, opening to who hasn't done it and Delete. Player: To do (late first,
 * then by due) and Done; a tick says "… done" (useTaskSave's toast) and the row moves. Late is said in brass, never red.
 */
import { CircleCheck, ClipboardList, Trash2, ChevronDown } from 'lucide-react';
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
import { AlsoWaiting } from '../detail/AlsoWaiting';
import { waitingOn } from '../detail/model';
import { categoryIcon, categoryWord, IconSeat } from '../detail/Seat';
import { WaitingOn } from '../detail/WaitingOn';
import { HubCard, HubFailed, HubQuiet } from './cards';
import { TaskSaving, TaskTick, taskLine } from './home';
import type { HubNextProps } from './types';

function dueWords(t: ChHubTask, done: boolean, lastSeason = false): { text: string; warn: boolean } {
  if (done) return { text: 'Done', warn: false };
  if (noOneLeft(t)) return { text: 'No one left to do this', warn: false };
  if (lastSeason) return { text: `Was due ${t.due ?? ''}`.trim(), warn: false };
  if (t.status === 'overdue') return { text: `Overdue · ${t.due ?? ''}`.trim(), warn: true };
  return { text: t.due ? `Due ${t.due}` : 'No date', warn: false };
}

/** The coach's season at a glance: assignments done of those given, a segment for each task, and how many are late. */
function Summary({ p, rows }: { p: HubNextProps; rows: ChHubTask[] }) {
  const f = p.figures;
  if (!f) return null;
  const total = f.done + f.left;
  const line = untouchedLine(f);
  return (
    <HubCard id="ch-hn-board" label="This season’s tasks" className="ch-ws-sum ch-br-frame">
      <p>
        <b className="ch-num">{f.done}</b> <span className="ch-num">of {total} done this season</span>
      </p>
      {total > 0 ? (
        <span className="ch-ws-sum__bar" aria-hidden="true">
          {rows.map((t) => (
            <i key={t.id}>
              <i style={{ transform: `scaleX(${t.done?.[1] ? t.done[0] / t.done[1] : 0})` }} />
            </i>
          ))}
        </span>
      ) : null}
      {f.overdue ? <p className="ch-ws-late ch-num">{f.overdue} late</p> : null}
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
      {categoryWord(t.category) ? <span className="ch-hn-k">{categoryWord(t.category)}</span> : null}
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
  /** In Done by everyone: the title and the count are enough until it is opened. */
  brief?: boolean;
  open: boolean;
  onOpen: () => void;
}

function CoachRow({ t, p, names, lastSeason, brief, open, onOpen }: CoachRowProps) {
  const done = p.taskDone(t);
  const due = dueWords(t, done, lastSeason);
  const nobody = noOneLeft(t);
  const line = taskLine(t);
  const row = useTaskFocus(t, p);
  const provisional = isProvisional(t.id);
  return (
    <PresenceRow as="div" ref={row} className={'ch-hn-trow' + (open ? ' is-open' : '')}>
      <button data-ctl="CTL-P010-094" type="button" className="ch-hn-row" aria-expanded={open} onClick={onOpen}>
        <IconSeat icon={categoryIcon(t.category)} quiet={done} />
        <span className="ch-hn-row__b">
          <b>{t.title}</b>
          {brief ? (
            <span className="ch-num">{`Done by all ${t.done?.[1] ?? ''}`}</span>
          ) : provisional ? (
            <Assigning />
          ) : (
            <span className="ch-ws-task__sub">
              {/* What it is for keeps to one line here; opening the row shows all the coach wrote. */}
              {line ? <span className="ch-hn-1line">{line}</span> : null}
              <span className={due.warn ? 'is-warn' : undefined}>{due.text}</span>
            </span>
          )}
        </span>
        {t.done && !nobody && !brief ? (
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
              {p.onDeleteTask && !provisional ? (
                <Button data-ctl="CTL-P010-095" size="sm" variant="ghost" leftIcon={Trash2} onClick={() => p.onDeleteTask!(t)}>
                  Delete task
                </Button>
              ) : null}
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

/** How far a player has got through everything assigned this season. */
function PlayerProgress({ rows, done, late }: { rows: ChHubTask[]; done: number; late: number }) {
  if (!rows.length) return null;
  return (
    <HubCard id="ch-hd-progress" label="Your tasks this season" className="ch-ws-sum ch-br-frame">
      <p>
        <b className="ch-num">{done}</b> <span className="ch-num">of {rows.length} done this season</span>
      </p>
      <span className="ch-sl-meter" aria-hidden="true">
        <i style={{ width: `${(done / rows.length) * 100}%` }} />
      </span>
      {late ? <p className="ch-ws-late ch-num">{late} late</p> : null}
    </HubCard>
  );
}

export function HubTasks({ p }: { p: HubNextProps }) {
  const coach = p.data.role === 'coach';
  const [open, setOpen] = useState<string | null>(p.taskToFocus);
  // A task named while this list is on screen (Waiting on, above it) opens too.
  const [asked, setAsked] = useState(p.taskToFocus);
  if (p.taskToFocus !== asked) {
    setAsked(p.taskToFocus);
    if (p.taskToFocus) setOpen(p.taskToFocus);
  }
  const notice = p.taskGone ? (
    <InlineNotice code="CH-10390" title="That task was removed" body={coach ? 'It’s no longer on the team’s list.' : 'It’s no longer on your list.'} />
  ) : null;
  const waiting = coach ? waitingOn(p.data.ledger) : null;
  // Replies and sign offs stand on their own: they show with no tasks, and when the tasks did not load.
  const others = coach ? waiting?.rows.length ? <WaitingOn waiting={waiting} id="ch-hd-waiting" onOpenItem={p.openItem} /> : null : <AlsoWaiting p={p} />;
  const owes = coach ? false : !!(p.queue && p.queue.left);
  if (p.data.tasks.error) {
    return (
      <div className="ch-hn-stack">
        <HubFailed title="Tasks" id="ch-hn-tasks" code="CH-10203" what="tasks" covered={p.covered} />
        {others}
      </div>
    );
  }
  const rows = p.tasks.rows;
  const older = p.tasks.older ?? [];
  if (!rows.length && !older.length) {
    return (
      <div className="ch-hn-stack ch-br-empty">
        {notice}
        {others}
        <EmptyState
          size="page"
          icon={ClipboardList}
          next={coach ? 'page' : 'none'} // #2922: a coach assigns from beside the card; a player's coaches assign
          code="CH-10303"
          shape="rows"
          shapeCount={3}
          title={coach || owes ? 'No tasks right now' : 'Nothing to do'}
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
    const row = (t: ChHubTask, lastSeason = false, brief = false) => (
      <CoachRow key={t.id} t={t} p={p} names={names.get(t.id)} lastSeason={lastSeason} brief={brief} open={open === t.id} onOpen={() => setOpen(open === t.id ? null : t.id)} />
    );
    const finished = (t: ChHubTask) => !!t.done && !noOneLeft(t) && p.taskDone(t);
    const openRows = rows.filter((t) => !finished(t));
    const doneRows = rows.filter(finished);
    return (
      <div className="ch-hn-stack">
        {notice}
        <Summary p={p} rows={rows.filter((t) => !noOneLeft(t))} />
        {waiting ? <WaitingOn waiting={waiting} id="ch-hd-waiting" onOpenItem={p.openItem} /> : null}
        <HubCard id="ch-hn-tasklist" title="Open tasks" className="ch-ws-tasks" aside={openRows.length ? <span className="ch-hn-aside ch-num">{openRows.length}</span> : null}>
          {openRows.length ? (
            <ListPresence>{openRows.map((t) => row(t))}</ListPresence>
          ) : rows.length ? (
            <HubQuiet icon={CircleCheck}>{p.tasks.total != null && p.tasks.total > loaded ? 'Everyone has done the tasks shown here.' : 'Everyone has done every task this season.'}</HubQuiet>
          ) : (
            <HubQuiet icon={ClipboardList}>No tasks this season yet.</HubQuiet>
          )}
        </HubCard>
        {doneRows.length > 0 && (
          <HubCard title="Done by everyone" id="ch-hd-donebyall" aside={<span className="ch-hn-aside ch-num">{doneRows.length}</span>}>
            <ListPresence>{doneRows.map((t) => row(t, false, true))}</ListPresence>
          </HubCard>
        )}
        {older.length > 0 && (
          <HubCard title="From last season" id="ch-hn-older">
            <ListPresence>{older.map((t) => row(t, true))}</ListPresence>
          </HubCard>
        )}
        {p.tasks.total != null && p.tasks.total > loaded ? (
          <p className="ch-ws-note ch-num">
            <span>
              {loaded} of {p.tasks.total}
            </span>{' '}
            shown
          </p>
        ) : null}
        <p className="ch-ws-note">Tasks you assign land on each player’s calendar as a deadline.</p>
      </div>
    );
  }
  const rank = (t: ChHubTask) => (t.status === 'overdue' ? 0 : 1);
  const todo = rows.filter((t) => !p.taskDone(t)).sort((a, b) => rank(a) - rank(b) || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'));
  const done = rows.filter((t) => p.taskDone(t));
  return (
    <div className="ch-hn-stack">
      {notice}
      <PlayerProgress rows={rows} done={done.length} late={todo.filter((t) => t.status === 'overdue').length} />
      <HubCard title="To do" id="ch-hn-todo" level={2} aside={todo.length ? <span className="ch-hn-aside ch-num">{todo.length}</span> : null}>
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
      <AlsoWaiting p={p} />
      {done.length > 0 && (
        <HubCard title="Done" id="ch-hn-done">
          <ListPresence>
            {done.map((t) => (
              <PlayerRow key={t.id} t={t} p={p} />
            ))}
          </ListPresence>
        </HubCard>
      )}
    </div>
  );
}
