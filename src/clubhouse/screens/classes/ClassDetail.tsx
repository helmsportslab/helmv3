'use client';

import { Bus, CalendarDays, Flag, Pencil, RotateCw, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  calendarGap,
  conflictsOf,
  daysLabel,
  eventLabel,
  inTerm,
  longDay,
  meetsOn,
  shortDay,
  tabParts,
  termWindow,
  timeLabel,
  timeRange,
  toMinutes,
  type ChClass,
  type ChClassesPage,
  type ChTeamEvent,
  type ChTerm,
  type ChWeek,
} from '../../data/classes-shape';
import { meetingsLeft, type ChTripClasses } from '../../data/classes-week';
import { useChClock } from '../../lib/use-clock';
import { Button } from '../../ui/Button';
import { refetchMyClassDay, useMyClassDay } from '../../lib/use-class-day';
import { useAction } from '../../lib/use-action';
import { ClassStatusDetail } from './ClassStatusDetail';
import { ExamSheet } from './ExamSheet';
import { examsOfClass } from './exam-form';
import { RemoveExamAsk, useExams } from './exams';
import type { ChClassStatusWrites, ChExam } from './class-status-writes';
import { Icon } from '../../ui/Icon';
import { GroupList, GroupRow } from '../../ui/GroupList';
import { Modal } from '../../ui/Modal';
import { Tile } from '../../ui/Tile';
import { TYPE_ICON } from '../calendar/type-icon';
import { plural } from '../../lib/plural';

/**
 * One class (classes.jsx `Detail`): when and where it meets, its next
 * meetings, and Edit and Remove. The board's grade, next deadline and "share
 * with coach" switch have no source in `golf_player_classes`, so they aren't
 * drawn (docs/clubhouse/phone/classes.md, gaps).
 */
