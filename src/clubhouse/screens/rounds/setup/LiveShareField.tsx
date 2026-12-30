'use client';

import { haptic } from '../../../lib/haptics';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from 'react';
import { SHARE_COPY } from '../../../live/copy';
import type { LiveRoundType, LiveShare } from '../../../live/model';
import { floorShare, shareControl, shareOptions } from '../../../live/share';
import type { LivePrefs, LiveSharePorts } from '../../../live/share-ports';
import { Segmented } from '../../../ui/Segmented';
import { Switch } from '../../../ui/Switch';
import { chReport } from '../../../lib/track';
import { LiveShareWaiting } from './RoundEntrySkeleton';
import '../../../styles/live.css';

/** Tournament rounds have no control: coaches see them. No catalog code (a plain statement, not a state). */
const TOURNAMENT_LINE = 'Coaches see tournament rounds live.';
const REMEMBER_LABEL = 'Use this for future practice rounds';
/**
 * The database gives a new round a held setup choice only if it was made in the last 30 minutes (golf_round_live
 * migration); after 20 on this device's clock, Start sends it again, with room for a clock that runs slow.
 */
const HELD_RESEND_MS = 20 * 60_000;

type Sent = { success: true } | { success: false; error: string };
/**
 * What Start runs first: the field's level is in the database, or why it isn't. `share` is the level the player was
 * shown, for the round itself (start-share.ts); null where the field offers no choice.
 */
export type LiveShareFlush = () => Promise<{ success: true; share: LiveShare | null } | { success: false; error: string }>;

/**
 * "Show this round live to" (4.6), inside Round details, after the qualifier choice. The choice does not travel in the
 * setup payload (`ChSetupForm` is unchanged): the database holds it for the one round that is about to be created
 * (`setNext`). Opening the page writes nothing (PMAC-04): the field shows the player's practice default, which is what
 * the database gives a new round when no setup choice is held. A change is sent as it is made. At Start (`flush`), a
 * change still on its way lands first, and the shown level is sent only when the database holds a different choice from
 * a setup that was left without starting. Practice can be Not live, Coaches or Coaches and team (the default is the
 * player's own); a qualifier is always shown to coaches, so the other two are unavailable and a caption says why; a
 * tournament has no control. While the default is read, the field holds its place with an empty well (LiveShareWaiting).
 * Not drawn at all when the live table doesn't exist (`loadPrefs` answers null), so nothing is offered that cannot work.
 */
