'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ChartColumn, ChevronLeft, ChevronRight, MapPin, Search } from 'lucide-react';
import { CH_SECTION_ICON } from '../../../shell/nav';
import type { ChRoundType } from '../../../data/rounds-shape';
import { haptic } from '../../../lib/haptics';
import { plural } from '../../../lib/plural';
import { roving } from '../../../ui/use-roving';
import { Segmented } from '../../../ui/Segmented';
import { useAction } from '../../../lib/use-action';
import { usePhoneImmersive, usePhoneTabsHidden } from '../../../shell/phone-chrome';
import { Icon } from '../../../ui/Icon';
import { DateField } from '../../../ui/DateField';
import { InlineNotice } from '../../../ui/Notices';
import { useRefresh } from '../../../lib/use-refresh';
import { Select } from '../../../ui/Select';
import { TeeSwatch, TYPE_LABEL } from '../parts';
import { AddCourseSheet } from './AddCourseSheet';
import { CoursePicker } from './CoursePicker';
import { clearSetupDraft, readSetupDraft, restoreSetupDraft, useSetupDraftKey, writeSetupDraft } from './draft';
import { HoleConfig } from './HoleConfig';
import { offersFor, openRoundsOf, plannedRoundAt, planOf, planWords, playsPlan, roundFor } from './qualifier-rounds';
import { holesForRound, parOf, setupBlocker, startPosition, type ChSetupCourse, type ChSetupForm, type ChSetupHole, type ChSetupPick, type ChSetupPlan, type ChSetupPorts, type ChSetupQualifier, type ChStartFailure, type ChStartResult } from './shape';
import { LiveShareField, type LiveShareFlush } from './LiveShareField';
import type { LiveSharePorts } from '../../../live/share-ports';
import { glanceFor, type ChCourseGlance } from '../../../data/course-glance';
import { courseHref } from '../../../data/course-key';
import { formatFixed } from '../../../lib/format';
import '../../../styles/rounds-setup.css';

const STEPS = ['Course', 'Scorecard', 'Track'] as const;
const TYPES: ChRoundType[] = ['practice', 'tournament', 'qualifier'];

export interface RoundSetupProps {
  ports: ChSetupPorts;
  /** Live sharing (P-6): the field is drawn only when these are given and the live table exists. Not part of the setup payload. */
  liveShare?: LiveSharePorts;
  /** The player's open qualifiers, or null when they didn't load (CH-11211). */
  qualifiers: ChSetupQualifier[] | null;
  /** Today (YYYY-MM-DD), the latest date a round can have; empty until the device's day is known, and the Date reads "Today". */
  today: string;
  /** Where Back goes (the Rounds library). */
  backHref: string;
  /** The round is saved: the round screen opens tracking. */
  onStarted: (roundId: string) => void;
  /** A qualifier to play when the page opens (`?qualifier=`): chosen once, when it is in `qualifiers` with a round open. */
  preselectQualifierId?: string | null;
  /** P-7: a library course to open the picker on (`?course=`, from the course page's Start a round here); ignored when unknown. */
  preselectCourseId?: string | null;
  /** P-7 4.6: the player's history at each course, for the block under a picked course; absent or empty, no block. */
  glances?: Record<string, ChCourseGlance> | null;
  /**
   * Whether Start counts as offline, in place of `navigator.onLine` alone. The round engine reads the connection probe
   * as well (WKWebView reports false on reachable networks) and refuses an offline start itself, with its own words.
   */
  isOffline?: () => boolean;
  /** The signed-in player: with the page's team, the key of the setup kept for this tab (draft.ts). None, nothing is kept. */
  viewerId?: string | null;
}

type HolesLoad = { state: 'idle' } | { state: 'loading' } | { state: 'failed'; error: string };

/**
 * The scorecard's heading while it waits (before a course, while its holes load, and when they didn't load). On the
 * phone the scorecard is a section on the canvas whose heading is its edge, so the heading is there from the first
 * paint; the desktop card holds its place without one (`.ch-rsu-ph` draws on the phone only).
 */
function ScorecardHead() {
  return (
    <div className="ch-rsu-card__h ch-rsu-ph">
      <div>
        <h2>Scorecard</h2>
      </div>
    </div>
  );
}

