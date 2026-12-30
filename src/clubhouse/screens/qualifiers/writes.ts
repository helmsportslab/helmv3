'use client';

import { createGolfQualifier, setQualifierRoundCourses, updateGolfQualifierDetails, updateQualifierStatus } from '@/app/golf/actions/qualifier-actions';
import { setQualifierEntrants, setQualifierSquadSize } from '@/app/golf/actions/qualifier-setup';
import { getCourseDetail, getTeamSavedCourses, listCoursesStrict } from '@/app/golf/actions/course-library';
import {
  advanceSelectionState,
  chooseQualifierTiePlace,
  confirmQualifierSelection,
  correctQualifierScore,
  removeQualifierCoachPick,
  reopenQualifierSelection,
  setQualifierCoachPick,
  setQualifierEntryStatus,
} from '@/app/golf/actions/v3/qualifying';
import { saveQualifierRules } from '@/app/golf/actions/qualifier-rules';
import type { QualifierRules } from '@/lib/golf/qualifier-rules';
import { saveQualifierExemptions } from '@/app/golf/actions/qualifier-exemptions';
import type { QualifierExemption } from '@/lib/golf/qualifier-exemptions';
import { COURSES_READ } from './model';
import type { ServerResult } from '../../lib/use-action';
import { chTrail } from '../../lib/track';

/**
 * Every write and lookup the Qualifiers screens make, behind one interface so
 * the dev preview and the tests can stand in for the server. The live set
 * calls the existing server actions unchanged, plus the two setup actions
 * added for Edit (D-32).
 */

export type ChQCreateInput = Parameters<typeof createGolfQualifier>[0];

export interface ChQRoundCourseInput {
  roundNumber: number;
  courseId: string | null;
  courseName: string | null;
  teeId: string | null;
}

export interface ChQEditPlan {
  details: Parameters<typeof updateGolfQualifierDetails>[1];
  numRounds: number;
  roundCourses: ChQRoundCourseInput[] | null;
  /** Only when the squad changed. */
  squad: { total: number; coachPicks: number } | null;
  /** Only when the entrants changed. */
  playerIds: string[] | null;
  /** Only when the tie rule changed and its store is there (F-04). */
  rules?: QualifierRules | null;
  /** Only when the exemptions changed and their store is there (F-06); the whole list, which replaces the stored one. */
  exemptions?: QualifierExemption[] | null;
}

export interface ChQCourseOption {
  id: string;
  name: string;
  place: string | null;
  par: number | null;
  /** One of the team's saved courses (P-5's course picker lists them under "Recent"). */
  saved?: boolean;
}
export interface ChQTeeOption {
  id: string;
  name: string;
  par: number | null;
  yards: number | null;
  holes: number;
}

export interface ChQWrites {
  /** `roundCoursesFailed`: the qualifier exists but its per-round courses did not save. */
  create: (input: ChQCreateInput) => Promise<ServerResult<{ qualifierId: string; roundCoursesFailed?: boolean }>>;
  saveEdit: (id: string, plan: ChQEditPlan) => Promise<ServerResult>;
  /** The qualifier's tie rule (F-04), after a create. */
  saveRules: (id: string, rules: QualifierRules) => Promise<ServerResult>;
  /** Who is exempt (F-06), after a create. */
  saveExemptions?: (id: string, exemptions: QualifierExemption[]) => Promise<ServerResult>;
  setStatus: (id: string, status: 'in_progress' | 'completed') => Promise<ServerResult>;
  /** Courses matching the search, the team's saved ones first when there is no search. Throws when the read fails. */
  courses: (query: string) => Promise<ChQCourseOption[]>;
  /** A course's tee sets. Throws when the read fails. */
  tees: (courseId: string) => Promise<ChQTeeOption[]>;
}

/**
 * Edit is up to four writes. They run in order and stop at the first that
 * fails, and the failure says what did save, so the coach knows one more Save
 * finishes the job (the feature doc's partial-save rule).
 */
