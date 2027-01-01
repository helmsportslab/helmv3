'use client';

import { ChevronRight, Ellipsis, Plus, Layers } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { archiveTeamDrill, copyLibraryDrill, deletePracticeGroup, deletePracticeTemplate, renamePracticeTemplate, savePracticeGroup, savePracticeTemplate, updateTeamDrill } from '@/app/golf/actions/practice-library';
import type { DrillKind, PlanArea, PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import type { ChDrillDetail, ChDrillRow, ChPracticeGroup, ChPracticeTemplate, ChRosterRow } from '../../data/practice-library-shape';
import { useRefresh } from '../../lib/use-refresh';
import { useChPhone } from '../../lib/use-phone';
import { useChSessionState } from '../../lib/session-state';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { useHScroll, useKeepInView } from '../../ui/use-hscroll';
import { plural, pluralWord } from '../../lib/plural';
import { PhoneTop } from '../../shell/phone-chrome';
import { PhoneIconAction } from '../../ui/PhoneBar';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { DrillFacts, hasFacts } from './DrillFacts';
import { Button, IconButton } from '../../ui/Button';
import { PracticeSheet } from './PracticeSheet';
import { useLastShown } from './use-open-key';
import { Icon } from '../../ui/Icon';
import { LargeTitle } from '../../ui/LargeTitle';
import { Menu } from '../../ui/Menu';
import { Modal } from '../../ui/Modal';
import { SearchField } from '../../ui/SearchField';
import { Segmented } from '../../ui/Segmented';
import { Select } from '../../ui/Select';
import { EmptyState } from '../../ui/States';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { useToast, type ShowToast } from '../../ui/Toast';
import { haptic } from '../../lib/haptics';
import { prepareSelect } from '../../lib/haptic-prepare';
import { chReport } from '../../lib/track';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { NewDrillSheet } from './builder/Sheets';
import { fmtMinutes } from './builder/builder-model';
import { PracticeTabs, type PracticeTab } from './PracticeTabs';
import { AREA_WORDS, PLAN_STARTERS } from './starters';
import { AreaSeat, seatOfBlock } from './AreaSeat';
import { PathBar } from './PathBar';
import { bankCover, type ChBankRow } from '../../data/practice-widgets-shape';
import { Tile } from '../../ui/Tile';
import { clockOffsets, GLANCE_BLOCKS, pathKind, templateArea } from './template-glance';
import { DRILL_LENGTHS, findDrills, type DrillLength } from './find-drills';
import { Input, Textarea } from '../../ui/Input';

const AREAS = Object.entries(AREA_WORDS) as Array<[PlanArea, string]>;
const KIND_WORD: Record<DrillKind, string> = { skill: 'Skill', random: 'Random', pressure: 'Pressure' };
/** A drill's facts in one line: "Putting · Skill · 20 min · Pairs". Durations as everywhere in Practice ("1 h 10"). */
const factsLine = (d: ChDrillRow) => [d.areaLabel, d.kind ? KIND_WORD[d.kind] : null, d.minutes != null ? fmtMinutes(d.minutes) : null, d.players].filter(Boolean).join(' · ');
const drillKey = (d: ChDrillRow) => `${d.source}:${d.id}`;
const DRILLS_HREF = '/golf/dashboard/practice/drills';

/**
 * Restore: an archived drill back in the bank (RULES R8). The action takes `archived: false`; the page refreshes so the
 * drill moves back into Your drills.
 */
/** A write the coach made that failed: the error haptic beside its toast (Article XX), as useAction plays it. */
function failed(toast: ShowToast, title: string, action?: { label: string; run: () => void }) {
  haptic('error');
  toast({ tone: 'error', title, action });
}

/** What a used drill name offers: the drill that has it (PRAC-C37). */
const openDrill = (router: { push: (href: string) => void }, r: { existingId?: string }) => (r.existingId ? { label: 'Open', run: () => router.push(`${DRILLS_HREF}/${r.existingId}`) } : undefined);

function useRestoreDrill(preview: boolean) {
  const router = useRouter();
  const toast = useToast();
  const { refresh } = useRefresh();
  const [restoring, setRestoring] = useState(false);
  const restore = async (drillId: string) => {
    if (preview) return;
    setRestoring(true);
    const r = await archiveTeamDrill({ drillId, archived: false }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.drill', action: 'practice.restoreDrill', severity: 'high' });
      return { success: false as const, error: 'Couldn’t restore the drill.', existingId: undefined };
    });
    setRestoring(false);
    if (!r.success) return failed(toast, r.error ?? 'Couldn’t restore the drill.', openDrill(router, r));
    haptic('success');
    toast({ title: 'Back in your drills' });
    refresh();
  };
  return { restore, restoring };
}

/** The same head on every tab: the title, the tab's action, and the tabs. */
function LibraryHead({ tab, title, actionLabel, onAction }: { tab: PracticeTab; title: string; actionLabel?: string; onAction?: () => void }) {
  const phone = useChPhone();
  return (
    <>
      {phone && <PhoneTop start heading={false} title={title} action={actionLabel && onAction ? <PhoneIconAction data-ctl="CTL-P017-008" icon={Plus} label={actionLabel} onClick={onAction} /> : undefined} />}
      <header className="ch-prc-h">
        <LargeTitle id="ch-prc-title">{title}</LargeTitle>
        {!phone && actionLabel && onAction && (
          <div className="ch-prc-h__a">
            <Button data-ctl="CTL-P017-009" variant="primary" leftIcon={Plus} onClick={onAction}>
              {actionLabel}
            </Button>
          </div>
        )}
      </header>
      <PracticeTabs active={tab} />
    </>
  );
}

/**
 * `tagged` shows the GolfHelm chip; the GolfHelm section's heading already says it, so only the team's own list asks (L-011).
 * On a phone a row opens the drill's page. On a Mac (`onSelect`) it shows the drill in the pane beside the list.
 */
