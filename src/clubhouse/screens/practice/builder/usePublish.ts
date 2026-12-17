'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { publishPracticePlan } from '@/app/golf/actions/practice-publish';
import { changeLines, diffVersions, type PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import type { ChBuilderData } from '../../../data/practice-home-shape';
import { haptic } from '../../../lib/haptics';
import { plural } from '../../../lib/plural';
import { chReport } from '../../../lib/track';
import { CH_TOAST_ACTION_MS, useToast } from '../../../ui/Toast';
import type { NoticeInput } from './call-sheet-model';
import { blocksOf } from './builder-model';
import type { SaveStatus, useAutosave } from './useAutosave';

/** A publish waits this long with an Undo before anything is written or sent: the ten seconds every Undo window gives (NP-06). */
export const PUBLISH_HOLD_MS = CH_TOAST_ACTION_MS;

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
  label: 'Publish' | 'Publishing' | 'Republish' | 'Republishing' | 'Published';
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

/**
 * Publish (RD-001, D-2): one tap, then a ten second hold with Undo and the Sending notice; nothing is written or sent until it runs out, so
 * Undo, or closing the page, leaves the draft as it was. The coach stays on the call sheet, which then reads Published.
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
  const republish = status === 'published';

  const diff = useMemo(() => (republish && liveBody ? diffVersions(liveBody, body, new Date(data.start), data.zone) : null), [republish, liveBody, body, data.start, data.zone]);
  const edited = useMemo<PublishState['edited']>(() => {
    if (!republish || !liveBody || !diff) return null;
    if (JSON.stringify(liveBody) === JSON.stringify(body)) return null;
    return { lines: changeLines(diff), wordingOnly: diff.wordingOnly };
  }, [republish, liveBody, diff, body]);

  useEffect(() => () => {
    if (timer.current != null) window.clearTimeout(timer.current);
  }, []);
  // A preview opens on the hold (A_p_sent).
  useEffect(() => {
    if (startHeld && !hold) setHold({ startedAt: Date.now(), sending: { first: !republish, players: body.players.length, notify: diff?.affected.length ?? null, wordingOnly: diff?.wordingOnly ?? false } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const commit = useCallback(async () => {
    const wasRepublish = republish;
    const notify = wasRepublish && !tell ? 'none' : 'now';
    try {
      // What the coach sees, not what saved a few seconds ago: an edit made during the hold is saved first, and published.
      const flushed = await save.flush();
      if (!flushed.ok) {
        setHold(null);
        toast({ tone: 'error', title: 'Couldn’t publish the plan. Nothing was sent.' });
        return;
      }
      const res = await publishPracticePlan({ planId: data.planId, expectedVersion: flushed.version, notify });
      setHold(null);
      if (!res.success) {
        if (res.stale) return save.markStale();
        toast({ tone: 'error', title: 'Couldn’t publish the plan. Nothing was sent.', body: res.error });
        return;
      }
      save.adopt(res.version);
      setStatus('published');
      setLiveBody(body);
      setSent({ body, title });
      toast({ title: wasRepublish ? 'Republished' : 'Published', body: wasRepublish && !tell ? 'No one was told.' : `${plural(res.recipients, 'person', 'people')} told`, code: 'CH-13081' });
    } catch (err) {
      chReport(err, { surface: 'practice.builder', action: 'practice.publish', severity: 'high' });
      setHold(null);
      toast({ tone: 'error', title: 'Couldn’t publish the plan. Nothing was sent.' });
    } finally {
      running.current = false;
    }
  }, [republish, tell, save, data.planId, toast, body, title]);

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
    running.current = true;
    const flushed = await save.flush();
    if (!flushed.ok) {
      running.current = false;
      toast({ tone: 'error', title: 'Your latest changes haven’t saved yet, so nothing was published.', body: 'Wait for Saved, then publish.' });
      return 'held';
    }
    setHold({ startedAt: Date.now(), sending: { first: !republish, players: body.players.length, notify: republish && tell && diff ? diff.affected.length : null, wordingOnly: diff?.wordingOnly ?? false } });
    timer.current = window.setTimeout(() => void commit(), PUBLISH_HOLD_MS);
    return 'started';
  };

  const undo = () => {
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = null;
    running.current = false;
    setHold(null);
    toast({ title: republish ? 'Not republished. Nobody was told.' : 'Not published. Nobody was told.' });
  };

  const unchanged = !!sent && sent.body === body && sent.title === title;
  const label: PublishState['label'] = hold ? (republish ? 'Republishing' : 'Publishing') : unchanged ? 'Published' : republish ? 'Republish' : 'Publish';
  const empty = blocksOf(body).length === 0;
  const disabled = empty || !!hold || unchanged || save.status === 'stale' || save.status === 'failed' || save.status === 'offline';
  return { hold, label, republish, liveBody, edited, disabled, empty, press, undo };
}
