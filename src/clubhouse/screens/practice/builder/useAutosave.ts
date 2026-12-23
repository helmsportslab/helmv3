'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { savePracticePlanDraft } from '@/app/golf/actions/coachhelm-practice-plans';
import { savePracticePlan } from '@/app/golf/actions/practice-plans';
import type { PlanBodyV2, PlanWhy } from '@/lib/coachhelm/v3/practice-plan/model';
import { chReport } from '../../../lib/track';
import type { BuilderStep } from './builder-model';

export type SaveStatus = 'saved' | 'saving' | 'offline' | 'failed' | 'stale';
const DEBOUNCE_MS = 800;
const MAX_TRIES = 3;

interface Snapshot {
  title: string;
  step: BuilderStep;
  body: PlanBodyV2;
  why: Record<string, PlanWhy>;
}

const storeKey = (planId: string) => `ch-prc-draft-${planId}`;
/**
 * This tab's copy of edits no save has landed yet, with the server version they were made on. Kept on every edit, not only
 * offline: a reload or a Back 150 ms after typing used to lose the edit before the 800 ms save ran (staging walkthrough, 1 Dec 2026).
 * Session storage, so it stays in this tab and never outlives it on a shared device. Reading or writing it can throw in a private
 * window, and the plan still works without it.
 */
const remember = (planId: string, s: Snapshot, base: number) => {
  try {
    window.sessionStorage.setItem(storeKey(planId), JSON.stringify({ base, snapshot: s }));
  } catch {
    /* no storage: the edit stays in memory */
  }
};
const forget = (planId: string) => {
  try {
    window.sessionStorage.removeItem(storeKey(planId));
  } catch {
    /* nothing to clear */
  }
};
const mineKey = (planId: string) => `ch-prc-mine-${planId}`;
/** RULES R14: this coach's edits from a save another coach beat, kept in this tab to re-apply on top of their version. */
function keepMine(planId: string, s: Snapshot) {
  try {
    window.sessionStorage.setItem(mineKey(planId), JSON.stringify(s));
  } catch {
    /* no storage: the copy can't be kept, and the stale bar still says so */
  }
}
/** The kept copy, if any. */
export function keptMine(planId: string): Snapshot | null {
  try {
    const raw = window.sessionStorage.getItem(mineKey(planId));
    return raw ? (JSON.parse(raw) as Snapshot) : null;
  } catch {
    return null;
  }
}
/** The kept copy is used or thrown away. */
export function dropMine(planId: string) {
  try {
    window.sessionStorage.removeItem(mineKey(planId));
  } catch {
    /* nothing to clear */
  }
}

/**
 * The edits this tab kept for the plan, when they were made on the version the server still has. A copy made on another version is
 * dropped: a save landed since, and restoring it would overwrite that one.
 */
export function restoredDraft(planId: string, version: number): Snapshot | null {
  try {
    const raw = window.sessionStorage.getItem(storeKey(planId));
    if (!raw) return null;
    const kept = JSON.parse(raw) as { base?: unknown; snapshot?: Snapshot };
    if (kept.base !== version || !kept.snapshot) {
      forget(planId);
      return null;
    }
    return kept.snapshot;
  } catch {
    // No storage, or a kept draft that doesn't parse: the plan opens as the server has it.
    return null;
  }
}

/**
 * S-PRC.bld-save-status: saves 800ms after the last edit, with the version it was read at. Another coach's save is "stale" (CH-13580), never overwritten.
 * Offline keeps the plan in this tab and saves on reconnect (CH-13084); three failures in a row ask (CH-13080). A kept suggestion's Why goes to the coach-only
 * column through the draft save, so it never reaches the body a player reads. `preview`: nothing reaches a server.
 */
