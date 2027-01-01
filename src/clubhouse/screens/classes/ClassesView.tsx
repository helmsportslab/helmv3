'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Ellipsis, GraduationCap, Plus, Trash2, TriangleAlert, Upload, UserRoundCheck } from 'lucide-react';
import { clashLines, classClashes, classNameOf, conflictsOf, daysLabel, groupConflicts, importKey, inOwnTerm, meetsOn, orderClasses, sameTerm, shortDay, splitByTerm, syncStartFor, termNamer, termUnderWay, toChClass, zonedParts, type ChClass, type ChClassesPage, type ChClassInput, type ChClassRow, type ChImportRow } from '../../data/classes-shape';
import { chTrail } from '../../lib/track';
import { friendlyReason, normalise, useAction, type ServerResult } from '../../lib/use-action';
import { refetchMyClassDay } from '../../lib/use-class-day';
import { useChPhone } from '../../lib/use-phone';
import { PhoneTop } from '../../shell/phone-chrome';
import { PhoneIconAction } from '../../ui/PhoneBar';
import { Button, IconButton } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Menu } from '../../ui/Menu';
import { Modal } from '../../ui/Modal';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { ClassDetail } from './ClassDetail';
import { ClassStatusPanel } from './ClassStatusPanel';
import type { ChClassStatusWrites } from './class-status-writes';
import { ClassForm } from './ClassForm';
import { ImportSchedule, notAddedLine, type ChImported } from './ImportSchedule';
import { ExamsTile, LeftLine, NextUp, OpenTile, TripsTile, WeekTile } from './ClassesWeek';
import { useExams } from './exams';
import { useNow } from '../../lib/use-now';
import { comingUp, daysAhead, isAway, meetingsLeft, termWeeks, tripClasses, weekGrid, weekShown, type ChTrip } from '../../data/classes-week';
import { ClassCard, CoachNote, SyncStatus, timetableDays } from './parts';
import { noteOwn, withOwnChanges, type OwnChanges } from './own-changes';
import { newClassId, type ChClassesWrites, type ChRemoveAllData, type ChSyncFrom } from './writes';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { chScrollIntoView } from '../../lib/smooth-scroll';
import { plural, pluralWord } from '../../lib/plural';
import { LargeTitle, LargeTitleContext } from '../../ui/LargeTitle';
import { MenuSheet } from '../../ui/ContextMenu';
import { useDeepLinkSheet } from '../../shell/use-deep-link-sheet';
import { useHomeDayRollover } from '../home/use-day-rollover';
import { Tile } from '../../ui/Tile';
import { PageRefreshNotice, RefreshNotice } from '../../ui/RefreshNotice';
import { EmptyState } from '../../ui/States';
import { OverlapsCardCrh, TermCard, TodayCard } from './ClassesCrh';
import { ListPresence } from '../../ui/ListPresence';
import { useToast } from '../../ui/Toast';

const NO_TRIPS: readonly ChTrip[] = [];
const label = (c: { code: string; name: string }) => c.code || c.name;

/**
 * Classes (P012) for the player (design/handoff/Player - Classes.html,
 * classes.jsx `ClassesPage`; spec docs/clubhouse/phone/classes.md). The term at
 * a glance, every class as a card, this week's overlaps with the team, and the
 * sheets to add, edit, import and remove.
 *
 * Every write goes through `useAction`. Saving a class and putting it on the
 * calendar are two actions on purpose: a failed sync's Retry syncs, and never
 * inserts the class a second time. Everything that follows a write (the list, the
 * open sheet) happens inside the action, so a toast's Retry finishes it too. The
 * sync is started by the save but not waited on: it is its own action, with its
 * own Retry, and the sheet must not stay locked, nor "Still saving" fire, for a
 * save that is done.
 */
/** A remove whose calendar part landed and whose row delete did not (writes.remove). */
const offCalendar = (r: { success?: boolean; data?: unknown }) => !r.success && (r.data as { offCalendar?: boolean } | undefined)?.offCalendar === true;

