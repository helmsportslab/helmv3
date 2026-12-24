'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { publishPracticePlan } from '@/app/golf/actions/practice-publish';
import { activeBody, changeLines, diffVersions, type PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import type { ChBuilderData } from '../../../data/practice-home-shape';
import { haptic } from '../../../lib/haptics';
import { plural } from '../../../lib/plural';
import { chReport } from '../../../lib/track';
import { useToast } from '../../../ui/Toast';
import { PUBLISH_HOLD_MS, type NoticeInput } from './call-sheet-model';
import { blocksOf } from './builder-model';
import type { SaveStatus, useAutosave } from './useAutosave';

export { PUBLISH_HOLD_MS } from './call-sheet-model';

/**
 * Why Publish is held by the save, in one line; null when the save doesn't hold it. A save still running doesn't hold it: Publish
 * waits for it (flush), and refuses only if it still hasn't landed.
 */
export function publishHeldLine(status: SaveStatus): string | null {
  if (status === 'failed') return 'Your latest changes didn’t save, so Publish would send an older plan. Try the save again first.';
  if (status === 'offline') return 'You’re offline. Publish once you’re back online and the plan has saved.';
  if (status === 'stale') return 'Another coach changed this plan. Load the latest, then publish.';
  return null;
}

interface Input {
  data: ChBuilderData;
  body: PlanBodyV2;
  title: string;
  save: ReturnType<typeof useAutosave>;
  previewing: boolean;
  /** Tell players what changed (a republish). */
  tell: boolean;
  /** A preview opens with the hold already running. */
  startHeld?: boolean;
}

export interface PublishState {
  /** The hold is running: what it sends and when it began (the notice's ring). */
  hold: { startedAt: number; sending: NonNullable<NoticeInput['sending']> } | null;
  /** What the top bar's key says. */
  label: 'Publish' | 'Republish' | 'Publishing' | 'Published';
  /** The plan has been published (before this page or on it). */
  republish: boolean;
  /** The body players have, for "edited since you published". */
  liveBody: PlanBodyV2 | null;
  edited: NoticeInput['edited'];
  /** Publish is off for a reason of its own (a save held, an empty plan, the hold). Errors do not turn it off. */
  disabled: boolean;
  /** Its accessible name carries why, when the plan is empty. */
  empty: boolean;
  press: (opts: { errors: number }) => Promise<'fix' | 'held' | 'started' | 'ignored'>;
  undo: () => void;
}

type Published = Awaited<ReturnType<typeof publishPracticePlan>>;

/**
 * The publish as the page or the app closes: a server action's request is dropped with the page, a `keepalive` one is delivered. When the
 * page was only hidden (another app, another tab) it is still here to read the answer.
 */
async function publishOnLeave(input: Parameters<typeof publishPracticePlan>[0]): Promise<Published> {
  const res = await fetch('/api/golf/practice/publish', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input), keepalive: true, credentials: 'same-origin' });
  return (await res.json()) as Published;
}

/**
 * Publish (RD-001, D-2): one tap, then a five second hold with Undo and the Sending notice; nothing is written or sent until it runs out, so
 * Undo leaves the draft as it was. Leaving the page, or closing it, inside the hold publishes at once: the coach tapped Publish and didn't
 * take it back (PRAC-C7; it used to publish nothing and say nothing). The coach stays on the call sheet, which reads Published once the
 * server has answered, never before.
 */