function DrillRowLink({ d, tagged = true, selected = false, onSelect, 'data-ctl': ctl }: { d: ChDrillRow & Partial<Pick<ChDrillDetail, 'usedIn' | 'lastUsed'>>; tagged?: boolean; selected?: boolean; onSelect?: (key: string) => void; 'data-ctl'?: string }) {
  const inner = (
    <>
      <AreaSeat part={d.area} />
      <span className="ch-prc-row__m">
        <span className="ch-prc-row__top">
          <b>{d.name}</b>
          {tagged && d.source === 'lib' && <Badge>GolfHelm</Badge>}
          {d.archived && <Badge>Archived</Badge>}
        </span>
        <span className="ch-prc-row__w ch-num">{factsLine(d)}</span>
        {d.levels && <span className="ch-prc-row__l ch-num">{d.levels}</span>}
      </span>
      {/* How often it is used, where the read said: "Not used yet" is a fact too. */}
      {d.usedIn != null && (
        <span className="ch-prw-used ch-num">
          <b>{d.usedIn ? plural(d.usedIn, 'practice') : 'Not used yet'}</b>
          {d.lastUsed && <span>Last {d.lastUsed}</span>}
        </span>
      )}
      <Icon icon={ChevronRight} size={16} />
    </>
  );
  return (
    <li>
      {onSelect ? (
        <button data-ctl={ctl ?? 'CTL-P017-010'} type="button" className={'ch-prc-row' + (selected ? ' is-sel' : '')} aria-current={selected || undefined} aria-controls="ch-prc-dpane" onClick={() => onSelect(drillKey(d))}>
          {inner}
        </button>
      ) : (
        <Link data-ctl={ctl ?? 'CTL-P017-113'} href={`${DRILLS_HREF}/${d.id}`} className="ch-prc-row">
          {inner}
        </Link>
      )}
    </li>
  );
}

