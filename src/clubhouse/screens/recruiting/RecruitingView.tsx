'use client';

import { Trash2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { calendarLine, isDivision, localDay, remoteContactHint, type ChDivision } from '../../data/recruiting-calendar';
import {
  countByStage,
  fullName,
  isSort,
  nextStepSummary,
  notedLine,
  clashOf,
  prospectFrom,
  sharesOf,
  sortsFor,
  stageMeta,
  toProspect,
  visibleProspects,
  withChanges,
  withNote,
  type ChDraftField,
  type ChRecruitInput,
  type ChProspect,
  type ChRecruiting,
  type ChSort,
  type ChStage,
} from '../../data/recruiting-shape';
import { chMotionModeNow } from '../../lib/reduced-motion';
import { useChSessionState } from '../../lib/session-state';
import { chScrollIntoView } from '../../lib/smooth-scroll';
import { chTrail } from '../../lib/track';
import { friendlyReason, normalise, useAction } from '../../lib/use-action';
import { useChPhone } from '../../lib/use-phone';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';
import { addRequestFor, type ChAddAttempt } from './add-request';
import type { RecCtx, RecInitialUpload } from './ctx';
import { ProspectForm, type RecFormState } from './ProspectForm';
import { RecruitingDesktop } from './RecruitingDesktop';
import { RecruitingPhone } from './RecruitingPhone';
import { RecActionSheet } from './RecSheet';
import { useNoteDrafts } from './note-drafts';
import { useStageMoves } from './StageMoves';
import type { ChRecruitingWrites } from './writes';

const SORT_KEY = 'ch-recruiting-sort';
/** The coach's own pick of division for the recruiting calendar, on this device, when the team's organization doesn't say. */
const DIVISION_KEY = 'ch-recruiting-division';

/** Where the page starts, for the preview and the tests. A live page starts from the browser's last sort and stage. */
export interface RecInitial {
  query?: string;
  stage?: ChStage | null;
  sort?: ChSort;
  /** The prospect open on desktop, and (with `detail`) on the phone. */
  openId?: string | null;
  detail?: boolean;
  form?: 'add' | 'edit';
  asking?: boolean;
  /** The upload dialog is open on this file when the open prospect's documents draw (the preview's upload and refusal states). */
  upload?: RecInitialUpload;
  /** The division picked on this device, for the preview of the calendar line when the team has none. */
  division?: ChDivision | null;
}

/**
 * Recruiting (P014) for the coach (owner boards in design/handoff/recruiting; behaviour is the current page's,
 * memory/features/recruiting.md; spec docs/clubhouse/phone/recruiting.md). The list as the server read it, the
 * pipeline, search and sort over it, and the open prospect; every change a coach can make.
 *
 * Every write goes through `useAction`, and everything a write changes on this screen happens inside the action,
 * so a toast's Retry finishes the job as well. A stage is saved the moment it is picked: the prospect moves at once
 * and goes back, with a Retry, if the save does not land (CH-14003). An add, an edit and a delete wait for the
 * server. The server revalidates the page after each write, so fresh props replace what this screen holds. When the server
 * refuses a write because the caller is not the team's coach (RLS), its sentence is the toast's reason (CH-14903).
 */
export function RecruitingView({
  data,
  writes,
  initial,
  linked = null,
}: {
  data: ChRecruiting;
  writes: ChRecruitingWrites;
  initial?: RecInitial;
  /** REC-C3: the prospect a link names (`?prospect=`, from Calendar and Home), open as the page arrives. */
  linked?: string | null;
}) {
  const toast = useToast();
  const phone = useChPhone();

  // The list as the page holds it (CH-14912). A refresh (Try again, or the page a write revalidated) brings new data, and it replaces what
  // this screen kept from the first render, so a retry after a failed read shows the prospects, never "your list starts here".
  const [prospects, setProspects] = useState(data.prospects);
  const [seen, setSeen] = useState(data.prospects);
  const [announce, setAnnounce] = useState<{ code: string; text: string } | null>(null);
  // B1: a successful move to Committed plays its moment once. The beat names the prospect and is consumed when it ends,
  // so reopening a committed prospect never replays it.
  const [commitBeat, setCommitBeat] = useState<{ id: string; n: number } | null>(null);
  const beatCount = useRef(0);
  const moves = useStageMoves({
    writes,
    prospects,
    setProspects,
    loaded: !data.error,
    onSaved: (p, stage) => {
      setAnnounce({ code: 'CH-14803', text: `${p.name} is now ${stageMeta(stage).label}` });
      if (stage === 'committed') setCommitBeat({ id: p.id, n: ++beatCount.current });
    },
  });
  if (data.prospects !== seen) {
    setSeen(data.prospects);
    // A stage still being saved stays where the coach put it: this list was read before that save landed.
    setProspects(moves.keep(data.prospects));
  }

  // Relative dates read the server's clock and the UTC calendar until the browser's own is known, so the first paint and hydration agree.
  const [now, setNow] = useState(() => new Date(data.now));
  const [tz, setTz] = useState<string | undefined>('UTC');
  // A preview or a test (`initial`) keeps the server's clock, so its dates never move with the calendar.
  const frozen = !!initial;
  useEffect(() => {
    if (frozen) return;
    setNow(new Date());
    setTz(Intl.DateTimeFormat().resolvedOptions().timeZone);
  }, [frozen]);

  // REC-C15: the search and the stage come back when the coach returns to the page, and are kept per team: a stage picked on
  // the men's list was applied to the women's. The sort stays with the browser: it is how this coach reads any list.
  const [query, setQuery] = useChSessionState('q', initial?.query ?? '');
  const [stage, setStageState] = useChSessionState<ChStage | null>('stage', initial?.stage ?? null);
  const [classYear, setClassYearState] = useChSessionState<number | null>('class', null);
  const [stageTurn, setStageTurn] = useState(0);
  const [sortPicked, setSortState] = useState<ChSort>(initial?.sort ?? 'updated');
  // C1: the next-step columns exist only once their migration is applied. Until then every next-step surface is hidden,
  // and a kept "Next step due" sort falls back to the default.
  const nextStep = !!data.nextStep;
  const sort: ChSort = sortPicked === 'next' && !nextStep ? 'updated' : sortPicked;
  // C2: the program's division from its organization, else the coach's pick on this device.
  const [divisionPicked, setDivisionPicked] = useState<ChDivision | null>(initial?.division ?? null);
  // The last sort is a per-browser convenience, not account state. Until it is back, the first row isn't who the coach will see first.
  const [sortReady, setSortReady] = useState(false);
  useEffect(() => {
    setSortReady(true);
    if (initial) return;
    try {
      const s = localStorage.getItem(SORT_KEY);
      if (isSort(s)) setSortState(s);
      const d = localStorage.getItem(DIVISION_KEY);
      if (isDivision(d)) setDivisionPicked(d);
    } catch {
      /* private mode: the defaults are fine */
    }
  }, [initial]);
  const setSort = (s: ChSort) => {
    setSortState(s);
    try {
      localStorage.setItem(SORT_KEY, s);
    } catch {
      /* not persisted; still sorts */
    }
  };
  const setStage = (s: ChStage | null) => {
    if (s !== stage) setStageTurn((n) => n + 1);
    setStageState(s);
  };
  const setClassYear = (y: number | null) => {
    if (y !== classYear) setStageTurn((n) => n + 1);
    setClassYearState(y);
  };

  const setDivision = (d: ChDivision) => {
    setDivisionPicked(d);
    try {
      localStorage.setItem(DIVISION_KEY, d);
    } catch {
      /* not persisted; still shows */
    }
  };
  const teamDivision = data.program?.division ?? null;
  const division = teamDivision ?? divisionPicked;
  const gender = data.program?.gender ?? null;

  const counts = useMemo(() => countByStage(prospects), [prospects]);
  const shares = useMemo(() => sharesOf(counts), [counts]);
  const rows = useMemo(() => visibleProspects(prospects, { stage, query, sort, classYear, today: localDay(now, tz).day }), [prospects, stage, query, sort, classYear, now, tz]);

  // Desktop: the open prospect stays open while a search or stage hides it, and the first one shows when nobody is picked.
  // Phone: the detail is a pushed screen and opens only when a prospect is tapped.
  const [selectedId, setSelectedId] = useState<string | null>(initial?.openId ?? linked);
  const [detailId, setDetailId] = useState<string | null>(initial?.detail ? (initial.openId ?? null) : linked);
  // The link has done its work once the page is up: a reload, or Back, shows the list as it is.
  const [linkSeen, setLinkSeen] = useState(linked);
  if (linked !== linkSeen) {
    setLinkSeen(linked);
    if (linked) {
      setSelectedId(linked);
      setDetailId(linked);
    }
  }
  // Before paint, so the entry under the phone's detail is already clean when the detail adds its own.
  useLayoutEffect(() => {
    if (!linked) return;
    const url = new URL(window.location.href);
    if (url.searchParams.has('prospect')) {
      url.searchParams.delete('prospect');
      window.history.replaceState(window.history.state, '', url.pathname + url.search);
    }
  }, [linked]);
  useEffect(() => {
    if (!linked) return;
    // The id can be another team's prospect, so the toast names nobody.
    if (!data.error && !data.prospects.some((p) => p.id === linked)) toast({ title: 'That prospect isn’t on your list.' });
    // Once for each link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linked]);
  const byId = (id: string | null) => (id ? prospects.find((p) => p.id === id) ?? null : null);
  const open = phone ? byId(detailId) : (byId(selectedId) ?? rows[0] ?? null);
  // Shown is picked: the first prospect stays through a sort, a search or a refresh, until another is picked or they're deleted.
  if (!phone && sortReady && open && open.id !== selectedId) setSelectedId(open.id);

  const [form, setForm] = useState<RecFormState | null>(() => {
    const p = initial?.openId ? (data.prospects.find((x) => x.id === initial.openId) ?? null) : null;
    return initial?.form ? { mode: initial.form, prospect: initial.form === 'edit' ? p : null, nonce: 1 } : null;
  });
  const formCount = useRef(1);
  const [asking, setAsking] = useState<ChProspect | null>(() => (initial?.asking && initial.openId ? (data.prospects.find((x) => x.id === initial.openId) ?? null) : null));
  // B1: the moment belongs to the prospect it was for. Leaving them before it plays (another row, a closed detail) drops it,
  // so coming back never replays it.
  const openId = open?.id ?? null;
  useEffect(() => {
    if (commitBeat && commitBeat.id !== openId) setCommitBeat(null);
  }, [commitBeat, openId]);

  /** A prospect the search or the stage would hide is never left out of sight after a save. */
  const reveal = (p: ChProspect) => {
    if (!visibleProspects([p], { stage, query, sort, classYear }).length) {
      setQuery('');
      setStage(null);
      setClassYear(null);
    }
  };

  // ── Add a prospect (CH-14001) ──────────────────────────────────────────────
  // One request id per prospect being added: the same form for the same name sends the same id, whether Retry replays it, Save is pressed
  // again, or a field was corrected first, so a reply that was lost after the server stored the prospect cannot add them a second time; the
  // server brings the stored row up to what was sent (CH-14915). Another name is a different prospect and gets a new id (./add-request.ts).
  const attempt = useRef<ChAddAttempt | null>(null);
  const requestIdFor = (f: RecFormState, input: ChRecruitInput) => {
    attempt.current = addRequestFor(attempt.current, f.nonce, input);
    return attempt.current.id;
  };
  const addAction = async (input: ChRecruitInput, requestId: string) => {
    const res = await writes.create(input, requestId);
    const r = normalise(res);
    if (r.success && r.data?.id) {
      const at = new Date().toISOString();
      const p = prospectFrom(r.data.id, input, { createdAt: at, updatedAt: at });
      setProspects((prev) => [p, ...prev.filter((x) => x.id !== p.id)]);
      reveal(p);
      setSelectedId(p.id);
      setDetailId(p.id);
      setForm(null);
      toast({ title: `${p.name} added`, code: 'CH-14905' });
    }
    return res;
  };
  const add = useAction('recruiting.add', addAction, (input: ChRecruitInput) => ({
    done: '',
    failed: `Couldn’t add ${fullName(input.first_name, input.last_name)}`,
    hint: 'Nothing was added. Try again.',
    code: 'CH-14001',
  }));

  // ── Save changes to a prospect (CH-14002) ──────────────────────────────────
  // Only what the coach changed is sent, with what those fields held when the form opened, so a save never puts back an
  // old value over another coach's change (CH-14918). A clash keeps the form open with what was typed, and the form asks.
  const formOpen = useRef(false);
  formOpen.current = form?.mode === 'edit';
  const saveAction = async (p: ChProspect, input: Partial<ChRecruitInput>, was: Partial<ChRecruitInput>) => {
    const res = await writes.update(p.id, input, was);
    const r = normalise(res);
    const clash = r.success ? null : clashOf(r.data);
    if (r.success) {
      const at = new Date().toISOString();
      const next = r.data?.recruit ? toProspect(r.data.recruit) : withChanges(prospects.find((x) => x.id === p.id) ?? p, input, at);
      setProspects((prev) => prev.map((x) => (x.id === p.id ? moves.keepOne(next) : x)));
      reveal(next);
      setForm(null);
      toast({ title: `${next.name} saved`, code: 'CH-14906' });
    } else if (clash) {
      setProspects((prev) => prev.map((x) => (x.id === p.id ? moves.keepOne(clash.now) : x)));
      setForm((f) => (f?.mode === 'edit' && f.prospect?.id === p.id ? { ...f, clash } : f));
    }
    return res;
  };
  const save = useAction(
    'recruiting.save',
    saveAction,
    (p: ChProspect) => ({
      done: '',
      failed: `Couldn’t save ${p.name}’s changes`,
      hint: 'Nothing was changed. Try again.',
      code: 'CH-14002',
    }),
    // The open form asks about a clash itself. With the form gone (a Retry after it closed), the toast says it.
    (r, c) => {
      if (r.success) return c;
      if (!clashOf(r.data)) return { ...c, hint: friendlyReason(r.error) ?? c.hint };
      return formOpen.current ? { ...c, quiet: true } : { ...c, hint: 'Someone changed the same details first. Open Edit to see them.', retry: false };
    },
  );

  // ── Add a note (REC-C4) ────────────────────────────────────────────────────
  // A note goes on top of the notes under its day and the coach's name. Another coach's note saved in between is kept: the
  // refusal carries the notes as they are now, and this one goes on top of those.
  const drafts = useNoteDrafts(prospects, !data.error);
  const [reached, setReached] = useState<{ id: string; how: 'call' | 'email' } | null>(null);
  const noteAction = async (p: ChProspect, text: string) => {
    const at = new Date();
    const line = notedLine(text, data.coachName, frozen ? now : at, tz);
    drafts.sending(p.id, text, line);
    const put = (was: string | null) => writes.update(p.id, { notes: withNote(was, line) }, { notes: was });
    let was = prospects.find((x) => x.id === p.id)?.notes ?? null;
    let res = await put(was);
    let r = normalise(res);
    const clash = r.success ? null : clashOf(r.data);
    if (clash) {
      was = clash.now.notes ?? null;
      res = await put(was);
      r = normalise(res);
    }
    if (r.success) {
      const next = r.data?.recruit ? toProspect(r.data.recruit) : withChanges(prospects.find((x) => x.id === p.id) ?? p, { notes: withNote(was, line) }, at.toISOString());
      setProspects((prev) => prev.map((x) => (x.id === p.id ? moves.keepOne(next) : x)));
      drafts.landed(p.id, text);
      setReached((x) => (x?.id === p.id ? null : x));
      toast({ title: 'Note added', code: 'CH-14906' });
    }
    return res;
  };
  const addNote = useAction(
    'recruiting.note',
    noteAction,
    (p: ChProspect) => ({
      done: '',
      failed: `Couldn’t add the note to ${p.name}`,
      hint: 'What you typed is still here. Try again.',
      code: 'CH-14002',
    }),
    (r, c) => (r.success ? c : { ...c, hint: friendlyReason(r.error) ?? c.hint }),
  );

  // ── Delete a prospect (CH-14004) ───────────────────────────────────────────
  const deleteAction = async (p: ChProspect) => {
    const res = await writes.remove(p.id);
    if (normalise(res).success) {
      moves.drop(p.id);
      drafts.drop(p.id);
      setProspects((prev) => prev.filter((x) => x.id !== p.id));
      setSelectedId((id) => (id === p.id ? null : id));
      setDetailId((id) => (id === p.id ? null : id));
      setAsking(null);
      setForm(null);
      toast({ title: `${p.name} deleted`, code: 'CH-14907' });
    }
    return res;
  };
  const del = useAction('recruiting.delete', deleteAction, (p: ChProspect) => ({
    done: '',
    failed: `Couldn’t delete ${p.name}`,
    hint: 'Nothing was deleted. Try again.',
    code: 'CH-14004',
    destructive: true,
  }));

  const calendar = division ? calendarLine(division, gender, now, tz) : null;

  const select = (id: string) => {
    chTrail('recruiting open');
    if (phone) setDetailId(id);
    else setSelectedId(id);
  };
  // A card over the list opens something under it: the page goes there, and so does the keyboard.
  const comeToSheet = (id?: string) =>
    requestAnimationFrame(() => {
      // Letting a filter go swaps the list: the copy on its way out is inert, and can't be gone to.
      const sheet = [...document.querySelectorAll<HTMLElement>(phone ? '.ch-rec-only, .ch-recm-count' : '.ch-rec-body')].find((el) => !el.closest('[inert]'));
      if (!sheet) return;
      chScrollIntoView(sheet, chMotionModeNow() !== 'full');
      (id ? sheet.querySelector<HTMLElement>('.ch-rec-panel') : sheet)?.focus({ preventScroll: true });
    });

  const ctx: RecCtx = {
    writes,
    nextStep,
    nextStepEditable: nextStep && !!writes.nextStepWrites,
    sorts: sortsFor(nextStep),
    nextSummary: nextStep ? nextStepSummary(prospects, now, tz, false) : null,
    calendar: { line: calendar, division, gender, fromTeam: !!teamDivision, setDivision },
    contactHint: (p) => remoteContactHint(division, p.classYear, now, tz),
    commitBeat,
    endCommitBeat: (n) => setCommitBeat((b) => (b?.n === n ? null : b)),
    prospects,
    rows,
    counts,
    shares,
    total: prospects.length,
    query,
    setQuery,
    stage,
    setStage,
    classYear,
    setClassYear,
    showClass: (y) => {
      setClassYear(y);
      // On the phone the list is a screen further down, so the press goes to what it did.
      if (phone && y) comeToSheet();
    },
    leaving: data.leaving,
    stageTurn,
    sort,
    setSort,
    open,
    select,
    reveal: (id) => {
      select(id);
      if (!phone) comeToSheet(id);
    },
    showSteps: () => {
      setQuery('');
      setStage(null);
      setClassYear(null);
      // For this look only: the sort the coach picked is still theirs next time.
      setSortState('next');
      comeToSheet();
    },
    closeDetail: () => setDetailId(null),
    now,
    tz,
    moveStage: moves.pick,
    startAdd: () => {
      chTrail('recruiting add');
      setForm({ mode: 'add', prospect: null, nonce: ++formCount.current });
    },
    startEdit: (p: ChProspect, focus?: ChDraftField) => {
      chTrail('recruiting edit');
      setForm({ mode: 'edit', prospect: p, focus, nonce: ++formCount.current });
    },
    // CH-14702: the question opens silent; the confirmed delete plays the warning as it lands (Article XX).
    askDelete: (p) => setAsking(p),
    note: {
      draft: (p) => drafts.text(p.id),
      open: (p, text = '') => drafts.open(p.id, text),
      takeFocus: (p) => drafts.takeFocus(p.id),
      type: (p, text) => drafts.type(p.id, text),
      cancel: (p) => drafts.drop(p.id),
      save: (p) => {
        const text = drafts.text(p.id)?.trim();
        if (text) void addNote.run(p, text);
      },
      saving: addNote.pending,
      reached: (p) => (reached?.id === p.id ? reached.how : null),
      reach: (p, how) => setReached({ id: p.id, how }),
    },
    // CH-14911: Try again asks the server for the list again.
    error: data.error,
    initialUpload: initial?.upload,
  };

  return (
    <>
      {phone ? <RecruitingPhone c={ctx} /> : <RecruitingDesktop c={ctx} />}
      {moves.savers}
      <ProspectForm
        form={form}
        phone={phone}
        nextStep={nextStep && !!writes.nextStepWrites}
        saving={add.pending || save.pending}
        prospects={prospects}
        now={now}
        tz={tz}
        onOpen={(p) => ctx.select(p.id)}
        onClose={() => setForm(null)}
        onDelete={ctx.askDelete}
        onAdd={(input, f) => void add.run(input, requestIdFor(f, input))}
        onEdit={(p, input, was) => void save.run(p, input, was)}
      />
      {phone ? (
        <RecActionSheet
          open={!!asking}
          onClose={() => setAsking(null)}
          code="CH-14501"
          title={asking ? `Delete ${asking.name}?` : 'Delete prospect?'}
          message="This removes them from your list, with their notes and documents. This can’t be undone."
          actionLabel={del.pending ? 'Deleting…' : 'Delete prospect'}
          busy={del.pending}
          onAction={() => asking && void del.run(asking)}
        />
      ) : (
        <Modal
          open={!!asking}
          onClose={() => !del.pending && setAsking(null)}
          width={460}
          head="large"
          icon={Trash2}
          code="CH-14501"
          title={asking ? `Delete ${asking.name}?` : 'Delete prospect?'}
          description="This removes them from your list, with their notes and documents. This can’t be undone."
          footer={
            <>
              <Button data-ctl="CTL-P014-033" variant="ghost" disabled={del.pending} onClick={() => setAsking(null)}>
                Keep them
              </Button>
              <Button data-ctl="CTL-P014-034" variant="danger" busy={del.pending} onClick={() => asking && void del.run(asking)}>
                {del.pending ? <span data-ch-code="CH-14406">Deleting…</span> : 'Delete prospect'}
              </Button>
            </>
          }
        />
      )}
      {/* A stage that saved says so for a screen reader; the control's new position is the confirmation on screen. */}
      <p className="ch-sr-only" role="status" aria-live="polite" data-ch-code={announce?.code}>
        {announce?.text}
      </p>
    </>
  );
}