export function ClassesView({ data, writes, statusWrites }: { data: ChClassesPage; writes: ChClassesWrites; /** P-10: the Class status panel's writes; absent (the preview) draws no panel. */ statusWrites?: ChClassStatusWrites }) {
  const reduced = useChReducedMotion();
  const phone = useChPhone();
  const [addMenu, setAddMenu] = useState(false);
  const [classes, setClasses] = useState(data.classes.list);
  // The classes missing from the calendar: the ones the load found with no meeting there, and the ones whose sync failed since.
  const [failedSync, setFailedSync] = useState<Set<string>>(() => new Set(data.offCalendar));
  // Of those, the ones with no meeting there at all. Only these take their whole term when nothing says where to start: any other
  // class has meetings already held, and a sync from the term's first day would move them (RD-024 I-11).
  const [unplaced, setUnplaced] = useState<Set<string>>(() => new Set(data.offCalendar));
  // Where each class's last sync that hasn't landed started (an import from next Monday, see `syncStartFor`; a change from today), so a Retry starts where the attempt that failed did.
  const startedFrom = useRef(new Map<string, ChSyncFrom | undefined>());
  // The newest version of each class sent to the calendar. A sync of an older one that lands late proves nothing about the newer.
  const latest = useRef(new Map<string, ChClass>());
  const [openId, setOpenId] = useState<string | null>(null);
  // The class whose exam form opens with it (the Exams card's Add exam).
  const [examFor, setExamFor] = useState<string | null>(null);
  // `id` is the new class's row id, made when the sheet opens: a retry, or a second tap on Add after an answer was lost, reaches the same row.
  const [form, setForm] = useState<{ editing: ChClass | null; id: string } | null>(null);
  // Read as the form closes, when `form` is already empty.
  const lastEdited = useRef<string | null>(null);
  if (form) lastEdited.current = form.editing?.id ?? null;
  const [asking, setAsking] = useState<ChClass | null>(null);
  // "Delete all classes" is asked once for the whole list (CH-12503).
  const [askingAll, setAskingAll] = useState(false);
  // The two lists under this term's classes (CAL-C74): terms that are over wait closed, terms still to come are open.
  const [showing, setShowing] = useState({ past: false, later: true });
  // A list opened by hand fades in; one that is open as the page arrives is just there.
  const [unfolded, setUnfolded] = useState<'past' | 'later' | null>(null);
  const [importing, setImporting] = useState(false);
  // Read when an import lands: the sheet may have been closed while it saved, and then a short message gives the result (RD-024 I-23).
  const importOpen = useRef(false);
  importOpen.current = importing;
  const toast = useToast();
  const [imported, setImported] = useState<ChImported | null>(null);
  // The server sent fresh classes (Try again, or with a calendar write's answer): they win over what this page holds, except over what it has just written.
  const written = useRef<OwnChanges>(new Map());
  useEffect(() => setClasses(withOwnChanges(data.classes.list, written.current)), [data.classes.list]);
  // Added to, never replaced: a class whose new times didn't sync still has its old meetings, and the load can't tell.
  useEffect(() => {
    const add = (prev: Set<string>) => (data.offCalendar?.some((id) => !prev.has(id)) ? new Set([...prev, ...data.offCalendar]) : prev);
    setFailedSync(add);
    setUnplaced(add);
  }, [data.offCalendar]);

  const { term, todayIso } = data;
  const trips: readonly ChTrip[] = data.ahead?.trips ?? NO_TRIPS;
  // The week with the trips Team Hub holds: one with no event of its own is as much in the way of a class as one with.
  const week = useMemo(() => {
    if (data.week.error) return data.week;
    const last = data.week.through ?? data.week.dates.at(-1)!;
    const away = trips.filter((t) => t.startDate <= last && t.endDate >= data.week.dates[0]!);
    const ids = new Set(away.map((t) => t.id));
    return { ...data.week, events: [...data.week.events.filter((e) => !ids.has(e.id)), ...away].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.startMin - b.startMin) };
  }, [data.week, trips]);
  // Now on the team's clock. The server's own minute until the page is live, and a page left open past midnight keeps the old day until it reads again.
  const live = useNow(60_000, { onVisible: true });
  const zoned = live && data.clock ? zonedParts(live.toISOString(), data.clock.tz) : null;
  const minute = zoned ? (zoned.date === todayIso ? zoned.minutes : 1439) : (data.clock?.minute ?? null);
  const { exams, ready: examsReady, failed: examsFailed, loading: examsLoading, reload: reloadExams } = useExams(statusWrites, todayIso, !data.classes.error);
  // A saved row under the page's own name for its term, as the load gives them.
  const termName = useMemo(() => termNamer(term, data.teamTerms), [term, data.teamTerms]);
  const own = (row: ChClassRow) => inOwnTerm(toChClass(row, 'mist'), termName);
  const open = classes.find((c) => c.id === openId) ?? null;
  // One field changed on classes already here (a term tag, the status switch).
  // Its answer can come after another change to the class, or its removal: the class is read as it is now.
  const shownNow = useRef(classes);
  shownNow.current = classes;
  const changeHere = (pick: (c: ChClass) => boolean, over: Partial<ChClass>) => {
    const now = shownNow.current.filter(pick).map((c) => ({ ...c, ...over }));
    noteOwn(written.current, now.map((c) => [c.id, c] as const));
    setClasses((prev) => prev.map((c) => (pick(c) ? { ...c, ...over } : c)));
  };
  // The status card reads the database's own answer for today, so it is asked again when a class is saved, removed or tagged here.
  const readFor = useRef(classes);
  useEffect(() => {
    if (readFor.current === classes) return;
    readFor.current = classes;
    void refetchMyClassDay();
  }, [classes]);
  // A read already on its way may be from before the write that has just landed, so ask after it.
  const askStatusAgain = () => void refetchMyClassDay().then(refetchMyClassDay);
  const flag = (set: typeof setFailedSync, ids: string[], on: boolean) =>
    set((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  const mark = (ids: string[], failed: boolean) => flag(setFailedSync, ids, failed);
  const markUnplaced = (ids: string[], on: boolean) => flag(setUnplaced, ids, on);

  // ── Calendar sync: one action for one class or many (CH-12002) ─────────────
  const syncAction = async (list: ChClass[], starts: Record<string, ChSyncFrom | undefined>): Promise<ServerResult<{ failed: string[]; total: number }>> => {
    const optsOf = (c: ChClass) => starts[c.id];
    // One server call for the whole list when the writes offer it (the live ones do): a schedule of five classes was five calls run one after another.
    const many = writes.syncMany ? await writes.syncMany(list.map((c) => ({ c, opts: optsOf(c) }))) : null;
    const results = many
      ? list.map((c, i) => {
          const r = normalise(many[i] ?? { success: false, error: 'The calendar sync failed.' });
          return { c, ok: r.success, error: r.success ? undefined : r.error };
        })
      : await Promise.all(
          list.map(async (c) => {
            const r = normalise(await writes.sync(c, optsOf(c)));
            return { c, ok: r.success, error: r.success ? undefined : r.error };
          }),
        );
    const landed = results.filter((x) => x.ok && (latest.current.get(x.c.id) ?? x.c) === x.c).map((x) => x.c.id);
    mark(landed, false);
    markUnplaced(landed, false);
    // A start belongs to the change it was made for: once that has landed, a later Re-sync decides again.
    for (const id of landed) startedFrom.current.delete(id);
    // Its "calendar times don't match" line goes once they do.
    if (landed.length) askStatusAgain();
    const bad = results.filter((x) => !x.ok);
    mark(
      bad.map((x) => x.c.id),
      true,
    );
    return bad.length ? { success: false, error: bad[0]!.error, data: { failed: bad.map((x) => label(x.c)), total: list.length } } : { success: true };
  };
  const sync = useAction<[ChClass[], Record<string, ChSyncFrom | undefined>], { failed: string[]; total: number }>(
    'classes.sync',
    syncAction,
    (list: ChClass[]) => ({
      done: '',
      failed: list.length === 1 ? `${label(list[0]!)} is saved, but not on your calendar` : `${list.length} classes are saved, but not all are on your calendar`,
      hint: 'Try again to add it now. If it keeps failing, open the class and save it again.',
      code: 'CH-12002',
    }),
    (res, c) => {
      if (res.success || !res.data?.failed.length) return c;
      const { failed, total } = res.data;
      const why = friendlyReason(res.error);
      return {
        ...c,
        failed: total === 1 ? c.failed : `${failed.length} of ${total} classes are saved, but not on your calendar`,
        hint: `${failed.slice(0, 3).join(', ')}${failed.length > 3 ? ' and more' : ''}${why ? `: ${why}` : '.'}${why && /try again/i.test(why) ? '' : ' Try again.'}`,
      };
    },
  );
  /**
   * Every sync starts here. `starts` says, per class, where on the calendar to start; left out, each class starts where its last
   * attempt that failed did, so a Retry (the header's, a sheet's) repeats what failed and the toast's Retry, which replays these arguments, does too.
   * With nothing to repeat (Re-sync), a class that has meetings on the calendar starts today, and one that never got there takes its whole term.
   * A new class gets its whole term. An edit made once the term has begun starts today and leaves the meetings already held as they were, unless
   * the player says the whole term changes (CAL-C77) or the class never reached the calendar.
   *
   * A refusal never reached the sync, so those classes still aren't on the calendar: offline (CH-1903), or busy, which `useAction` returns
   * with no toast when another sync is running (a class saved while an import is still being put on the calendar). Either way the class
   * is flagged and the header offers Retry sync, so a saved class never quietly stays off the calendar.
   */
  const syncClasses = async (list: ChClass[], starts?: Record<string, ChSyncFrom | undefined>) => {
    const fresh = (c: ChClass): ChSyncFrom | undefined => (!unplaced.has(c.id) && termUnderWay(c.semester, term, todayIso, data.teamTerms) ? { keepBefore: todayIso } : undefined);
    const from = starts ?? Object.fromEntries(list.map((c) => [c.id, startedFrom.current.has(c.id) ? startedFrom.current.get(c.id) : fresh(c)]));
    for (const c of list) {
      startedFrom.current.set(c.id, from[c.id]);
      latest.current.set(c.id, c);
    }
    const r = await sync.run(list, from);
    if (!r.success && (r.error === 'offline' || r.error === 'busy'))
      mark(
        list.map((c) => c.id),
        true,
      );
    return r;
  };

  // ── Save a class (CH-12001) ────────────────────────────────────────────────
  const saveAction = async (input: ChClassInput, editing: ChClass | null, newId: string, wholeTerm: boolean) => {
    const res = await writes.save(input, editing, newId);
    const r = normalise(res);
    if (r.success && r.data?.row) {
      const saved = own(r.data.row);
      noteOwn(written.current, [[saved.id, saved]]);
      setClasses((prev) => orderClasses(editing ? prev.map((c) => (c.id === saved.id ? saved : c)) : [...prev, saved]));
      // A save that answers late must not close a form opened since.
      setForm((f) => (f && (editing ? f.editing?.id === editing.id : f.id === newId) ? null : f));
      // The class exists now. Putting it on the calendar is its own action, so its Retry never repeats the insert, and it isn't waited on:
      // the sheet is free and "Class added" shows while the calendar is still being told (the header says so, CH-12403).
      if (!editing) markUnplaced([saved.id], true);
      // A whole-term change still waiting to reach the calendar stays one, whatever is edited after it.
      const wholePending = startedFrom.current.has(saved.id) && startedFrom.current.get(saved.id) === undefined;
      const fromToday = !!editing && !wholeTerm && !wholePending && !unplaced.has(saved.id) && sameTerm(saved.semester || term.label, editing.semester || term.label) && termUnderWay(saved.semester, term, todayIso, data.teamTerms);
      void syncClasses([saved], fromToday ? { [saved.id]: { keepBefore: todayIso } } : {});
    }
    return res;
  };
  const save = useAction('classes.save', saveAction, (input: ChClassInput, editing: ChClass | null) => ({
    done: editing ? 'Class updated' : 'Class added',
    failed: `Couldn’t ${editing ? 'update' : 'add'} ${label({ code: input.code, name: input.name })}`,
    hint: 'Nothing was changed. Try again.',
    code: 'CH-12001',
  }));

  // ── Remove a class (CH-12003) ──────────────────────────────────────────────
  const removeAction = async (c: ChClass) => {
    const res = await writes.remove(c.id);
    // Off the calendar but still saved: flag it (Retry sync puts it back; Remove again finishes the job).
    if (offCalendar(res)) {
      mark([c.id], true);
      markUnplaced([c.id], true);
      startedFrom.current.delete(c.id);
    }
    if (normalise(res).success) {
      noteOwn(written.current, [[c.id, null]]);
      setClasses((prev) => prev.filter((x) => x.id !== c.id));
      askStatusAgain();
      mark([c.id], false);
      startedFrom.current.delete(c.id);
      setAsking((a) => (a?.id === c.id ? null : a));
      setOpenId((id) => (id === c.id ? null : id));
    }
    return res;
  };
  const remove = useAction('classes.remove', removeAction, (c: ChClass) => ({
    done: `${label(c)} removed`,
    failed: `Couldn’t remove ${label(c)}`,
    hint: 'It is still on your schedule and your calendar. Try again.',
    code: 'CH-12003',
    destructive: true,
  }));

  // ── Delete all classes (CH-12005, CH-12006) ────────────────────────────────
  // The calendar first for every class, then the rows of those that came off it. Whatever the answer says is gone leaves the page, even when the
  // rest failed, so the list never shows a class the server has deleted (and the question's count is what is left). A class that is off the
  // calendar but still saved is flagged, as a single remove flags it. A Retry repeats the same ids: a class already gone counts as removed.
  const removeAllAction = async (ids: string[]) => {
    const res = await writes.removeAll(ids);
    const data = res.data;
    if (data) {
      const gone = new Set(data.removed);
      if (gone.size) {
        noteOwn(written.current, data.removed.map((id) => [id, null] as const));
        setClasses((prev) => prev.filter((x) => !gone.has(x.id)));
        askStatusAgain();
        mark(data.removed, false);
        for (const id of data.removed) startedFrom.current.delete(id);
        setOpenId((id) => (id && gone.has(id) ? null : id));
      }
      if (data.offCalendar.length) {
        mark(data.offCalendar, true);
        markUnplaced(data.offCalendar, true);
        for (const id of data.offCalendar) startedFrom.current.delete(id);
      }
    }
    if (normalise(res).success) setAskingAll(false);
    return res;
  };
  const removeAll = useAction(
    'classes.removeAll',
    removeAllAction,
    (ids: string[]) => ({
      done: `${pluralWord(ids.length, 'Class', `All ${ids.length} classes`)} deleted`,
      failed: "Couldn’t delete your classes",
      hint: 'Nothing was deleted. Try again.',
      code: 'CH-12005',
      destructive: true,
    }),
    (result, c) => {
      const data = (result.success ? undefined : result.data) as ChRemoveAllData | undefined;
      if (result.success || !data) return c;
      const { removed, kept, offCalendar } = data;
      const total = removed.length + kept.length + offCalendar.length;
      const nameOf = (id: string) => {
        const k = classes.find((x) => x.id === id);
        return k ? label(k) : 'A class';
      };
      const list = (ids: string[]) => `${ids.slice(0, 3).map(nameOf).join(', ')}${ids.length > 3 ? ' and more' : ''}`;
      // Nothing changed: every calendar removal failed, so every class was kept.
      if (!removed.length && !offCalendar.length) {
        const why = friendlyReason(kept[0]?.reason);
        return { ...c, hint: `${kept.length === 1 ? "It couldn’t" : 'None of them could'} be taken off your calendar, so ${kept.length === 1 ? 'the class was' : `all ${kept.length} were`} kept${why ? `: ${why}` : '.'} Try again.` };
      }
      // Half-way: say what is gone, what stayed and what is off the calendar but still saved.
      const parts = [
        kept.length ? `${list(kept.map((k) => k.id))} couldn’t be taken off your calendar, so ${kept.length === 1 ? 'it was' : 'they were'} kept.` : '',
        offCalendar.length ? `${list(offCalendar)} ${offCalendar.length === 1 ? 'is' : 'are'} off your calendar but still on your schedule.` : '',
        'Try again to finish.',
      ].filter(Boolean);
      return { ...c, failed: removed.length ? `${removed.length} of ${total} classes deleted` : "Couldn’t finish deleting your classes", hint: parts.join(' '), code: 'CH-12006' };
    },
  );

  // ── Import (CH-12004): the rows are saved here, then put on the calendar ───
  const importAction = async (rows: ChImportRow[]) => {
    const keyOf = (c: Pick<ChClass, 'code' | 'name' | 'semester' | 'days' | 'start' | 'end'>) => importKey(classNameOf(c.code, c.name || c.code || 'Untitled class'), termName(c.semester || term.label), c);
    // The database compares the names terms are stored under, so a class stored under another name for this term would be added twice: it is held back here.
    const renamed = new Set(classes.filter((c) => c.storedTerm).map(keyOf));
    // In a term's last weeks a row can keep the other name (`termToSave`), and then the database compares it itself.
    const held = rows.filter((x) => sameTerm(x.semester || term.label, term.label) && renamed.has(keyOf(x)));
    const sent = rows.filter((x) => !held.includes(x));
    const res: Awaited<ReturnType<ChClassesWrites['importRows']>> = sent.length ? await writes.importRows(sent) : { success: true, data: { rows: [], skipped: [] } };
    const r = normalise(res);
    if (r.success) {
      // A skipped class the page has never seen was saved by an earlier attempt whose answer was lost: it joins the page
      // and goes on the calendar like a new one. A class the page already shows stays skipped.
      const recovered = (r.data?.known ?? []).filter((row) => !classes.some((c) => c.id === row.id)).map(own);
      const added = [...(r.data?.rows ?? []).map(own), ...recovered];
      noteOwn(written.current, added.map((c) => [c.id, c] as const));
      setClasses((prev) => orderClasses([...prev, ...added.filter((a) => !prev.some((p) => p.id === a.id))]));
      const skipped = [...(r.data?.skipped ?? [])];
      // Skipped by its name alone, and nothing on the schedule meets when it does: a lab the lecture's name kept out. It is not there, so it is never called so.
      const saved = [...classes, ...(r.data?.known ?? []).map(own), ...added];
      const there = new Set(saved.map(keyOf));
      const names = new Set(saved.map((c) => classNameOf(c.code, c.name)));
      const notAdded: string[] = [];
      for (const x of sent) {
        const called = classNameOf(x.code, x.name || x.code || 'Untitled class');
        const at = !names.has(called) || there.has(keyOf(x)) ? -1 : skipped.indexOf(called);
        if (at < 0) continue;
        skipped.splice(at, 1);
        notAdded.push([x.code || x.name, daysLabel(x.days)].filter(Boolean).join(', '));
      }
      // One name can be two sections: each class brought back answers for one skipped name, never for every one alike.
      for (const c of recovered) {
        const at = skipped.indexOf(classNameOf(c.code, c.name));
        if (at >= 0) skipped.splice(at, 1);
      }
      skipped.push(...held.map((x) => classNameOf(x.code, x.name)));
      setImported({ classes: added, skipped, notAdded });
      if (!importOpen.current)
        toast({
          title: added.length ? `${plural(added.length, 'class', 'classes')} imported` : notAdded.length ? 'Some classes weren’t added' : 'Nothing new to import',
          body: [skipped.length ? `${skipped.length} already on your schedule and skipped.` : '', notAddedLine(notAdded)].filter(Boolean).join(' ') || undefined,
        });
      markUnplaced(added.map((c) => c.id), true);
      // Like the current importer, each class starts from next Monday, so a schedule read mid-term doesn't fill the calendar with meetings already held,
      // but only inside its own term (a class in next term, or one imported before its term begins, has the whole term). Not waited on, like a save.
      if (added.length) void syncClasses(added, Object.fromEntries(
          added.map((c) => {
            const start = syncStartFor(c.semester, term.label, todayIso);
            return [c.id, start ? { semesterStartDate: start } : undefined];
          }),
        ));
    }
    return res;
  };
  const doImport = useAction('classes.import', importAction, {
    done: '',
    failed: "Couldn’t import your schedule",
    hint: 'Nothing was saved. Try again.',
    code: 'CH-12004',
  });

  // ── What the sheets and cards need ─────────────────────────────────────────
  // The page is about one term: its heading, its list, its overlaps and Delete all count this term's classes. The rest are listed under it.
  const shelf = useMemo(() => splitByTerm(classes, term, data.teamTerms), [classes, term, data.teamTerms]);
  // What the timetable, its overlaps and open time are worked out from. Once nothing is left of this week they are about the next one.
  const source = useMemo(() => ({ classes: shelf.now, events: week.error ? [] : week.events, term, teamTerms: data.teamTerms, exams }), [shelf, week, term, data.teamTerms, exams]);
  const shown = useMemo(() => weekShown({ ...source, dates: week.dates }, todayIso, minute ?? 0), [source, week.dates, todayIso, minute]);
  const nextWeek = shown !== week.dates;
  const conflicts = useMemo(() => conflictsOf(shelf.now, source.events, shown, (c, day) => meetsOn(c, day, term, data.teamTerms)), [shelf, source, shown, term, data.teamTerms]);
  const groups = useMemo(() => groupConflicts(conflicts, classes), [conflicts, classes]);
  const away = useMemo(() => tripClasses(trips, shelf.now, term, todayIso, data.teamTerms), [trips, shelf, term, todayIso, data.teamTerms]);
  const grid = useMemo(() => weekGrid({ ...source, dates: shown }), [source, shown]);
  const open5 = useMemo(() => daysAhead(source, todayIso), [source, todayIso]);
  const weeks = useMemo(() => termWeeks(term, trips, exams), [term, trips, exams]);
  const ahead = useMemo(() => (week.error ? [] : [...week.events, ...trips.filter((t) => !week.events.some((e) => e.id === t.id))]), [week, trips]);
  const [next, ...then] = useMemo(() => comingUp({ classes: shelf.now, events: ahead, term, teamTerms: data.teamTerms, todayIso, minute: minute ?? 0, through: data.week.through }, phone ? 3 : 4), [shelf, ahead, term, data.teamTerms, todayIso, minute, phone, data.week.through]);
  const clashes = useMemo(() => clashLines(classClashes(shelf.now, term.label)), [shelf, term.label]);
  const failedList = classes.filter((c) => failedSync.has(c.id));
  const importedNow = imported && { ...imported, classes: imported.classes.map((c) => classes.find((x) => x.id === c.id) ?? c) };
  const importSync = sync.pending ? 'syncing' : importedNow?.classes.some((c) => failedSync.has(c.id)) ? 'failed' : 'ok';
  // First run. A load that failed is checked before this wherever it matters (the notice is drawn first), so an empty list from a failed read is never called "no classes".
  const nothing = classes.length === 0;

  const startAdd = () => {
    chTrail('classes add');
    setForm({ editing: null, id: newClassId() });
  };
  // `?new=1` (the command palette's Add class, A16) opens the add form once, then leaves the address plain, so Back or a
  // reload never opens it again. After hydration, so the server's page and the first client render agree.
  // Behind the lane's flag: one Back closes the form before it leaves the screen, and it opens at rest (02 CP-02.4).
  const newLink = useDeepLinkSheet('new', { value: '1', enabled: true });
  useHomeDayRollover(data.clock, false);
  // However the form it opened goes away (saved, cancelled, discarded, Back), the link goes with it.
  // The form's own step in the history goes first (lib/sheet-back.ts): the link's Back, taken while that step still stands, would only undo it.
  const linkForm = useRef(false);
  const { open: linked, close: leaveLink } = newLink;
  useEffect(() => {
    if (!linked) return;
    const had = linkForm.current;
    linkForm.current = !!form;
    if (!had || form) return;
    let timer = 0;
    const leave = () => {
      const under = (window.history.state as { chSheet?: number } | null)?.chSheet ?? 0;
      if (under > 0) timer = window.setTimeout(leave, 50);
      else leaveLink();
    };
    leave();
    return () => window.clearTimeout(timer);
  }, [linked, leaveLink, form]);
  useEffect(() => {
    if (newLink.open) setForm((f) => f ?? { editing: null, id: newClassId() });
  }, [newLink.open]);
  const startImport = () => {
    chTrail('classes import');
    setImported(null);
    setImporting(true);
  };
  // One write at a time: a save, an import or a calendar sync running beside a delete of everything would put back what was just taken off.
  const busy = save.pending || remove.pending || doImport.pending || sync.pending || removeAll.pending;
  // Where focus goes when what opened a sheet has gone: that class's card, else the key that adds one, else the list's heading.
  const focusHome = (id?: string | null) =>
    (id ? document.querySelector<HTMLElement>(`[data-class-card="${id}"]:not([data-leaving])`) : null) ??
    document.querySelector<HTMLElement>(phone ? '[data-ctl="CTL-P012-022"]' : '[data-ctl="CTL-P012-024"]') ??
    document.getElementById('ch-cl-deck-h');
  // The question outlives the class it asked about, so who it was is kept for the hand-back.
  const lastAsked = useRef<string | null>(null);
  if (asking) lastAsked.current = asking.id;
  const lastOpen = useRef<string | null>(null);
  if (openId) lastOpen.current = openId;
  const askRemove = (c: ChClass) => {
    setOpenId(null);
    setAsking(c);
  };
  const days = timetableDays(shelf.now);
  const card = (c: ChClass, on: readonly string[]) => (
    <ClassCard
      key={c.id}
      days={on}
      c={c}
      todayIso={todayIso}
      term={term}
      overlaps={conflicts.filter((x) => x.classId === c.id)}
      unsynced={failedSync.has(c.id)}
      left={sameTerm(c.semester || term.label, term.label) ? <LeftLine c={c} {...meetingsLeft(c, term, todayIso, minute ?? 0)} todayIso={todayIso} minute={minute ?? 0} /> : null}
      onOpen={(x) => {
        chTrail('classes open');
        setOpenId(x.id);
      }}
    />
  );
  // One row that opens in place, and the same cards under it.
  const otherTerms = (which: 'past' | 'later', name: string, list: ChClass[]) =>
    list.length > 0 && (
      <div className="ch-cl-terms">
        <button
          data-ctl="CTL-P012-071"
          type="button"
          className="ch-cl-terms__h"
          aria-expanded={showing[which]}
          onClick={() => {
            setUnfolded(which);
            setShowing((s) => ({ ...s, [which]: !s[which] }));
          }}
        >
          <span>{`${name}, ${list.length} ${pluralWord(list.length, 'class', 'classes')}`}</span>
          <Icon icon={ChevronDown} size={16} className="ch-chev" />
        </button>
        {showing[which] && (
          <div className={'ch-cl-deck' + (unfolded === which ? ' is-unfolded' : '')}>
            <ListPresence>{list.map((c) => card(c, timetableDays(list)))}</ListPresence>
          </div>
        )}
      </div>
    );
  const deck = (
    <section className="ch-cl-yours" aria-labelledby="ch-cl-deck-h">
      {/* The binders' heading carries the count and the one way out of a whole schedule (CH-12503): a destructive row in the
          More menu, never loose red words on the page. The key is off while any write runs. The warning comes before the question (CH-12704). */}
      <div className="ch-cl-yours__h">
        <h2 id="ch-cl-deck-h">
          Your classes<span className="ch-num">{shelf.now.length}</span>
        </h2>
        {shelf.now.length > 0 && (
          <Menu
            label="More for your classes"
            items={[
              {
                label: 'Delete all classes',
                icon: Trash2,
                danger: true,
                feel: 'warning',
                onSelect: () => {
                  chTrail('classes delete all');
                  setAskingAll(true);
                },
              },
            ]}
            trigger={(p) => <IconButton data-ctl="CTL-P012-021" icon={Ellipsis} label="More for your classes" menu={p} disabled={busy} />}
          />
        )}
      </div>
      {/* CH-12801: the page is labelled by "Classes"; each binder is one button. */}
      {shelf.now.length ? (
        <div className="ch-cl-deck">
          <ListPresence>{shelf.now.map((c) => card(c, days))}</ListPresence>
        </div>
      ) : (
        <p className="ch-cl-terms__none" data-ch-code="CH-12309">{`No classes for ${term.label} yet.`}</p>
      )}
      {otherTerms('later', 'Later terms', shelf.later)}
      {otherTerms('past', 'Past terms', shelf.past)}
    </section>
  );

  // What this page read and didn't get, said once at the top when it is more than one part (the recipe's failed parts).
  const failedParts = data.classes.error
    ? []
    : [...(week.error ? ['practice and travel'] : []), ...(data.ahead?.error ? ['the team’s trips'] : []), ...(data.datesError ? ['your team’s term dates and no-class days'] : [])];
  const covered = failedParts.length > 1;
  const crhOverlaps = (
    <SectionBoundary surface="classes.side" label="Overlaps with the team" code="CH-12203">
      <div id="ch-cl-overlaps" className="ch-cl-overanchor">
        <OverlapsCardCrh when={nextWeek ? 'next week' : 'this week'} groups={groups} clashes={clashes} error={week.error} covered={covered || (phone && week.error)} />
      </div>
    </SectionBoundary>
  );
  const openClass = (c: ChClass) => {
    chTrail('classes open');
    setOpenId(c.id);
  };
  const crhToday = (
    <SectionBoundary surface="classes.today" label="Today’s classes" code="CH-12203">
      <TodayCard classes={classes} term={term} todayIso={todayIso} week={week} covered={covered} minute={minute} onOpen={(x) => setOpenId(x.id)} />
    </SectionBoundary>
  );
  const crhWeek = (
    <SectionBoundary surface="classes.week" label="Your week" code="CH-12203">
      <WeekTile title={nextWeek ? 'Next week' : 'Your week'} grid={grid} todayIso={todayIso} minute={minute} partial={week.error || !!data.ahead?.error} onOpen={openClass} />
    </SectionBoundary>
  );
  const crhTrips = data.ahead && (
    <SectionBoundary surface="classes.trips" label="Golf during class" code="CH-12203">
      <TripsTile list={away} term={term} error={data.ahead.error} covered={covered} />
    </SectionBoundary>
  );
  const crhExams = statusWrites && (
    <SectionBoundary surface="classes.exams" label="Exams" code="CH-12203">
      <ExamsTile exams={exams} ready={examsReady} failed={examsFailed} loading={examsLoading} onRetry={() => void reloadExams()} classes={classes} trips={trips} term={term} todayIso={todayIso} onOpen={openClass} onAdd={(c) => { setExamFor(c.id); openClass(c); }} />
    </SectionBoundary>
  );
  const crhOpen = (
    <SectionBoundary surface="classes.open" label="Open time" code="CH-12203">
      <OpenTile days={open5} todayIso={todayIso} minute={minute ?? 0} error={week.error || !!data.ahead?.error} covered={covered} examsMissing={examsFailed} />
    </SectionBoundary>
  );
  const crhStatus = (
    <Tile icon={UserRoundCheck} title="What your coach sees" flush className="ch-cl-status">
      {statusWrites && (
        <SectionBoundary surface="classes.status" label="Class status" code="CH-12203">
          <ClassStatusPanel
            classes={classes}
            writes={statusWrites}
            termLabel={term.label}
            onExams={() => void reloadExams()}
            onTagged={(termLabel) => changeHere((c) => !c.semester, { semester: termLabel })}
            onResync={(id) => {
              const k = classes.find((x) => x.id === id);
              if (k) void syncClasses([k]);
            }}
            onFix={(id) => {
              const k = classes.find((x) => x.id === id);
              if (k) setForm({ editing: k, id: '' });
            }}
          />
        </SectionBoundary>
      )}
      <CoachNote said={!!statusWrites} />
    </Tile>
  );

  return (
    <main data-ch-crh="on" className={'ch-cl' + (phone ? ' is-phone' : '')} aria-labelledby={phone ? undefined : 'ch-cl-title'} aria-label={phone ? 'Classes' : undefined} data-canopy="">
      {/* Phone: the section's create action is the top bar's plus (B10.1), shown when the head's Add class would be: a
          first run's empty state carries its own, and a failed read keeps it (CH-12201). */}
      {phone && (
        <PhoneTop title="Classes" start action={<PhoneIconAction data-ctl="CTL-P012-022" icon={Plus} label="Add or import a class" onClick={() => setAddMenu(true)} />} />
      )}
      <header className="ch-cl-h ch-head--home" data-canopy-head="">
        <div>
          {!phone && (
            <span className="ch-cl-k">
              {term.label} · {shortDay(term.start)} – {shortDay(term.end)}
            </span>
          )}
          {/* Phone: the top bar is the page's one heading, and the page draws the one large title under the term line (owner
              decision 4, 2026-10-24: every phone section root has it), hidden from VoiceOver so the name is read once. */}
          {phone ? (
            <>
              <LargeTitle as="p" hidden className="ch-cl-title">
                Classes
              </LargeTitle>
              <LargeTitleContext>
                  {/* The range holds together, so a long line breaks at the dot, never at the dash (iPhone pass, 12 Dec 2026). */}
                  {term.label} · <span style={{ whiteSpace: 'nowrap' }}>{shortDay(term.start)} – {shortDay(term.end)}</span>
                </LargeTitleContext>
            </>
          ) : (
            <h1 id="ch-cl-title" data-ch-page-title="">Classes</h1>
          )}
        </div>
        {/* The head keeps its actions when the classes didn't load (owner decision, 2026-10-08: a failed read keeps the head and its
            primary action, CH-12201). A first run's page carries Import itself, so the head has only Add class. On the phone both are the
            top bar's plus. Delete all classes stays out until the classes are on the page (CH-12503). */}
        {(!phone || sync.pending || failedList.length > 0) && (
          <div className="ch-cl-h__a">
            {!data.classes.error && !nothing && <SyncStatus failed={failedList.length} syncing={sync.pending} onRetry={() => void syncClasses(failedList)} />}
            {!phone && (data.classes.error || !nothing) && (
              <Button data-ctl="CTL-P012-023" leftIcon={Upload} onClick={startImport}>
                Import schedule
              </Button>
            )}
            {!phone && (
              <Button data-ctl="CTL-P012-024" variant="primary" leftIcon={Plus} onClick={startAdd}>
                Add class
              </Button>
            )}
          </div>
        )}
      </header>

      {data.classes.error ? (
        <EmptyState size="page" tone="danger" code="CH-12201" title="Classes didn’t load" body="Nothing you saved is lost. Try again." />
      ) : nothing ? (
        // The head keeps Add class (the phone's plus carries both), so the empty page has the one thing most players want.
        <EmptyState
          size="page"
          kind="first-run"
          code="CH-12301"
          icon={GraduationCap}
          title="No classes yet"
          body="Add your schedule so practice and travel are planned around it. Your coach sees when you’re in class. Your teammates don’t."
          action={
            <Button data-ctl="CTL-P012-026" variant="primary" leftIcon={Upload} onClick={startImport}>
              Import schedule
            </Button>
          }
        />
      ) : (
        <>
          <PageRefreshNotice parts={failedParts} code="CH-12209" />
          {data.datesError && !covered && (
            <RefreshNotice
              code="CH-12208"
              title="Your team’s term dates didn’t load"
              body="The days here use the usual dates, so a break or the last day of classes may be missing. Try again."
            />
          )}
          <SectionBoundary surface="classes.term" label="The term overview" code="CH-12203">
            <TermCard
              desk={!phone}
              lead={next && <NextUp next={next} then={then} todayIso={todayIso} minute={minute ?? 0} onOpen={openClass} />}
              weeks={weeks}
              term={term}
              classes={classes}
              week={{ error: !!data.ahead?.error, events: ahead.filter((e) => isAway(e) && ![next, ...then].some((n) => n?.kind === 'event' && n.e.id === e.id)) }}
              exams={exams}
              todayIso={todayIso}
              overlaps={groups.length + clashes.length}
              overlapsError={week.error}
              onOverlaps={() => chScrollIntoView(document.getElementById('ch-cl-overlaps'), reduced)}
            />
          </SectionBoundary>
          {phone ? (
            <>
              {crhToday}
              {crhWeek}
              {crhOverlaps}
              {crhTrips}
              {crhExams}
              {crhOpen}
              <SectionBoundary surface="classes.deck" label="Your classes" code="CH-12203">
                {deck}
              </SectionBoundary>
              {crhStatus}
            </>
          ) : (
            // Desktop: the timetable with the day beside it, what is ahead in one row, then the binders in three columns with the status card beside them.
            <>
              <div className="ch-cl-dgrid is-week">
                {crhWeek}
                <div className="ch-cl-dgrid__side">
                  {crhToday}
                  {crhOverlaps}
                  {crhOpen}
                </div>
              </div>
              <div className="ch-cl-dgrid is-ahead">
                {crhTrips}
                {crhExams}
              </div>
              <div className="ch-cl-dgrid">
                <SectionBoundary surface="classes.deck" label="Your classes" code="CH-12203">
                  {deck}
                </SectionBoundary>
                <aside className="ch-cl-dgrid__side">{crhStatus}</aside>
              </div>
            </>
          )}
        </>
      )}

      <MenuSheet
          open={addMenu}
          title="Add a class"
          label="Add or import a class"
          onClose={() => setAddMenu(false)}
          items={[
            { label: 'Add class', icon: Plus, onSelect: startAdd },
            { label: 'Import schedule', icon: Upload, onSelect: startImport },
          ]}
        />
      <ClassDetail
        c={open}
        classes={classes}
        todayIso={todayIso}
        term={term}
        teamTerms={data.teamTerms}
        week={week}
        unsynced={open ? failedSync.has(open.id) : false}
        syncing={sync.pending}
        onClose={() => setOpenId(null)}
        startExam={!!open && examFor === open.id}
        onExamStarted={() => setExamFor(null)}
        returnTo={() => focusHome(lastOpen.current)}
        onEdit={(c) => {
          setOpenId(null);
          setForm({ editing: c, id: '' });
        }}
        onRemove={askRemove}
        onRetrySync={(c) => void syncClasses([c])}
        statusWrites={statusWrites}
        trips={away}
        minute={minute ?? 0}
        onExams={() => void reloadExams()}
        onStatusEnabled={(id, on) => changeHere((c) => c.id === id, { statusEnabled: on })}
      />
      <ClassForm
        open={!!form}
        // Edited from the class's own sheet, which is gone by then: focus goes to its card.
        returnTo={() => focusHome(lastEdited.current)}
        atRest={newLink.atRest}
        editing={form?.editing ?? null}
        classes={classes}
        term={term}
        teamTerms={data.teamTerms}
        week={week}
        todayIso={todayIso}
        saving={save.pending}
        asksFrom={!!form?.editing && !unplaced.has(form.editing.id) && termUnderWay(form.editing.semester, term, todayIso, data.teamTerms)}
        onSave={(input, editing, wholeTerm) => save.run(input, editing, form?.id || newClassId(), wholeTerm)}
        onClose={() => setForm(null)}
      />
      <ImportSchedule
        open={importing}
        returnTo={() => focusHome()}
        onClose={() => setImporting(false)}
        read={writes.read}
        onImport={(rows) => doImport.run(rows)}
        // One dialog at a time: the result steps aside for the class's form.
        onEdit={(c) => {
          setImporting(false);
          setForm({ editing: classes.find((x) => x.id === c.id) ?? c, id: '' });
        }}
        importing={doImport.pending}
        imported={importedNow}
        classes={classes}
        syncState={importSync}
        todayIso={todayIso}
        term={term}
        teamTerms={data.teamTerms}
        week={week}
      />
      <Modal
        head="large"
        open={!!asking}
        onClose={() => {
          if (!remove.pending) setAsking(null);
        }}
        fallbackFocus={() => focusHome(lastAsked.current)}
        icon={TriangleAlert}
        code="CH-12501"
        title="Remove this class?"
        description={asking ? `${label(asking)} comes off your schedule and your calendar. This can’t be undone.` : undefined}
        footer={
          <>
            <Button data-ctl="CTL-P012-028" variant="ghost" disabled={remove.pending} onClick={() => setAsking(null)}>
              Keep it
            </Button>
            <Button data-ctl="CTL-P012-029"
              variant="danger"
              busy={remove.pending}
              // The warning came with the question (D-70): the yes is silent, and the result answers.
              feel={null}
              onClick={() => {
                if (asking) void remove.run(asking);
              }}
            >
              {remove.pending ? 'Removing…' : 'Remove class'}
            </Button>
          </>
        }
      />
      <Modal
        head="large"
        open={askingAll}
        onClose={() => {
          if (!removeAll.pending) setAskingAll(false);
        }}
        fallbackFocus={() => focusHome()}
        icon={TriangleAlert}
        code="CH-12503"
        title="Delete all classes?"
        description={
          (shelf.now.length === 1
            ? `${shelf.now[0] ? label(shelf.now[0]) : 'This class'} comes off your schedule and your calendar.`
            : `All ${shelf.now.length} ${shelf.now.length < classes.length ? `${term.label} ` : ''}classes come off your schedule and your calendar.`) +
          `${shelf.now.length < classes.length ? ' Your classes from other terms stay.' : ''} This can’t be undone.`
        }
        footer={
          <>
            <Button data-ctl="CTL-P012-030" variant="ghost" disabled={removeAll.pending} onClick={() => setAskingAll(false)}>
              Keep them
            </Button>
            {/* The warning came with the question (D-70): the yes is silent, and the result answers. */}
            <Button data-ctl="CTL-P012-031" variant="danger" busy={removeAll.pending} disabled={shelf.now.length === 0} feel={null} onClick={() => void removeAll.run(shelf.now.map((c) => c.id))}>
              {removeAll.pending ? 'Deleting…' : 'Delete all classes'}
            </Button>
          </>
        }
      />
    </main>
  );
}