export function ClassDetail({
  c,
  classes = [],
  todayIso,
  term,
  teamTerms,
  week,
  unsynced,
  syncing,
  onClose,
  onEdit,
  onRemove,
  onRetrySync,
  statusWrites,
  onStatusEnabled,
  returnTo,
  trips = [],
  minute = 0,
  onExams,
  startExam = false,
  onExamStarted,
}: {
  /** Opened to add an exam: the exam form comes up at once, over the class. */
  startExam?: boolean;
  onExamStarted?: () => void;
  /** The stretches the team is away this term, with the classes that meet then. */
  trips?: readonly ChTripClasses[];
  /** Now, in minutes after midnight on the team's clock. */
  minute?: number;
  /** An exam was added or removed here: the page's own list reads again. */
  onExams?: () => void;
  c: ChClass | null;
  /** All the player's classes: an exam goes to the one its name fits best. */
  classes?: readonly ChClass[];
  todayIso: string;
  term: ChTerm;
  teamTerms?: ChClassesPage['teamTerms'];
  week: ChWeek;
  unsynced: boolean;
  syncing: boolean;
  onClose: () => void;
  onEdit: (c: ChClass) => void;
  onRemove: (c: ChClass) => void;
  onRetrySync: (c: ChClass) => void;
  /** P-10: the player's class status writes. Absent (preview, tests) draws nothing new. */
  statusWrites?: ChClassStatusWrites;
  onStatusEnabled?: (classId: string, enabled: boolean) => void;
  /** Where focus goes when what opened the sheet is gone (an exam sheet came between). */
  returnTo?: () => HTMLElement | null;
}) {
  const hours = useChClock();
  // P-10: the class's status switch and its exams, with the writes given.
  const aware = !!statusWrites;
  const { day: myDay } = useMyClassDay({ enabled: aware });
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<ChExam | null>(null);
  const [enabledOverride, setEnabledOverride] = useState<boolean | null>(null);
  const classId = c?.id ?? null;
  const { exams, failed: examsFailed, loading: examsLoading, reload: reloadExams } = useExams(statusWrites, todayIso, aware && !!classId);
  useEffect(() => setEnabledOverride(null), [classId]);
  useEffect(() => {
    if (!startExam || !classId) return;
    setAdding(true);
    onExamStarted?.();
  }, [startExam, classId, onExamStarted]);
  const setEnabled = useAction(
    'classes.statusEnabled',
    (id: string, on: boolean) => statusWrites!.setClassStatusEnabled(id, on),
    { done: '', failed: 'Couldn’t change class status for this class', hint: 'Nothing was changed. Try again.', code: 'CH-12074' },
  );
  const addExam = useAction('classes.addExam', (v: Parameters<ChClassStatusWrites['addExam']>[0]) => statusWrites!.addExam(v), {
    done: '',
    failed: 'Couldn’t add the exam',
    hint: 'Nothing was changed. Try again.',
    code: 'CH-12075',
  });
  const left = c ? meetingsLeft(c, term, todayIso, minute) : null;
  const missed = c ? trips.flatMap((t) => t.hits.filter((h) => h.c.id === c.id).map((h) => ({ t, dates: h.dates }))) : [];
  const mine2 = c ? examsOfClass(exams, c, classes) : [];
  const meets = (x: ChClass, day: string) => meetsOn(x, day, term, teamTerms);
  const mine = c && !week.error ? conflictsOf([c], week.events, week.dates, meets) : [];
  // A class that isn't on the calendar (no days, or no full time) has no meetings to list.
  const gap = c ? calendarGap(c) : null;
  const thisWeek = c && !gap ? week.dates.filter((d) => meets(c, d)) : [];
  const own = c ? (inTerm(c, term) ? term : termWindow(c.semester ?? '', teamTerms)) : null;
  // Why there is nothing this week: its term is still to come or over, else a break or a day it doesn't meet.
  const none = own && own.start > week.dates[6]! ? `Classes start ${shortDay(own.start)}.` : own && own.end < week.dates[0]! ? `Classes ended ${shortDay(own.end)}.` : 'This class doesn’t meet this week.';
  return (
    <>
    <Modal
      head="large"
      open={!!c && !adding && !removing}
      fallbackFocus={returnTo}
      onClose={onClose}
      detent={0.9}
      title={c ? [tabParts(c).top, tabParts(c).bottom].filter(Boolean).join(' ') : ''}
      description={undefined}
      width={460}
      footer={
        c && (
          <>
            <Button data-ctl="CTL-P012-001"
              variant="ghost"
              className="ch-cl-danger"
              onClick={() => onRemove(c)}
            >
              Remove
            </Button>
            <Button data-ctl="CTL-P012-002" variant="primary" leftIcon={Pencil} onClick={() => onEdit(c)}>
              Edit class
            </Button>
          </>
        )
      }
    >
      {c && (
        <div className="ch-cl-detail">
          {unsynced && (
            <div className="ch-cl-clash">
              <Icon icon={TriangleAlert} size={15} />
              <span>
                <b>Not on your calendar</b>
                The last sync failed, so your coach won’t see this class on the team calendar yet.
              </span>
              <Button data-ctl="CTL-P012-003" size="sm" leftIcon={RotateCw} busy={syncing} onClick={() => onRetrySync(c)}>
                {syncing ? 'Syncing…' : 'Retry sync'}
              </Button>
            </div>
          )}
          <div className={`ch-cl-dhero ch-cl-t-${c.tone}`}>
            <b className="ch-cl-dhero__n">{c.name}</b>
            {c.instructor && <em>{c.instructor}</em>}
            {left?.next && (
              <span className="ch-cl-dhero__next">
                <span>
                  {left.next === todayIso && (toMinutes(c.start) ?? 1440) <= minute ? 'On now, until' : left.next === todayIso ? 'Next today' : `Next ${longDay(left.next)}`}{' '}
                  <b className="ch-num">{timeLabel(left.next === todayIso && (toMinutes(c.start) ?? 1440) <= minute ? c.end : c.start, hours)}</b>
                </span>{' '}
                <span>
                  {left.left === 1 ? 'Meeting left' : 'Meetings left'} <b className="ch-num">{left.left}</b>
                </span>
              </span>
            )}
          </div>
          <dl className="ch-cl-facts is-grid">
            {([
              ['Meets', daysLabel(c.days) || '—'],
              ['Time', timeRange(c.start, c.end, hours) ?? '—'],
              ['Room', c.location ?? '—'],
              ...(c.credits != null ? [['Credits', String(c.credits)]] : []),
            ] as Array<[string, string]>).map(([k, val]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{val}</dd>
              </div>
            ))}
            {c.notes && (
              <div className="is-wide">
                <dt>Notes</dt>
                <dd>{c.notes}</dd>
              </div>
            )}
          </dl>
          {missed.length > 0 && (
            <Tile level={3} icon={Flag} title="Meets during golf" meta={plural(missed.reduce((n, m) => n + m.dates.length, 0), 'meeting')} flush>
              <GroupList inset="var(--ch-tile-inset)">
                {missed.map(({ t, dates }) => (
                  <GroupRow key={t.key} className="ch-cl-wk">
                    <span>
                      <b>{eventLabel(t.trip)}</b>
                      <span className="ch-num">{dates.map(longDay).join(' · ')}</span>
                    </span>
                  </GroupRow>
                ))}
              </GroupList>
            </Tile>
          )}
          <Tile level={3} icon={CalendarDays} title="This week" meta={plural(thisWeek.length, 'meeting')} flush>
            {thisWeek.length > 0 ? (
              <GroupList inset="var(--ch-tile-inset)">
                {thisWeek.map((d) => {
                  const over = mine.find((x) => x.date === d);
                  return (
                    <GroupRow key={d} className="ch-cl-wk">
                      <span>
                        <b className="ch-num">{longDay(d)}</b>
                        <span className="ch-num">{timeRange(c.start, c.end, hours) ?? '—'}</span>
                      </span>
                      {over && <OverChip event={over.event} />}
                    </GroupRow>
                  );
                })}
              </GroupList>
            ) : (
              <p className="ch-cl-tilefoot">{gap ? 'Add its days and times to see its meetings.' : none}</p>
            )}
            {week.error && <p className="ch-cl-tilefoot">Practice and travel didn’t load, so overlaps can’t be shown.</p>}
          </Tile>
          {aware && c && (
            <ClassStatusDetail
              enabled={enabledOverride ?? c.statusEnabled !== false}
              busy={setEnabled.pending}
              exams={mine2}
              examsFailed={examsFailed}
              examsLoading={examsLoading}
              onRetryExams={() => void reloadExams()}
              onToggle={(next) => {
                setEnabledOverride(next);
                void setEnabled.run(c.id, next).then(async (r) => {
                  if (r.success) {
                    onStatusEnabled?.(c.id, next);
                    await refetchMyClassDay();
                  }
                  setEnabledOverride(null);
                });
              }}
              onAddExam={() => setAdding(true)}
              onRemoveExam={setRemoving}
            />
          )}
        </div>
      )}
    </Modal>
    {aware && (
      <>
        <ExamSheet
          open={adding}
          onClose={() => setAdding(false)}
          c={c}
          term={myDay?.term ?? null}
          today={todayIso}
          pending={addExam.pending}
          onAdd={(v) => {
            void addExam.run(v).then(async (r) => {
              if (!r.success) return;
              setAdding(false);
              onExams?.();
              await reloadExams();
              await refetchMyClassDay();
            });
          }}
        />
        <RemoveExamAsk
          exam={removing}
          writes={statusWrites!}
          onClose={() => setRemoving(null)}
          onRemoved={async () => {
            onExams?.();
            await reloadExams();
            await refetchMyClassDay();
          }}
        />
      </>
    )}
    </>
  );
}

/** What a meeting runs into: a bus only for travel, else the event by its own name and icon (RD-024 I-12). */
function OverChip({ event }: { event: ChTeamEvent }) {
  const travel = event.type === 'travel';
  return (
    <span className="ch-cl-chip is-warn">
      <Icon icon={travel ? Bus : (TYPE_ICON[event.type as keyof typeof TYPE_ICON] ?? CalendarDays)} size={12} />
      <span>{travel ? 'Travel' : eventLabel(event)}</span>
    </span>
  );
}
