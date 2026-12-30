'use client';

import { useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { clashOf, stageMeta, type ChProspect, type ChStage } from '../../data/recruiting-shape';
import { chReport, chTrail } from '../../lib/track';
import { friendlyReason, normalise, useAction, type ActionResult } from '../../lib/use-action';
import { useToast } from '../../ui/Toast';
import type { ChRecruitingWrites } from './writes';

/**
 * One move of a prospect to another stage (CH-14003, optimistic: CH-14909). `to` changes while a save is out, when the
 * coach goes on to another stage. The rest is what a later Try again checks, so it never puts an old stage over a newer one.
 */
interface StageMove {
  p: ChProspect;
  to: ChStage;
  /** The stage the prospect was left in: where they stood when it was picked, then what the last failed save put back. */
  left: ChStage;
  /** How many of this prospect's moves had been saved by then. */
  landed: number;
  /** Its first run is over (or was refused offline), so another run is a Try again. A pick made meanwhile is a new one. */
  retry: boolean;
  /** While it is out: the stage last sent, and the stage the server holds, as far as the page knows. */
  sent?: ChStage;
  saved?: { stage: ChStage; updatedAt: string };
  /** A refresh brought another coach's newer stage while it was out. */
  newer?: boolean;
}

type Run = (job: StageMove) => Promise<ActionResult>;
type Saved = { success: boolean; error?: string; data?: unknown };

/**
 * Every prospect's stage saves by itself: its own action, its own wait and its own Try again (`StageSaver`, mounted at the
 * prospect's first move), so moving a second prospect while the first is being saved is never dropped.
 *
 * The prospect moves before the save, and the move is undone inside the action if the save does not land. Offline, `useAction`
 * refuses before the action runs (CH-14901, with the shell's CH-1903 toast), so nothing has moved. Arrow keys and a slide pass
 * stops on the way, and each is a pick: while one is being saved the later picks only change where the move is going (`job.to`),
 * and the same action saves the last one meant once the one that is out has answered.
 */
export function useStageMoves({
  writes,
  prospects,
  setProspects,
  loaded,
  onSaved,
}: {
  writes: ChRecruitingWrites;
  prospects: ChProspect[];
  setProspects: Dispatch<SetStateAction<ChProspect[]>>;
  /** The list was read. One that did not load is empty, which is not every prospect gone. */
  loaded: boolean;
  /** The last stage meant has saved. */
  onSaved: (p: ChProspect, stage: ChStage) => void;
}) {
  const toast = useToast();
  const now = useRef(prospects);
  now.current = prospects;
  const listed = useRef(loaded);
  listed.current = loaded;
  /** The move each prospect has on its way, and how many have been saved. */
  const moving = useRef(new Map<string, StageMove>());
  const landed = useRef(new Map<string, number>());
  /** Prospects deleted here: a stage still on its way for one of them sends nothing more and says nothing. */
  const deleted = useRef(new Set<string>());
  const runs = useRef(new Map<string, { run: Run; pending: boolean }>());
  const [ids, setIds] = useState<string[]>([]);

  const countOf = (id: string) => landed.current.get(id) ?? 0;
  const put = (id: string, stage: ChStage, updatedAt?: string) => {
    const moved = (list: ChProspect[]) => list.map((x) => (x.id === id ? { ...x, stage, ...(updatedAt ? { updatedAt } : {}) } : x));
    setProspects(moved);
    // Kept here as well: once the coach has left the page nothing renders, and a Try again still has to know what was put back.
    now.current = moved(now.current);
  };
  const start = (job: StageMove) => {
    const saver = runs.current.get(job.p.id);
    if (!saver) return;
    // Refused offline, before `save` ran: its Try again is a later run too.
    void saver.run(job).then((r) => {
      if (!r.success && r.error === 'offline') job.retry = true;
    });
  };
  /** Says that a Try again came too late, in place of the write it would have made. */
  const tooLate = (p: ChProspect, stage: ChStage | null) => {
    toast(
      stage
        ? { title: `${p.name} is already in ${stageMeta(stage).label}`, body: 'That change is newer, so nothing was moved.', code: 'CH-14003' }
        : { title: `${p.name} isn’t on your list any more`, body: 'Nothing was moved.', code: 'CH-14003' },
    );
    return { success: false, error: 'newer' };
  };

  const save = async (job: StageMove): Promise<Saved> => {
    const { id } = job.p;
    const here = now.current.find((x) => x.id === id);
    if (job.retry) {
      if (deleted.current.has(id) || (!here && listed.current)) return tooLate(job.p, null);
      if (here && (here.stage !== job.left || countOf(id) !== job.landed)) return tooLate(job.p, here.stage);
    }
    // Where a failed save goes back to: the stage as the list holds it now, then each one that lands or that a refresh brings.
    job.saved = { stage: here?.stage ?? job.left, updatedAt: (here ?? job.p).updatedAt };
    job.newer = false;
    moving.current.set(id, job);
    put(id, job.to, new Date().toISOString());
    let sent: ChStage;
    let res: Saved | null;
    let thrown: unknown;
    do {
      sent = job.to;
      job.sent = sent;
      res = null;
      try {
        // A pick is the coach's word now. A Try again is an old one, so it says which stage it is changing from and the
        // server refuses it over anybody's newer stage.
        res = normalise(await (job.retry ? writes.update(id, { status: sent }, { status: job.saved.stage }) : writes.update(id, { status: sent })));
      } catch (err) {
        thrown = err;
        // A stop passed on the way: the answer told is the last one's, so this is the only record of it.
        if (job.to !== sent) chReport(err, { surface: 'recruiting', action: 'recruiting.stage', severity: 'low' });
      }
      const newer: ReturnType<typeof clashOf> = res && !res.success ? clashOf(res.data) : null;
      if (newer) {
        job.saved = { stage: newer.now.stage, updatedAt: newer.now.updatedAt };
        if (job.to === sent) {
          moving.current.delete(id);
          put(id, job.saved.stage, job.saved.updatedAt);
          return tooLate(job.p, job.saved.stage);
        }
      } else if (res?.success) {
        job.saved = { stage: sent, updatedAt: new Date().toISOString() };
        job.newer = false;
        landed.current.set(id, countOf(id) + 1);
      }
    } while (job.to !== sent && !deleted.current.has(id));
    moving.current.delete(id);
    job.left = job.saved.stage;
    job.landed = countOf(id);
    job.retry = true;
    put(id, job.saved.stage, job.saved.updatedAt);
    if (res?.success && !deleted.current.has(id)) onSaved(job.p, sent);
    if (!res) throw thrown;
    return res;
  };

  const pick = (p: ChProspect, to: ChStage) => {
    const job = moving.current.get(p.id);
    if (job) {
      // Their last pick is still being saved: this one goes out after it.
      job.to = to;
      job.retry = false;
      put(p.id, to);
      // Out but no longer pending: the coach stopped waiting for it (CH-1991), so say when this pick goes.
      if (!runs.current.get(p.id)?.pending) toast({ title: 'Your last save hasn’t answered yet', body: `${p.name} moves to ${stageMeta(to).label} when it does.`, code: 'CH-1991' });
      return;
    }
    if (p.stage === to) return;
    chTrail('recruiting stage');
    const next: StageMove = { p, to, left: p.stage, landed: countOf(p.id), retry: false };
    if (runs.current.has(p.id)) start(next);
    else {
      waiting.current.set(p.id, next);
      setIds((prev) => (prev.includes(p.id) ? prev : [...prev, p.id]));
    }
  };

  /** A prospect's first move, until its saver is there to take it. */
  const waiting = useRef(new Map<string, StageMove>());
  const ready = (id: string, run: Run, pending: boolean) => {
    runs.current.set(id, { run, pending });
    const first = waiting.current.get(id);
    if (!first) return;
    waiting.current.delete(id);
    start(first);
  };

  /** One just read, in the stage the coach is putting it in. A newer stage the server had is what a failed save goes back to. */
  const held = (x: ChProspect): ChProspect => {
    const job = moving.current.get(x.id);
    if (!job) return x;
    if (job.saved && x.stage !== job.saved.stage && Date.parse(x.updatedAt) > Date.parse(job.saved.updatedAt)) {
      job.saved = { stage: x.stage, updatedAt: x.updatedAt };
      job.newer = x.stage !== job.sent;
    }
    return { ...x, stage: job.to };
  };

  const savers: ReactNode = ids.map((id) => <StageSaver key={id} id={id} save={save} isGone={() => deleted.current.has(id)} onReady={ready} />);

  return {
    pick,
    savers,
    /** A list just read from the server, with every stage still being saved left where the coach put it. */
    keep: (list: ChProspect[]) => (moving.current.size ? list.map(held) : list),
    keepOne: held,
    drop: (id: string) => void deleted.current.add(id),
  };
}

const copyFor = ({ p, to, left }: StageMove) => ({
  done: '',
  failed: `Couldn’t move ${p.name} to ${stageMeta(to).label}`,
  hint: `${p.name} is still ${stageMeta(left).label}. Try again.`,
  code: 'CH-14003',
});

/** One prospect's stage action. It draws nothing: it holds the save's gate, so each prospect has its own. */
function StageSaver({ id, save, isGone, onReady }: { id: string; save: (job: StageMove) => Promise<Saved>; isGone: () => boolean; onReady: (id: string, run: Run, pending: boolean) => void }) {
  const last = useRef<StageMove | null>(null);
  const { run, pending } = useAction(
    'recruiting.stage',
    (job: StageMove) => {
      last.current = job;
      return save(job);
    },
    copyFor,
    // A landed commit is quiet here: its moment owns the success haptic (B1). A failure is told about the last stage meant
    // (the server's own sentence first, then the hint), since a refined hint is shown as written. A Try again that came too
    // late has already said so.
    (r, c) => {
      const job = last.current;
      if (isGone() || (!r.success && r.error === 'newer')) return { ...c, quiet: true };
      if (r.success) return job?.to === 'committed' ? { ...c, quiet: true } : c;
      const told = job ? copyFor(job) : c;
      // Another coach's newer stage stands: say it, and offer no way to put this one over it.
      if (job?.newer) return { ...told, hint: `${job.p.name} is now ${stageMeta(job.left).label}, which is newer.`, retry: false };
      return { ...told, hint: friendlyReason(r.error) ?? told.hint };
    },
  );
  useEffect(() => onReady(id, run, pending));
  return null;
}