export async function runEditPlan(
  id: string,
  plan: ChQEditPlan,
  api: {
    details: typeof updateGolfQualifierDetails;
    rounds: typeof setQualifierRoundCourses;
    squad: typeof setQualifierSquadSize;
    entrants: typeof setQualifierEntrants;
    rules?: typeof saveQualifierRules;
    exemptions?: typeof saveQualifierExemptions;
  },
): Promise<ServerResult> {
  const steps: Array<{ label: string; run: () => Promise<{ success: boolean; error?: string }> }> = [
    { label: 'the details', run: () => api.details(id, plan.details) },
    { label: 'the rounds and courses', run: () => api.rounds(id, plan.numRounds, plan.roundCourses ?? []) },
  ];
  if (plan.squad) steps.push({ label: 'the squad size', run: () => api.squad(id, plan.squad!) });
  if (plan.playerIds) steps.push({ label: 'the players', run: () => api.entrants(id, plan.playerIds!) });
  if (plan.rules && api.rules) {
    const save = api.rules;
    steps.push({ label: 'the qualifying rules', run: () => save({ qualifierId: id, rules: plan.rules! }) });
  }
  // After the players and the squad: an exemption needs its player entered and a pick to take.
  if (plan.exemptions && api.exemptions) {
    const save = api.exemptions;
    steps.push({ label: 'the exemptions', run: () => save({ qualifierId: id, exemptions: plan.exemptions! }) });
  }
  const saved: string[] = [];
  for (const step of steps) {
    const res = await step.run();
    if (!res.success) {
      const reason = res.error && res.error.length < 140 ? ` ${res.error}` : '';
      return {
        success: false,
        error: saved.length ? `Saved ${saved.join(' and ')}, but not ${step.label}.${reason} Save again to finish.` : `${cap(step.label)} didn’t save.${reason}`,
      };
    }
    saved.push(step.label);
  }
  return { success: true };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Round courses only ride along when the rounds editor was usable. When their
 * read failed, the plan sends none, and setQualifierRoundCourses keeps what is
 * stored (it only upserts what it is sent).
 */
export const LIVE_WRITES: ChQWrites = {
  create: (input) => createGolfQualifier(input),
  saveEdit: (id, plan) =>
    runEditPlan(id, plan, {
      details: updateGolfQualifierDetails,
      rounds: setQualifierRoundCourses,
      squad: setQualifierSquadSize,
      entrants: setQualifierEntrants,
      rules: saveQualifierRules,
      exemptions: saveQualifierExemptions,
    }),
  saveRules: (id, rules) => saveQualifierRules({ qualifierId: id, rules }),
  saveExemptions: (id, exemptions) => saveQualifierExemptions({ qualifierId: id, exemptions }),
  setStatus: (id, status) => updateQualifierStatus(id, status),
  courses: async (query) => {
    const q = query.trim();
    const [library, saved] = await Promise.all([listCoursesStrict({ query: q || undefined, limit: COURSES_READ }), q ? Promise.resolve([]) : getTeamSavedCourses()]);
    const seen = new Set<string>();
    const out: ChQCourseOption[] = [];
    const savedIds = new Set(saved.map((s) => s.course?.id).filter(Boolean));
    for (const c of [...saved.map((s) => s.course), ...library]) {
      if (!c || seen.has(c.id)) continue;
      seen.add(c.id);
      out.push({ id: c.id, name: c.name, place: [c.city, c.state].filter(Boolean).join(', ') || null, par: c.total_par, ...(savedIds.has(c.id) ? { saved: true } : {}) });
    }
    return out;
  },
  tees: async (courseId) => {
    const detail = await getCourseDetail(courseId);
    if (!detail) throw new Error('course detail unavailable');
    return detail.tees
      .filter((t) => !t.is_draft)
      .map((t) => ({ id: t.id, name: t.tee_name, par: t.total_par, yards: t.total_yards, holes: t.holes_count }));
  },
};

// ── Manage selections ──

export type ChQSelectionStep = 'open' | 'scoring' | 'closed' | 'selected';

/**
 * The squad writes, on the live selection actions
 * (`src/app/golf/actions/v3/qualifying.ts`, EXISTING): the selection moves
 * open → scoring → closed → selected, one step at a time and never back.
 * Picks can be made once it is closed; confirming the squad sets the places
 * decided on score from the standings and tells the players.
 */
export interface ChQSelectionWrites {
  /** `exemptNotPlaced`: exempt players closing left without a coach's pick; null when that couldn't be checked; left out, none. */
  advance: (id: string, to: ChQSelectionStep) => Promise<ServerResult<{ exemptNotPlaced?: number | null }>>;
  setPick: (id: string, playerId: string, reasoning: string) => Promise<ServerResult>;
  removePick: (id: string, playerId: string) => Promise<ServerResult>;
  /** Give a place at a tied cut to a level player, or take it back (Q-114). `reason`, when given, is kept with the place. */
  chooseTie: (id: string, playerId: string, give: boolean, reason?: string) => Promise<ServerResult>;
  /** `data.notified` is false when the squad committed but telling the players failed (Q-116). */
  /** `squad`: the players the coach was shown above the line; the server refuses when the standings moved since. */
  /** `anyway`: the coach was told rounds are still owed and confirms regardless (Q7). */
  confirm: (id: string, squad?: string[], anyway?: boolean) => Promise<ServerResult<{ notified: boolean }>>;
  /** Reopen squad (qualifiers audit 2026-12-02): a confirmed squad back to the picks step; its players are told. */
  reopen?: (id: string) => Promise<ServerResult<{ notified: boolean }>>;
  /** Q10: withdrew or disqualified, with a reason; or back in the field. */
  setEntryStatus?: (id: string, playerId: string, status: 'entered' | 'withdrawn' | 'disqualified', reason: string | null) => Promise<ServerResult>;
  /** Q1: correct (or enter) a player's qualifier round, with a note. `data.notified` false when the player wasn't told. */
  correct?: (
    id: string,
    input: { playerId: string; round: number; total: number; toPar: number; note: string },
  ) => Promise<ServerResult<{ notified: boolean }>>;
}

const STEPS: ChQSelectionStep[] = ['open', 'scoring', 'closed', 'selected'];

/**
 * Start selecting: step the selection to closed from wherever it is, one
 * step at a time, as the server requires. Stops at the first step refused.
 */
export async function startSelecting(id: string, from: ChQSelectionStep, advance: ChQSelectionWrites['advance']): ReturnType<ChQSelectionWrites['advance']> {
  let last: Awaited<ReturnType<ChQSelectionWrites['advance']>> = { success: true };
  for (let i = STEPS.indexOf(from) + 1; i <= STEPS.indexOf('closed'); i++) {
    last = await advance(id, STEPS[i]!);
    if (!(last.ok || last.success)) return last;
  }
  // The step that closes is the one that places the exempt players, so its answer is the one that says who has no place.
  return { success: true, ...(last.data ? { data: last.data } : {}) };
}

/**
 * The selection actions' refusals are written for developers ("illegal
 * transition open → selected"). Each becomes words a coach can act on, or
 * null to fall back to the action's own hint.
 */
export function selectionReason(error: string | undefined): string | null {
  if (!error) return null;
  if (/not a coach|unauthori[sz]ed/i.test(error)) return 'Only this team’s coaches manage its squad.';
  // Qualifiers audit 2026-12-02: the squad is frozen at confirm, and confirm asks first when rounds are owed.
  if (/reopen the squad first/i.test(error)) return 'The squad is confirmed. Reopen the squad to change it.';
  if (/rounds outstanding/i.test(error)) return 'Rounds are still to be played. Confirm anyway, or wait for them.';
  if (/out of the field/i.test(error)) return 'That player withdrew or was disqualified, so they can’t be a pick.';
  if (/isn.t available yet/i.test(error)) return error;
  if (/illegal transition/i.test(error)) return 'The squad moved on since this page loaded. Reload to see where it stands.';
  if (/picks locked/i.test(error)) return 'Picks open once you start selecting.';
  if (/places at the cut locked/i.test(error)) return 'Places at the cut are given once you start selecting.';
  if (/slots filled/i.test(error)) return 'Every pick is taken. Remove one first.';
  if (/places at the cut are chosen/i.test(error)) return 'Every place at the cut is given. Take one back first.';
  if (/no longer theirs/i.test(error)) return 'That place was taken back, so the reason wasn’t saved. Reload to see who has it.';
  if (/not tied at the cut/i.test(error)) return 'That player isn’t level at the cut any more. Reload to see the standings.';
  if (/keep the reason to/i.test(error)) return error;
  if (/reasoning required/i.test(error)) return 'Say why you picked this player.';
  if (/not on this team/i.test(error)) return 'That player isn’t on this team.';
  if (/not entered in this qualifier/i.test(error)) return 'That player isn’t entered in this qualifier.';
  if (/no scored round/i.test(error)) return 'That player has no score in this qualifier yet, so they can’t be a coach’s pick.';
  if (/could not verify the player is entered/i.test(error)) return 'The entrants couldn’t be checked just now. Try again.';
  if (/could not verify the player has a scored round/i.test(error)) return 'That player’s rounds couldn’t be checked just now. Try again.';
  if (/could not verify remaining coach-pick slots/i.test(error)) return 'The picks already made couldn’t be checked just now. Try again.';
  if (/no entrant has a qualifying score/i.test(error)) return 'Nobody has a score in yet and no pick is made, so there is no squad to confirm.';
  // Before the general refusal below: a tie at the cut is its own reason (Q-114), and "choose every pick" would send the coach to the wrong place.
  if (/standings changed/i.test(error)) return 'A round came in since this page loaded and the squad changed. Review it, then confirm again.';
  if (/cannot confirm: tie at the cut/i.test(error)) return 'Give every place at the cut to a level player before confirming.';
  if (/cannot confirm/i.test(error)) return 'Choose every pick, each with a reason, before confirming.';
  if (/could not verify|couldn.t confirm your roster/i.test(error)) return 'The roster couldn’t be checked just now. Try again.';
  // The workspace read failed (or the qualifier is gone): a retry is the first thing to try.
  if (/not loadable/i.test(error)) return 'The squad couldn’t be read just now. Try again, or reload the page.';
  if (/not found/i.test(error)) return 'This qualifier couldn’t be found. It may have been deleted.';
  return null;
}

/** The coach sees the translated reason; the raw refusal stays in the error's breadcrumb trail for Sentry. */
const asResult = (r: { ok: boolean; error?: string }): ServerResult => {
  if (r.ok) return { success: true };
  if (r.error) chTrail('qualifiers selection refused', { reason: r.error.slice(0, 200) });
  return { success: false, error: selectionReason(r.error) ?? undefined };
};

export const LIVE_SELECTION_WRITES: ChQSelectionWrites = {
  advance: async (id, to) => {
    const r = await advanceSelectionState(id, to);
    if (!r.ok) return { success: false, error: asResult(r).error };
    return { success: true, ...(r.exempt_not_placed === undefined ? {} : { data: { exemptNotPlaced: r.exempt_not_placed } }) };
  },
  setPick: async (id, playerId, reasoning) => asResult(await setQualifierCoachPick(id, playerId, reasoning)),
  removePick: async (id, playerId) => asResult(await removeQualifierCoachPick(id, playerId)),
  // The server decides the order (ranking.ts rankStandings, the board's): the tie and the squad confirmed are the ones
  // the board and Manage selections show, and the same ones Fairway confirms.
  chooseTie: async (id, playerId, give, reason) =>
    asResult(await (reason === undefined ? chooseQualifierTiePlace(id, playerId, give) : chooseQualifierTiePlace(id, playerId, give, reason))),
  confirm: async (id, squad, anyway) => {
    const r = await confirmQualifierSelection(id, squad, anyway === true);
    if (r.ok) return { success: true, data: { notified: r.notified !== false } };
    const refused = asResult(r);
    return { success: false, error: refused.error };
  },
  reopen: async (id) => {
    const r = await reopenQualifierSelection(id);
    if (r.ok) return { success: true, data: { notified: r.notified !== false } };
    return { success: false, error: asResult(r).error };
  },
  // These refusals are already written for the coach (the action's own words); a translation, when there is one, wins.
  setEntryStatus: async (id, playerId, status, reason) => {
    const r = await setQualifierEntryStatus(id, playerId, status, reason);
    if (r.ok) return { success: true };
    return { success: false, error: selectionReason(r.error) ?? r.error };
  },
  correct: async (id, input) => {
    const r = await correctQualifierScore({
      qualifier_id: id,
      player_id: input.playerId,
      round_number: input.round,
      total_score: input.total,
      score_to_par: input.toPar,
      note: input.note,
    });
    if (r.ok) return { success: true, data: { notified: r.notified !== false } };
    return { success: false, error: selectionReason(r.error) ?? r.error };
  },
};
