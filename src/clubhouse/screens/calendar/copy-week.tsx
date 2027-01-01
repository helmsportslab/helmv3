'use client';

import { plural } from '../../lib/plural';
import { CalendarDays } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { copyGolfEventsToNextWeek, type CopyWeekResult } from '@/app/golf/actions/calendar-events';
import { Button } from '../../ui/Button';
import { Checkbox } from '../../ui/Checkbox';
import { Modal } from '../../ui/Modal';
import { Switch } from '../../ui/Switch';
import { DiscardAsk, useDiscardGuard } from '../../ui/DiscardAsk';
import { SaveFailed, usePopupSave } from './save-failed';
import { useChClock } from '../../lib/use-clock';
import { addDays, dayNum, dowOf, rangeLabel, weekDates, type ChCalEvent, type ChCalPerson } from './model';
import { loadOf } from './panel-model';
import { Part, WeekLoad } from './panel-widgets';
import { copyClashes, copyRows, copyWeeksLine } from './copy-week-model';

/**
 * CAL-3 (owner pick, 2026-12-03): More › Copy a week. One sheet makes next week from the week on show: its events listed
 * with practices ticked and meetings not, rounds, trips and a series' days listed but not tickable, and a clash said in
 * words where a copy lands. One action, "Publish 3 events", through `copyGolfEventsToNextWeek`, which tells no one
 * unless the coach turns on "Tell invited players". A part that fails names what didn't publish; Retry sends the same
 * copies again, and those already made come back as made (each copy's id is fixed), so nothing is published twice.
 * While a part has failed the sheet stays on its own week, so the page waits to go to the new week until the sheet closes:
 * moving behind it would swap its rows for next week's, and Publish would then copy those a week further.
 */