export function useAutosave({ planId, version, snapshot, folder = 'Practice plans', preview = false, dirty = false }: { planId: string; version: number; snapshot: Snapshot; folder?: string; preview?: boolean; dirty?: boolean }) {
  const [status, setStatus] = useState<SaveStatus>('saved');
  // Why the last save failed, in the action's own words ("A block names a group that isn't in this plan"), so the head can say it.
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  // Who saved first, when a save comes back stale and the server could name them (RULES R14).
  const [staleBy, setStaleBy] = useState<string | null>(null);
  const latest = useRef(snapshot);
  // `dirty`: the plan as loaded is not what the server holds (the loader repaired it), so the first pass saves it.
  const saved = useRef(dirty ? '' : JSON.stringify(snapshot));
  const savedWhy = useRef(dirty ? '' : JSON.stringify(snapshot.why));
  const versionRef = useRef(version);
  const inFlight = useRef<Promise<void> | null>(null);
  const tries = useRef(0);
  const timer = useRef<number | null>(null);
  latest.current = snapshot;

  const run = useCallback(async (): Promise<void> => {
    if (inFlight.current) return inFlight.current;
    const go = async () => {
      const snap = latest.current;
      const json = JSON.stringify(snap);
      if (json === saved.current) return setStatus('saved');
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        remember(planId, snap, versionRef.current);
        return setStatus('offline');
      }
      setStatus('saving');
      try {
        const whyJson = JSON.stringify(snap.why);
        const res = whyJson !== savedWhy.current
          ? await savePracticePlanDraft({ eventId: null, planId, version: versionRef.current, title: snap.title, draft: { body: snap.body, why: snap.why, version: versionRef.current }, folder, step: snap.step })
          : await savePracticePlan({ planId, expectedVersion: versionRef.current, title: snap.title, step: snap.step, body: snap.body });
        if (!res.success) {
          if (('stale' in res && res.stale) || /changed|latest|another coach/i.test(res.error)) {
            // RULES R14: another coach saved first. This coach's edits are kept as a copy to re-apply after their version loads.
            keepMine(planId, snap);
            forget(planId);
            setStaleBy('staleBy' in res && typeof res.staleBy === 'string' ? res.staleBy : null);
            return setStatus('stale');
          }
          tries.current += 1;
          if (tries.current >= MAX_TRIES) {
            setError({ code: 'code' in res && typeof res.code === 'string' ? res.code : 'CH-13080', message: res.error });
            return setStatus('failed');
          }
          timer.current = window.setTimeout(() => void run(), 2000);
          return;
        }
        tries.current = 0;
        setError(null);
        versionRef.current = res.version;
        saved.current = json;
        savedWhy.current = whyJson;
        forget(planId);
        if (JSON.stringify(latest.current) === json) setStatus('saved');
        else timer.current = window.setTimeout(() => void run(), DEBOUNCE_MS);
      } catch (err) {
        tries.current += 1;
        if (tries.current >= MAX_TRIES) {
          // Reported once, when the retries run out and the head says Failed; a throw a retry recovers from is not a lost save.
          chReport(err, { surface: 'practice.builder', action: 'practice.autosave', severity: 'high', extra: { planId, tries: tries.current } });
          // A throw has no reason of its own to give (a catch-all guesses: error copy, row 62), so the head says only that the save failed.
          setError(null);
          setStatus('failed');
        }
        else timer.current = window.setTimeout(() => void run(), 2000);
      }
    };
    const p = go().finally(() => {
      inFlight.current = null;
    });
    inFlight.current = p;
    return p;
  }, [planId, folder]);

  const json = JSON.stringify(snapshot);
  // The snapshot the last pass of the effect below saw; null before its first. The builder reads this tab's kept edits (restoredDraft)
  // in an effect that runs after this one, so a pass that sees no new snapshot (the mount, twice under StrictMode) leaves the kept copy
  // alone: clearing or overwriting it there lost an offline or reloaded edit before it could be read (Codex review, Dec 2026).
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (preview) return;
    const edited = seen.current !== null && seen.current !== json;
    seen.current = json;
    if (json === saved.current) {
      // An edit undone before its save ran: nothing is pending, so "Saving…" must not stay (audit 1 Dec 2026, P3).
      if (timer.current != null) window.clearTimeout(timer.current);
      timer.current = null;
      if (!inFlight.current) {
        if (edited) forget(planId);
        setStatus((s) => (s === 'saving' ? 'saved' : s));
      }
      return;
    }
    if (edited) remember(planId, latest.current, versionRef.current);
    setStatus('saving');
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void run(), DEBOUNCE_MS);
    return () => {
      if (timer.current != null) window.clearTimeout(timer.current);
    };
  }, [json, preview, run, planId]);

  useEffect(() => {
    if (preview) return;
    const online = () => void run();
    // Leaving the page (reload, close, a switch away on a phone) starts the pending save now rather than in 800 ms. The tab's copy
    // is already kept, so an edit the save can't finish in time comes back when the plan opens again (restoredDraft).
    const leaving = () => {
      if (JSON.stringify(latest.current) === saved.current) return;
      remember(planId, latest.current, versionRef.current);
      if (timer.current != null) window.clearTimeout(timer.current);
      void run();
    };
    const hidden = () => {
      if (document.visibilityState === 'hidden') leaving();
    };
    window.addEventListener('online', online);
    window.addEventListener('pagehide', leaving);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('pagehide', leaving);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [preview, run, planId]);

  /**
   * Back and Publish wait for what's pending, for up to 2 seconds. `ok` is whether the server now has exactly what this tab shows:
   * false after a failed, offline or stale save, or one still running when the wait ran out. Publish refuses on false, because the
   * server would publish the last body that did save (audit 1 Dec 2026, P1). Offline, Back leaves and the tab keeps the plan.
   */
  const flush = useCallback(async (): Promise<{ ok: boolean; version: number }> => {
    if (timer.current != null) window.clearTimeout(timer.current);
    if (preview) return { ok: true, version: versionRef.current };
    await Promise.race([run(), new Promise((done) => window.setTimeout(done, 2000))]);
    return { ok: !inFlight.current && JSON.stringify(latest.current) === saved.current, version: versionRef.current };
  }, [preview, run]);

  const retry = useCallback(() => {
    tries.current = 0;
    void run();
  }, [run]);

  /** Whether this tab holds edits no save has landed: Back asks before it leaves them (coach audit 13 Nov: work lost silently). */
  const unsaved = useCallback(() => !preview && JSON.stringify(latest.current) !== saved.current, [preview]);

  /** A publish landed: the server's plan is now at this version, so the next save is made on it (the page stays open after Publish). */
  const adopt = useCallback((next: number) => {
    versionRef.current = next;
  }, []);

  /** A publish came back stale: another coach's save beat it. The same keep-and-offer the save's own stale answer makes. */
  const markStale = useCallback(() => {
    keepMine(planId, latest.current);
    forget(planId);
    setStaleBy(null);
    setStatus('stale');
  }, [planId]);

  return { status: preview ? ('saved' as const) : status, error: preview ? null : error, staleBy: preview ? null : staleBy, flush, retry, unsaved, adopt, markStale };
}
