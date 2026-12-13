/**
 * Team Hub "Next up" (docs/clubhouse/team-hub, owner pick 2026-12-13, behind clubhouse_team_hub_next): the pure rules
 * behind its tabs. No React, no DOM; each rule is unit-tested (lib/__tests__/hub-tab-logic.test.ts).
 */
import { HUB_TABS, type ChHubTab } from "./hub-tabs";
import type {
  ChHubAnnouncement,
  ChHubLedgerRow,
  ChHubTask,
  ChTeamHub,
} from "../data/hub";

/** +1 when `to` sits right of `from` in the role's tab order, -1 when left (SPEC 2.1). Same tab or unknown: +1. */
export function hubTabDir(
  from: ChHubTab,
  to: ChHubTab,
  role: ChTeamHub["role"],
): 1 | -1 {
  const order = HUB_TABS[role].map(([k]) => k);
  const a = order.indexOf(from);
  const b = order.indexOf(to);
  return a < 0 || b < 0 || b >= a ? 1 : -1;
}

export interface HubTabBadge {
  count: number;
  /** Brass: a player's Tasks badge when any open task is overdue. */
  late: boolean;
}

/**
 * The tab badges (SPEC 2). Coach: posts some players haven't acknowledged, and overdue tasks. Player: posts still to
 * acknowledge, and open tasks (late when one is overdue). None on a tab whose read failed: never a guessed 0. Counted
 * from what the page holds now, so an acknowledge or a tick changes it at once.
 */
export function hubTabBadges(i: {
  role: ChTeamHub["role"];
  announcements: ReadonlyArray<ChHubAnnouncement>;
  annError: boolean;
  isAcked: (a: ChHubAnnouncement) => boolean;
  tasks: ReadonlyArray<ChHubTask>;
  taskError: boolean;
  isDone: (t: ChHubTask) => boolean;
}): Partial<Record<ChHubTab, HubTabBadge>> {
  const out: Partial<Record<ChHubTab, HubTabBadge>> = {};
  if (!i.annError) {
    const n =
      i.role === "coach"
        ? i.announcements.filter(
            (a) => a.needAck && a.recipients > 0 && a.ackCount < a.recipients,
          ).length
        : i.announcements.filter((a) => a.needAck && !i.isAcked(a)).length;
    if (n) out.ann = { count: n, late: false };
  }
  if (!i.taskError) {
    const open = i.tasks.filter((t) => !i.isDone(t));
    const late = open.filter((t) => t.status === "overdue").length;
    if (i.role === "coach") {
      if (late) out.tasks = { count: late, late: false };
    } else if (open.length) {
      out.tasks = { count: open.length, late: late > 0 };
    }
  }
  return out;
}

/** "announcements, travel and the next 7 days" */
export function listInWords(names: ReadonlyArray<string>): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** What a player owes, in words: "2 replies · 1 post · 1 late". Empty when nothing. */
export function owedWords(
  r: Pick<ChHubLedgerRow, "replies" | "posts" | "tasks">,
): string {
  const n = (k: number, one: string, many: string) =>
    k ? `${k} ${k === 1 ? one : many}` : null;
  const late = r.tasks?.filter((t) => t.late).length ?? 0;
  return [
    n(r.replies?.length ?? 0, "to accept", "to accept"),
    n(r.posts?.length ?? 0, "post", "posts"),
    n(r.tasks?.length ?? 0, "task", "tasks"),
    late ? `${late} late` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Who still owes each task, from the coach's Waiting on ledger (its rows list each player's open tasks). */
export function notDoneBy(
  ledger: ReadonlyArray<ChHubLedgerRow> | undefined,
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const r of ledger ?? [])
    for (const t of r.tasks ?? [])
      out.set(t.id, [...(out.get(t.id) ?? []), r.name]);
  return out;
}

/** "AB" from "Ava Brooks"; one letter for one name. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (
    (parts[0]?.[0] ?? "") +
    (parts.length > 1 ? (parts[parts.length - 1]![0] ?? "") : "")
  ).toUpperCase();
}

/** The countdown's words (SPEC 3.1): "Today", "Tomorrow", else the day count with "days to go". */
export function countdownWords(
  toGo: number | null | undefined,
): { figure: number | null; word: string } | null {
  if (toGo == null || toGo < 0) return null;
  if (toGo === 0) return { figure: null, word: "Today" };
  if (toGo === 1) return { figure: null, word: "Tomorrow" };
  return { figure: toGo, word: "days to go" };
}