export function LiveShareField({ type, ports, flush }: { type: LiveRoundType; ports: LiveSharePorts; flush?: MutableRefObject<LiveShareFlush | null> }) {
  const control = shareControl(type);
  const [prefs, setPrefs] = useState<LivePrefs | null | 'loading'>('loading');
  const [level, setLevel] = useState<LiveShare | null>(null);
  const [remember, setRemember] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const good = useRef<LiveShare | null>(null);
  const sent = useRef('');
  /** The setup choice the database holds for the next round, as far as this page knows (null: none). */
  const held = useRef<LiveShare | null>(null);
  /** When this page's own choice was taken (ms on this device), or null for one a setup left earlier. */
  const heldAt = useRef<number | null>(null);
  /**
   * A change on its way to the database and what it came to: Start waits for it, and a refusal stops Start (the rollback
   * to the level the database has may not have reached the screen yet, so the shown level can't be trusted until then).
   * Null for a dropped request: the field keeps the new level, which Start then sends (`unsure`).
   */
  const inflight = useRef<Promise<Sent | null> | null>(null);
  /** A request was dropped, so what the database holds isn't known: Start sends the shown level even when none was held. */
  const unsure = useRef(false);
  /** The practice default as the page opened, which switching "remember" off puts back. */
  const opened = useRef<LiveShare | null>(null);
  /** A choice made here has replaced that default (or may have, when its answer was lost). */
  const replaced = useRef(false);
  const live = useRef({ control, level, remember });
  // Before the screen paints, so Start never reads a level the player no longer sees.
  useLayoutEffect(() => {
    live.current = { control, level, remember };
  }, [control, level, remember]);

  /** "Remember" is off: the default this page replaced goes back to what it was. */
  const putDefaultBack = useCallback(async (): Promise<Sent> => {
    if (!replaced.current || opened.current === null) return { success: true };
    const r = await ports.setPrefs(opened.current);
    if (!r.success) return { success: false, error: r.error };
    replaced.current = false;
    return { success: true };
  }, [ports]);

  useEffect(() => {
    let alive = true;
    // Setup goes on without the field when its default can't be read; the round starts at the level the database holds.
    void ports.loadPrefs().catch(() => null).then((p) => {
      if (!alive) return;
      setPrefs(p);
      if (p) {
        good.current = p.practiceShare;
        opened.current = p.practiceShare;
        held.current = p.pendingNext ?? null;
        heldAt.current = null;
        // The level as it opens is the baseline, not a change: nothing is sent for it.
        sent.current = `${p.practiceShare}:false`;
        setLevel(p.practiceShare);
      }
    });
    return () => {
      alive = false;
    };
  }, [ports]);

  // Tell the database about a change (a new level, or "remember" switched), once per value.
  useEffect(() => {
    if (control !== 'choose' || prefs === 'loading' || !prefs || level === null) return;
    const key = `${level}:${remember}`;
    if (sent.current === key) return;
    sent.current = key;
    let alive = true;
    const send = async (): Promise<Sent> => {
      if (!remember) {
        const back = await putDefaultBack();
        if (!back.success) {
          haptic('error');
          // The default is still the one chosen here, so the switch says so again.
          if (alive) {
            setError(back.error);
            sent.current = `${level}:true`;
            setRemember(true);
          }
          return back;
        }
      }
      const r = await ports.setNext(level, remember);
      haptic(r.success ? 'success' : 'error');
      if (r.success) {
        unsure.current = false;
        if (remember) replaced.current = true;
        held.current = level;
        heldAt.current = Date.now();
        good.current = level;
        if (alive) setError(null);
        return { success: true };
      }
      if (alive) {
        // The control returns to the level it had, and says so.
        setError(r.error);
        if (good.current) {
          sent.current = `${good.current}:${remember}`;
          // Start can be pressed again before the screen has gone back: it reads this level, never the refused one.
          live.current = { ...live.current, level: good.current };
          setLevel(good.current);
        }
      }
      return { success: false, error: r.error };
    };
    // One at a time, in the order they were made: a default put back must not land before the choice it undoes.
    const before = inflight.current;
    const request = (before ? before.then(send) : send()).catch((err: unknown) => {
      haptic('error');
      // A throw (a dropped request) used to be an unhandled rejection: the field kept the level the server never took.
      unsure.current = true;
      if (remember) replaced.current = true;
      chReport(err, { surface: 'rounds.setup', action: 'rounds.setNextLiveShare', severity: 'medium' });
      return null;
    });
    inflight.current = request;
    void request.finally(() => {
      if (inflight.current === request) inflight.current = null;
    });
    return () => {
      alive = false;
    };
  }, [control, prefs, level, remember, ports, putDefaultBack]);

  const flushNow = useCallback<LiveShareFlush>(async () => {
    // Wait for the newest change on its way. A refusal stops Start here: its rollback may not have reached `live` yet, and
    // reconciling against the refused level would start the round at a level the player was just told didn't take.
    for (let pending = inflight.current; pending; ) {
      const outcome = await pending;
      if (inflight.current && inflight.current !== pending) {
        pending = inflight.current;
        continue;
      }
      if (outcome && !outcome.success) return outcome;
      break;
    }
    const { control: c, level: shown, remember: keep } = live.current;
    if (c !== 'choose' || shown === null) return { success: true, share: null };
    // A qualifier or tournament is floored by the database; with no held choice it takes the practice default shown. A
    // choice this page made long ago is sent again: the database forgets a held choice after 30 minutes.
    const aged = heldAt.current !== null && Date.now() - heldAt.current > HELD_RESEND_MS;
    const known = !unsure.current && (held.current === null || (held.current === shown && !aged));
    try {
      if (!keep) {
        const back = await putDefaultBack();
        if (!back.success) return back;
      }
      if (known) return { success: true, share: shown };
      // The switch as it stands: a lost request may never have saved the default it asked for.
      const r = await ports.setNext(shown, keep);
      if (!r.success) return { success: false, error: r.error };
      held.current = shown;
      heldAt.current = Date.now();
      if (keep) replaced.current = true;
      good.current = shown;
      unsure.current = false;
      return { success: true, share: shown };
    } catch (err) {
      chReport(err, { surface: 'rounds.setup', action: 'rounds.setNextLiveShare', severity: 'medium' });
      return { success: false, error: SHARE_COPY.error };
    }
  }, [ports, putDefaultBack]);

  useEffect(() => {
    if (!flush) return;
    flush.current = flushNow;
    return () => {
      if (flush.current === flushNow) flush.current = null;
    };
  }, [flush, flushNow]);

  const tournament = (
    <div className="ch-rsu-field ch-lv-share">
      <span>{SHARE_COPY.label}</span>
      <span className="ch-rsu-field__hint">{TOURNAMENT_LINE}</span>
    </div>
  );
  // While the default is read, the field holds its place (PMAC-03); a tournament's line needs nothing read.
  if (prefs === 'loading') return control === 'none' ? tournament : <LiveShareWaiting type={type} />;
  if (!prefs) return null;
  if (control === 'none') return tournament;

  const shown = control === 'floor' ? floorShare(type, 'coaches') : (level ?? prefs.practiceShare);
  return (
    <div className="ch-rsu-field ch-lv-share" data-ch-code="CH-16660">
      <span>{SHARE_COPY.label}</span>
      <div data-ch-code="CH-16661">
        <Segmented<LiveShare>
          block
          label={SHARE_COPY.label}
          value={shown}
          options={shareOptions(type)}
          onChange={(next) => {
            setError(null);
            setTouched(true);
            setRemember(true);
            setLevel(next);
          }}
        />
      </div>
      {control === 'floor' && (
        <span className="ch-rsu-field__hint" data-ch-code="CH-16662">
          {SHARE_COPY.qualifierCaption}
        </span>
      )}
      <span className="ch-rsu-field__hint" data-ch-code="CH-16663">
        {SHARE_COPY.helper}
      </span>
      {control === 'choose' && (
        <span className="ch-rsu-field__hint" data-ch-code="CH-16684">
          {SHARE_COPY.notLiveNote}
        </span>
      )}
      {control === 'choose' && touched && (
        <div className="ch-lv-share__remember">
          <Switch checked={remember} onChange={setRemember} label={REMEMBER_LABEL} />
        </div>
      )}
      {error && (
        <span className="ch-rsu-field__hint ch-lv-share__error" role="alert" data-ch-code="CH-16664">
          {error}
        </span>
      )}
    </div>
  );
}
