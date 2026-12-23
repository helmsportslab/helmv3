/**
 * CoachHelm chat: every task tool this folder adds, in one fixed order.
 *
 * The order is part of the cached prompt prefix, so a new tool goes at the END: every earlier definition keeps its
 * bytes and its place. The registry (`../registry.ts`) puts this list after TOOLS's own tasks, for the three coach
 * surfaces and never for a player. INVENTORY.md beside this file says what each wraps and what is deliberately absent.
 */
import type { ChatTool } from '../engine/tool';
import { developmentTools, dismissSignal, logFocusProgress, recordFocusOutcome } from './development-tasks';
import { eventEditTools } from './event-edit-tasks';
import { eventTaskTools } from './event-tasks';
import { editTaskTools } from './edit-tasks';
import { lineupTools } from './lineup-tasks';
import { messageTaskTools } from './message-tasks';
import { qualifierFlowTools } from './qualifier-flow-tasks';
import { qualifierTools } from './qualifier-tasks';
import { taskTaskTools } from './task-tasks';
import { tournamentEditTools } from './tournament-edit-tasks';
import { tournamentTools } from './tournament-tasks';

export function contextTaskTools(): ChatTool[] {
  return [
    ...eventTaskTools(),
    ...eventEditTools(),
    ...developmentTools(),
    ...qualifierTools(),
    ...taskTaskTools(),
    dismissSignal,
    logFocusProgress,
    recordFocusOutcome,
    // 11 Dec 2026, actions: the qualifier-to-lineup flow, then polls, take-downs and recruits. Every one deferred (registry.ts).
    ...qualifierFlowTools(),
    ...lineupTools(),
    ...messageTaskTools(),
    ...editTaskTools(),
    // 21 Dec 2026: a tournament made, changed, cancelled and restored. All deferred.
    ...tournamentTools(),
    ...tournamentEditTools(),
  ] as ChatTool[];
}