/** One open qualifier, offered at the top of setup: the round it would be and where, and Play. */
function QualifierOffer({ q, pick, onPlay }: { q: ChSetupQualifier; pick: ChSetupPick | null; onPlay: (q: ChSetupQualifier) => void }) {
  const round = roundFor(q, pick);
  const plan = planOf(q, round);
  return (
    <button data-ctl="CTL-P011-115" type="button" className="ch-rsu-qual" onClick={() => onPlay(q)}>
      <span className="ch-rsu-qual__ic" aria-hidden="true">
        <Icon icon={CH_SECTION_ICON.qualifiers} size={17} />
      </span>
      <span className="ch-rsu-qual__b">
        <em>Open qualifier</em>
        <b>{q.name}</b>
        <span>{[`Round ${round} of ${q.rounds}`, plan?.courseName ?? q.courseName, plan?.tee?.name].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="ch-rsu-qual__cta">Play</span>
    </button>
  );
}

/**
 * New round (board `rounds-flow.jsx` Setup): pick a course and tees (or type
 * one in), the round's type, date and holes, check the scorecard, start. The
 * screen draws; the round screen's ports read the course library and start
 * the round (docs/clubhouse/ROUNDS_PLAN.md).
 */
export function RoundSetup({ ports, liveShare, qualifiers, today, backHref, onStarted, preselectQualifierId = null, preselectCourseId = null, glances = null, isOffline, viewerId = null }: RoundSetupProps) {
  // The list is read on the server (NewRound), so Try again re-runs the page's render (F-0013).
  const { refresh: retryQualifiers, refreshing: retryingQualifiers } = useRefresh();
  const [kept, setForm] = useState<ChSetupForm>({
    pick: null,
    type: 'practice',
    date: today,
    count: 18,
    nine: 'front',
    holes: [],
    baseline: null,
    qualifierId: null,
    qualifierRound: null,
    saveCourse: false,
  });
  // A form with no date chosen is for today, which a server render doesn't know yet (RND-C47): the date is filled in as it is read.
  // A date the player emptied stays empty, and Start asks for it.
  const [dateEmptied, setDateEmptied] = useState(false);
  const form = useMemo<ChSetupForm>(() => (kept.date || dateEmptied ? kept : { ...kept, date: today }), [kept, dateEmptied, today]);
  // Nine holes because the player said so, not because the last tees had nine (RND-C45).
  const nineChosen = useRef(false);
  const [picker, setPicker] = useState<{ course: ChSetupCourse | null } | null>(null);
  const [adding, setAdding] = useState(false);
  const [holesLoad, setHolesLoad] = useState<HolesLoad>({ state: 'idle' });
  const [lastTee, setLastTee] = useState<string | null>(null);
  const set = (patch: Partial<ChSetupForm>) => setForm((f) => ({ ...f, ...patch }));
  // Round type from the course (owner, 2026-11-11): when the course and tees just picked are exactly one open
  // qualifier's, the type is set to Qualifier for the player, with a line saying why. Only while the type is still the
  // page's own: once the player has chosen a type, played a qualifier or come back to a kept setup of another type, the
  // page never chooses for them. `autoQualifier` is the qualifier chosen this way, for the line.
  const typeChosen = useRef(false);
  const [autoQualifier, setAutoQualifier] = useState<string | null>(null);
  // The round of the qualifier follows the course the same way (qualifiers-13), until the player says which one it is.
  const roundChosen = useRef(false);
  const chosenQ = qualifiers?.find((q) => q.id === form.qualifierId) ?? null;
  const chosenRound = chosenQ && chosenQ.nextRound != null ? (form.qualifierRound ?? chosenQ.nextRound) : null;
  // The setup kept for this tab comes back after mount (never during hydration), unless the page opened on a qualifier
  // to play; from then on every change is kept, until the round starts.
  const draftKey = useSetupDraftKey(viewerId);
  const draftLoaded = useRef(false);
  useEffect(() => {
    if (!preselectQualifierId) {
      const draft = readSetupDraft(draftKey);
      if (draft) {
        const kept = restoreSetupDraft(draft, qualifiers);
        if (kept.type !== 'practice') typeChosen.current = true;
        const q = qualifiers?.find((x) => x.id === kept.qualifierId);
        if (q) roundChosen.current = kept.qualifierRound !== roundFor(q, kept.pick);
        // Nine with a full card, or before any card, was chosen; nine with a nine hole card came with the tees.
        nineChosen.current = kept.count === 9 && !(kept.holes.length > 0 && kept.holes.length < 18);
        setForm(kept);
      }
    }
    // Mount only.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // The first run is the default form, before the draft above has landed: it must not overwrite the draft.
    if (!draftLoaded.current) {
      draftLoaded.current = true;
      return;
    }
    writeSetupDraft(draftKey, kept);
  }, [draftKey, kept]);
  // A new round is a full-screen flow on the phone: the dock holds Start, and Back is in the band.
  usePhoneTabsHidden(true);
  // P011-D1: the band is the screen's own top bar (Back, the step), so the shell's top bar and bell go too.
  usePhoneImmersive(true);

  // The holes of the tee the player chose last (CoursePicker's `useRead` does the same): a slow read for a tee left behind must never
  // put its holes under the new tee, nor over holes the player typed in by hand (Add a course). Each choice takes a number; an answer
  // that is not the latest is dropped.
  const holesSeq = useRef(0);
  const loadHoles = useCallback(
    async (teeId: string) => {
      const n = ++holesSeq.current;
      setLastTee(teeId);
      setHolesLoad({ state: 'loading' });
      const r = await ports.teeHoles(teeId).catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : String(e) }));
      if (n !== holesSeq.current) return;
      if (!r.ok) return setHolesLoad({ state: 'failed', error: r.error });
      setHolesLoad({ state: 'idle' });
      setForm((f) => ({ ...f, holes: r.data, baseline: r.data.map((h) => ({ ...h })), count: r.data.length < 18 || nineChosen.current ? 9 : 18, nine: 'front' }));
    },
    [ports],
  );

  /** The picked course's round of the qualifier already chosen: moves with the course unless the player set it. */
  const roundWith = (pick: ChSetupPick): Partial<ChSetupForm> => {
    const q = form.type === 'qualifier' && !roundChosen.current ? qualifiers?.find((x) => x.id === form.qualifierId && x.nextRound != null) : null;
    return q ? { qualifierRound: roundFor(q, pick) } : {};
  };

  const pickTee = (
    course: { id: string | null; name: string; place: string | null; city?: string | null; state?: string | null; saved?: ChSetupCourse['saved'] },
    tee: { id: string; name: string; color: ChSetupPick['teeColor']; rating: number | null; slope: number | null; yards: number | null },
    // The course set for a round just chosen: that choice stands.
    forRound = false,
  ) => {
    setPicker(null);
    const pickedCourse = course.saved ? course.saved.courseId : course.id;
    const pickedTee = course.saved ? null : tee.id;
    // Exactly one open qualifier on this course and these tees: none or several leave the type as it is.
    const matches =
      typeChosen.current || !pickedCourse || !pickedTee
        ? []
        : (qualifiers ?? []).flatMap((q) => {
            const round = plannedRoundAt(q, pickedCourse, pickedTee);
            return round == null ? [] : [{ id: q.id, round }];
          });
    const match = matches.length === 1 ? matches[0]! : null;
    setAutoQualifier(match ? match.id : null);
    // A saved course ("Your courses") starts as Fairway's saved-course start does: its library link, if any, and no tee.
    const pick: ChSetupPick = {
      courseId: pickedCourse,
      courseName: course.name,
      place: course.place,
      city: course.city,
      state: course.state,
      savedId: course.saved?.id ?? null,
      teeId: pickedTee,
      teeName: tee.name,
      teeColor: tee.color,
      rating: tee.rating,
      slope: tee.slope,
      yards: tee.yards,
    };
    set({
      ...(match
        ? { type: 'qualifier' as const, qualifierId: match.id, qualifierRound: match.round }
        : // A type the page chose for the last course goes back to the default when the new course is not that qualifier's.
          autoQualifier && !typeChosen.current
          ? { type: 'practice' as const, qualifierId: null, qualifierRound: null }
          : forRound
            ? {}
            : roundWith(pick)),
      pick,
      holes: [],
      baseline: null,
      saveCourse: false,
    });
    void loadHoles(tee.id);
  };

  const applyQualifier = (q: ChSetupQualifier) => {
    // The player's own choice (the offer, the list, or the link that opened the page): the page stops choosing.
    typeChosen.current = true;
    setAutoQualifier(null);
    // At the course already picked it is the round set for there; otherwise the next one, on its own course.
    const round = q.id === form.qualifierId && form.qualifierRound != null ? form.qualifierRound : roundFor(q, form.pick);
    if (q.id !== form.qualifierId) roundChosen.current = false;
    set({ type: 'qualifier', qualifierId: q.id, qualifierRound: round });
    playPlanned(planOf(q, round));
  };
  /** Fills in the course and tees set for the round just chosen, unless they are the ones picked. */
  const playPlanned = (plan: ChSetupPlan | null) => {
    if (!plan?.courseId || !plan.tee || (form.pick && playsPlan(plan, form.pick))) return;
    pickTee({ id: plan.courseId, name: plan.courseName, place: null }, plan.tee, true);
  };
  const chooseRound = (q: ChSetupQualifier, round: number) => {
    haptic('select');
    roundChosen.current = true;
    // Saying which round it is also says it is the qualifier: a change of tees no longer takes it back to practice.
    typeChosen.current = true;
    setAutoQualifier(null);
    // The course moves with the round while it is the one that was set for the last round, or none is picked. One the
    // player picked themselves stays, and the line under the round says it isn't the one set.
    const was = planOf(q, chosenRound);
    set({ qualifierRound: round });
    if (!form.pick || (was && playsPlan(was, form.pick))) playPlanned(planOf(q, round));
  };
  const playQualifier = (q: ChSetupQualifier) => {
    haptic('select');
    applyQualifier(q);
  };

  // CH-11007: starting fails; the toast's Retry starts it again, and what follows (opening tracking) happens inside the action, so Retry finishes the job.
  // A refusal that says what it is (`kind`, `code`, `retry`) changes the toast, or hands the outcome to the surface that owns it.
  // The live-share field's last word before the round exists (PMAC-04: it writes nothing when the page opens).
  const liveFlush = useRef<LiveShareFlush | null>(null);
  const start = useAction<[ChSetupForm], ChStartResult>(
    'rounds.start',
    async (f) => {
      const shared = liveFlush.current ? await liveFlush.current() : null;
      if (shared && !shared.success) {
        const r: ChStartResult = { ok: false, error: shared.error, code: 'CH-11007' };
        return { success: false, error: r.error, data: r };
      }
      const r = await ports.start(f, shared?.share ?? null);
      if (r.ok) {
        clearSetupDraft(draftKey);
        onStarted(r.data.roundId);
      }
      return r.ok ? { success: true, data: r } : { success: false, error: r.error, data: r };
    },
    (f) => ({ done: '', failed: `Couldn’t start your round at ${f.pick?.courseName ?? 'the course'}`, hint: 'Nothing was saved yet. Try again.', code: 'CH-11007', offline: isOffline }),
    (result, c) => {
      const f = result.success ? null : (result.data as ChStartFailure | undefined);
      if (!f) return c;
      if (f.kind === 'handled') return { ...c, quiet: true };
      if (!f.kind && !f.code && !f.retry) return c;
      return { ...c, hint: f.error, code: f.code ?? c.code, retry: f.kind === 'final' ? (false as const) : f.retry };
    },
  );

  // The page opened on a qualifier (`?qualifier=`): play it, once, as soon as the list says it has a round open.
  const preselected = useRef(false);
  const applyPreselected = useRef(applyQualifier);
  applyPreselected.current = applyQualifier;
  useEffect(() => {
    if (preselected.current || !preselectQualifierId || !qualifiers) return;
    const q = qualifiers.find((x) => x.id === preselectQualifierId && x.nextRound != null);
    if (!q) return;
    preselected.current = true;
    applyPreselected.current(q);
  }, [preselectQualifierId, qualifiers]);

  // The page opened on a course (`?course=`): open the picker on its tees, once, when the library lists it.
  const coursePreselected = useRef(false);
  useEffect(() => {
    if (coursePreselected.current || !preselectCourseId) return;
    coursePreselected.current = true;
    let alive = true;
    void ports.listCourses().then((r) => {
      const c = r.ok ? r.data.find((x) => x.id === preselectCourseId) : null;
      if (alive && c) setPicker({ course: c });
    });
    return () => {
      alive = false;
    };
  }, [preselectCourseId, ports]);

  const blocker = holesLoad.state === 'loading' ? 'Loading the scorecard' : holesLoad.state === 'failed' ? 'The scorecard didn’t load' : setupBlocker(form, today);
  // Every open qualifier can be reached from here, the likeliest first (qualifiers-40).
  const offers = form.type !== 'qualifier' ? offersFor(qualifiers ?? [], form.pick, form.date) : [];
  const chosenPlan = chosenQ ? planOf(chosenQ, chosenRound) : null;
  const openRounds = chosenQ ? openRoundsOf(chosenQ) : [];
  const played = holesForRound(form.holes, form.count, form.nine);
  // Shotgun start (CONTRACT 01, "Starting hole"): the hole the round starts on, by the card's number. Every hole is still
  // played once, in order from there and wrapping past the last one (lib/golf/round-session/play-order.ts).
  const startAt = startPosition(form);
  const startHole = played[startAt - 1]?.n ?? null;
  const step = form.pick ? 1 : 0;
  const p = form.pick;

  return (
    <main className="ch-rsu" data-ui="clubhouse">
      <div className="ch-rsu-band">
        <Link data-ctl="CTL-P011-112" className="ch-rsu-band__back" href={backHref}>
          <Icon icon={ChevronLeft} size={16} />
          Rounds
        </Link>
        <span className="ch-rsu-k">{p ? 'New round · Scorecard' : 'Setup'}</span>
        {/* P011-D11: the screen's one h1 names it, not a tagline. */}
        <h1>{p ? `Your round at ${p.courseName}` : 'New round'}</h1>
        <p>
          {p
            ? form.baseline
              ? 'These pars and yardages came with the tees you picked. Change any hole, then start.'
              : 'Check each hole, then start.'
            : 'Pick a course, set up your scorecard, then start tracking.'}
        </p>
        <ol className="ch-rsu-spine" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li key={s} className={i < step ? 'is-done' : i === step ? 'is-on' : ''} aria-current={i === step ? 'step' : undefined}>
              <i aria-hidden="true" />
              <em>{s}</em>
            </li>
          ))}
        </ol>
      </div>

      <div className="ch-rsu-cols">
        <div className="ch-rsu-col">
          <section className="ch-rsu-card ch-rsu-course" aria-label="Course">
            {p ? (
              <>
                <div className="ch-rsu-course__band">
                  <b>{p.courseName}</b>
                  {p.place && (
                    <span>
                      <Icon icon={MapPin} size={13} />
                      {p.place}
                    </span>
                  )}
                </div>
                {glances && <HistoryHere glance={glanceFor(glances, p)} />}
                <div className="ch-rsu-course__f">
                  <span className="ch-rsu-course__tee">
                    <TeeSwatch color={p.teeColor} />
                    <b>{p.teeName} tees</b>
                  </span>
                  {p.yards ? <span>{p.yards.toLocaleString('en-US')} yds</span> : null}
                  {p.rating ? <span>Rating {p.rating}</span> : null}
                  {p.slope ? <span>Slope {p.slope}</span> : null}
                  <button data-ctl="CTL-P011-113" type="button" className="ch-btn ch-btn--ghost ch-btn--sm" onClick={() => setPicker({ course: null })}>
                    <span>Change course</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="ch-rsu-course__empty">
                <span className="ch-rsu-course__ic" aria-hidden="true">
                  <Icon icon={MapPin} size={20} />
                </span>
                <div>
                  <b>Choose a course</b>
                  <span>Search the course library, pick one you&rsquo;ve played, or add it yourself.</span>
                </div>
                <button data-ctl="CTL-P011-114" type="button" className="ch-btn ch-btn--secondary" onClick={() => setPicker({ course: null })}>
                  <Icon icon={Search} size={15} />
                  <span>Browse courses</span>
                </button>
              </div>
            )}
          </section>

          {qualifiers === null && form.type !== 'qualifier' && (
            // A list that failed is said up front, before a qualifier round is started as practice (F-0013).
            <InlineNotice
              code="CH-11211"
              title="Your qualifiers didn’t load"
              body="If this round is a qualifier, try again before you start it."
              onRetry={retryQualifiers}
              retrying={retryingQualifiers}
            />
          )}
          {offers.length > 1 ? (
            <div className="ch-rsu-quals" role="group" aria-label="Open qualifiers">
              {offers.map((q) => (
                <QualifierOffer key={q.id} q={q} pick={form.pick} onPlay={playQualifier} />
              ))}
            </div>
          ) : (
            offers[0] && <QualifierOffer q={offers[0]} pick={form.pick} onPlay={playQualifier} />
          )}

          <section className="ch-rsu-card" aria-label="Round details">
            <div className="ch-rsu-card__h">
              <div>
                <h2>Round details</h2>
              </div>
            </div>
            <div className="ch-rsu-form">
              <div className="ch-rsu-field">
                <span>Round type</span>
                <Segmented<ChRoundType>
                  block
                  label="Round type"
                  value={form.type}
                  options={TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }))}
                  onChange={(t) => {
                    typeChosen.current = true;
                    setAutoQualifier(null);
                    set({ type: t, ...(t !== 'qualifier' ? { qualifierId: null, qualifierRound: null } : {}) });
                  }}
                />
                {form.type === 'practice' && <span className="ch-rsu-field__hint">Practice rounds are not in your scoring average.</span>}
                {autoQualifier && chosenQ?.id === autoQualifier && form.type === 'qualifier' && (
                  <span className="ch-rsu-field__hint" role="status">
                    {/* The qualifier's name keeps to one line, so the sentence never breaks inside it. */}
                    Set to Qualifier because this course and these tees are {chosenQ.name.length <= 32 ? chosenQ.name.replace(/ /g, '\u00a0') : chosenQ.name}&rsquo;s.
                  </span>
                )}
              </div>
              <div className="ch-rsu-2">
                <div className="ch-rsu-field">
                  <span>Date</span>
                  <DateField
                    label="Date"
                    className="ch-rsu-in"
                    value={form.date}
                    placeholder={dateEmptied ? undefined : 'Today'}
                    max={today || undefined}
                    today={today || undefined}
                    aria-invalid={(today !== '' && form.date > today) || undefined}
                    data-ch-code={today !== '' && form.date > today ? 'CH-11109' : undefined}
                    onChange={(d) => {
                      setDateEmptied(d === '');
                      set({ date: d });
                    }}
                  />
                </div>
                <div className="ch-rsu-field">
                  <span>Holes</span>
                  <Segmented<'9' | '18'>
                    block
                    label="Holes"
                    value={`${form.count}` as '9' | '18'}
                    options={[
                      { value: '9', label: '9 holes' },
                      { value: '18', label: '18 holes', disabled: form.holes.length > 0 && form.holes.length < 18 },
                    ]}
                    onChange={(n) => {
                      nineChosen.current = n === '9';
                      set({ count: Number(n) as 9 | 18 });
                    }}
                  />
                  {/* Why 18 is off: the card the tees came with has nine. */}
                  {form.holes.length > 0 && form.holes.length < 18 && <span className="ch-rsu-field__hint">These tees have 9 holes</span>}
                </div>
              </div>
              {/* Always shown so a shotgun start is findable; it waits for the card's holes before it can be set. */}
              <div className="ch-rsu-field">
                <label htmlFor="ch-rsu-start">Starting hole</label>
                {played.length > 0 ? (
                  <Select
                    id="ch-rsu-start"
                    value={String(startHole ?? played[0]!.n)}
                    options={played.map((h) => ({ value: String(h.n), label: `Hole ${h.n}` }))}
                    onChange={(v) => set({ start: Number(v) })}
                  />
                ) : (
                  <>
                    <Select id="ch-rsu-start" value="1" options={[{ value: '1', label: 'Hole 1' }]} onChange={() => {}} disabled />
                    {!p && <span className="ch-rsu-field__hint">Shotgun start? Pick a course, then choose your first hole.</span>}
                  </>
                )}
              </div>
              {form.type === 'qualifier' &&
                (qualifiers === null ? (
                  <InlineNotice
                    code="CH-11211"
                    title="Your qualifiers didn’t load"
                    body="Play it as a practice round, or come back in a moment."
                    onRetry={retryQualifiers}
                    retrying={retryingQualifiers}
                  />
                ) : !qualifiers.length ? (
                  // CH-11312: nothing to qualify in.
                  <p className="ch-rsu-none" data-ch-code="CH-11312">
                    No qualifier is open for you right now. Your coach opens one when it&rsquo;s time; until then, play a practice or tournament round.
                  </p>
                ) : (
                  <div className="ch-rsu-opts" role="radiogroup" aria-label="Qualifier" {...roving}>
                    {qualifiers.map((q) => (
                      <button data-ctl="CTL-P011-116" key={q.id} type="button" role="radio" aria-checked={form.qualifierId === q.id} disabled={q.nextRound == null} className="ch-rsu-opt" onClick={() => playQualifier(q)}>
                        <span className="ch-rsu-radio" aria-hidden="true" />
                        <span>
                          <b>{q.name}</b>
                          <em>{q.nextRound != null ? `Round ${q.id === chosenQ?.id ? chosenRound : roundFor(q, form.pick)} of ${q.rounds} · ${q.completed} played` : (q.blocked ?? 'No round open')}</em>
                        </span>
                      </button>
                    ))}
                  </div>
                ))}
              {chosenQ && openRounds.length > 1 && (
                // More than one round still to play: a player who missed a day says which one this is.
                <div className="ch-rsu-field">
                  <label htmlFor="ch-rsu-qround">Qualifier round</label>
                  <Select
                    id="ch-rsu-qround"
                    value={String(chosenRound)}
                    options={openRounds.map((n) => {
                      const plan = planOf(chosenQ, n);
                      return { value: String(n), label: plan ? `Round ${n} · ${planWords(plan)}` : `Round ${n}` };
                    })}
                    onChange={(v) => chooseRound(chosenQ, Number(v))}
                  />
                </div>
              )}
              {chosenPlan && p && !playsPlan(chosenPlan, p) && (
                // CH-11111: said, never blocked: the coach may have moved the round on the day.
                <p className="ch-rsu-off" role="status" data-ch-code="CH-11111">
                  Round {chosenPlan.round} is set for {planWords(chosenPlan)}. Check with your coach before you start it here.
                </p>
              )}
              {chosenQ && chosenRound != null && (
                <p className="ch-rsu-qsel">
                  <Icon icon={CH_SECTION_ICON.qualifiers} size={15} />
                  <span>
                    This counts as round {chosenRound} of {chosenQ.rounds} in {chosenQ.name}.
                  </span>
                </p>
              )}
              {liveShare && <LiveShareField type={form.type} ports={liveShare} flush={liveFlush} />}
            </div>
          </section>
        </div>

        <div className="ch-rsu-col">
          {holesLoad.state === 'loading' ? (
            <section className="ch-rsu-card ch-rsu-hc" aria-busy="true" aria-label="Loading the scorecard" data-ch-code="CH-11405">
              {/* Phone only: the loaded scorecard's heading and figure row hold their places, so nothing moves when it lands. */}
              <ScorecardHead />
              <dl className="ch-rsu-hc__sum ch-rsu-ph" aria-hidden="true">
                {['Holes', 'Par', 'Yards', 'Out', 'In'].map((k) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>
                      <span className="ch-skel" />
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="ch-rsu-hc__ghost">
                {Array.from({ length: 9 }, (_, i) => (
                  <span key={i} className="ch-skel" />
                ))}
              </div>
            </section>
          ) : holesLoad.state === 'failed' ? (
            <section className="ch-rsu-card ch-rsu-hc">
              <ScorecardHead />
              <InlineNotice
                code="CH-11210"
                title="The scorecard didn’t load"
                body="Your course and tees are picked; only the pars and yardages are missing. Try again."
                onRetry={() => lastTee && void loadHoles(lastTee)}
              />
            </section>
          ) : p && form.holes.length ? (
            <HoleConfig holes={form.holes} baseline={form.baseline} count={form.count} nine={form.nine} onHoles={(holes) => set({ holes })} onNine={(nine) => set({ nine })} />
          ) : (
            // CH-11309: before a course, the scorecard's place is held.
            <section className="ch-rsu-card ch-rsu-hc ch-rsu-hc--empty" data-ch-code="CH-11309">
              <ScorecardHead />
              {/* The hole numbers alone: grey bars beside them read as loading (wave 10). */}
              <div className="ch-rsu-hc__ghost" aria-hidden="true">
                {Array.from({ length: form.count }, (_, i) => (
                  <span key={i}>
                    <b>{i + 1}</b>
                  </span>
                ))}
              </div>
              <p>Your scorecard appears here once you pick a course and tees.</p>
            </section>
          )}
          {/* Under the scorecard, not under Round details: there the sticky dock cut its second line on a desktop. */}
          <p className="ch-rsu-note">
            <Icon icon={ChartColumn} size={15} />
            <span>
              <b>Tracked on every shot:</b> driving, approach proximity, putting, scrambling and penalties. Use your rangefinder for accurate distances.
            </span>
          </p>
        </div>
      </div>

      <div className="ch-rsu-dock">
        <span className="ch-rsu-dock__s" id="ch-rsu-dock-s" role="status" aria-live="polite">
          {p && !blocker ? (
            <>
              {/* No-break spaces keep "Par 72" and "18 holes" whole when the phone dock wraps, and bind each "·" to the
                  segment after it, so a wrapped line starts "· Par 72" instead of ending on a dangling dot (wave 9). */}
              {/* Nine of an 18-hole card says which nine. */}
              <b>{p.courseName}</b> ·&nbsp;{p.teeName} ·&nbsp;{form.count === 9 && form.holes.length === 18 ? (form.nine === 'back' ? 'Back nine' : 'Front nine') : <>{played.length}&nbsp;holes</>} ·&nbsp;Par&nbsp;{parOf(played)}
              {startAt > 1 && startHole != null ? ` ·\u00a0Starts on hole\u00a0${startHole}` : ''}
            </>
          ) : (
            blocker
          )}
        </span>
        <button data-ctl="CTL-P011-117"
          type="button"
          className="ch-btn ch-btn--primary ch-btn--lg"
          disabled={!!blocker || start.pending}
          aria-describedby="ch-rsu-dock-s"
          onClick={() => {
            haptic('press');
            void start.run(form);
          }}
        >
          <span>{start.pending ? 'Starting…' : 'Start round'}</span>
          <Icon icon={ArrowRight} size={16} />
        </button>
      </div>

      <CoursePicker
        open={!!picker}
        onClose={() => setPicker(null)}
        ports={ports}
        initialCourse={picker?.course ?? null}
        onPick={(c, t) => pickTee(c, t)}
        onAddCourse={() => {
          setPicker(null);
          setAdding(true);
        }}
      />
      <AddCourseSheet
        open={adding}
        // Add a course is opened from the course picker; closing it goes back there, as on the board.
        onClose={() => {
          setAdding(false);
          setPicker({ course: null });
        }}
        onDone={(pick, holes: ChSetupHole[], count, saveCourse, coursePhoto) => {
          setAdding(false);
          // The course typed in by hand is the latest choice: a tee read still on its way no longer applies.
          holesSeq.current++;
          setHolesLoad({ state: 'idle' });
          set({ ...roundWith(pick), pick, holes, baseline: null, count, nine: 'front', saveCourse, coursePhoto });
        }}
      />
    </main>
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'June', 'July', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];
const shortDay = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;

/**
 * P-7 4.6: "Your history here" under the picked course: the average, the best and the last time, the last round's note,
 * and the way to the course page (the setup draft survives the trip, draft.ts). Nothing with no rounds here.
 */
function HistoryHere({ glance: g }: { glance: ChCourseGlance | null }) {
  if (!g) return null;
  const last = g.last ? `Last time ${g.last.score} on ${shortDay(g.last.date)}` : null;
  const line = g.average != null ? [`Average ${formatFixed(g.average, 1)}`, g.best != null ? `Best ${g.best}` : null, last].filter(Boolean).join(' · ') : last;
  return (
    <div className="ch-rsu-hist">
      <span className="ch-rsu-hist__k">Your history here · {plural(g.rounds, 'round')}</span>
      {line && <p className="ch-rsu-hist__l ch-num">{line}</p>}
      {g.last?.note && <p className="ch-rsu-hist__n">Your note: {g.last.note}</p>}
      <Link data-ctl="CTL-P011-118" className="ch-rsu-hist__go" href={courseHref(g.key)}>
        See hole by hole
        <Icon icon={ChevronRight} size={16} />
      </Link>
    </div>
  );
}