/** A drill at a glance: how long, what kind of work, who it is for, and how often the team has done it. Only what is known. */
function DrillFigures({ drill }: { drill: ChDrillDetail }) {
  const facts = [
    drill.minutes != null ? { k: 'Length', v: fmtMinutes(drill.minutes) } : null,
    drill.kind ? { k: 'Work', v: KIND_WORD[drill.kind] } : null,
    drill.players ? { k: 'Players', v: drill.players.charAt(0).toUpperCase() + drill.players.slice(1) } : null,
    drill.source === 'team' && drill.usedIn != null ? { k: 'Used in', v: drill.usedIn ? plural(drill.usedIn, 'practice') : 'No practice yet' } : null,
    drill.lastUsed ? { k: 'Last used', v: drill.lastUsed } : null,
  ].filter((f) => f !== null);
  if (!facts.length) return null;
  return (
    <dl className="ch-prw-facts is-drill">
      {facts.map((f) => (
        <div key={f.k}>
          <dt>{f.k}</dt>
          <dd className="ch-num">{f.v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The bank by part of the game: how many drills each has and how often they are used. A part with none is the gap to fill. */
function BankCover({ rows, area, onPick }: { rows: readonly ChBankRow[]; area: PlanArea | 'all'; onPick: (a: PlanArea) => void }) {
  const gaps = rows.filter((r) => r.drills === 0).map((r) => AREA_WORDS[r.area].toLowerCase());
  const unused = rows.filter((r) => r.drills > 0 && r.used === 0).map((r) => AREA_WORDS[r.area].toLowerCase());
  const most = Math.max(1, ...rows.map((r) => r.used ?? 0));
  const unread = rows.some((r) => r.drills > 0 && r.used == null);
  const line = gaps.length ? `No drill yet for ${gaps.join(', ')}.` : unused.length ? `Nothing for ${unused.join(', ')} has been in a practice yet.` : unread ? 'Every part of the game has a drill.' : 'Every part of the game has a drill you use.';
  return (
    <Tile title="What your bank covers" icon={Layers} className="ch-prw-bank" meta={plural(rows.reduce((n, r) => n + r.drills, 0), 'drill')}>
      <p className="ch-prw-lead">{line}</p>
      <ul className="ch-prw-cover">
        {rows.map((r) => (
          <li key={r.area}>
            <button data-ctl="CTL-P017-288" type="button" aria-pressed={area === r.area} disabled={r.drills === 0} onPointerDown={prepareSelect} onClick={() => onPick(r.area)}>
              <AreaSeat part={r.area} size="sm" lead={area === r.area} />
              <span className="ch-prw-cover__n">{AREA_WORDS[r.area]}</span>
              <span className="ch-prw-cover__d ch-num">{r.drills ? plural(r.drills, 'drill') : 'None yet'}</span>
              <span className="ch-prw-cover__bar" aria-hidden="true">
                {r.used != null && r.used > 0 && <i style={{ width: `${(r.used / most) * 100}%` }} />}
              </span>
              <span className="ch-prw-cover__u ch-num">{r.drills === 0 || r.used == null ? '' : r.used === 0 ? 'Not used' : `${r.used} ${pluralWord(r.used, 'use')}`}</span>
            </button>
          </li>
        ))}
      </ul>
    </Tile>
  );
}

/**
 * The drill beside the list on a Mac: what the drill page says, and the way to it. An archived drill offers Restore here,
 * the pane's one action besides opening it (RULES R8).
 */
function DrillPane({ drill, preview }: { drill: ChDrillDetail; preview: boolean }) {
  const { restore, restoring } = useRestoreDrill(preview);
  return (
    <aside id="ch-prc-dpane" className="ch-prc-dpane" aria-label={`${drill.name}, the drill`}>
      <header className="ch-prc-dpane__h">
        {(drill.source === 'lib' || drill.archived) && (
          <span className="ch-prc-dpane__tags">
            {drill.source === 'lib' && <Badge>GolfHelm</Badge>}
            {drill.archived && <Badge tone="warning">Archived</Badge>}
          </span>
        )}
        <div className="ch-prw-dh">
          <AreaSeat part={drill.area} />
          <h2>{drill.name}</h2>
        </div>
      </header>
      <DrillFigures drill={drill} />
      {hasFacts(drill) ? <DrillFacts drill={drill} /> : <p className="ch-prc-none">{drill.source === 'lib' ? 'GolfHelm hasn’t written a set-up for this one yet.' : 'No set-up or goal written yet. Open the drill to add them.'}</p>}
      <div className="ch-prc-dpane__a">
        {drill.archived && (
          <Button data-ctl="CTL-P017-147" variant="primary" busy={restoring} onClick={() => void restore(drill.id)}>
            Restore
          </Button>
        )}
        <Button data-ctl="CTL-P017-148" href={`${DRILLS_HREF}/${drill.id}`}>
          Open drill
        </Button>
      </div>
    </aside>
  );
}

/** Drills (N-00 4.1): search, area chips, the team's bank, then GolfHelm's library. */
export function DrillsPage({ teamId, team, library, preview = false }: { teamId: string; team: ChDrillDetail[]; library: ChDrillDetail[]; preview?: boolean }) {
  const router = useRouter();
  const { refresh } = useRefresh();
  // Kept for the visit, so opening a drill and coming back keeps the search and the area (PRAC-C26).
  const [q, setQ] = useChSessionState('q', '');
  const [area, setArea] = useChSessionState<PlanArea | 'all'>('area', 'all');
  // An area chip ticks only when the area changes (Article XX: a choice, only when its value changed).
  const pickArea = (v: PlanArea | 'all') => {
    if (v !== area) haptic('select');
    setArea(v);
  };
  const [creating, setCreating] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [length, setLength] = useChSessionState<DrillLength>('length', 'any');
  const [scored, setScored] = useChSessionState('scored', false);
  const find = useMemo(() => ({ q, area, length, scored }), [q, area, length, scored]);
  // Any choice but the words: an empty list then is a filter that is on, never a bank with nothing in it (PRAC-C54).
  const narrowed = area !== 'all' || length !== 'any' || scored;
  const showAll = () => {
    setQ('');
    setArea('all');
    setLength('any');
    setScored(false);
  };
  // The bank, and what it archived: an archived drill keeps its plans and can be restored (RULES R8), so it is listed apart, never dropped.
  const bank = useMemo(() => team.filter((d) => !d.archived), [team]);
  const shelved = useMemo(() => team.filter((d) => d.archived), [team]);
  const mine = useMemo(() => findDrills(bank, find), [bank, find]);
  const theirs = useMemo(() => findDrills(library, find), [library, find]);
  const archived = useMemo(() => findDrills(shelved, find), [shelved, find]);
  // An area with no drill in it is not offered, unless it is the one already chosen. The same for Scored.
  const every = useMemo(() => [...team, ...library], [team, library]);
  const areas = AREAS.filter(([v]) => v === area || every.some((d) => d.area === v));
  const canScore = scored || every.some((d) => d.scored);
  const phone = useChPhone();
  // On a Mac the list keeps a drill open beside it: the one picked while it is still in the list, else the first shown.
  const listed = [...mine, ...theirs, ...archived];
  const open = phone ? null : (listed.find((d) => drillKey(d) === picked) ?? listed[0] ?? null);
  const select = phone ? undefined : setPicked;
  const isOpen = (d: ChDrillRow) => !!open && drillKey(open) === drillKey(d);
  const cover = useMemo(() => bankCover(bank), [bank]);
  const coverCard = bank.length > 0 && (
    <SectionBoundary surface="practice.drills.cover" label="What your bank covers" code="CH-13204">
      <BankCover rows={cover} area={area} onPick={(a) => pickArea(a === area ? 'all' : a)} />
    </SectionBoundary>
  );
  const areaRow = useRef<HTMLDivElement | null>(null);
  const areaEdges = useHScroll(areaRow);
  useKeepInView(areaRow, '[aria-pressed="true"]', `${phone}:${area}`, useChReducedMotion());
  return (
    <main className={'ch-page ch-prc' + (phone ? ' is-phone' : '')} data-ch="practice" aria-labelledby="ch-prc-title">
      <LibraryHead tab="drills" title="Drills" actionLabel="New drill" onAction={() => setCreating(true)} />
      {/* Search and the areas: one line on a Mac; on a phone the areas are one row that scrolls sideways, its clipped edge fading and the chosen area kept whole. */}
      <div className="ch-prc-find">
        <SearchField value={q} onChange={setQ} placeholder="Search drills" label="Search drills" />
        <div ref={areaEdges} className="ch-hscroll ch-pills ch-prc-areas" role="group" aria-label="Area">
          <button data-ctl="CTL-P017-011" type="button" className="ch-pill" aria-pressed={area === 'all'} onPointerDown={prepareSelect} onClick={() => pickArea('all')}>
            All
          </button>
          {areas.map(([v, label]) => (
            <button data-ctl="CTL-P017-012" key={v} type="button" className="ch-pill" aria-pressed={area === v} onPointerDown={prepareSelect} onClick={() => pickArea(v)}>
              {label}
            </button>
          ))}
        </div>
        <div className="ch-prc-find__more">
          <Select<DrillLength> label="Length" value={length} options={DRILL_LENGTHS} onChange={setLength} />
          {canScore && (
            <button
              data-ctl="CTL-P017-276"
              type="button"
              className="ch-pill"
              aria-pressed={scored}
              onPointerDown={prepareSelect}
              onClick={() => {
                haptic('select');
                setScored(!scored);
              }}
            >
              Scored
            </button>
          )}
        </div>
      </div>
      {mine.length === 0 && theirs.length === 0 && archived.length === 0 ? (
        <div className="ch-br-empty">
        <EmptyState
          kind={q.trim() || narrowed ? 'filtered' : 'first-run'}
          title={q.trim() ? `No drills match “${q.trim()}”` : narrowed ? 'No drills match these filters' : 'No drills here yet'}
          body={narrowed ? 'Take the filters off to see every drill.' : q.trim() ? 'Try another word, or save it as a new drill.' : 'New drills you save show up here.'}
          action={
            narrowed ? (
              <Button data-ctl="CTL-P017-277" variant="primary" onClick={showAll}>
                Show all drills
              </Button>
            ) : (
              <Button data-ctl="CTL-P017-013" variant="primary" onClick={() => setCreating(true)}>
                New drill
              </Button>
            )
          }
        />
        </div>
      ) : (
        <div className={'ch-prc-drills' + (open ? ' has-pane' : '')}>
          <div className="ch-prc-drills__list">
            <section className="ch-prc-sec" aria-label="Your drills">
              <h2>
                Your drills <span className="ch-prc-sec__n ch-num">{mine.length}</span>
              </h2>
              <SectionBoundary surface="practice.drills.team" label="Your drills" code="CH-13204">
                {mine.length ? <ul className="ch-prc-list is-drills">{mine.map((d) => <DrillRowLink data-ctl="CTL-P017-014" key={d.id} d={d} selected={isOpen(d)} onSelect={select} />)}</ul> : <p className="ch-prc-none">{bank.length ? 'None in this area.' : 'None yet. Copy a GolfHelm drill, or add your own.'}</p>}
              </SectionBoundary>
            </section>
            <section className="ch-prc-sec" aria-label="GolfHelm drills">
              <h2>
                GolfHelm drills <span className="ch-prc-sec__n ch-num">{theirs.length}</span>
              </h2>
              <SectionBoundary surface="practice.drills.library" label="GolfHelm drills" code="CH-13204">
                {theirs.length ? <ul className="ch-prc-list is-drills">{theirs.map((d) => <DrillRowLink data-ctl="CTL-P017-015" key={d.id} d={d} tagged={false} selected={isOpen(d)} onSelect={select} />)}</ul> : <p className="ch-prc-none">{area === 'bunker' || area === 'fitness' ? `No GolfHelm drills for ${AREA_WORDS[area]} yet.` : 'None in this area.'}</p>}
              </SectionBoundary>
            </section>
            {archived.length > 0 && (
              <details className="ch-prc-sec ch-prc-fold" open={archived.some(isOpen) || undefined}>
                <summary data-ctl="CTL-P017-149">
                  Archived <span className="ch-prc-sec__n ch-num">{archived.length}</span>
                </summary>
                <p className="ch-prc-none">Out of your bank. Plans that use one keep it; restore one to plan with it again.</p>
                <ul className="ch-prc-list is-drills">{archived.map((d) => <DrillRowLink data-ctl="CTL-P017-106" key={d.id} d={d} selected={isOpen(d)} onSelect={select} />)}</ul>
              </details>
            )}
          </div>
          {open ? (
            <div className="ch-prw-dside">
              <DrillPane key={drillKey(open)} drill={open} preview={preview} />
              {coverCard}
            </div>
          ) : (
            coverCard
          )}
        </div>
      )}
      <NewDrillSheet
        open={creating}
        onClose={() => setCreating(false)}
        teamId={teamId}
        preview={preview}
        onSaved={() => {
          setCreating(false);
          refresh();
        }}
        taken={{
          label: 'Open it',
          onUse: (id) => {
            setCreating(false);
            router.push(`${DRILLS_HREF}/${id}`);
          },
        }}
      />
    </main>
  );
}

type DrillFields = { name: string; area: string; kind: DrillKind; minutes: number; setup: string; goal: string };
const drillFields = (d: ChDrillDetail): DrillFields => ({ name: d.name, area: d.area ?? 'putting', kind: d.kind ?? 'skill', minutes: d.minutes ?? 20, setup: d.setup, goal: d.goal });

/** One drill, every field. A team drill can be edited and archived; a library drill can only be copied. */
export function DrillPage({ teamId, drill, preview = false, scoring = null }: { teamId: string; drill: ChDrillDetail; preview?: boolean; /** Practice F5: a team drill's Scoring (format and recent results). */ scoring?: ReactNode }) {
  const phone = useChPhone();
  const router = useRouter();
  const toast = useToast();
  const { refresh } = useRefresh();
  const [editing, setEditing] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [busy, setBusy] = useState(false);
  // Each opening starts from the drill as saved; closing with a change asks first.
  const [form, setForm] = useState(() => drillFields(drill));
  const [from, setFrom] = useState(form);
  const { name, area, kind, minutes, setup, goal } = form;
  const put = (patch: Partial<DrillFields>) => setForm((f) => ({ ...f, ...patch }));
  const edit = () => {
    const now = drillFields(drill);
    setForm(now);
    setFrom(now);
    setEditing(true);
  };
  const team = drill.source === 'team';
  const archived = team && drill.archived;
  const { restore, restoring } = useRestoreDrill(preview);
  const save = async () => {
    if (preview) return setEditing(false);
    setBusy(true);
    const r = await updateTeamDrill({ teamId, drillId: drill.id, name, area, kind, minutes, setup, goal }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.drill', action: 'practice.updateDrill', severity: 'high' });
      return { success: false as const, error: 'Couldn’t save the drill.', existingId: undefined };
    });
    setBusy(false);
    if (!r.success) return failed(toast, r.error ?? 'Couldn’t save the drill.', openDrill(router, r));
    haptic('success');
    toast({ title: 'Drill saved' });
    setEditing(false);
    refresh();
  };
  const copy = async () => {
    if (preview) return;
    setBusy(true);
    const r = await copyLibraryDrill({ teamId, drillId: drill.id }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.drill', action: 'practice.copyDrill', severity: 'high' });
      return { success: false as const, error: 'Couldn’t copy the drill.', existingId: undefined };
    });
    setBusy(false);
    if (!r.success) return failed(toast, r.error ?? 'Couldn’t copy the drill.', openDrill(router, r));
    haptic('success');
    toast({ title: 'Added to your drills' }); // L-080: the page's own word, not "bank"
    router.push(`/golf/dashboard/practice/drills/${r.id}`);
  };
  const archive = async () => {
    if (preview) return setArchiving(false);
    setBusy(true);
    const r = await archiveTeamDrill({ drillId: drill.id, archived: true }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.drill', action: 'practice.archiveDrill', severity: 'high' });
      return { success: false as const, error: 'Couldn’t archive the drill.' };
    });
    setBusy(false);
    if (!r.success) return failed(toast, r.error ?? 'Couldn’t archive the drill.');
    // A confirmed destructive write: its one haptic is the warning as it lands (Article XX), so the key plays none.
    haptic('warning');
    toast({ title: 'Drill archived', action: { label: 'Undo', run: () => void restore(drill.id) } });
    router.push(DRILLS_HREF);
  };
  return (
    <main className={'ch-page ch-prc ch-prc-drillpage' + (phone ? ' is-phone' : '')} data-ch="practice" aria-labelledby="ch-prc-title">
      {phone && <PhoneTop title="Drill" back={{ label: 'Drills', onBack: () => router.push('/golf/dashboard/practice/drills') }} />}
      <header className="ch-prc-h">
        <div>
          <LargeTitle id="ch-prc-title">{drill.name}</LargeTitle>
          <p className="ch-prc-h__line ch-num ch-prw-dline">
            <AreaSeat part={drill.area} size="sm" />
            {archived && <Badge tone="warning">Archived</Badge>}
            {factsLine(drill)}
          </p>
        </div>
        <div className="ch-prc-h__a is-page">
          {archived ? (
            // Archived: out of the bank, its plans keep it. The one thing to do is put it back (RULES R8).
            <Button data-ctl="CTL-P017-150" variant="primary" busy={restoring} onClick={() => void restore(drill.id)}>
              Restore
            </Button>
          ) : team ? (
            <>
              <Button data-ctl="CTL-P017-016" onClick={() => setArchiving(true)}>Archive</Button>
              <Button data-ctl="CTL-P017-017" variant="primary" onClick={edit}>
                Edit
              </Button>
            </>
          ) : (
            <Button data-ctl="CTL-P017-018" variant="primary" busy={busy} onClick={() => void copy()}>
              Add to your drills
            </Button>
          )}
        </div>
      </header>
      {team && drill.usedIn != null && (
        <p className="ch-prc-none ch-num">
          {archived && 'Archived. Plans that use it keep it. '}
          {drill.usedIn ? `Used in ${plural(drill.usedIn, 'practice')}${drill.lastUsed ? `, last on ${drill.lastUsed}` : ''}` : 'Not used in a practice yet'}
        </p>
      )}
      <div className="ch-prw-dpage">
        <div className="ch-prw-dpage__f">
          {hasFacts(drill) ? <DrillFacts drill={drill} /> : <p className="ch-prc-none">{team ? 'No set-up or goal written yet. Edit the drill to add them.' : 'GolfHelm hasn’t written a set-up for this one yet.'}</p>}
        </div>
        {team && scoring}
      </div>
      <PracticeSheet open={editing} onClose={() => setEditing(false)} title="Edit drill" onAction={() => void save()} actionDisabled={!name.trim()} busy={busy} dirty={JSON.stringify(form) !== JSON.stringify(from)}>
        <div className="ch-prc-fields">
          <div className="ch-field">
            <label className="ch-field__label" htmlFor="ch-prc-d-n">
              Name
            </label>
            <Input kind="text" id="ch-prc-d-n" className="ch-input" maxLength={80} value={name} onChange={(e) => put({ name: e.target.value })} />
          </div>
          <div className="ch-prc-fields__two">
            <div className="ch-field">
              <span className="ch-field__label">Area</span>
              <Select label="Area" value={area} options={AREAS.map(([value, label]) => ({ value, label }))} onChange={(v) => put({ area: v })} />
            </div>
            <div className="ch-field">
              <span className="ch-field__label">Kind</span>
              <Select<DrillKind> label="Kind" value={kind} options={[{ value: 'skill', label: 'Skill' }, { value: 'random', label: 'Random' }, { value: 'pressure', label: 'Pressure' }]} onChange={(v) => put({ kind: v })} />
            </div>
          </div>
          <div className="ch-field">
            <label className="ch-field__label" htmlFor="ch-prc-d-m">
              Minutes
            </label>
            <Input kind="numeric" id="ch-prc-d-m" className="ch-input" maxLength={3} value={minutes} onChange={(e) => put({ minutes: Number(e.target.value.replace(/\D/g, '')) })} />
          </div>
          <div className="ch-field">
            <label className="ch-field__label" htmlFor="ch-prc-d-s">
              Set-up
            </label>
            <Textarea kind="notes" id="ch-prc-d-s" className="ch-textarea" rows={3} maxLength={1000} value={setup} onChange={(e) => put({ setup: e.target.value })} />
          </div>
          <div className="ch-field">
            <label className="ch-field__label" htmlFor="ch-prc-d-g">
              Goal
            </label>
            <Input kind="text" id="ch-prc-d-g" className="ch-input" maxLength={200} value={goal} onChange={(e) => put({ goal: e.target.value })} />
          </div>
        </div>
      </PracticeSheet>
      <Modal
        open={archiving}
        onClose={() => setArchiving(false)}
        title="Archive this drill?"
        description="It leaves your bank. Drafts that use it keep working, and published plans keep their copy."
        width={420}
        footer={
          <>
            <Button data-ctl="CTL-P017-019" variant="ghost" onClick={() => setArchiving(false)}>
              Keep
            </Button>
            <Button data-ctl="CTL-P017-020" variant="danger" busy={busy} onClick={() => void archive()}>
              Archive
            </Button>
          </>
        }
      />
    </main>
  );
}

/** A saved or edited group in the list as the server orders it (by name), in place of its old row. */
function withGroup(list: ChPracticeGroup[], group: ChPracticeGroup): ChPracticeGroup[] {
  return [...list.filter((g) => g.id !== group.id), group].sort((a, b) => a.name.localeCompare(b.name));
}

/** The names a group's card lists before it counts the rest. */
const GROUP_NAMES = 8;

/** Saved groups (N-00 4.1): a card opens the sheet. Deleting never changes plans that copied it. */
export function GroupsPage({ teamId, groups: fromServer, roster, scores = null, preview = false }: { /** How each group scored last, streamed in by the route. */ scores?: ReactNode; teamId: string; groups: ChPracticeGroup[]; roster: ChRosterRow[]; preview?: boolean }) {
  const phone = useChPhone();
  const toast = useToast();
  const { refresh } = useRefresh();
  // The list shows a save or a delete the moment the action answers, not when the page's next server render lands (coach audit,
  // 13 Nov 2026: the list still said "No saved groups yet" until a reload). That render, when it comes, replaces it.
  const [groups, setGroups] = useState(fromServer);
  const [served, setServed] = useState(fromServer);
  if (served !== fromServer) {
    setServed(fromServer);
    setGroups(fromServer);
  }
  const [editing, setEditing] = useState<ChPracticeGroup | 'new' | null>(null);
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** The saved group that has the name just typed, so the message can open it (PRAC-C37). */
  const [other, setOther] = useState<ChPracticeGroup | null>(null);
  const [deleting, setDeleting] = useState(false);
  const shown = useLastShown(editing);
  const was = shown && shown !== 'new' ? shown : { name: '', playerIds: [] as string[] };
  const dirty = name !== was.name || [...picked].sort().join() !== [...was.playerIds].sort().join();
  const open = (g: ChPracticeGroup | 'new') => {
    setEditing(g);
    setName(g === 'new' ? '' : g.name);
    setPicked(g === 'new' ? [] : g.playerIds);
    setProblem(null);
    setOther(null);
  };
  const nameOf = (id: string) => roster.find((p) => p.id === id)?.name ?? 'Player';
  const left = roster.filter((p) => !groups.some((g) => g.playerIds.includes(p.id)));
  const openWith = (ids: string[]) => {
    open('new');
    setPicked(ids);
  };
  const save = async () => {
    if (preview) return setEditing(null);
    setBusy(true);
    setProblem(null);
    setOther(null);
    const r = await savePracticeGroup({ teamId, groupId: editing && editing !== 'new' ? editing.id : null, name, playerIds: picked }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.groups', action: 'practice.saveGroup', severity: 'high' });
      return { success: false as const, error: 'Couldn’t save the group.', existingId: undefined };
    });
    setBusy(false);
    if (!r.success) {
      haptic('error');
      setOther(groups.find((g) => g.id === r.existingId) ?? null);
      return setProblem(r.error ?? 'Couldn’t save the group.');
    }
    haptic('success');
    setGroups((list) => withGroup(list, { id: r.id, name: name.trim(), playerIds: picked }));
    toast({ title: 'Group saved' });
    setEditing(null);
    refresh();
  };
  const remove = async () => {
    if (preview || !editing || editing === 'new') return setDeleting(false);
    setBusy(true);
    const r = await deletePracticeGroup({ teamId, groupId: editing.id }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.groups', action: 'practice.deleteGroup', severity: 'high' });
      return { success: false as const, error: 'Couldn’t delete the group.' };
    });
    setBusy(false);
    setDeleting(false);
    if (!r.success) return failed(toast, r.error ?? 'Couldn’t delete the group.');
    haptic('warning');
    toast({ title: 'Group deleted' });
    const gone = editing.id;
    setGroups((list) => list.filter((g) => g.id !== gone));
    setEditing(null);
    refresh();
  };
  return (
    <main className={'ch-page ch-prc' + (phone ? ' is-phone' : '')} data-ch="practice" aria-labelledby="ch-prc-title">
      <LibraryHead tab="groups" title="Groups" actionLabel={groups.length > 0 ? 'New group' : undefined} onAction={() => open('new')} />
      {groups.length === 0 ? (
        <div className="ch-br-empty">
        <EmptyState
          kind="first-run"
          title="No saved groups yet"
          body="Save a group once, and any plan can use it."
          action={
            <Button data-ctl="CTL-P017-021" variant="primary" onClick={() => open('new')}>
              New group
            </Button>
          }
        />
        </div>
      ) : (
        <SectionBoundary surface="practice.groups" label="Groups" code="CH-13204">
        <ul className="ch-prc-cards">
          {/* F3 / L1: a deleted group leaves in place and the cards close up; a new one rises in. */}
          <ListPresence>
          {groups.map((g) => (
            <PresenceRow as="li" key={g.id}>
              <button data-ctl="CTL-P017-022" type="button" className="ch-prc-gcard ch-br-press" data-ch-press=".97" onClick={() => open(g)}>
                <span className="ch-prw-gh">
                  <b>{g.name}</b>
                  <span className="ch-num">{plural(g.playerIds.length, 'player')}</span>
                </span>
                <span className="ch-prw-gnames">
                  {g.playerIds.slice(0, GROUP_NAMES).map((id) => (
                    <span key={id}>
                      <Avatar name={nameOf(id)} size="xs" />
                      <span>{nameOf(id)}</span>
                    </span>
                  ))}
                  {g.playerIds.length > GROUP_NAMES && <small className="ch-num">and {g.playerIds.length - GROUP_NAMES} more</small>}
                </span>
              </button>
            </PresenceRow>
          ))}
          </ListPresence>
        </ul>
        {/* Who a plan built on these groups would leave out. */}
        {left.length > 0 ? (
          <section className="ch-prc-card ch-prw-left" aria-labelledby="ch-prw-left-h">
            <div className="ch-prw-gh">
              <h2 id="ch-prw-left-h">Not in a saved group</h2>
              <span className="ch-num">{left.length} of {roster.length}</span>
            </div>
            <span className="ch-prw-gnames">
              {left.slice(0, GROUP_NAMES).map((p) => (
                <span key={p.id}>
                  <Avatar name={p.name} size="xs" />
                  <span>{p.name}</span>
                </span>
              ))}
              {left.length > GROUP_NAMES && <small className="ch-num">and {left.length - GROUP_NAMES} more</small>}
            </span>
            <Button data-ctl="CTL-P017-286" onClick={() => openWith(left.map((p) => p.id))}>
              {left.length === 1 ? 'New group with them' : `New group with these ${left.length}`}
            </Button>
          </section>
        ) : (
          roster.length > 0 && <p className="ch-prw-foot ch-num">All {plural(roster.length, 'player')} are in a saved group.</p>
        )}
        {scores}
        </SectionBoundary>
      )}
      <PracticeSheet open={!!editing} onClose={() => setEditing(null)} title={shown === 'new' ? 'New group' : 'Edit group'} onAction={() => void save()} actionDisabled={!name.trim()} busy={busy} dirty={dirty} full>
        <div className="ch-prc-fields">
          {problem && (
            <p className="ch-field__help is-error" role="alert">
              {problem}
              {other && (
                <>
                  {' '}
                  <button data-ctl="CTL-P017-278" type="button" className="ch-prc-inlinelink" onClick={() => open(other)}>
                    Open it
                  </button>
                </>
              )}
            </p>
          )}
          <div className="ch-field">
            <label className="ch-field__label" htmlFor="ch-prc-g-n">
              Name
            </label>
            <Input kind="text" id="ch-prc-g-n" className="ch-input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <ul className="ch-prc-checks" aria-label="Players">
            {roster.map((p) => (
              <li key={p.id}>
                <label>
                  <input data-ctl="CTL-P017-023" type="checkbox" checked={picked.includes(p.id)} onChange={(e) => {
                  const on = e.target.checked;
                  setPicked((list) => (on ? [...list, p.id] : list.filter((x) => x !== p.id)));
                }} />
                  <Avatar name={p.name} size="xs" />
                  <span>{p.name}</span>
                </label>
              </li>
            ))}
          </ul>
          {editing && editing !== 'new' && (
            <Button data-ctl="CTL-P017-024" variant="ghost" onClick={() => setDeleting(true)}>
              Delete group
            </Button>
          )}
        </div>
      </PracticeSheet>
      <Modal
        open={deleting}
        onClose={() => setDeleting(false)}
        title="Delete this group?"
        description="Plans that already use it keep their players."
        width={420}
        footer={
          <>
            <Button data-ctl="CTL-P017-025" variant="ghost" onClick={() => setDeleting(false)}>
              Keep
            </Button>
            <Button data-ctl="CTL-P017-026" variant="danger" busy={busy} onClick={() => void remove()}>
              Delete
            </Button>
          </>
        }
      />
    </main>
  );
}

const seatOf = (b: PlanBodyV2['variants']['main']['blocks'][number]) => templateArea(b) ?? seatOfBlock(b.kind, undefined);

const KIND_WORDS = { team: 'Everyone', group: 'In groups', own: 'Own work', course: 'On the course', break: 'Break' } as const;

/** A template from its own body: the session to scale, then its first blocks with when they start, what part of the game and how long. */
function BodyGlance({ body }: { body: PlanBodyV2 }) {
  const blocks = body.variants.main.blocks;
  const more = blocks.length - GLANCE_BLOCKS;
  const at = clockOffsets(blocks);
  const kinds = [...new Set(blocks.map((b) => pathKind(b.kind)))];
  return (
    <span className="ch-prw-tglance" aria-hidden="true">
      <PathBar parts={blocks.map((b) => ({ kind: pathKind(b.kind), min: b.len }))} />
      {/* A bar in more than one colour says what each one is. */}
      {kinds.length > 1 && (
        <span className="ch-prw-path__k">
          {kinds.map((k) => (
            <span key={k} data-kind={k}>
              {KIND_WORDS[k]}
            </span>
          ))}
        </span>
      )}
      <span className="ch-prc-glance">
        {blocks.slice(0, GLANCE_BLOCKS).map((b, i) => (
          <span key={b.id} className="ch-prw-tglance__r">
            <span className="ch-num">{at[i]}</span>
            <AreaSeat part={seatOf(b)} size="sm" />
            <span>{b.title}</span>
            <span className="ch-num">{fmtMinutes(b.len)}</span>
          </span>
        ))}
        {/* The rows are not the whole session: say how many more there are, so the glance adds up to the card's total (L-019). */}
        {more > 0 && <span className="ch-prc-glance__more">{`+${more} more ${pluralWord(more, 'block')}`}</span>}
      </span>
    </span>
  );
}

type TemplateKind = ChPracticeTemplate['kind'];
const TEMPLATE_KINDS: Array<{ value: TemplateKind; label: string }> = [{ value: 'session', label: 'Session' }, { value: 'block', label: 'Block' }, { value: 'week', label: 'Week' }];
/** "Pressure day copy", within the 60 letters a template's name holds, so a long name's copy is never refused as the same name. */
const copyName = (name: string) => `${name.slice(0, 55).trimEnd()} copy`;

/** Templates (N-00 4.16): GolfHelm's six first, then the team's, by kind. Use opens New plan with this start. */
export function TemplatesPage({ teamId, templates, preview = false }: { teamId: string; templates: ChPracticeTemplate[]; preview?: boolean }) {
  const phone = useChPhone();
  const router = useRouter();
  const toast = useToast();
  const { refresh } = useRefresh();
  const [wanted, setKind] = useState<TemplateKind>('session');
  // Only the kinds the team has are offered; when the last of one goes, the list falls back to one that is there.
  const kinds = TEMPLATE_KINDS.filter((k) => templates.some((t) => t.kind === k.value));
  const kind = kinds.some((k) => k.value === wanted) ? wanted : (kinds[0]?.value ?? 'session');
  const [renaming, setRenaming] = useState<ChPracticeTemplate | null>(null);
  const [name, setName] = useState('');
  const [deleting, setDeleting] = useState<ChPracticeTemplate | null>(null);
  const [busy, setBusy] = useState(false);
  /** A copy is being made: a second press while it saves makes no second copy. */
  const copying = useRef(false);
  const startFrom = (ref: string) => router.push(`/golf/dashboard/practice?new=1&template=${encodeURIComponent(ref)}`);
  const duplicate = async (t: { name: string; body: PlanBodyV2; kind: 'session' | 'block' }) => {
    if (preview || copying.current) return;
    copying.current = true;
    const r = await savePracticeTemplate({ teamId, name: t.name, kind: t.kind, body: t.body }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.templates', action: 'practice.saveTemplate', severity: 'high' });
      return { success: false as const, error: 'Couldn’t save the template.' };
    });
    copying.current = false;
    if (!r.success) return failed(toast, r.error ?? 'Couldn’t save the template.');
    haptic('success');
    toast({ title: 'Added to your templates' });
    refresh();
  };
  const rename = async () => {
    if (!renaming) return;
    if (preview) return setRenaming(null);
    setBusy(true);
    const r = await renamePracticeTemplate({ teamId, templateId: renaming.id, name }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.templates', action: 'practice.renameTemplate', severity: 'high' });
      return { success: false as const, error: 'Couldn’t rename the template.' };
    });
    setBusy(false);
    if (!r.success) return failed(toast, r.error ?? 'Couldn’t rename the template.');
    haptic('success');
    toast({ title: 'Template renamed' });
    setRenaming(null);
    refresh();
  };
  const remove = async () => {
    if (!deleting) return;
    if (preview) return setDeleting(null);
    setBusy(true);
    const r = await deletePracticeTemplate({ teamId, templateId: deleting.id }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.templates', action: 'practice.deleteTemplate', severity: 'high' });
      return { success: false as const, error: 'Couldn’t delete the template.' };
    });
    setBusy(false);
    setDeleting(null);
    if (!r.success) return failed(toast, r.error ?? 'Couldn’t delete the template.');
    haptic('warning');
    toast({ title: 'Template deleted' });
    refresh();
  };
  const mine = templates.filter((t) => t.kind === kind);
  return (
    <main className={'ch-page ch-prc' + (phone ? ' is-phone' : '')} data-ch="practice" aria-labelledby="ch-prc-title">
      <LibraryHead tab="templates" title="Templates" />
      <section className="ch-prc-sec" aria-label="From GolfHelm">
        <h2>From GolfHelm</h2>
        <SectionBoundary surface="practice.templates.starters" label="From GolfHelm" code="CH-13204">
        <ul className="ch-prc-cards">
          {PLAN_STARTERS.map((s) => (
            <li key={s.id} className="ch-prc-card ch-prc-tmpl">
              <button data-ctl="CTL-P017-027" type="button" className="ch-prc-tmpl__go" onClick={() => startFrom(s.id)}>
                <b>{s.name}</b>
                <span className="ch-num">Session · {fmtMinutes(s.minutes)}</span>
                <small>{s.line}</small>
                <BodyGlance body={s.body} />
              </button>
              <Menu label={`${s.name}: more`} align="end" trigger={(p) => <IconButton data-ctl="CTL-P017-028" icon={Ellipsis} size="sm" label={`${s.name}: more`} menu={p} />} items={[{ label: 'Use', onSelect: () => startFrom(s.id) }, { label: 'Duplicate to your templates', onSelect: () => void duplicate({ name: s.name, body: s.body, kind: 'session' }) }]} />
            </li>
          ))}
        </ul>
        </SectionBoundary>
      </section>
      <section className="ch-prc-sec" aria-label="Your templates">
        <div className="ch-prc-sec__h ch-br-seg">
          <h2>Your templates</h2>
          {/* L-002: nothing to filter until there are templates of two kinds. */}
          {kinds.length > 1 && <Segmented size="sm" label="Kind" value={kind} onChange={setKind} options={kinds} />}
        </div>
        <SectionBoundary surface="practice.templates.team" label="Your templates" code="CH-13204">
        {mine.length === 0 ? (
          <p className="ch-prc-none">Save a plan as a template from the builder’s menu, and it shows up here.</p>
        ) : (
          <ul className="ch-prc-cards">
            {/* A copy rises in and a deleted one closes up, as saved groups do; another kind is another list, so it cuts. */}
            <ListPresence view={kind}>
            {mine.map(({ body, ...t }) => (
              <PresenceRow as="li" key={t.id} className="ch-prc-card ch-prc-tmpl">
                {body ? (
                  <button data-ctl="CTL-P017-029" type="button" className="ch-prc-tmpl__go" onClick={() => startFrom(t.id)}>
                    <b>{t.name}</b>
                    <span className="ch-num">{t.kind === 'block' ? 'Block' : t.kind === 'week' ? 'Week' : 'Session'}{t.minutes ? ` · ${fmtMinutes(t.minutes)}` : ''}</span>
                    <BodyGlance body={body} />
                  </button>
                ) : (
                  <div className="ch-prc-tmpl__go">
                    <b>{t.name}</b>
                    <small>This template can’t be opened, so it can’t start a plan. You can delete it.</small>
                  </div>
                )}
                <Menu
                  label={`${t.name}: more`}
                  align="end"
                  trigger={(p) => <IconButton data-ctl="CTL-P017-030" icon={Ellipsis} size="sm" label={`${t.name}: more`} menu={p} />}
                  items={[
                    ...(body
                      ? [
                          { label: 'Use', onSelect: () => startFrom(t.id) },
                          // A week has no copy: the server keeps sessions and blocks only.
                          ...(t.kind === 'week' ? [] : [{ label: 'Duplicate', onSelect: () => void duplicate({ name: copyName(t.name), body, kind: t.kind === 'block' ? 'block' : 'session' }) }]),
                        ]
                      : []),
                    {
                      label: 'Rename',
                      onSelect: () => {
                        setRenaming({ ...t, body });
                        setName(t.name);
                      },
                    },
                    { label: 'Delete', danger: true, onSelect: () => setDeleting({ ...t, body }) },
                  ]}
                />
              </PresenceRow>
            ))}
            </ListPresence>
          </ul>
        )}
        </SectionBoundary>
      </section>
      <PracticeSheet open={!!renaming} onClose={() => setRenaming(null)} title="Rename template" onAction={() => void rename()} actionDisabled={!name.trim()} busy={busy} dirty={!!renaming && name !== renaming.name}>
        <div className="ch-prc-fields">
          <div className="ch-field">
            <label className="ch-field__label" htmlFor="ch-prc-t-n">
              Name
            </label>
            <Input kind="text" id="ch-prc-t-n" className="ch-input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        </div>
      </PracticeSheet>
      <Modal
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete this template?"
        description="Plans made from it stay as they are."
        width={420}
        footer={
          <>
            <Button data-ctl="CTL-P017-031" variant="ghost" onClick={() => setDeleting(null)}>
              Keep
            </Button>
            <Button data-ctl="CTL-P017-032" variant="danger" busy={busy} onClick={() => void remove()}>
              Delete
            </Button>
          </>
        }
      />
    </main>
  );
}