export function CopyWeekSheet({
  open,
  onClose,
  onDone,
  weekStart,
  events,
  people,
  range,
}: {
  open: boolean;
  onClose: () => void;
  /** After a copy lands (wholly or in part): the first day of the week it made. */
  onDone: (nextWeek: string) => void;
  weekStart: string;
  events: ChCalEvent[];
  people: Map<string, ChCalPerson>;
  /** The days the page has read: clashes are checked only when the whole next week is among them. */
  range: { from: string; to: string };
}) {
  const clock = useChClock();
  const rows = useMemo(() => copyRows(events, weekStart), [events, weekStart]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [notify, setNotify] = useState(false);
  // The ticks as the sheet opened: a teammate's change to the week behind it is not a change made here.
  const [seeded, setSeeded] = useState<Set<string>>(picked);
  useEffect(() => {
    if (!open) return;
    const start = new Set(rows.filter((r) => r.on).map((r) => r.e.id));
    setPicked(start);
    setSeeded(start);
    setNotify(false);
    // Only when the sheet opens: a refresh behind it must not undo the coach's ticks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, weekStart]);
  const chosen = rows.filter((r) => r.can && picked.has(r.e.id)).map((r) => r.e);
  const next = addDays(weekStart, 7);
  const checked = range.from <= next && range.to >= addDays(next, 6);
  const clashes = useMemo(() => (checked ? copyClashes(events, chosen, people) : new Map<string, string>()), [checked, events, chosen, people]);
  const n = chosen.length;
  const landing = useMemo(() => {
    const on = new Map<string, number>();
    // An event over several days lands on each of them.
    for (const e of chosen) for (let d = e.span?.from ?? e.date; d <= (e.span?.to ?? e.date); d = addDays(d, 1)) on.set(addDays(d, 7), (on.get(addDays(d, 7)) ?? 0) + 1);
    return on;
  }, [chosen]);
  const noun = (k: number) => plural(k, 'event');
  // The week a partial copy made, owed to the page once the sheet closes (a whole copy goes there at once).
  const landed = useRef<string | null>(null);
  // A toast's Try again can run after the sheet has closed; then nothing holds the page back.
  const isOpen = useRef(open);
  useEffect(() => {
    isOpen.current = open;
  }, [open]);
  const close = () => {
    const week = landed.current;
    landed.current = null;
    onClose();
    if (week) onDone(week);
  };
  const dirty = notify || picked.size !== seeded.size || [...seeded].some((id) => !picked.has(id));

  const publish = usePopupSave(
    'calendar.copyWeek',
    async (ids: string[], tell: boolean): Promise<CopyWeekResult> => {
      const res = await copyGolfEventsToNextWeek({ fromWeek: weekStart, sourceIds: ids, notify: tell });
      // A part that landed is real, so the page goes to the new week either way: at once when the whole copy landed, and
      // when the sheet closes when a part failed, so the open sheet keeps this week's rows for Publish to retry.
      const made = !!res.data?.items.some((i) => i.status === 'published');
      if (res.success || !isOpen.current) {
        const week = made ? next : landed.current;
        landed.current = null;
        if (week) onDone(week);
      } else if (made) {
        landed.current = next;
      }
      return res;
    },
    (ids: string[]) => ({ done: `${noun(ids.length)} published`, failed: 'Couldn’t copy the week', hint: 'Nothing was published. Try again.', code: 'CH-6025' }),
    { open, refine: (result, copy) => {
      const items = (result.data as { items?: Array<{ status: string }> } | undefined)?.items ?? [];
      const made = items.filter((i) => i.status === 'published').length;
      const skipped = items.filter((i) => i.status === 'skipped').length;
      if (result.success) return { ...copy, done: `${noun(made)} published${skipped ? ` · ${skipped} left out` : ''}` };
      // Some published: say which didn't, and that Retry sends only what's missing.
      if (made) return { ...copy, failed: `${noun(made)} published`, hint: `${result.error ?? 'Some didn’t publish.'} Try again for the rest.` };
      return copy;
    } },
  );

  // Ticks changed and not published are asked about first; a copy on its way, or partly made, closes as it always has.
  const guard = useDiscardGuard({ open, dirty: dirty && !publish.pending && landed.current === null, onClose: close });

  return (
    <>
    <Modal
      open={guard.formOpen}
      onClose={guard.requestClose}
      width={800}
      head="large"
      className="ch-ed-form ch-ed-form--copy"
      title="Copy a week"
      description={copyWeeksLine(weekStart)}
      footer={
        <>
          <SaveFailed failure={publish.failure} />
          <Button data-ctl="CTL-P006-176" variant="ghost" onClick={guard.requestClose}>
            Cancel
          </Button>
          <Button data-ctl="CTL-P006-177"
            variant="primary"
            busy={publish.pending}
            disabled={!n}
            onClick={() => {
              // The key is off with nothing chosen; a refusal would be silent anyway (Article XX).
              if (!n) return;
              void publish.run(chosen.map((e) => e.id), notify).then((r) => {
                if (r.success) onClose();
              });
            }}
          >
            {publish.pending ? 'Publishing…' : n ? `Publish ${noun(n)}` : 'Choose events to copy'}
          </Button>
        </>
      }
    >
      <div className="ch-copy">
        {checked && rows.length > 0 && (
          <Part icon={CalendarDays} title="Next week, with the copies" meta={n ? <><i className="ch-pw-landing" aria-hidden="true" />{n} landing</> : undefined}>
            <WeekLoad days={loadOf(events, weekDates(next))} landing={landing} label="Next week" />
          </Part>
        )}
        {rows.length === 0 ? (
          <p className="ch-copy__empty">Nothing on this week to copy. Classes, busy time and cancelled events stay where they are.</p>
        ) : (
          <ul className="ch-copy__list" aria-label="Events this week">
            {rows.map(({ e, can, why }) => {
              const clash = can && picked.has(e.id) ? clashes.get(e.id) : undefined;
              const note = why ?? clash;
              return (
                <li key={e.id} className="ch-copy__row">
                  <Checkbox
                    checked={can && picked.has(e.id)}
                    disabled={!can}
                    describedBy={note ? `ch-copy-note-${e.id}` : undefined}
                    onChange={(on) =>
                      setPicked((cur) => {
                        const s = new Set(cur);
                        if (on) s.add(e.id);
                        else s.delete(e.id);
                        return s;
                      })
                    }
                  >
                    <span className="ch-copy__what">
                      <span className="ch-copy__title">{e.title}</span>
                      <span className="ch-copy__when ch-num">
                        {dowOf(e.date)} {dayNum(e.date)} · {rangeLabel(e, clock)}
                      </span>
                      {note && (
                        <span id={`ch-copy-note-${e.id}`} className={'ch-copy__note' + (clash ? ' is-clash' : '')}>
                          {note}
                        </span>
                      )}
                    </span>
                  </Checkbox>
                </li>
              );
            })}
          </ul>
        )}
        {!checked && rows.length > 0 && <p className="ch-copy__foot">Next week isn’t loaded here, so clashes aren’t checked. Each event’s editor checks them.</p>}
        <div className="ch-copy__tell">
          <Switch checked={notify} onChange={setNotify} label="Tell invited players" />
          <p className="ch-copy__foot">Only events that ask players to accept send invitations. Off, the copies appear on players’ calendars without a notice.</p>
        </div>
      </div>
    </Modal>
    <DiscardAsk guard={guard} />
    </>
  );
}
