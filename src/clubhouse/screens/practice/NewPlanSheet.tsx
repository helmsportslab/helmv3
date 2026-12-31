'use client';

import { Check } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { copyPlanBody } from '@/app/golf/actions/practice-plans';
import { createPracticePlan } from '@/app/golf/actions/practice-create';
import type { PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { offsetMinutesFor } from '@/lib/golf/timezone';
import type { ChPracticeEvent } from '../../data/practice-home-shape';
import { PracticeSheet } from './PracticeSheet';
import { radioKeys, rovingRadios } from '../hub/radio';
import { wholeFacts } from './facts';
import { Icon } from '../../ui/Icon';
import { RefreshNotice } from '../../ui/RefreshNotice';
import { useToast } from '../../ui/Toast';
import { haptic } from '../../lib/haptics';
import { prepareSelect } from '../../lib/haptic-prepare';
import { chReport } from '../../lib/track';
import { TERMS } from '../../lib/glossary';
import { Segmented } from '../../ui/Segmented';
import { Select } from '../../ui/Select';
import { copyBody, emptyBody, fillGroups, fmtMinutes, leaveAskPicks, lengthChoices, onRoster, totalOf, type SavedGroup } from './builder/builder-model';
import { newRequestId } from '../../data/recruiting-shape';
import { formatWallClock, isoDay } from '../../lib/dates';
import { DateField } from '../../ui/DateField';
import { TimeField } from '../../ui/TimeField';
import { PLAN_STARTERS } from './starters';
import { defaultNewPractice, defaultStart, lengthGap, newPracticeEvent, newPracticeMinutes, newPracticeProblem, newPracticeWords, nextFreeTime, planTitle, repeatFor, weekdayOf, withLength, withStart, type NewPractice, type PlanCopy, type StartKind } from './new-practice';
import { Input } from '../../ui/Input';

/** What to work on: the parts of the game a coach names. Nothing is picked for them; no pick leaves it to the team's numbers. */
const WORK_ON = ['Putting', TERMS.shortGame.long, 'Approach', 'Off the tee', 'On the course', 'Pressure'];

/** The starts a caller can open the sheet on (first run's cards); `copy` is Repeat. */
export type NewPlanStart = 'blank' | 'copy' | 'ask' | 'template';
/** "Which practice" set to one the sheet makes. */
const NEW = 'new';
/** An all-day practice whose times the sheet can ask for; one over several days, or with no day, is set on the calendar. */
const canTime = (e: ChPracticeEvent) => e.allDay && !e.severalDays && !!e.date;
const locked = (e: ChPracticeEvent) => e.allDay && !canTime(e);
/** A template handed over by the Templates page's Use. */
const PASSED = 'passed';

interface Source {
  id: string;
  name: string;
  minutes: number | null;
  body: PlanBodyV2;
}

function Option({ on, title, line, disabled, onPick, children }: { on: boolean; title: string; line?: string; disabled?: boolean; onPick: () => void; children?: ReactNode }) {
  // What a choice opens fades in under it; the choice the sheet opened on is simply there.
  const [late, setLate] = useState(!on);
  if (!on && !late) setLate(true);
  return (
    <div className={'ch-prc-opt-w' + (on ? ' is-on' : '')}>
      <button data-ctl="CTL-P017-033" type="button" className={'ch-prc-opt' + (on ? ' is-on' : '')} role="radio" aria-checked={on} disabled={disabled} onPointerDown={prepareSelect} onClick={() => {
          // A radio ticks when the choice moves to it; the one already chosen stays silent.
          if (!on) haptic('select');
          onPick();
        }}>
        <span className="ch-prc-opt__t">
          <b className="ch-num">{title}</b>
          {line && <span className="ch-num">{wholeFacts(line)}</span>}
        </span>
        <span className="ch-prc-opt__r" aria-hidden="true">
          {on && <Icon icon={Check} size={14} />}
        </span>
      </button>
      {on && children && <div className="ch-prc-opt__more" data-late={late || undefined}>{children}</div>}
    </div>
  );
}

/** The options are the radios: a Select or Segmented inside the chosen one keeps its own keys. */
const OPTION = '.ch-prc-opt';
/** One Tab stop for each group, on the chosen option. */
const rovingOptions = (group: HTMLDivElement | null) => rovingRadios(group, OPTION);

/** The closest starter to a practice's window, so the starter offered first fits the day. */
const closestStarter = (window: number | null | undefined) => (window ? [...PLAN_STARTERS].sort((a, b) => Math.abs(a.minutes - window) - Math.abs(b.minutes - window))[0]! : PLAN_STARTERS[0]!);

/**
 * New plan (owner, 1 Dec 2026: "the logic of creation is not great"; RULES R1 to R7). One sheet, two taps from Practice to an open builder:
 *   Practice. The next practice on the calendar with no plan, as one line with Change (R1). Change lists the others and "A new practice",
 *   whose day and times start on the next weekday; its end follows the source's length (R4).
 *   Start from, in the rules' order (R3): Repeat a recent plan (the last on the same weekday, else the last), a team template, Ask CoachHelm,
 *   a GolfHelm starter, Blank. The sheet opens on Repeat when there is a past plan, else on CoachHelm.
 *   A plan longer than the practice says so before Create, with "Extend the practice to 6:15" or "Fit it later" (R4).
 * Create is one server call (`createPracticePlan`, R2): the practice and its plan are made together or not at all. The plan is titled from
 * its source (R5), starts on today's roster (R6) and its groups cover every station (R7). `preview`: a press closes the sheet and reaches no server.
 */
export function NewPlanSheet({ open, onClose, events, copies, roster, zone, now, initialEvent, initialStart, initialCopy = null, preview = false, template = null, templateFailed = false, templates = [], templatesFailed = false, savedGroups = [], helper = true }: {
  open: boolean;
  onClose: () => void;
  events: ChPracticeEvent[];
  copies: PlanCopy[];
  roster: string[];
  /** The team's zone: a new practice's day and times are its wall clock. */
  zone: string;
  /** Today, for the new practice's default day; the clock's when omitted. */
  now?: Date;
  initialEvent?: string | null;
  /** First run's three starts open the sheet on the one picked. */
  initialStart?: NewPlanStart;
  /** The plan to repeat, when the coach came from it (a cancelled practice's plan, PRAC-C10). */
  initialCopy?: string | null;
  preview?: boolean;
  /** Use on a template (Templates page): the sheet opens on it. */
  template?: { name: string; body: PlanBodyV2; minutes?: number | null } | null;
  /** Use on a saved template whose read failed (GAP-S-37): the sheet says so instead of opening on another start unsaid. */
  templateFailed?: boolean;
  /** The team's own session templates (R3's second start). */
  templates?: Array<{ id: string; name: string; minutes: number | null; body: PlanBodyV2 }>;
  templatesFailed?: boolean;
  /** The team's saved groups, which fill a plan's groups when they split the team (R7). */
  savedGroups?: SavedGroup[];
  /** CoachHelm can draft for this team. */
  helper?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const ids = useId();
  const [openedAt] = useState(() => now ?? new Date());
  const today = isoDay(openedAt, zone);
  // R1: the next practice that has no plan, first; "A new practice" only when there is none.
  const firstOpen = events.find((e) => !locked(e))?.id ?? null;
  const [eventId, setEventId] = useState<string>(initialEvent ?? firstOpen ?? NEW);
  const [changing, setChanging] = useState(false);
  const [draft, setDraft] = useState<NewPractice>(() => defaultNewPractice(openedAt, zone));
  // Until the coach sets a time, the sheet's own suggestion never opens on one that has passed.
  const [timeSet, setTimeSet] = useState(false);
  const [endSet, setEndSet] = useState(false);

  const isNew = eventId === NEW;
  const event = isNew ? null : (events.find((e) => e.id === eventId) ?? null);
  // An all-day practice has no times: the sheet asks for them and Create puts them on the calendar with the plan (PRAC-C2).
  const timing = !!event && canTime(event);
  const asksTimes = isNew || timing;
  const day = isNew ? draft.date : (event?.date ?? null);

  // The sources (R3), in their order.
  const teamTemplates: Source[] = useMemo(() => {
    const own = templates.map((t) => ({ id: t.id, name: t.name, minutes: t.minutes ?? totalOf(t.body), body: t.body }));
    const passedIsStarter = template && PLAN_STARTERS.some((s) => s.name === template.name);
    return template && !passedIsStarter && !own.some((t) => t.name === template.name) ? [{ id: PASSED, name: template.name, minutes: template.minutes ?? totalOf(template.body), body: template.body }, ...own] : own;
  }, [templates, template]);
  const passedStarter = template ? PLAN_STARTERS.find((s) => s.name === template.name) : undefined;
  const repeatDefault = repeatFor(copies, day ? weekdayOf(day) : null);

  const firstStart = (): StartKind => {
    if (passedStarter) return 'starter';
    if (template) return 'template';
    if (copies.some((c) => c.id === initialCopy)) return 'repeat';
    if (initialStart === 'copy' && copies.length) return 'repeat';
    if (initialStart === 'blank' || initialStart === 'ask') return initialStart;
    return defaultStart({ copies: copies.length, helper });
  };
  const [start, setStart] = useState<StartKind>(firstStart);
  const [copyId, setCopyId] = useState<string | null>(initialCopy);
  // Use on a team template (Templates page) opens on that template, not on whichever sorts first.
  const [templateId, setTemplateId] = useState<string | null>(() => (template && !PLAN_STARTERS.some((st) => st.name === template.name) ? (templates.find((t) => t.name === template.name)?.id ?? PASSED) : null));
  const [starterId, setStarterId] = useState<string | null>(passedStarter?.id ?? null);
  const copy = copies.find((c) => c.id === copyId) ?? repeatDefault;
  const teamTemplate = teamTemplates.find((t) => t.id === templateId) ?? teamTemplates[0] ?? null;
  // An all-day practice keeps its own day and place; a suggested time that has gone moves to the next free one.
  const placed = timing ? { ...draft, date: event?.date ?? '', place: event?.place ?? '' } : draft;
  const asked = asksTimes && !timeSet ? nextFreeTime(placed, openedAt, zone) : placed;
  const practiceWindow = asksTimes ? newPracticeMinutes(asked) : event?.minutes;
  const starter = PLAN_STARTERS.find((s) => s.id === starterId) ?? closestStarter(practiceWindow);

  // Ask CoachHelm's two questions. The length starts on the practice's window; what to work on starts empty.
  const lengths = lengthChoices(practiceWindow);
  const [askMin, setAskMin] = useState<number | null>(null);
  const [areas, setAreas] = useState<string[]>([]);
  const length = askMin != null && lengths.includes(askMin) ? askMin : practiceWindow ? lengths[lengths.length - 1]! : null;

  // The source's length and name (R4, R5).
  const sourceMin = start === 'repeat' ? (copy?.minutes ?? null) : start === 'template' ? (teamTemplate?.minutes ?? null) : start === 'starter' ? starter.minutes : start === 'ask' && asksTimes ? length : null;
  const sourceName = start === 'repeat' ? (copy?.title ?? copy?.label.split(' · ')[0] ?? null) : start === 'template' ? (teamTemplate?.name ?? null) : start === 'starter' ? starter.name : null;
  const title = planTitle(start, { name: sourceName, areas: start === 'ask' ? areas : [] });

  // The end follows the source until the coach sets it (R4).
  const practice = asksTimes && !endSet ? withLength(asked, sourceMin) : asked;
  const words = newPracticeWords(practice);
  const problem = asksTimes ? newPracticeProblem(practice, { now: openedAt, zone }) : null;
  const gap = !asksTimes && start !== 'ask' && start !== 'blank' ? lengthGap(sourceMin, event?.minutes, event?.clock ? { clock: event.clock } : null) : null;
  const [fit, setFit] = useState<'extend' | 'later'>('later');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One request id per practice the sheet makes, as the Calendar's editor keeps: a reply lost after the server made it sends the same
  // id again, and the server answers with what it made (R2).
  const attempt = useRef<{ sig: string; id: string } | null>(null);
  const requestIdFor = (payload: unknown) => {
    const sig = JSON.stringify(payload);
    if (attempt.current?.sig === sig) return attempt.current.id;
    attempt.current = { sig, id: newRequestId() };
    return attempt.current.id;
  };
  const set = (patch: Partial<NewPractice>) => setDraft((d) => ({ ...d, ...patch }));

  /** The body the plan starts with: the source on today's roster (R6), its groups filled (R7), at the practice's place. */
  const bodyFor = async (place: string): Promise<{ body: PlanBodyV2 } | { error: string }> => {
    const at = (b: PlanBodyV2): PlanBodyV2 => ({ ...b, place: (place || b.place).slice(0, 80) });
    if (start === 'repeat') {
      if (!copy) return { error: 'Pick a plan to repeat.' };
      // The copy is read before anything is written: a plan that can't be copied puts no practice on the calendar.
      const read = await copyPlanBody({ planId: copy.id });
      if (!read.success) return { error: read.error ?? 'That plan couldn’t be copied.' };
      return { body: fillGroups(at(copyBody(read.body, roster)), savedGroups) };
    }
    if (start === 'template' || start === 'starter') {
      const src = start === 'template' ? teamTemplate?.body : starter.body;
      if (!src) return { error: 'Pick a template.' };
      return { body: fillGroups(at(onRoster(src, roster)), savedGroups) };
    }
    return { body: emptyBody(place, roster, false) };
  };

  const create = async () => {
    if (!isNew && (!event || locked(event))) return;
    if (preview) return onClose();
    // Judged again at the press: the sheet may have been open for hours.
    const late = asksTimes ? newPracticeProblem(practice, { now: now ?? new Date(), zone }) : null;
    if (problem ?? late) return setError(problem ?? late);
    setBusy(true);
    setError(null);
    let opening = false;
    try {
      const place = isNew ? practice.place.trim() : (event?.place ?? '');
      const made = await bodyFor(place);
      if ('error' in made) return setError(made.error);
      const extend = gap?.over && gap.extendTo && fit === 'extend' && event?.date && event.clock ? { startDate: event.date, startTime: event.clock, endTime: gap.extendTo, timezoneOffset: offsetMinutesFor(event.date, event.clock, zone) ?? undefined } : undefined;
      const single = isNew ? newPracticeEvent(practice, zone) : null;
      const on = single ? { practice: single, requestId: requestIdFor(single) } : { eventId: event!.id, ...(extend ? { extend } : {}), ...(timing ? { times: { startDate: practice.date, startTime: practice.start, endTime: practice.end, timezoneOffset: offsetMinutesFor(practice.date, practice.start, zone) ?? undefined } } : {}) };
      const res = await createPracticePlan({ on, title, body: made.body, roster });
      if (!res.success) {
        if (res.stale) {
          toast({ title: 'Another coach already started a plan for this practice', code: 'CH-13580' });
          router.refresh();
          onClose();
          return;
        }
        setError(res.unavailable ? 'Practice plans aren’t on for your team yet.' : res.error);
        return;
      }
      if (res.extendError) toast({ tone: 'error', title: res.extendError });
      else if (res.invitationsError) toast({ title: res.invitationsError });
      if (start === 'ask') leaveAskPicks(res.planId, { minutes: length, areas });
      // Busy until the builder takes the sheet's place: a second press here would make a second plan.
      opening = true;
      router.push(`/golf/dashboard/practice/plan/${res.planId}/edit${start === 'ask' ? '?fill=1' : ''}`);
    } catch (err) {
      chReport(err, { surface: 'practice.new', action: 'practice.createPlan', severity: 'high' });
      setError('That didn’t go through. Nothing was made. Try again.');
    } finally {
      if (!opening) setBusy(false);
    }
  };

  const help = `${ids}-help`;
  const pickLine = isNew ? `${words.time}${practice.place.trim() ? ` · ${practice.place.trim()}` : ''} · New practice` : timing ? [words.time, event?.place].filter(Boolean).join(' · ') : (event?.detail ?? '');
  const pickDay = isNew ? words.day : (event?.label ?? '');
  const disabled = (isNew ? !!problem : !event || locked(event) || !!problem) || (start === 'repeat' && !copy) || (start === 'template' && !teamTemplate);
  /** The times, and for a new practice its day and place too. */
  const whenFields = (
    <div className="ch-prc-when" role="group" aria-label="When">
      {isNew && (
        <div className="ch-field ch-prc-when__day">
          <span className="ch-field__label">Day</span>
          <DateField label="Day" row value={draft.date} min={today} today={today} onChange={(v) => v && set({ date: v })} />
        </div>
      )}
      <div className="ch-field">
        <span className="ch-field__label">Starts</span>
        <TimeField label="Starts" value={practice.start} onChange={(v) => { if (!v) return; setTimeSet(true); setDraft((d) => withStart({ ...d, end: asked.end, start: asked.start }, v)); }} />
      </div>
      <div className="ch-field">
        <span className="ch-field__label">Ends</span>
        <TimeField label="Ends" value={practice.end} aria-invalid={problem ? true : undefined} aria-describedby={help} onChange={(v) => { if (!v) return; setEndSet(true); setTimeSet(true); setDraft((d) => ({ ...d, start: asked.start, end: v })); }} />
      </div>
      <p id={help} className={'ch-field__help ch-prc-when__wide ch-num' + (problem ? ' is-error' : '')}>
        {problem ?? `${fmtMinutes(newPracticeMinutes(practice) ?? 0)}. ${isNew ? 'It goes' : 'These times go'} on the calendar with the plan.`}
      </p>
      {isNew && (
        <div className="ch-field ch-prc-when__wide">
          <label htmlFor={`${ids}-where`} className="ch-field__label">
            Place <span className="ch-field__opt">Optional</span>
          </label>
          <Input kind="text" id={`${ids}-where`} className="ch-input" value={draft.place} maxLength={200} placeholder="e.g. Lakeside range" onChange={(e) => set({ place: e.target.value })} />
        </div>
      )}
    </div>
  );
  return (
    <PracticeSheet open={open} onClose={onClose} title="New plan" actionLabel={start === 'ask' ? 'Build plan' : 'Create plan'} full onAction={() => void create()} actionDisabled={disabled} busy={busy} dirty={timeSet || !!draft.place.trim() || areas.length > 0} code="CH-13395">
      <div className="ch-prc-new">
        {error && (
          <p className="ch-prc-new__err" role="alert">
            {error}
          </p>
        )}
        <section className="ch-prc-new__sec" aria-labelledby={`${ids}-p`}>
          <h3 id={`${ids}-p`}>Practice</h3>
          <div className="ch-prc-pick">
            <div className="ch-prc-pick__row">
              <span className="ch-prc-pick__t">
                <b className="ch-num">{pickDay}</b>
                <span className="ch-num">{wholeFacts(pickLine)}</span>
              </span>
              <button data-ctl="CTL-P017-151" type="button" className="ch-prc-pick__chg" aria-expanded={changing} aria-controls={`${ids}-which`} onClick={() => setChanging((v) => !v)}>
                {changing ? 'Done' : 'Change'}
              </button>
            </div>
            {changing && (
              <div id={`${ids}-which`} className="ch-prc-pick__more" data-late>
                {events.length > 0 && (
                  <div className="ch-prc-grp" role="radiogroup" tabIndex={-1} aria-label="Which practice" ref={rovingOptions} onKeyDown={radioKeys(false, OPTION)}>
                    {events.map((e) => (
                      <Option key={e.id} on={e.id === eventId} title={e.label} line={locked(e) ? 'This runs over several days. Set its times on the calendar to plan it.' : e.allDay ? 'No times yet. You set them here.' : `${e.detail} · no plan yet`} disabled={locked(e)} onPick={() => { setEventId(e.id); setChanging(false); }} />
                    ))}
                    <Option on={isNew} title="A new practice" line="Pick the day and time. It goes on the calendar." onPick={() => setEventId(NEW)} />
                  </div>
                )}
                {isNew && whenFields}
              </div>
            )}
            {timing && !changing && <div className="ch-prc-pick__more">{whenFields}</div>}
          </div>
        </section>

        <section className="ch-prc-new__sec" aria-labelledby={`${ids}-s`}>
          <h3 id={`${ids}-s`}>Start from</h3>
          {initialCopy && !copies.some((c) => c.id === initialCopy) && <RefreshNotice code="CH-13287" title="That plan can’t be copied from here" body="Pick another way to start." />}
          {templateFailed && !template && <RefreshNotice code="CH-13286" title="Your template didn’t load" body="Pick another way to start, or try again." />}
          <div className="ch-prc-grp" role="radiogroup" tabIndex={-1} aria-label="Start from" ref={rovingOptions} onKeyDown={radioKeys(true, OPTION)}>
            {copies.length > 0 && copy && (
              <Option on={start === 'repeat'} title={`Repeat ${copy.title ?? copy.label.split(' · ')[0]}`} line={`${copy.label.split(' · ').slice(1).join(' · ')}${copy.minutes ? ` · ${fmtMinutes(copy.minutes)}` : ''}`} onPick={() => setStart('repeat')}>
                {copies.length > 1 && <Select label="Which plan" value={copy.id} options={copies.map((c) => ({ value: c.id, label: c.label }))} onChange={setCopyId} />}
                <small className="ch-prc-opt__note">Blocks, drills and groups, on today’s roster.</small>
              </Option>
            )}
            {teamTemplates.length > 0 && teamTemplate && (
              <Option on={start === 'template'} title="Team template" line={`${teamTemplate.name}${teamTemplate.minutes ? ` · ${fmtMinutes(teamTemplate.minutes)}` : ''}`} onPick={() => setStart('template')}>
                {teamTemplates.length > 1 && <Select label="Which template" value={teamTemplate.id} options={teamTemplates.map((t) => ({ value: t.id, label: t.name }))} onChange={setTemplateId} />}
              </Option>
            )}
            {helper && (
              <Option on={start === 'ask'} title="Ask CoachHelm" line="It drafts this practice from your team’s numbers. You keep what you like." onPick={() => setStart('ask')}>
                <div className="ch-prc-ask" role="group" aria-labelledby={`${ids}-ask`}>
                  <b id={`${ids}-ask`} className="ch-prc-ask__h">What should {pickDay.split(',')[0] || 'this practice'} cover?</b>
                  <div className="ch-prc-ask__q">
                    <span>How long</span>
                    <Segmented label="How long" block value={length != null ? String(length) : ''} options={lengths.map((m) => ({ value: String(m), label: fmtMinutes(m) }))} onChange={(v) => setAskMin(Number(v))} />
                    <small className="ch-num">{asksTimes ? `The practice runs ${words.time}.` : event?.minutes ? `Your calendar has ${event.detail.split(' · ')[0]}.` : 'This practice has no end time on the calendar.'}</small>
                  </div>
                  <div className="ch-prc-ask__q">
                    <span>Work on · pick any</span>
                    <div className="ch-pills" role="group" aria-label="Work on">
                      {WORK_ON.map((a) => {
                        const on = areas.includes(a);
                        return (
                          <button data-ctl="CTL-P017-034" key={a} type="button" className="ch-pill" aria-pressed={on} onPointerDown={prepareSelect} onClick={() => (haptic('select'), setAreas((list) => (on ? list.filter((x) => x !== a) : [...list, a])))}>
                            {a}
                          </button>
                        );
                      })}
                    </div>
                    <small>{areas.length ? 'CoachHelm builds around these and says why for each block.' : 'Pick none and CoachHelm goes by your team’s numbers.'}</small>
                  </div>
                </div>
              </Option>
            )}
            <Option on={start === 'starter'} title="GolfHelm starter" line={`${starter.name} · ${fmtMinutes(starter.minutes)}`} onPick={() => setStart('starter')}>
              <Select label="Which starter" value={starter.id} options={PLAN_STARTERS.map((s) => ({ value: s.id, label: `${s.name} · ${fmtMinutes(s.minutes)}` }))} onChange={setStarterId} />
              <small className="ch-prc-opt__note">{starter.line}.</small>
            </Option>
            <Option on={start === 'blank'} title="Blank" line="Add blocks yourself." onPick={() => setStart('blank')} />
          </div>
          {templatesFailed && !templateFailed && <p className="ch-prc-new__quiet">Your team’s templates didn’t load, so they aren’t listed.</p>}
        </section>

        {gap && (
          <section className={'ch-prc-gap' + (gap.over ? ' is-over' : '')} aria-label="Length" data-ch-code="CH-17106">
            <p className="ch-num">
              This plan is {fmtMinutes(gap.plan)}; the practice is {fmtMinutes(gap.window)}.{gap.over ? '' : ' The rest stays open.'}
            </p>
            {gap.over && (
              <div className="ch-prc-grp" role="radiogroup" tabIndex={-1} aria-label="Fit the plan" ref={rovingOptions} onKeyDown={radioKeys(true, OPTION)}>
                {gap.extendTo && <Option on={fit === 'extend'} title={`Extend the practice to ${formatWallClock(gap.extendTo)}`} line="The calendar tells everyone on it." onPick={() => setFit('extend')} />}
                <Option on={fit === 'later' || !gap.extendTo} title="Fit it later" line="Trim blocks in the builder. Publishing warns while it runs over." onPick={() => setFit('later')} />
              </div>
            )}
          </section>
        )}

        <p className="ch-prc-new__sum ch-num">
          Plan: <b>{title}</b>
          {isNew ? ' · goes on the calendar as Practice' : ''}
        </p>
      </div>
    </PracticeSheet>
  );
}
