/**
 * CoachHelm chat: the tools one surface offers one signed-in person.
 *
 * The mapping from the old 67 tools to these is in TOOLS.md beside this file. The order of each list is fixed: tool
 * definitions are the first part of the cached prompt prefix, so the same surface must always produce the same bytes.
 * The Ask tab and the practice helper share one list for the same reason (one cache entry, not two).
 *
 * Who may reach what is decided here and inside each tool, never by the model:
 *   a coach    every reader and every task, for their own team (the team is never an argument).
 *   a player   the readers below, and their own two tasks (owner, 11 Dec 2026: reply to an event, acknowledge an
 *              announcement; `tasks/player-tasks.ts`). Each reader replaces any player id with the caller's own
 *              (`reader-kit.ts`), reads only the caller's rounds, and takes its figures from the player's own Stats page,
 *              which has no team column. A player task takes no player id at all: the plan and the app's own action read
 *              the player from the session, and the card waits for the player's own Confirm. No coach task, no team-wide
 *              read, no allowlisted table reader.
 */
import { findInApp, findInAppForPlayer } from './context/find-in-app';
import { noteTools } from './context/notes';
import { isPlayerContext, type ChatSurface, type ChatTool, type ToolContext, type ToolsFor } from './engine/tool';
import { getDistanceReport, getMyDistanceReport, getMyStats, getMySeason, getPlayerStats, getQualifiers, getRounds, getSeason, getTeamStats } from './readers';
import { getMyRounds } from './my-rounds';
import { getMessages } from './message-reads';
import { getRecruits } from './recruit-reads';
import { explainChange } from './explain-change';
import {
  askPracticeBrief,
  draftBoard,
  draftMessage,
  draftPoll,
  draftPracticePlan,
  findThread,
  getCoachHelm,
  getMyCoachHelm,
  getMyReference,
  getMySchedule,
  getPracticeTool,
  getReference,
  getRound,
  getSchedule,
  getShots,
  getTournamentsTool,
  queryTeamDataTool,
  showVisual,
  summariseDataTool,
  writeArtifact,
} from './readers-direct';
import { withoutLeftOut } from './ai-left-out';
import { strictExample, strictInput } from './strict-input';
import { taskTools } from './tasks';
import { contextTaskTools } from './tasks/list';
import { playerTaskTools } from './tasks/player-tasks';
import { getVerifiedAnswer } from './verified-answers';
import { workOutMyStat, workOutStat } from './work-out/tool';

export type { TaskProposal } from './tasks';

// One instance of each, so a tool is the same object, and the same bytes, on every request.
const QUERY_TEAM_DATA = queryTeamDataTool();
const SUMMARISE_COACH = summariseDataTool(false);
const SUMMARISE_PLAYER = summariseDataTool(true);

/**
 * The coach's tools loaded only when the model finds them with tool search (`engine/model.ts`, `toolSearch`). Every task
 * and draft but the few a coach asks for most (production, Jul to Dec 2026: focus areas, practices, announcements; plus
 * events and tasks): their definitions stay out of the cached prefix until a turn needs one. A read is never deferred:
 * the model's code calls reads, and a deferred tool is never callable from code. Adding a name here costs a search step
 * on the turns that need it; removing one costs its definition on every turn.
 */
export const DEFERRED_TOOLS: ReadonlySet<string> = new Set([
  // Drafts asked for rarely.
  'write_artifact', 'draft_poll', 'draft_board',
  // Tasks.
  'create_trip', 'update_event', 'cancel_event', 'add_blocked_time', 'send_event_reminder', 'record_attendance',
  'create_qualifier', 'set_qualifier_coach_pick', 'set_lineup', 'lock_lineup',
  'create_goal', 'set_goal_state', 'set_focus_area_status', 'log_focus_progress', 'record_focus_outcome', 'mark_signal_handled', 'dismiss_signal',
  'set_task_reminder', 'publish_artifact',
  'add_round_note', 'set_availability_note', 'create_recruit', 'create_drill', 'publish_practice_plan', 'add_team_break', 'save_team_term',
  // Actions added 11 Dec 2026 (tasks/list.ts): the qualifier-to-lineup flow, polls, take-downs and recruits.
  'update_qualifier', 'confirm_qualifier_selection', 'publish_lineup', 'close_poll', 'unpublish_practice_plan', 'update_recruit_stage',
  // Tournaments, 21 Dec 2026 (tasks/tournament-tasks.ts, tournament-edit-tasks.ts).
  'create_tournament', 'update_tournament', 'cancel_tournament',
]);