export function usePublish({ data, body, title, save, previewing, tell, startHeld }: Input): PublishState {
  const toast = useToast();
  const [status, setStatus] = useState(data.status);
  const [liveBody, setLiveBody] = useState<PlanBodyV2 | null>(data.liveBody ?? null);
  // What was last sent from this page: the key reads Published until the next edit.
  const [sent, setSent] = useState<{ body: PlanBodyV2; title: string } | null>(null);
  const [hold, setHold] = useState<PublishState['hold']>(null);
  const timer = useRef<number | null>(null);
  const running = useRef(false);
  // Set when the hold runs out and the request starts: from then on Undo can't take it back.
  const committing = useRef(false);
  const republish = status === 'published';
  // The timer runs the commit made at the tap; these carry what the page shows when it fires.
  const latest = useRef({ body, title, tell, republish });
  latest.current = { body, title, tell, republish };

  // Publish sends the layout that is on, so that is what is held against the one players have (PRAC-C12).
  const active = useMemo(() => activeBody(body, data.activeVariant), [body, data.activeVariant]);
  const diff = useMemo(() => (republish && liveBody ? diffVersions(liveBody, active, new Date(data.start), data.zone) : null), [republish, liveBody, active, data.start, data.zone]);
  const edited = useMemo<PublishState['edited']>(() => {
    if (!republish || !liveBody || !diff) return null;
    if (JSON.stringify(liveBody) === JSON.stringify(active)) return null;
    return { lines: changeLines(diff), wordingOnly: diff.wordingOnly };
  }, [republish, liveBody, diff, active]);

  // A preview opens on the hold (A_p_sent).
  useEffect(() => {
    if (startHeld && !hold) setHold({ startedAt: Date.now(), sending: { first: !republish, players: body.players.length, notify: diff?.affected.length ?? null, wordingOnly: diff?.wordingOnly ?? false } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const gone = useRef(false);
  const commit = useCallback(async (send: (input: Parameters<typeof publishPracticePlan>[0]) => Promise<Published> = publishPracticePlan) => {
    committing.current = true;
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = null;
    setHold((h) => (h ? { ...h, sending: { ...h.sending, committing: true } } : h));
    const { republish: wasRepublish, tell: told } = latest.current;
    const notify = wasRepublish && !told ? 'none' : 'now';
    try {
      // What the coach sees, not what saved a few seconds ago: an edit made during the hold is saved first, and published.
      // The snapshot is taken with the flush, so what is recorded as published is what the flush saved.
      const { body: snapBody, title: snapTitle } = latest.current;
      const flushed = await save.flush();
      if (!flushed.ok) {
        setHold(null);
        haptic('error');
        toast({ tone: 'error', title: 'Couldn’t publish the plan. Nothing was sent.' });
        return;
      }
      const res = await send({ planId: data.planId, expectedVersion: flushed.version, notify });
      setHold(null);
      if (!res.success) {
        haptic('error');
        if (res.stale) save.markStale();
        // On the builder the stale notice says it; a coach who left hears it here.
        if (res.stale && !gone.current) return;
        toast({ tone: 'error', title: 'Couldn’t publish the plan. Nothing was sent.', body: res.stale ? 'Another coach changed this plan. Open it to load the latest.' : res.error });
        return;
      }
      haptic('success');
      save.adopt(res.version);
      setStatus('published');
      setLiveBody(activeBody(snapBody, data.activeVariant));
      setSent({ body: snapBody, title: snapTitle });
      toast({ title: wasRepublish ? 'Republished' : 'Published', body: wasRepublish && !told ? 'No one was told.' : `${plural(res.recipients, 'person', 'people')} told`, code: 'CH-13081' });
    } catch (err) {
      chReport(err, { surface: 'practice.builder', action: 'practice.publish', severity: 'high' });
      setHold(null);
      haptic('error');
      toast({ tone: 'error', title: 'Couldn’t publish the plan. Nothing was sent.' });
    } finally {
      running.current = false;
      committing.current = false;
    }
  }, [save, data.planId, toast, data.activeVariant]);

  // Leaving with the hold running sends it now. `commit` clears the timer first, so a close that fires both events, then the unmount,
  // still publishes once.
  const sendNow = useRef(commit);
  sendNow.current = commit;
  useEffect(() => {
    gone.current = false;
    const closing = () => {
      if (timer.current != null) void sendNow.current(publishOnLeave);
    };
    const hidden = () => {
      if (document.visibilityState === 'hidden') closing();
    };
    window.addEventListener('pagehide', closing);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', closing);
      document.removeEventListener('visibilitychange', hidden);
      gone.current = true;
      if (timer.current != null) void sendNow.current();
    };
  }, []);

  const press: PublishState['press'] = async ({ errors }) => {
    if (running.current || hold) return 'ignored';
    if (previewing) return 'ignored';
    if (blocksOf(body).length === 0) return 'ignored';
    if (errors > 0) {
      haptic('error');
      return 'fix';
    }
    const held = publishHeldLine(save.status);
    if (held) return 'held';
    haptic('press');
    running.current = true;
    const flushed = await save.flush();
    if (!flushed.ok) {
      running.current = false;
      haptic('error');
      toast({ tone: 'error', title: 'Your latest changes haven’t saved yet, so nothing was published.', body: 'Wait for Saved, then publish.' });
      return 'held';
    }
    setHold({ startedAt: Date.now(), sending: { first: !republish, players: body.players.length, notify: republish && tell && diff ? diff.affected.length : null, wordingOnly: diff?.wordingOnly ?? false } });
    timer.current = window.setTimeout(() => void commit(), PUBLISH_HOLD_MS);
    return 'started';
  };

  const undo = () => {
    // The hold has run out: the request is already on its way, so there is nothing to take back.
    if (committing.current || timer.current == null) return;
    window.clearTimeout(timer.current);
    timer.current = null;
    running.current = false;
    setHold(null);
    toast({ title: republish ? 'Not republished. Nobody was told.' : 'Not published. Nobody was told.' });
  };

  const unchanged = !!sent && sent.body === body && sent.title === title;
  // From the tap the key reads Publishing: the ring and Undo in the notice say it can still be taken back. Published waits for the answer.
  const label: PublishState['label'] = hold ? 'Publishing' : unchanged ? 'Published' : republish ? 'Republish' : 'Publish';
  const empty = blocksOf(body).length === 0;
  const disabled = empty || !!hold || unchanged || save.status === 'stale' || save.status === 'failed' || save.status === 'offline';
  return { hold, label, republish, liveBody, edited, disabled, empty, press, undo };
}
