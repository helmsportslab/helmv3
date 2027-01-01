import { cache, Suspense } from 'react';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/States';
import { RefreshNotice } from '../ui/RefreshNotice';
import { ClubhouseNotFound } from '../shell/NotFound';
import { notFound, redirect } from 'next/navigation';
import { isUuid } from '@/lib/utils/uuid';
import { createClient } from '@/lib/supabase/server';
import { practiceTables } from '@/lib/golf/practice-db';
import { isPracticeMissing } from '@/lib/golf/practice-errors';
import { planScores } from '@/lib/golf/practice-scores';
import { chLogServer } from '../lib/track-server';
import { DEFAULT_ORDER, sheetFormat } from '../screens/coachhelm/plan/sheet/plan-sheet-model';
import { PlanFormat } from '../screens/coachhelm/plan/format/PlanFormat';
import { loadCoachPlan, loadPlanDrift, loadPlanDrills, loadPlayerPlan, loadPlayerPractice } from '../data/practice-plan';
import { PrintStudio, type PrintDrill } from '../screens/practice/PrintStudio';
import { CoachPlanPage } from '../screens/practice/CoachPlanPage';
import { PlayerPractice } from '../screens/coachhelm/plan/player/PlayerPractice';
import { getGolfSessionProfile } from '@/lib/auth/session';
import { pickGolfDashboardRole } from '@/lib/auth/golf-dashboard-role';
import { PracticePlanSheet } from '../screens/coachhelm/plan/sheet/PracticePlanSheet';
import { PlanPageActions } from '../screens/coachhelm/plan/PlanPageActions';
import { NoTeam } from '../ui/NoTeam';
import { SectionBoundary } from '../ui/SectionBoundary';
import { resolveClubhouseTeam } from './team';
import { loadCoachPracticeHome, loadPlayerPracticeHome, loadPlanForBuilder } from '../data/practice-home';
import { PracticeFailed } from '../screens/practice/PracticeFailed';
import { PracticeHome } from '../screens/practice/PracticeHome';
import { PlayerPracticeHome } from '../screens/practice/PlayerPracticeHome';
import { Builder } from '../screens/practice/builder/Builder';
import type { DrillSnapshot } from '@/lib/coachhelm/v3/practice-plan/lifecycle';
import { activeBody, type PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { loadDrill, loadDrills, loadGroups, loadSavedGroups, loadTemplates } from '../data/practice-library';
import { DrillPage, DrillsPage, GroupsPage, TemplatesPage } from '../screens/practice/LibraryPages';
import { PLAN_STARTERS } from '../screens/practice/starters';
import { loadPracticeInsights } from '../data/practice-insights';
import { InsightsPage, type InsightsView } from '../screens/practice/InsightsPage';
import { loadGroupScores, loadLastPractice, loadMyDrills, loadPlanBuckets } from '../data/practice-widgets';
import { planMix } from '../data/practice-widgets-shape';
import { HoursWidget, HoursWidgetLoading, LastWidget, PlanParts, TimeWidget, TimeWidgetLoading, WidgetUnread } from '../screens/practice/PracticeWidgets';
import { GroupBoard } from '../screens/practice/GroupBoard';
import { MyScores } from '../screens/practice/PlayerWidgets';
import { loadDrillScoring, loadPlanScores } from '../data/practice-scores';
import { DrillScoring } from '../screens/practice/ScoreFormatField';
import { loadOwnWork, loadPlanFollowUp } from '../data/practice-followup';
import { OwnWorkCheck } from '../screens/practice/OwnWorkCheck';
import { PlanFollowUp } from '../screens/practice/PlanFollowUp';
import { WaitingScores } from '../screens/practice/WaitingScores';
import { KeptSender } from '../screens/practice/KeptSender';
import '../styles/coachhelm-plan.css';
import '../styles/practice.css';
import '../styles/practice-insights.css';
import '../styles/practice-widgets.css';

const OFF = (
  <main className="ch-page" data-ch="practice">
    <EmptyState size="page" title="Practice isn’t on yet" body="Practice plans aren’t on for your team yet. Your practices are on the Calendar." action={<Button data-ctl="CTL-P017-001" href="/golf/dashboard/calendar">Go to Calendar</Button>} />
  </main>
);
/**
 * A Practice page whose read failed (GAP-S-06): named for the page that failed, the one failure line (FAILURE_COPY), and
 * no action of its own. The danger EmptyState brings PageRetry, which re-runs this page in place; a second "Try again"
 * that went to Practice home was the old shape.
 */
// FAILURE_COPY.page, written out: ui/Notices is a client module, and a server route can't read a value from one (it
// would get a client reference, not the string). __tests__/client-boundary.test.ts guards the import.
const FAILED_BODY = 'Nothing you saved is lost. Try again.';
const failed = (what: string, className?: string) => <PracticeFailed what={what} body={FAILED_BODY} className={className} />;

/** The team's sheet format didn't read (GAP-S-03): the plan shows in the standard format, and says so. */
const FORMAT_UNREAD = <RefreshNotice code="CH-13286" title="Your plan format didn’t load" body="This plan is shown in the standard format for now. Nothing you saved is lost. Try again." />;

/** What a practice page could not read, said once with Try again (PRAC-C48): a part that failed is never the same as a part that isn't there. */
function PartsUnread({ parts }: { parts: Array<string | false | null> }) {
  const failed = parts.filter((p): p is string => !!p);
  if (!failed.length) return null;
  const said = `${failed.join(' and ')} didn’t load`;
  return <RefreshNotice code="CH-17122" title={said.charAt(0).toUpperCase() + said.slice(1)} body="The rest of this page is up to date. Try again." />;
}
const loaded = <T,>(part: T | 'failed'): T | null => (part === 'failed' ? null : part);

/** A malformed id is a wrong link, not an outage (GAP-S-21, GAP-R-15): the Practice not-found page, with its way back. */
function idOrNotFound(id: string): string {
  if (!isUuid(id)) notFound();
  return id;
}

/** What a published plan trains, beside the team's strokes gained: after the plan, in its own time. Unread, it says so and the plan stands. */
async function PlanPartsSlot({ teamId, body, drills }: { teamId: string; body: PlanBodyV2; drills: DrillSnapshot | null }) {
  const [buckets, load] = await Promise.all([loadPlanBuckets(teamId, body, drills), loadPracticeInsights(teamId)]);
  if (buckets === 'failed') return <PartsUnread parts={['what this plan trains']} />;
  // Strokes gained that didn't read cost their own column, never the plan's minutes.
  const sg = load.status === 'ready' ? (load.data.recent?.team ?? { status: 'failed' as const }) : { status: 'failed' as const };
  return <PlanParts mix={planMix(buckets, sg)} sg={sg} insights />;
}

/** The coach's widgets: after the page, in their own time, all on one read of Insights. Each fails on its own (GAP-S-10). */
async function WidgetsSlot({ teamId }: { teamId: string }) {
  const load = await loadPracticeInsights(teamId);
  if (load.status === 'unavailable') return null;
  if (load.status === 'failed') return <><WidgetUnread card="time" /><WidgetUnread card="hours" /><WidgetUnread card="last" /></>;
  const last = await loadLastPractice(teamId, load.data);
  return (
    <>
      <SectionBoundary surface="practice.time" label="Where the time goes" code="CH-13204">
        <TimeWidget data={load.data} />
      </SectionBoundary>
      <SectionBoundary surface="practice.hours" label="Planned hours" code="CH-13204">
        <HoursWidget data={load.data} />
      </SectionBoundary>
      <SectionBoundary surface="practice.last" label="Last practice" code="CH-13204">
        <LastWidget last={last} />
      </SectionBoundary>
    </>
  );
}

/**
 * Practice, the tab: the coach's plans with New plan, or the player's published ones. There is no feature flag: the page
 * draws "Practice isn't on yet" (OFF) only when the practice tables are missing (`isPracticeMissing`).
 */
export async function PracticeHomeRoute({ newPlan, template, event, copy }: { newPlan?: boolean; template?: string; event?: string; copy?: string }) {
  const session = await getGolfSessionProfile();
  if (!session) redirect('/golf/dashboard/calendar');
  const team = await resolveClubhouseTeam(session);
  if (!team) {
    return (
      <main className="ch-page" data-ch="practice">
        <NoTeam code="CH-13395" coach={session.role !== 'player'} body="Once you’re on a team, practice plans show here." />
      </main>
    );
  }
  if (team.role === 'player') {
    const load = await loadPlayerPracticeHome(team.teamId, team.playerId);
    if (load.status === 'unavailable') return OFF;
    if (load.status === 'failed') return failed('Practice');
    // PRAC-6: the next practice's own work sits on the card, checked off there (F3). None, the card has none; unread, the page says so.
    const nextPlan = load.data.next?.planId ?? null;
    const names = load.names;
    const [mine, ownRead, scoreRead] = await Promise.all([names ? loadMyDrills(team.playerId, names) : [], nextPlan ? loadOwnWork(nextPlan, team.playerId) : null, nextPlan ? loadPlanScores(nextPlan, { role: 'player', playerId: team.playerId }) : null]);
    const ownWork = loaded(ownRead);
    const scores = loaded(scoreRead);
    // PRAC-C15: the stop on now takes its score here. Unread, or nothing scored, the card has no field.
    const played = planScores(scores?.results ?? [], { planId: nextPlan ?? '', startsAt: load.data.next?.startsAt ?? null });
    const scoring = nextPlan && scores?.drills.length ? { planId: nextPlan, playerId: team.playerId, drills: scores.drills, results: [...played.today, ...played.earlier], userId: session.userId, zone: load.data.zone } : null;
    return (
      <>
        <KeptSender userId={session.userId} />
        <PlayerPracticeHome data={load.data} scores={mine && <MyScores drills={mine} zone={load.data.zone} />} scoring={scoring} below={<><PartsUnread parts={[scoreRead === 'failed' && mine !== 'failed' && 'your scores', ownRead === 'failed' && 'your own work']} /><WaitingScores userId={session.userId} /></>} ownWork={nextPlan && ownWork ? <OwnWorkCheck planId={nextPlan} items={ownWork} userId={session.userId} /> : null} />
      </>
    );
  }
  // New plan starts from the team's templates and fills groups from its saved ones (RULES R3, R7): both are read with the page, and
  // either failing only takes its own starts away (the sheet says so for templates), never the page.
  const [load, saved, groups] = await Promise.all([loadCoachPracticeHome(team.teamId), loadTemplates(team.teamId), loadGroups(team.teamId)]);
  if (load.status === 'unavailable') return OFF;
  if (load.status === 'failed') return failed('Practice');
  const templates = saved.status === 'ready' ? saved.data.flatMap((t) => (t.kind === 'session' && t.body ? [{ id: t.id, name: t.name, minutes: t.minutes, body: t.body }] : [])) : [];
  const savedGroups = groups.status === 'ready' ? groups.data.groups.map((g) => ({ id: g.id, name: g.name, playerIds: g.playerIds })) : [];
  // Use on a template: New plan opens with it as the start. An unknown one just opens New plan; one whose read failed
  // opens New plan too, and the sheet says the template didn't load (GAP-S-37) instead of starting blank unsaid.
  const starter = template ? PLAN_STARTERS.find((t) => t.id === template) : undefined;
  let from: { name: string; body: PlanBodyV2; minutes?: number | null } | null = starter ? { name: starter.name, body: starter.body, minutes: starter.minutes } : null;
  let templateFailed = saved.status === 'failed';
  if (template && !starter) {
    const hit = saved.status === 'ready' ? saved.data.find((t) => t.id === template) : undefined;
    if (hit && !hit.body) templateFailed = true;
    if (hit?.body) from = { name: hit.name, body: hit.body, minutes: hit.minutes };
  }
  return <><KeptSender userId={session.userId} /><PracticeHome widgets={<SectionBoundary surface="practice.widgets" label="Practice time and hours" code="CH-13204"><Suspense fallback={<><TimeWidgetLoading /><HoursWidgetLoading /></>}><WidgetsSlot teamId={team.teamId} /></Suspense></SectionBoundary>} waiting={<WaitingScores userId={session.userId} />} data={load.data} openNew={!!newPlan} newEvent={event ?? null} newCopy={copy ?? null} template={from} templateFailed={templateFailed && !!template && !starter} templates={templates} templatesFailed={templateFailed} savedGroups={savedGroups} /></>;
}

/** GAP-R-08: one read of a plan or a drill per request, shared by the page and its tab title (generateMetadata). */
const coachPlanOnce = cache(loadCoachPlan);
const playerPlanOnce = cache(loadPlayerPlan);
const drillOnce = cache(loadDrill);

/** A tab title's read that threw: logged, and the generic title stands. */
const titleReadFailed = (read: string) => (err: unknown): null => {
  chLogServer('practice', `title.${read}`, err);
  return null;
};

/**
 * GAP-R-08: the tab and the app switcher name the plan itself ("Tuesday short game"), as the page's title does, not
 * "Practice plan" on every plan. The generic name stands when the plan can't be read; the page says why.
 */
export async function practicePlanTitle(planId: string, fallback = 'Practice plan'): Promise<string> {
  const session = await getGolfSessionProfile().catch(titleReadFailed('session'));
  if (!session) return fallback;
  const team = await resolveClubhouseTeam(session).catch(titleReadFailed('team'));
  if (!team) return fallback;
  const load = await (team.role === 'player' ? playerPlanOnce(planId, team.playerId) : coachPlanOnce(planId)).catch(titleReadFailed('plan'));
  if (load?.status === 'ready' && load.coach && load.coach.teamId !== team.teamId) return fallback;
  return (load?.status === 'ready' && load.plan.title.trim()) || fallback;
}

/** GAP-R-08: a drill's tab names the drill ("Ladder putting"), or "Drill" when it can't be read. Drills are a coach's. */
export async function practiceDrillTitle(drillId: string): Promise<string> {
  const session = await getGolfSessionProfile().catch(titleReadFailed('session'));
  if (!session) return 'Drill';
  const team = await resolveClubhouseTeam(session).catch(titleReadFailed('team'));
  if (!team || team.role === 'player') return 'Drill';
  const load = await drillOnce(team.teamId, drillId).catch(titleReadFailed('drill'));
  return (load?.status === 'ready' && load.data?.name.trim()) || 'Drill';
}

/**
 * The coach's team for a Practice tab; a player goes to their own Practice. The role is the dashboard's
 * (`resolveClubhouseTeam`, through `pickGolfDashboardRole`), the one Home and the shell use, never `session.role`: an account
 * with a coach and a player profile got one rule here and another there (audit 1 Dec 2026, P1).
 */
async function coachTeam(): Promise<{ teamId: string } | null> {
  const session = await getGolfSessionProfile();
  if (!session) redirect('/golf/dashboard/calendar');
  const team = await resolveClubhouseTeam(session);
  if (team?.role === 'player') redirect('/golf/dashboard/practice');
  if (!team && pickGolfDashboardRole(session) === 'player') redirect('/golf/dashboard/practice');
  return team ? { teamId: team.teamId } : null;
}
const NO_TEAM = (
  <main className="ch-page" data-ch="practice">
    <NoTeam code="CH-13395" coach body="Once you’re on a team, practice plans show here." />
  </main>
);

export async function PracticeDrillsRoute() {
  const team = await coachTeam();
  if (!team) return NO_TEAM;
  const load = await loadDrills(team.teamId);
  if (load.status === 'unavailable') return OFF;
  if (load.status === 'failed') return failed('Drills');
  return <DrillsPage teamId={team.teamId} team={load.data.team} library={load.data.library} />;
}

export async function PracticeDrillRoute({ drillId }: { drillId: string }) {
  idOrNotFound(drillId);
  const team = await coachTeam();
  if (!team) return NO_TEAM;
  // Practice F5: a drill's scoring is read beside it. Not on this database yet, the page goes on without it; unread, it says so.
  const [load, scoring] = await Promise.all([drillOnce(team.teamId, drillId), loadDrillScoring(team.teamId, drillId)]);
  if (load.status === 'unavailable') return OFF;
  if (load.status === 'failed') return failed('This drill');
  // No such drill on this team: the Practice not-found page (one not-found voice, GAP-S-24).
  if (!load.data) notFound();
  return <DrillPage teamId={team.teamId} drill={load.data} scoring={scoring === 'failed' ? <PartsUnread parts={['this drill’s scores']} /> : scoring ? <DrillScoring teamId={team.teamId} drillId={drillId} scoring={scoring} /> : null} />;
}

/** The saved groups' last scores: after the page, in their own time. */
async function GroupScoresSlot({ teamId, groups }: { teamId: string; groups: Array<{ id: string; name: string; playerIds: string[] }> }) {
  return <GroupBoard scores={await loadGroupScores(teamId, groups)} />;
}

export async function PracticeGroupsRoute() {
  const team = await coachTeam();
  if (!team) return NO_TEAM;
  const load = await loadGroups(team.teamId);
  if (load.status === 'unavailable') return OFF;
  if (load.status === 'failed') return failed('Groups');
  const scores = load.data.groups.length ? <SectionBoundary surface="practice.groups.scores" label="How they scored" code="CH-13204"><Suspense fallback={null}><GroupScoresSlot teamId={team.teamId} groups={load.data.groups} /></Suspense></SectionBoundary> : null;
  return <GroupsPage teamId={team.teamId} groups={load.data.groups} roster={load.data.roster} scores={scores} />;
}

export async function PracticeTemplatesRoute() {
  const team = await coachTeam();
  if (!team) return NO_TEAM;
  const load = await loadTemplates(team.teamId);
  if (load.status === 'unavailable') return OFF;
  if (load.status === 'failed') return failed('Templates');
  return <TemplatesPage teamId={team.teamId} templates={load.data} />;
}

/** Practice insights and planned hours (RULES.md E, F1 and F2), a coach's: a player goes to their own Practice. */
export async function PracticeInsightsRoute({ view, weeks }: { view?: string; weeks?: string }) {
  const team = await coachTeam();
  if (!team) return NO_TEAM;
  const load = await loadPracticeInsights(team.teamId);
  if (load.status === 'unavailable') return OFF;
  if (load.status === 'failed') return failed('Insights');
  return <InsightsPage data={load.data} view={(view === 'hours' ? 'hours' : 'insights') as InsightsView} weeks={weeks === '2' ? 2 : weeks === '6' ? 6 : 4} />;
}

/** The print studio, a coach's (N-00 4.14). A plan that won't load says so rather than printing nothing. */
export async function PracticePrintRoute({ planId }: { planId: string }) {
  idOrNotFound(planId);
  const team = await coachTeam();
  if (!team) return NO_TEAM;
  const load = await coachPlanOnce(planId);
  if (load.status === 'unavailable') return OFF;
  // A read that failed is never "it may have been removed" (GAP-S-03); only a plan that answered with nothing is not found.
  if (load.status === 'failed') return failed('This plan');
  if (load.status !== 'ready') notFound();
  // Another team's plan, by its address, is not found here: a coach works in their active team (audit 1 Dec 2026, P1).
  const coach = load.coach;
  if (!coach || coach.teamId !== team.teamId) notFound();
  // A drills read that fails is not "this plan has no drills": the studio says the appendix is missing instead of printing a plan that looks whole.
  const read = (p: Promise<PrintDrill[]>) => p.then((list) => ({ list, unread: false }), () => ({ list: [] as PrintDrill[], unread: true }));
  // RULES R12: the published plan prints its drills as they were frozen at publish; the coach's edits print the bank as it is.
  const live = coach.liveBody && coach.livePlan ? { body: coach.liveBody, drills: coach.liveDrills } : null;
  const withEdits = !!live && coach.status.edited;
  const [drills, editDrills] = await Promise.all([read(loadPlanDrills(planId, live)), withEdits ? read(loadPlanDrills(planId)) : Promise.resolve(null)]);
  // RULES R13: print is what players have. A published plan with edits prints its live version, and may print the edits as Draft; a
  // draft prints the draft, and says it isn't what players have.
  return (
    <PrintStudio
      plan={coach.livePlan ?? load.plan}
      drills={drills.list}
      drillsUnread={drills.unread || !!editDrills?.unread}
      draft={coach.status.status === 'draft'}
      edits={withEdits && editDrills ? { plan: load.plan, drills: editDrills.list } : null}
      publishedLine={coach.status.publishedLine ?? null}
      planHref={`/golf/dashboard/practice/plan/${planId}`}
    />
  );
}

/** The builder, a coach's: the call sheet (RD-001). A player on this address gets their own plan page's address; nothing of a draft reaches them. */
export async function PracticeBuilderRoute({ planId, fill, step }: { planId: string; fill?: boolean; /** `review`: the plan page's "Review and publish" puts focus on Publish. */ step?: string }) {
  const session = await getGolfSessionProfile();
  if (!session) redirect('/golf/dashboard/calendar');
  idOrNotFound(planId);
  const team = await resolveClubhouseTeam(session);
  if (team?.role === 'player' || (!team && pickGolfDashboardRole(session) === 'player')) redirect(`/golf/dashboard/practice/plan/${planId}`);
  if (!team) return NO_TEAM;
  // R12's drift is its own read beside the builder's: it never fails the builder, and says nothing when it can't see.
  const [load, drift, savedGroups] = await Promise.all([loadPlanForBuilder(planId), loadPlanDrift(planId), loadSavedGroups(team.teamId)]);
  // Saved groups that didn't read (null) leave the builder without its "Use saved groups" button; the plan still opens.
  if (load.status === 'unavailable') return OFF;
  if (load.status === 'failed') return failed('This plan', 'ch-page ch-prc-planpage');
  if (load.status !== 'ready') notFound();
  // Another team's plan, by its address, is not found here: a coach edits in their active team (audit 1 Dec 2026, P1).
  if (load.data.teamId !== team.teamId) notFound();
  return <Builder key={`${planId}:${load.data.version}`} data={{ ...load.data, savedGroups: savedGroups ?? undefined }} autoFill={!!fill} drift={drift} focusPublish={step === 'review'} />;
}

/**
 * PRAC-C46: what a player sees at a plan they can't open. A draft, a plan taken down and an address that was never one read the same,
 * so the page neither says a plan was deleted when it is only being written nor tells a player there is a draft.
 */
const PLAN_NOT_UP = <ClubhouseNotFound title="This plan isn’t up right now" body="Your coach may not have posted it yet, or took it down. Your practices are all in Practice." back={{ href: '/golf/dashboard/practice', label: 'Back to Practice' }} />;

export async function PracticePlanRoute({ planId }: { planId: string }) {
  const session = await getGolfSessionProfile();
  if (!session) redirect('/golf/dashboard/calendar');
  // The dashboard's role and active team (resolveClubhouseTeam), the rule Home and the shell use (audit 1 Dec 2026, P1).
  const team = await resolveClubhouseTeam(session);
  if (!team) return NO_TEAM;
  const player = team.role === 'player' ? { id: team.playerId } : null;
  if (player && !isUuid(planId)) return PLAN_NOT_UP;
  idOrNotFound(planId);
  const load = player ? await playerPlanOnce(planId, player.id) : await coachPlanOnce(planId);
  // Practice not on this database yet is its own state, the one the tab shows: never "it may have been removed".
  if (load.status === 'unavailable') return OFF;
  // A failed read is "didn't load" with Try again (GAP-S-03); only an answer of no plan (deleted, another team's, or not
  // published yet for a player) is the not-found page.
  if (load.status === 'failed') return failed('This plan', 'ch-page ch-prc-planpage');
  if (load.status !== 'ready') {
    if (player) return PLAN_NOT_UP;
    notFound();
  }
  // Another team's plan, by its address, is not found: a coach works in their active team (audit 1 Dec 2026, P1).
  if (!player && load.coach?.teamId !== team.teamId) notFound();
  if (player) {
    const [practice, scoreRead, ownRead] = await Promise.all([loadPlayerPractice(planId, player.id), loadPlanScores(planId, { role: 'player', playerId: player.id }), loadOwnWork(planId, player.id)]);
    const scores = loaded(scoreRead);
    const ownWork = loaded(ownRead);
    // This practice's scores and the few before it, so the page never carries a season of them.
    const starts = practice.status === 'ready' ? (practice.data.starts ?? null) : null;
    const picked = planScores(scores?.results ?? [], { planId, startsAt: starts?.at ?? null });
    if (practice.status === 'ready') return <><KeptSender userId={session.userId} planId={planId} /><PlayerPractice data={practice.data} planId={planId} ownWork={<><PartsUnread parts={[scoreRead === 'failed' && 'your scores', ownRead === 'failed' && 'your own work']} />{ownWork && <OwnWorkCheck planId={planId} items={ownWork} userId={session.userId} />}</>} scores={<WaitingScores userId={session.userId} planId={planId} />} scoring={scores?.drills.length ? { planId, playerId: player.id, drills: scores.drills, results: [...picked.today, ...picked.earlier], opens: starts ? { ...starts, now: Date.now() } : null, userId: session.userId, zone: practice.data.zone } : null} everyone={<>{load.formatFailed && FORMAT_UNREAD}<PlanPageActions plan={load.plan} playerPlanId={null} inPage /><PracticePlanSheet plan={load.plan} /></>} /></>;
  }
  // Each part fails on its own (GAP-S-10, CH-13204): the coach's bar (status, Seen by, the live run) crashing keeps the
  // sheet, and the sheet crashing keeps the head and the bar.
  const coach = !player ? load.coach : undefined;
  // Practice F5: the plan's scored drills for Run, read only when Run can show (published, with a start).
  // A called-off practice's plan has nothing to run, chase or warn about: the bar says it is off (PRAC-C10).
  const out = coach?.status.status === 'published' && !coach.status.cancelled;
  const scoreRead = coach?.start && out ? await loadPlanScores(planId, { role: 'coach' }) : null;
  // RULES F3: own work done, beside Seen by on a published plan. Unread, the page says so.
  const followRead = out ? await loadPlanFollowUp(planId) : null;
  const followUp = loaded(followRead);
  if (coach) {
    // The coach's page (RULES R12, R15, R18): the state line with its one primary action and who published it, Run on the day, the
    // banners, then the groups and stops. On a desk the sheet (the timeline) and this pane sit side by side.
    const run = coach.start && out ? { planId, title: coach.status.title, version: coach.status.version, body: coach.liveBody ?? activeBody(coach.body, coach.variant), draft: coach.body, variant: coach.variant, edited: coach.status.edited, start: coach.start, zone: coach.zone, serverNow: Date.now(), drills: coach.liveDrills, scores: loaded(scoreRead), eventEnd: coach.end ?? null, userId: session.userId } : null;
    return (
      <CoachPlanPage
        plan={load.plan}
        status={coach.status}
        run={run}
        beside={followUp ? <PlanFollowUp data={followUp} /> : null}
        parts={out && coach.liveBody ? <SectionBoundary surface="practice.plan.parts" label="What it trains" code="CH-13204"><Suspense fallback={null}><PlanPartsSlot teamId={team.teamId} body={coach.liveBody} drills={coach.liveDrills} /></Suspense></SectionBoundary> : null}
        printHref={`/golf/dashboard/practice/print/${planId}`}
        notice={
          <>
            {load.formatFailed && FORMAT_UNREAD}
            <PartsUnread parts={[scoreRead === 'failed' && 'the scores', followRead === 'failed' ? 'own work' : !!followUp?.ownWorkError && 'own work']} />
          </>
        }
        alerts={coach.status.cancelled ? null : { planId, title: coach.status.title, version: coach.status.version, published: coach.status.status === 'published', draft: coach.body, variant: coach.variant, eventId: coach.eventId, start: coach.start ?? new Date(), end: coach.end, zone: coach.zone, drift: coach.drift, overrun: coach.overrun, draftOver: coach.draftOver, roster: coach.roster }}
      />
    );
  }
  return (
    <main className="ch-page ch-prc-planpage" data-ch="practice-plan" aria-labelledby="ch-prc-plan-title">
      {load.formatFailed && FORMAT_UNREAD}
      <PlanPageActions plan={load.plan} playerPlanId={player ? planId : null} printHref={player ? null : `/golf/dashboard/practice/print/${planId}`} />
      <SectionBoundary surface="practice.plan.sheet" label="The plan" code="CH-13204">
        <PracticePlanSheet plan={load.plan} />
      </SectionBoundary>
    </main>
  );
}

/**
 * Practice › Plan format, coach only. The current format's name is read here; a missing table
 * (or none set) reads as today's standard. A read that FAILS is said (GAP-S-07): never "GolfHelm standard"
 * standing in for what couldn't be read, and no new format can be set over one that didn't read. A player
 * goes to their own Practice, as every other Practice page sends them (GAP-R-15), and a coach with no team gets NoTeam,
 * not a silent jump to Calendar.
 */
export async function PlanFormatRoute() {
  const team = await coachTeam();
  if (!team) return NO_TEAM;
  const sb = await createClient();
  const [format, next] = await Promise.all([
    practiceTables(sb).from('golf_practice_plan_formats').select('name, sections').eq('team_id', team.teamId).maybeSingle(),
    // S-FMT.see: the newest plan, shown in the format. A missing table reads as none, and the link stays away.
    practiceTables(sb).from('golf_practice_plans').select('id, title').eq('team_id', team.teamId).eq('kind', 'event').order('updated_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const unread = (e: { code?: string } | null) => !!e && !isPracticeMissing(e.code);
  const parts: Array<'format'> = [];
  if (unread(format.error)) parts.push('format');
  if (format.error && parts.includes('format')) chLogServer('practice.format', 'format', format.error, 'practice_plans');
  const plan = next.error ? null : (next.data as { id: string; title?: string } | null);
  const saved = format.data as { name: string; sections: Array<{ key: string; name: string }> } | null;
  return (
    <PlanFormat
      onSheet={sheetFormat(saved)?.sections ?? DEFAULT_ORDER}
      teamId={team.teamId}
      unread={parts}
      current={(format.data as { name?: string } | null)?.name ?? 'GolfHelm standard'}
      see={plan ? { label: `See ${plan.title ?? 'your plan'} in it`, href: `/golf/dashboard/practice/plan/${plan.id}` } : null}
    />
  );
}

/** The route's own states, for the preview's fixtures (GAP-S-29): the same markup, never a copy. */
export { OFF as PRACTICE_OFF, NO_TEAM as PRACTICE_NO_TEAM, failed as practiceFailed };
