import { describe, expect, it } from "vitest";
import type { ChHubAnnouncement, ChHubTask } from "../../data/hub";
import {
  countdownWords,
  hubTabBadges,
  hubTabDir,
  initials,
  listInWords,
  notDoneBy,
  owedWords,
} from "../hub-tab-logic";

const post = (id: string, o: Partial<ChHubAnnouncement> = {}) =>
  ({
    id,
    needAck: true,
    acked: false,
    ackCount: 3,
    recipients: 6,
    ...o,
  }) as ChHubAnnouncement;
const task = (id: string, status: ChHubTask["status"]) =>
  ({ id, status }) as ChHubTask;

describe('Team Hub "Next up" tab rules (docs/clubhouse/team-hub SPEC 2)', () => {
  it("slides the way the tabs were travelled", () => {
    expect(hubTabDir("home", "tasks", "coach")).toBe(1);
    expect(hubTabDir("tasks", "travel", "coach")).toBe(-1);
    expect(hubTabDir("ann", "ann", "player")).toBe(1);
  });

  it("a coach’s badges: posts some haven’t acknowledged, overdue tasks", () => {
    const b = hubTabBadges({
      role: "coach",
      announcements: [
        post("a"),
        post("b", { ackCount: 6 }),
        post("c", { needAck: false }),
      ],
      annError: false,
      isAcked: () => false,
      tasks: [task("1", "overdue"), task("2", "pending"), task("3", "overdue")],
      taskError: false,
      isDone: (t) => t.id === "3",
    });
    expect(b).toEqual({
      ann: { count: 1, late: false },
      tasks: { count: 1, late: false },
    });
  });

  it("a player’s badges: posts to acknowledge, open tasks, late when one is overdue; they change as the player acts", () => {
    const acked = new Set<string>();
    const done = new Set<string>();
    const input = () => ({
      role: "player" as const,
      announcements: [post("a"), post("b")],
      annError: false,
      isAcked: (a: ChHubAnnouncement) => acked.has(a.id),
      tasks: [task("1", "overdue"), task("2", "pending")],
      taskError: false,
      isDone: (t: ChHubTask) => done.has(t.id),
    });
    expect(hubTabBadges(input())).toEqual({
      ann: { count: 2, late: false },
      tasks: { count: 2, late: true },
    });
    acked.add("a");
    done.add("1");
    expect(hubTabBadges(input())).toEqual({
      ann: { count: 1, late: false },
      tasks: { count: 1, late: false },
    });
  });

  it("never a guessed badge on a tab whose read failed", () => {
    const b = hubTabBadges({
      role: "player",
      announcements: [post("a")],
      annError: true,
      isAcked: () => false,
      tasks: [task("1", "overdue")],
      taskError: true,
      isDone: () => false,
    });
    expect(b).toEqual({});
  });

  it("words", () => {
    expect(listInWords(["announcements", "travel", "the next 7 days"])).toBe(
      "announcements, travel and the next 7 days",
    );
    expect(listInWords(["travel"])).toBe("travel");
    expect(
      owedWords({
        replies: [{ id: "e", title: "x" }],
        posts: [
          { id: "p", title: "y" },
          { id: "q", title: "z" },
        ],
        tasks: [{ id: "t", title: "w", late: true }],
      }),
    ).toBe("1 to accept · 2 posts · 1 task · 1 late");
    expect(owedWords({ replies: null, posts: [], tasks: null })).toBe("");
    expect(initials("Ava  Lindqvist")).toBe("AL");
    expect(initials("Cher")).toBe("C");
    expect(countdownWords(0)).toEqual({ figure: null, word: "Today" });
    expect(countdownWords(1)).toEqual({ figure: null, word: "Tomorrow" });
    expect(countdownWords(3)).toEqual({ figure: 3, word: "days to go" });
    expect(countdownWords(null)).toBeNull();
  });

  it("who hasn’t done each task, from the coach’s ledger", () => {
    const m = notDoneBy([
      {
        id: "p1",
        name: "Ava",
        replies: null,
        posts: null,
        tasks: [{ id: "t1", title: "Form", late: true }],
        rounds: null,
      },
      {
        id: "p2",
        name: "Eli",
        replies: null,
        posts: null,
        tasks: [
          { id: "t1", title: "Form", late: true },
          { id: "t2", title: "Waiver", late: false },
        ],
        rounds: null,
      },
    ]);
    expect(m.get("t1")).toEqual(["Ava", "Eli"]);
    expect(m.get("t2")).toEqual(["Eli"]);
    expect(notDoneBy(undefined).size).toBe(0);
  });
});