/**
 * A tool as it is registered: its input in the shape strict tool use takes (`strict-input.ts`). The tool's own schema
 * still does the validating behind it. Built once per tool.
 */
const registered = new WeakMap<ChatTool, ChatTool>();
function strict(tool: ChatTool): ChatTool {
  let out = registered.get(tool);
  if (!out) {
    // The examples go out in the shape of the schema the model is shown (nulls for absent fields), or the API refuses the request.
    const examples = tool.examples?.map((example) => strictExample(tool.input, example));
    out = { ...(tool.kind === 'read' ? withoutLeftOut(tool) : tool), input: strictInput(tool.input), ...(examples ? { examples } : {}), ...(DEFERRED_TOOLS.has(tool.name) ? { deferred: true } : {}) } as ChatTool;
    registered.set(tool, out);
  }
  return out;
}

/** A player's Ask: reads of their own data, a visual of them, and their own replies (an event, an announcement). */
function playerTools(): ChatTool[] {
  // CONTEXT's reader (`context/find-in-app.ts`), then the player's tasks (11 Dec 2026), last, so everything before them keeps its
  // place in the cached prefix. Loaded, not deferred: the player's profile sends no tool search. `work_out_stat` (21 Dec 2026) is after them for the same reason.
  return [getMyStats, getMyDistanceReport, getMyRounds, getRound, getShots, getMySeason, getMySchedule, getMyCoachHelm, getMyReference, SUMMARISE_PLAYER, showVisual, explainChange, findInAppForPlayer, ...playerTaskTools(), workOutMyStat];
}

function coachTools(surface: Exclude<ChatSurface, 'player'>, who: ToolContext['who']): ChatTool[] {
  const quickChat = surface === 'quick_chat';
  const reads: ChatTool[] = [
    getPlayerStats,
    getDistanceReport,
    getTeamStats,
    getRounds,
    getRound,
    getShots,
    getSeason,
    getQualifiers,
    getTournamentsTool,
    getSchedule,
    getCoachHelm,
    getPracticeTool,
    getReference,
    QUERY_TEAM_DATA,
    SUMMARISE_COACH,
    showVisual,
    findThread,
    // Added 11 Dec 2026, after the older readers so their place in the cached prefix does not move.
    explainChange,
    // CONTEXT's tools (`context/**`), after every reader of ours. The two note tools save the coach's own standing note at once: they are
    // reads on the contract (no card), and are not in TASK_TOOL_NAMES.
    findInApp,
    ...noteTools(who),
  ];
  // Quick chat's card is the coach's Send, so it sends and does not hand a draft to Messages or keep a document.
  const drafts: ChatTool[] = quickChat ? [askPracticeBrief, draftPracticePlan, draftBoard] : [writeArtifact, askPracticeBrief, draftPracticePlan, draftMessage, draftPoll, draftBoard];
  // CONTEXT's tasks (`tasks/list.ts`, in its own fixed order) come next, so every earlier definition keeps its bytes. The reads
  // added for actions (11 Dec 2026: Messages back, and recruits for update_recruit_stage) are last, for the same reason. Loaded,
  // like every read. The verified answers (11 Dec 2026) come after them, and `work_out_stat` (21 Dec 2026) after those, last, for the same reason.
  return [...reads, ...drafts, ...taskTools({ quickChat }), ...contextTaskTools(), getMessages, getRecruits, getVerifiedAnswer, workOutStat];
}

export const toolsFor: ToolsFor = (surface: ChatSurface, who: ToolContext['who']): ChatTool[] => {
  // The session decides, not the surface name: a player's context never gets a coach's list, and a coach's context never gets the player's.
  if (isPlayerContext(who) || surface === 'player') return isPlayerContext(who) ? playerTools().map(strict) : [];
  return coachTools(surface, who).map(strict);
};

/** The names of the tools that write, for anything that must tell a task from a read without the list in hand (the confirm gate's tests, the UI's card pairing). */
export const TASK_TOOL_NAMES: readonly string[] = [...new Set([...taskTools({ quickChat: false }), ...taskTools({ quickChat: true })].map((t) => t.name).concat(['set_lineup', 'lock_lineup'], contextTaskTools().map((t) => t.name), playerTaskTools().map((t) => t.name)))];
