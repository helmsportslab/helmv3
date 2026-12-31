'use client';

import { BookmarkPlus, ChevronLeft, Clock, Ellipsis, Eye, Printer, Sparkles, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { copyPlanBody, deletePracticePlan } from '@/app/golf/actions/practice-plans';
import type { BlockKind, PlanBlock, PlanBodyV2, PlanWhy } from '@/lib/coachhelm/v3/practice-plan/model';
import { driftLine, type DrillDrift } from '@/lib/coachhelm/v3/practice-plan/lifecycle';
import { publishAtLine } from '@/lib/golf/practice-schedule-time';
import type { ChBankDrill, ChBuilderData } from '../../../data/practice-home-shape';
import { friendlyReason } from '../../../lib/friendly-reason';
import { haptic } from '../../../lib/haptics';
import { plural } from '../../../lib/plural';
import { readTypeK } from '../../../lib/type-k';
import { useChPhone } from '../../../lib/use-phone';
import { DeskTop, PhoneTop } from '../../../shell/phone-chrome';
import { usePageCrumbs } from '../../../shell/crumbs';
import { Button } from '../../../ui/Button';
import { Icon } from '../../../ui/Icon';
import { Menu, type MenuItem } from '../../../ui/Menu';
import { useToast } from '../../../ui/Toast';
import type { PlanPartData } from '../../coachhelm/plan/PlanCard';
import { pdfFailedToast, printPlan } from '../../coachhelm/plan/PrintPlan';
import { toSheetModel } from '../../coachhelm/plan/sheet/plan-sheet-model';
import { PracticeSheet } from '../PracticeSheet';
import { SaveTemplateSheet } from '../SaveTemplateSheet';
import { useLastShown, useOpenKey } from '../use-open-key';
import { PublishAtOption } from '../ScheduledPublish';
import { addBlock, blocksOf, copyBody, fmtMinutes, keyOfDrill, makeBlock, moveBlockTo, patchBlock, removeBlock, splitGroups, syncStations, totalOf } from './builder-model';
import { applyBlockDone, BlockSheet, type BlockDone, type BlockDraft } from './BlockSheet';
import { BlockEditor } from './BlockEditor';
import { BuilderNotice } from './BuilderNotice';
import { CallSheet } from './CallSheet';
import { clockWithMeridiem, copyDryToRain, fixSummary, layoutOf, pickNotice, problemsByBlock, PUBLISH_HOLD_MS, SESSION_KEY, validateBoth, withLayout, type LayoutKey, type NoticeAction } from './call-sheet-model';
import { CoachHelmPanel } from './CoachHelmPanel';
import { HeaderSheets, PlanDetails, WhoPanel, type HeaderSheetId } from './PlanDetails';
import { PlayerPreview } from './PlayerPreview';
import { PlanVariantControl, RainPlanSwitch } from './RainPlan';
import { noGroupNote, saveCaption, SessionHeader, type HeaderRowId } from './SessionHeader';
import { kindLabel, NewDrillSheet } from './Sheets';
import { TimeSheet, zonedClock, type TimeDraftConfig } from './TimeSheet';
import { dropMine, keptMine, restoredDraft, useAutosave } from './useAutosave';
import { usePlanHelper } from './usePlanHelper';
import { usePublish } from './usePublish';
import '../../../styles/practice-builder-frame.css';

export { publishHeldLine, PUBLISH_HOLD_MS } from './usePublish';

const HelperSession = lazy(() => import('./HelperSession'));

/** What a preview hands the builder in place of a tap or a run; the live builder has none. */
export interface BuilderPreview {
  ghosts?: PlanPartData;
  kept?: boolean;
  /** The publish hold already running (A_p_sent). */
  sending?: boolean;
  /** A sheet open on arrival: a block of that kind (or a new one), Add's new Team block, Day and time, or the More menu. */
  sheet?: 'block' | 'team' | 'stations' | 'course' | 'add' | 'time' | 'more';
  stale?: boolean;
  /** The save's state: Didn't save or Offline. */
  save?: 'failed' | 'offline';
  /** Publish was pressed on a plan with problems. */
  fix?: boolean;
  /** Open on the rain plan. */
  rain?: boolean;
}

const WARMUP: Partial<PlanBlock> = { title: 'Warm-up', len: 30, place: 'Range' };

/**
 * The practice builder, as a call sheet (RD-001, option A): the whole practice as one document with a session bar on top, one row per block
 * and Add a block at the end, saved as it changes. A phone edits a block in a sheet; a desk edits in an inspector (Plan details, the block, or
 * CoachHelm). Publish is one tap and a five second hold with Undo; the coach stays on the page. Coach only: the route never hands this to a player.
 */
export function Builder({ data, autoFill = false, preview, drift = [], focusPublish = false }: { data: ChBuilderData; autoFill?: boolean; preview?: BuilderPreview; /** RULES R12: frozen drills the bank changed since publish. */ drift?: DrillDrift[]; /** The plan page's "Review and publish": focus lands on Publish. */ focusPublish?: boolean }) {
  const router = useRouter();
  const phone = useChPhone();
  const toast = useToast();
  const previewing = !!preview;
  const [title, setTitle] = useState(data.title);
  const [body, setBodyState] = useState<PlanBodyV2>(data.body);
  const [why, setWhy] = useState<Record<string, PlanWhy>>(data.why);
  const setBody = useCallback((next: PlanBodyV2 | ((b: PlanBodyV2) => PlanBodyV2)) => setBodyState(next), []);
  // Dry plan or Rain plan is view state, not saved: it opens on the layout players follow (activeVariant).
  const [view, setView] = useState<LayoutKey>(preview?.rain || (data.activeVariant === 'rain' && data.body.variants.rain) ? 'rain' : 'main');
  const layout = layoutOf(body, view);
  const blocks = layout.blocks;
  const [selected, setSelected] = useState<string | null>(null);
  const [drills, setDrills] = useState<ChBankDrill[]>(data.drills);
  const [newDrill, setNewDrill] = useState(false);
  const useDrill = useRef<((d: ChBankDrill) => void) | null>(null);
  const [editing, setEditing] = useState<BlockDraft | null>(null);
  // The sheets below stay mounted as they close, so they leave the way they came; each opening starts one fresh.
  const editShown = useLastShown(editing);
  const editKey = useOpenKey(!!editing);
  const [tab, setTab] = useState<'inspector' | 'coachhelm'>('inspector');
  const [askFocus, setAskFocus] = useState(0);
  // Plan details' groups page (its Who's coming rows open it); here so it closes when a block is picked and opens from the header's row.
  const [whoPage, setWhoPage] = useState(false);
  const [sheet, setSheet] = useState<HeaderSheetId | null>(null);
  const [timeOpen, setTimeOpen] = useState(false);
  const [endPreset, setEndPreset] = useState<string | undefined>(undefined);
  const [timeAsk, setTimeAsk] = useState(0);
  const [moreOpen, setMoreOpen] = useState(preview?.sheet === 'more');
  const largeText = useLargeText();
  const [later, setLater] = useState(false);
  const [asPlayer, setAsPlayer] = useState(false);
  const [changesOpen, setChangesOpen] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [askTemplate, setAskTemplate] = useState(false);
  const templateKey = useOpenKey(askTemplate);
  const [deleting, setDeleting] = useState(false);
  const [askLeave, setAskLeave] = useState(false);
  const [lose, setLose] = useState<{ unsaved: boolean; ghosts: number }>({ unsaved: false, ghosts: 0 });
  const [restored, setRestored] = useState(false);
  const [tell, setTell] = useState(true);
  const [fixShown, setFixShown] = useState(!!preview?.fix);
  const [flash, setFlash] = useState<string | null>(null);
  const [repeating, setRepeating] = useState(false);

  const snapshot = useMemo(() => ({ title, step: 'blocks' as const, body, why }), [title, body, why]);
  const save = useAutosave({ planId: data.planId, version: data.version, snapshot, folder: data.folder ?? undefined, preview: previewing, dirty: !!data.repaired });
  const status = preview?.save ?? (preview?.stale ? 'stale' : save.status);

  // Edits this tab made that no save landed come back when it returns; another coach's save that beat ours offers them back (RULES R14).
  const [mine, setMine] = useState<ReturnType<typeof keptMine>>(null);
  useEffect(() => {
    if (previewing) return;
    setMine(keptMine(data.planId));
    const kept = restoredDraft(data.planId, data.version);
    if (!kept) return;
    setBody(kept.body);
    setWhy(kept.why);
    setTitle(kept.title);
    setRestored(true);
  }, [data.planId, data.version, previewing, setBody]);
  const dropMineCopy = () => {
    dropMine(data.planId);
    setMine(null);
  };
  const reapplyMine = () => {
    if (!mine) return;
    setBody(mine.body);
    setWhy(mine.why);
    setTitle(mine.title);
    dropMineCopy();
  };

  /* What the page knows. */
  const start = useMemo(() => new Date(data.start), [data.start]);
  const end = useMemo(() => (data.end ? new Date(data.end) : null), [data.end]);
  const kinds = useMemo(() => new Map(drills.map((d) => [d.ref, d.kind])), [drills]);
  const drillOf = useMemo(() => new Map(drills.map((d) => [d.ref, d])), [drills]);
  // Coaches are stored by name (BlockEditor's Coach rows), so a coach's clash names them rather than reading "A coach".
  const names = useMemo(() => new Map([...data.coaches.map((c): [string, string] => [c, c]), ...data.roster.map((p): [string, string] => [p.id, p.name])]), [data.coaches, data.roster]);
  const kindOf = useCallback((d: Parameters<typeof keyOfDrill>[0]) => (d ? (kinds.get(keyOfDrill(d)) ?? 'plain') : 'plain'), [kinds]);
  const drillName = useCallback((d: Parameters<typeof keyOfDrill>[0]) => (d ? (drillOf.get(keyOfDrill(d))?.name ?? null) : null), [drillOf]);
  const check = useMemo(() => validateBoth(body, { eventStart: start, eventEnd: end ?? undefined, zone: data.zone, names }), [body, start, end, data.zone, names]);
  const viewed = view === 'rain' && check.rain ? check.rain : check.main;
  const problems = useMemo(() => problemsByBlock(viewed), [viewed]);
  const fix = useMemo(() => fixSummary(check, view), [check, view]);
  // A preview opens on its sheet: the phone's block or Day and time sheet, or the desk's inspector on that block or the time popover (the
  // same block, two surfaces). It waits for an effect because the first render has only the server's guess at the surface (useChPhone),
  // and does it again if that guess was wrong. The team preview opens the drill a coach set up (d_team's Pressure finish).
  const previewOn = useRef<boolean | null>(null);
  useEffect(() => {
    const s = preview?.sheet;
    if (!s || previewOn.current === phone) return;
    previewOn.current = phone;
    if (s === 'time') {
      setTimeOpen(phone);
      if (!phone) setTimeAsk((n) => n + 1);
      return;
    }
    if (!(s === 'block' || s === 'team' || s === 'stations' || s === 'course')) return;
    const list = blocksOf(data.body, view).filter((b) => s === 'block' || b.kind === s);
    const b = list.find((x) => x.kind === 'team' && x.drill) ?? list[0];
    if (!b) return;
    setEditing(phone ? { block: b, isNew: false, layout: view } : null);
    setSelected(phone ? null : b.id);
  }, [preview?.sheet, phone, data.body, view]);
  // The desk's Fix preview arrives as after Show: the first problem's block selected in the inspector (d_conflict). Once per surface, as below.
  const fixPreviewed = useRef<boolean | null>(null);
  useEffect(() => {
    if (!preview?.fix || fixPreviewed.current === phone) return;
    fixPreviewed.current = phone;
    setSelected(phone ? null : (fix.first?.problem.blockId ?? null));
  }, [preview?.fix, phone, fix.first]);
  useEffect(() => {
    if (fixShown && fix.count === 0) setFixShown(false);
  }, [fixShown, fix.count]);
  const windowMin = end ? Math.round((+end - +start) / 60_000) : null;
  const total = totalOf(body, view);
  const leftMin = windowMin != null ? windowMin - total : null;
  const hasRain = !!body.variants.rain;
  useEffect(() => {
    if (view === 'rain' && !hasRain) setView('main');
  }, [view, hasRain]);

  const helper = usePlanHelper({ data, body, why, setBody, setWhy, preview, autoFill, onStart: () => setTab('coachhelm') });
  // A preview's save state (stale, didn't save, offline) is the page's own status, not the autosave's: Publish reads the same one, so it is
  // off in those previews as it is in use.
  const publish = usePublish({ data, body, title, save: status === save.status ? save : { ...save, status }, previewing, tell, startHeld: preview?.sending });

  /* Blocks. */
  const rangeOf = (at: number, len: number) => `${clockWithMeridiem(+start + at * 60_000, data.zone).replace(/\s?[AP]M$/, '')} to ${clockWithMeridiem(+start + (at + len) * 60_000, data.zone)}`;
  const startOf = (b: PlanBlock, isNew: boolean) => (isNew ? total : blocks.slice(0, Math.max(0, blocks.findIndex((x) => x.id === b.id))).reduce((n, x) => n + x.len, 0));
  const clockAt = (min: number) => clockWithMeridiem(+start + min * 60_000, data.zone).replace(/\s?[AP]M$/, '');
  const openNew = (kind: BlockKind, over?: Partial<PlanBlock>) => {
    const block = { ...makeBlock(kind, body, undefined, leftMin, view), ...over } as PlanBlock;
    setEditing({ block, isNew: true, layout: view });
  };
  const openBlock = (b: PlanBlock) => {
    if (phone) return setEditing({ block: b, isNew: false, layout: view });
    setTab('inspector');
    setWhoPage(false);
    setSelected((s) => (s === b.id ? null : b.id));
  };
  const doneBlock = (draft: BlockDraft, done: BlockDone) => {
    setBody((b) => applyBlockDone(b, draft, done));
    setEditing(null);
    if (draft.isNew && !phone) setSelected(done.block.id);
  };
  const editBlock = (id: string, next: PlanBlock) => setBody((b) => patchBlock(b, id, () => next, view));
  const deleteBlock = (id: string) => {
    const at = blocks.findIndex((b) => b.id === id);
    const gone = blocks[at];
    if (!gone) return;
    setBody((b) => removeBlock(b, id, view));
    setSelected(null);
    setEditing(null);
    toast({ title: `Deleted ${gone.title}`, code: 'CH-13581', action: { label: 'Undo', run: () => setBody((b) => addBlock(b, gone, at, view)) } });
  };
  const duplicate = (b: PlanBlock) => {
    const at = blocks.findIndex((x) => x.id === b.id);
    const copy = { ...structuredClone(b), id: `b-${Date.now().toString(36)}`, title: `${b.title} 2`.slice(0, 80) } as PlanBlock;
    setBody((x) => addBlock(x, copy, at + 1, view));
    setEditing(null);
    if (!phone) setSelected(copy.id);
  };
  const askTime = (to?: Date) => {
    setEndPreset(to ? zonedClock(to.toISOString(), data.zone) : undefined);
    if (phone) return setTimeOpen(true);
    setSelected(null);
    setTab('inspector');
    setTimeAsk((n) => n + 1);
  };
  const scrollTo = (selector: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.scrollIntoView({ block: 'center' }));
  /* The groups open as a page in Plan details (A_d_loaded's Who's coming rows). */
  const openWho = () => {
    toDetails();
    setWhoPage(true);
  };
  const toDetails = (selector?: string) => {
    setSelected(null);
    setTab('inspector');
    if (selector) scrollTo(selector);
  };
  const timeCfg: TimeDraftConfig = {
    eventId: data.eventId ?? '',
    planId: data.planId,
    ownTime: !!data.ownTime,
    planTimeReady: !!data.planTimeReady,
    start: data.start,
    end: data.end,
    zone: data.zone,
    inSeries: !!data.inSeries,
    plannedMin: total,
    arrivalBufferMin: body.arrivalBufferMin,
    endPreset,
    onArrive: (min) => setBody((b) => ({ ...b, arrivalBufferMin: min })),
    previewing,
  };
  const openHeaderRow = (row: HeaderRowId) => {
    if (phone) return row === 'when' ? askTime() : setSheet(row);
    if (row === 'when') return askTime();
    if (row === 'who') return openWho();
    toDetails(row === 'place' ? '#ch-prb-where' : '#ch-prb-focus');
  };

  /* Fix before publishing: Show opens the first error's block, on its own plan. */
  const showFirst = () => {
    const f = fix.first;
    const id = f?.problem.blockId;
    if (!f || !id) return;
    setView(f.layout);
    setFlash(id);
    window.setTimeout(() => setFlash(null), 1300);
    const b = layoutOf(body, f.layout).blocks.find((x) => x.id === id);
    if (b && phone) setEditing({ block: b, isNew: false, layout: f.layout });
    else setSelected(id);
  };
  const onPublish = async () => {
    const r = await publish.press({ errors: fix.count });
    if (r === 'fix') setFixShown(true);
  };
  const pubWrap = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (focusPublish) pubWrap.current?.querySelector('button')?.focus();
  }, [focusPublish]);

  /* The notice slot: one at a time, first match wins. */
  const notice = pickNotice({
    status,
    device: phone ? 'phone' : 'computer',
    staleBy: save.staleBy,
    keptMine: !!mine,
    restored,
    sending: publish.hold?.sending ?? null,
    fix: fixShown ? fix : null,
    edited: publish.edited,
    drillsFailed: data.drillsFailed,
    drift: driftLine(drift),
  });
  const onNotice = (id: NoticeAction['id']) => {
    if (id === 'loadLatest') return previewing ? undefined : window.location.reload();
    if (id === 'tryAgain') return save.retry();
    if (id === 'reapply') return reapplyMine();
    if (id === 'discard') return dropMineCopy();
    if (id === 'undo') return publish.undo();
    if (notice?.kind === 'edited') return setChangesOpen(true);
    showFirst();
  };

  /* Start from last {weekday}: its main blocks, with new ids; its focus and place only where this plan's are empty; its groups only when this plan has none. */
  const repeat = async () => {
    const from = data.repeatFrom;
    if (!from || repeating) return;
    setRepeating(true);
    const res = await copyPlanBody({ planId: from.id }).catch(() => null);
    setRepeating(false);
    if (!res?.success) return toast({ tone: 'error', title: 'Couldn’t copy that plan. Try again.' });
    const copied = copyBody(res.body, data.roster.map((r) => r.id));
    const copy = copyDryToRain(copied.variants.main);
    setBody((b) => {
      const keepGroups = b.groups.length > 0;
      const groups = keepGroups ? b.groups : copied.groups.map((g) => ({ ...g, players: g.players.filter((p) => b.players.includes(p)) }));
      const next: PlanBodyV2 = { ...b, focus: b.focus || copied.focus, place: b.place || copied.place, groups, variants: { ...b.variants, main: copy } };
      return keepGroups ? syncStations({ ...next, variants: { ...next.variants, main: { blocks: copy.blocks.map((x) => (x.kind === 'stations' ? { ...x, groupIds: groups.map((g) => g.id).slice(0, x.stations.length) } : x)) } } }) : syncStations(next);
    });
  };

  /* Leaving, deleting, printing. */
  const leave = () => router.push('/golf/dashboard/practice');
  const goBack = async () => {
    await save.flush();
    const unsaved = save.unsaved();
    const unkept = helper.helper.k === 'ghosts' ? helper.ghosts.length : 0;
    if (!unsaved && unkept === 0) return leave();
    setLose({ unsaved, ghosts: unkept });
    setAskLeave(true);
  };
  const doDelete = async () => {
    if (previewing) return setAskDelete(false);
    // A publish still inside its hold is taken back first, or leaving this page would send it for a plan that is gone.
    publish.undo();
    setDeleting(true);
    try {
      const res = await deletePracticePlan({ planId: data.planId });
      if (!res.success) {
        haptic('error');
        toast({ title: 'Couldn’t delete the plan', body: friendlyReason(res.error) ?? undefined, tone: 'error', code: 'CH-13082' });
        return;
      }
      haptic('warning');
      router.push('/golf/dashboard/practice');
    } finally {
      setDeleting(false);
    }
  };
  const sheetModel = useMemo(() => toSheetModel({ body, why, title, team: data.team, start, end, zone: data.zone, coaches: data.coaches, names, state: publish.republish ? 'Published' : 'Draft · Only coaches', drills: new Map(drills.map((d) => [d.ref, d.name])) }, 'coach'), [body, why, title, data.team, start, end, data.zone, data.coaches, names, publish.republish, drills]);
  const printIt = () => void printPlan(sheetModel).then((ok) => { if (!ok) toast(pdfFailedToast(true)); });

  /* Pieces. */
  const draftStatus = publish.republish ? 'published' : 'draft';
  const publishesAt = data.publishAt && draftStatus === 'draft' ? publishAtLine(data.publishAt, data.zone) : null;
  const saveWords = saveCaption(status, { empty: draftStatus === 'draft' && body.variants.main.blocks.length === 0 });
  const publishKey = (
    <span ref={pubWrap} className="ch-prb-pub" data-published={publish.label === 'Published' || publish.label === 'Publishing' ? '' : undefined}>
      <Button data-ctl="CTL-P017-096" variant="primary" size="sm" disabled={publish.disabled} busy={false} aria={{ label: publish.empty ? 'Publish, add a block first' : publish.label }} onClick={() => void onPublish()}>
        {publish.label}
      </Button>
    </span>
  );
  const rain = { on: hasRain, activeVariant: data.activeVariant, onTurnOn: () => { setBody((b) => withLayout(b, 'rain', copyDryToRain(b.variants.main))); setView('rain'); }, onTurnOff: () => { setBody((b) => ({ ...b, variants: { ...b.variants, rain: null } })); setView('main'); } };
  const variantControl = hasRain && body.variants.rain ? <PlanVariantControl value={view} onChange={(k) => { setView(k); setSelected(null); }} main={body.variants.main} rain={body.variants.rain} desk={!phone} /> : null;
  const showGhosts = view === 'main' && helper.helper.k === 'ghosts';
  const callSheet = (
    <>
      {helper.helper.k === 'running' && (
        <Suspense fallback={null}>
          <HelperSession request={helper.helper.request} planId={data.planId} onPlan={helper.onPlan} onDone={helper.onDone} />
        </Suspense>
      )}
      <CallSheet
        layout={layout}
        eventStart={start}
        eventEnd={end}
        zone={data.zone}
        kindOf={kindOf}
        drillName={drillName}
        problems={problems}
        desktop={!phone}
        selectedId={selected}
        flashId={flash}
        onOpen={(id) => { const b = blocks.find((x) => x.id === id); if (b) openBlock(b); }}
        addOpen={preview?.sheet === 'add'}
        onAdd={(k) => openNew(k)}
        onMove={(id, to) => setBody((b) => moveBlockTo(b, id, to, view))}
        onExtend={(to) => askTime(to)}
        onOpenTime={() => askTime()}
        ghosts={showGhosts ? helper.ghosts : undefined}
        helper={helper.helper.k === 'running' ? 'running' : helper.helper.k === 'failed' ? 'failed' : 'idle'}
        canSwap={(id) => { const g = helper.ghosts.find((x) => x.id === id); return !!g && helper.altsOf(g).length > 0; }}
        onKeepGhost={(id) => { const g = helper.ghosts.find((x) => x.id === id); if (g) helper.keep(g); }}
        onSwapGhost={(id) => helper.setSwap(helper.ghosts.find((x) => x.id === id) ?? null)}
        onSkipGhost={helper.skip}
        onKeepAll={helper.keepAll}
        onRemoveAll={helper.removeAll}
        onRetryHelper={() => helper.startFill()}
        onAddWarmup={() => openNew('team', WARMUP)}
        repeatFrom={data.repeatFrom}
        onRepeat={() => void repeat()}
        repeating={repeating}
        onDraft={data.helperOn ? (phone ? () => helper.startFill() : () => setTab('coachhelm')) : undefined}
        above={variantControl}
      />
    </>
  );
  // "Ask CoachHelm to change it" under the plan (from option D): the same CoachHelm box the More menu and Plan details open.
  const askHelm = phone ? () => setSheet('helm') : () => { setTab('coachhelm'); setAskFocus((n) => n + 1); };
  const askLine = data.helperOn && blocks.length > 0 ? (
    <button data-ctl="CTL-P017-259" type="button" className="ch-prb-ask" onClick={askHelm}>
      <Icon icon={Sparkles} size={16} />
      <span>Ask CoachHelm to change it</span>
    </button>
  ) : null;
  const headerProps = {
    title,
    onTitle: setTitle,
    noGroup: noGroupNote(problems.get(SESSION_KEY)),
    onOpen: openHeaderRow,
    dayWord: data.dayWord,
    start,
    end,
    zone: data.zone,
    place: body.place,
    focus: body.focus,
    players: body.players.length,
    coaches: data.coaches.length,
    groups: body.groups.length,
    groupNames: body.groups.map((g) => g.name),
  };
  const noticeEl = <BuilderNotice className="ch-prb-notice" notice={notice} onAction={onNotice} holdStartedAt={publish.hold?.startedAt} holdMs={PUBLISH_HOLD_MS} tell={tell} onTellChange={setTell} />;
  const active = blocks.find((b) => b.id === selected) ?? null;
  // The desk's panel: another block, Plan details or CoachHelm starts at its top and fades in, so the change reads as a new subject.
  const panel = useRef<HTMLElement | null>(null);
  const panelShows = tab === 'coachhelm' && data.helperOn ? 'coachhelm' : (active?.id ?? 'details');
  const panelShowed = useRef(panelShows);
  useLayoutEffect(() => {
    if (panelShowed.current === panelShows) return;
    panelShowed.current = panelShows;
    if (!panel.current) return;
    panel.current.scrollTop = 0;
    panel.current.dataset.swapped = '';
  }, [panelShows]);
  const blockEditor = (b: PlanBlock, mode: 'sheet' | 'inspector', isNew = false) => ({
    clockRange: rangeOf(startOf(b, isNew), b.len),
    clock: (m: number) => clockAt(startOf(b, isNew) + m),
    coaches: data.coaches,
    drills,
    bankNote: data.drillsFailed ? <p className="ch-prc-note">Some drills didn’t load. Drills you’ve used still show.</p> : undefined,
    onNewDrill: (use: (d: ChBankDrill) => void) => { useDrill.current = use; setNewDrill(true); },
    problems: problems.get(b.id),
    playerNames: names,
    mode,
  });
  const helperText = helper.helper;

  const moreItems: MenuItem[] = [
    { label: 'Preview as a player', icon: Eye, onSelect: () => setAsPlayer(true) },
    { label: 'Print or share', icon: Printer, onSelect: printIt },
    { label: 'Save as template', icon: BookmarkPlus, onSelect: () => setAskTemplate(true) },
    ...(data.publishAt !== undefined ? [{ label: publishesAt ? `Publishes ${publishesAt}` : 'Publish later', icon: Clock, onSelect: () => setLater(true) } as MenuItem] : []),
    ...(data.helperOn ? [{ label: 'Change with CoachHelm', icon: Sparkles, onSelect: () => setSheet('helm') } as MenuItem] : []),
    ...(!publish.republish ? ([{ kind: 'separator' }, { label: 'Delete draft', icon: Trash2, danger: true, feel: 'warning', onSelect: () => setAskDelete(true) }] as MenuItem[]) : []),
  ];

  /* The phone's bar: Back, the save caption, More and Publish. It stays so when the title scrolls away (A_p_many): no title in the bar. */
  usePageCrumbs(phone ? null : ['Practice', title.trim() || 'Untitled plan']);

  const sheets = (
    <>
      {editShown && (
        <BlockSheet
          key={`${editKey}:${editShown.block.id}`}
          open={!!editing}
          draft={editShown}
          body={body}
          {...blockEditor(editShown.block, 'sheet', editShown.isNew)}
          onCancel={() => setEditing(null)}
          onDone={(done) => doneBlock(editShown, done)}
          onRemove={() => deleteBlock(editShown.block.id)}
          onDuplicate={duplicate}
          renderGroups={({ body: b, setBody: set }) => <WhoPanel body={b} roster={data.roster} saved={data.savedGroups} setBody={(fn) => set(fn)} />}
        />
      )}
      <NewDrillSheet
        open={newDrill}
        onClose={() => setNewDrill(false)}
        teamId={data.teamId}
        preview={previewing}
        onSaved={(d) => {
          setDrills((list) => [d, ...list]);
          setNewDrill(false);
          toast({ title: 'Saved to your drill bank', code: 'CH-13083' });
          useDrill.current?.(d);
        }}
      />
      <HeaderSheets open={sheet} onClose={() => setSheet(null)} data={data} body={body} setBody={setBody} onAsk={(w) => helper.startFill(w)} />
      <TimeSheet {...timeCfg} open={timeOpen} onClose={() => { setTimeOpen(false); setEndPreset(undefined); }} />
      <PlayerPreview open={asPlayer} onClose={() => setAsPlayer(false)} body={body} roster={data.roster} eventStart={data.start} zone={data.zone} layout={view} kindOf={kindOf} />
      <PracticeSheet open={later} onClose={() => setLater(false)} title="Publish later" actionLabel="Done" onAction={() => setLater(false)}>
        {data.publishAt !== undefined && <PublishAtOption planId={data.planId} start={data.start} zone={data.zone} publishAt={data.publishAt} held={status !== 'saved' && status !== 'saving'} onDone={() => setLater(false)} />}
      </PracticeSheet>
      <PracticeSheet open={changesOpen} onClose={() => setChangesOpen(false)} title="What changed" actionLabel="Done" onAction={() => setChangesOpen(false)}>
        <ul className="ch-prc-probs">{(publish.edited?.lines ?? []).map((l) => <li key={l}>{l}</li>)}</ul>
      </PracticeSheet>
      <PracticeSheet open={askLeave} onClose={() => setAskLeave(false)} title={lose.unsaved ? 'Leave without saving?' : 'Leave without keeping the suggestions?'} actionLabel="Leave" danger onAction={leave} code={lose.unsaved ? 'CH-13080' : undefined}>
        {lose.unsaved && <p className="ch-prc-note">Your latest changes haven’t saved. If you leave now, they’re lost.</p>}
        {lose.ghosts > 0 && <p className="ch-prc-note">{lose.ghosts === 1 ? 'CoachHelm’s suggestion isn’t in the plan. If you leave now, it’s gone.' : `CoachHelm’s ${plural(lose.ghosts, 'suggestion')} aren’t in the plan. If you leave now, they’re gone.`}</p>}
      </PracticeSheet>
      <SaveTemplateSheet key={`template:${templateKey}`} open={askTemplate} onClose={() => setAskTemplate(false)} teamId={data.teamId} name={title} plan={() => body} preview={previewing} />
      <PracticeSheet open={askDelete} onClose={() => setAskDelete(false)} title="Delete this draft?" actionLabel="Delete" danger onAction={() => void doDelete()} busy={deleting} code="CH-13082">
        <p className="ch-prc-note">This can’t be undone. A plan with players’ scores is kept.</p>
      </PracticeSheet>
      <PracticeSheet open={!!helper.swap} onClose={() => helper.setSwap(null)} title="Swap drill" actionLabel="Done" onAction={() => helper.setSwap(null)} code="CH-13895">
        <div className="ch-prc-bank">
          {helper.swap && helper.altsOf(helper.swap).map((a) => (
            <button data-ctl="CTL-P017-092" key={a.ref} type="button" className="ch-prc-drill" onClick={() => helper.pickSwap(helper.swap!, a.ref)}>
              <b>{a.name}</b>
              <span className="ch-num">{kindLabel(a.kind)} · {fmtMinutes(a.min)} · {a.line}</span>
            </button>
          ))}
        </div>
      </PracticeSheet>
    </>
  );

  if (phone) {
    return (
      <main className="ch-page ch-prb-page is-phone" data-ch="practice-builder" aria-labelledby="ch-prb-title">
        <PhoneTop
          lead
          back={{ label: 'Practice', ariaLabel: 'Back to Practice', onBack: () => void goBack() }}
          title={largeText || publish.hold ? undefined : <span className="ch-prb-bar__s">{saveWords}</span>}
          action={
            <>
              <Menu label="More" open={moreOpen} onOpenChange={setMoreOpen} items={moreItems} trigger={(p) => <button data-ctl="CTL-P017-192" type="button" {...p} className="ch-pbar__icon ch-prb-more" aria-label="More"><Icon icon={Ellipsis} size={20} /></button>} />
              {publishKey}
            </>
          }
        />
        {noticeEl}
        <SessionHeader variant="phone" titleId="ch-prb-title" {...headerProps} />
        {callSheet}
        {/* An empty plan has nothing to copy for rain: the design's empty page ends at the card (A_p_empty). Rain plan follows the card
            straight away (A_p_many); the CoachHelm line closes the page. */}
        {body.variants.main.blocks.length > 0 && <div className="ch-prb-rain"><RainPlanSwitch {...rain} /></div>}
        {askLine}
        {sheets}
      </main>
    );
  }

  const deskSave = status === 'saving' ? 'Saving…' : saveCaption(status, { empty: draftStatus === 'draft' && body.variants.main.blocks.length === 0, publishesAt });
  return (
    <main className="ch-prb-page is-desk" data-ch="practice-builder" aria-labelledby="ch-prb-title">
      <DeskTop>
        <span className="ch-prb-desk__save ch-num" role="status" data-draft={draftStatus === 'draft' ? '' : undefined}>
          {draftStatus === 'draft' && status === 'saved' && body.variants.main.blocks.length > 0 && !publishesAt ? 'Draft · ' : ''}{deskSave}
        </span>
        <button data-ctl="CTL-P017-093" type="button" className="ch-prb-desk__icon" aria-label="Print" onClick={printIt}><Icon icon={Printer} size={18} /></button>
        <Button data-ctl="CTL-P017-095" size="sm" onClick={() => setAsPlayer(true)}>Preview<span className="ch-prb-preview-detail"> as a player</span></Button>
        {publishKey}
      </DeskTop>
      <div className="ch-prb-desk">
        <div className="ch-prb-desk__main">
          {noticeEl}
          <SessionHeader variant="desk" titleId="ch-prb-title" {...headerProps} />
          {callSheet}
          {askLine}
        </div>
        <aside ref={panel} className="ch-prb-panel" aria-label="Inspector">
          {/* No Inspector | CoachHelm toggle (A_d_loaded): CoachHelm takes the inspector's place from "Ask CoachHelm to change it" under the
              plan (or a fill), with Back to what the inspector showed. */}
          {tab === 'coachhelm' && data.helperOn ? (
            // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Escape from any control in the panel goes back.
            <div className="ch-prb-panel__helm" onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); setTab('inspector'); } }}>
              <button data-ctl="CTL-P017-261" type="button" className="ch-prb-panel__back" onClick={() => setTab('inspector')}>
                <Icon icon={ChevronLeft} size={18} />
                <span>{active ? active.title.trim() || 'Block' : 'Plan details'}</span>
              </button>
              <CoachHelmPanel data={data} helper={helperText} onFill={helper.startFill} focusAsk={askFocus} />
            </div>
          ) : active ? (
            <BlockEditor key={active.id} block={active} body={body} layout={view} onChange={(n) => editBlock(active.id, n)} onSplit={(n) => setBody((b) => splitGroups(b, n))} onOpenGroups={openWho} onDuplicate={() => duplicate(active)} onDelete={() => deleteBlock(active.id)} {...blockEditor(active, 'inspector')} />
          ) : (
            <PlanDetails data={data} body={body} setBody={setBody} time={timeCfg} rain={rain} openTime={timeAsk} who={whoPage} onWho={setWhoPage} saveWords={deskSave} onPublishLater={data.publishAt !== undefined ? () => setLater(true) : undefined} onSaveTemplate={() => setAskTemplate(true)} onDelete={!publish.republish ? () => setAskDelete(true) : undefined} />
          )}
        </aside>
      </div>
      {sheets}
    </main>
  );
}

/** XXL Text Size and up: the phone bar has no room left for its caption between Back, More and Publish (A_p_big). */
function useLargeText(): boolean {
  const [large, setLarge] = useState(false);
  useEffect(() => {
    const html = document.documentElement;
    const read = () => setLarge(readTypeK(html) >= 1.2);
    read();
    // The Text Size lands on <html> as --ch-type-scale (TypeScaleScript, lib/dynamic-type.ts), whenever iOS reports a change; a resize
    // covers a browser's own root size.
    const seen = new MutationObserver(read);
    seen.observe(html, { attributes: true, attributeFilter: ['style'] });
    window.addEventListener('resize', read);
    return () => {
      seen.disconnect();
      window.removeEventListener('resize', read);
    };
  }, []);
  return large;
}
