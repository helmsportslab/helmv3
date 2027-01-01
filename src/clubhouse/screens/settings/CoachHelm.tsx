'use client';

import { Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SIGNAL_CONTROL_RANGES, STATS_BENCHMARK_WINDOWS, confidenceFloorForSensitivity } from '@/lib/coachhelm/constants';
import type { CoachPhilosophy } from '@/lib/coachhelm/types';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { Segmented } from '../../ui/Segmented';
import { Slider } from '../../ui/Slider';
import { useDelayedToast, useToast } from '../../ui/Toast';
import { haptic } from '../../lib/haptics';
import { chReport, chTrail } from '../../lib/track';
import { CH_SLOW_SAVE_AFTER, isOffline } from '../../lib/use-action';
import type { ChCoachHelmSettings, ChSettingsData, ChSettingsWrites } from './model';
import { useCoachHelmPower } from './hooks';
import { Card, instantFailureBody, ReadFailed, Row, SavedMark, SettingSwitch, useSavedKeys } from './parts';
import { plural } from '../../lib/plural';
import { Columns, CoverageLead } from './widgets';

export type Phil = CoachPhilosophy & { id: string | null };

export function CoachHelmSection({ data, writes }: { data: ChSettingsData; writes: ChSettingsWrites }) {
  if (!data.coachhelm) return null;
  if (data.coachhelm.error) return <ReadFailed what="Your CoachHelm settings" code="CH-8211" onRetry={writes.refresh} title="CoachHelm" description="The AI coaching assistant on your dashboards." />;
  return <CoachHelmBody data={data} initial={data.coachhelm.value} writes={writes} />;
}

/**
 * Philosophy saves run one at a time, in order: the first save creates the
 * row and later ones must use its id, and in-order writes mean an older
 * response can never land on top of a newer edit. Sliders wait 600ms after
 * the last move; everything else saves at once. A failed save puts that
 * field back and says so.
 */
export function usePhilosophy(initial: Phil, writes: ChSettingsWrites) {
  const [p, setP] = useState(initial);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  // Which fields just saved, for the quiet "Saved" by their row (SavedMark).
  const { saved, mark, any } = useSavedKeys();
  const idRef = useRef(initial.id);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const timers = useRef(new Map<string, number>());
  // The save each waiting timer will run, so leaving the section can run it now instead of dropping it.
  const waiting = useRef(new Map<string, () => void>());
  const inflight = useRef(0);
  // The value before a debounced run of slider moves, so a failure restores where the drag began.
  const snapshots = useRef(new Map<string, Partial<CoachPhilosophy>>());
  const current = useRef(p);
  current.current = p;
  // Each field's edit count. A failed save puts back only the fields nothing has changed since it was sent: two quick
  // changes to one field where the first fails and the second lands kept the screen on the value before the first
  // while the server had the second (readiness audit, 2026-10-17).
  const edits = useRef(new Map<string, number>());
  const initialOrCurrent = (k: string) => (current.current as unknown as Record<string, unknown>)[k];
  const toast = useToast();
  const delayedToast = useDelayedToast();

  useEffect(() => {
    const t = timers.current;
    const w = waiting.current;
    return () => {
      // A slider moved less than 600ms before the person leaves the section is still saved (81206).
      [...w.entries()].forEach(([key, run]) => {
        window.clearTimeout(t.get(key));
        run();
      });
    };
  }, []);

  const send = (patch: Partial<CoachPhilosophy>, before: Partial<CoachPhilosophy>) => {
    const sentAt = new Map(Object.keys(patch).map((k) => [k, edits.current.get(k) ?? 0]));
    const restore = () => Object.fromEntries(Object.entries(before).filter(([k]) => (edits.current.get(k) ?? 0) === sentAt.get(k))) as Partial<CoachPhilosophy>;
    if (isOffline()) {
      // CH-1903: nothing is sent while offline; put the control back and say so.
      setP((x) => ({ ...x, ...restore() }));
      haptic('warning');
      toast({ tone: 'error', title: "Couldn’t save that CoachHelm setting: you’re offline", body: 'Reconnect, then try again. Nothing was changed.', code: 'CH-1903' });
      return;
    }
    inflight.current += 1;
    setStatus('saving');
    chTrail(`settings coachhelm ${Object.keys(patch).join(',')}`);
    queue.current = queue.current.then(async () => {
      let ok = false;
      let error: string | undefined;
      const stopSlow = delayedToast({ title: 'Still saving…', body: 'This is taking longer than usual. Keep this page open.', code: 'CH-1902' }, CH_SLOW_SAVE_AFTER);
      try {
        const r = await writes.savePhilosophy(idRef.current, patch);
        ok = !!(r.success || r.ok);
        error = r.error;
        if (ok && r.data?.id) idRef.current = r.data.id;
      } catch (err) {
        chReport(err, { surface: 'settings.coachhelm', action: 'savePhilosophy' });
      } finally {
        stopSlow();
      }
      inflight.current -= 1;
      // An autosave that lands is silent (D-70); the row says Saved.
      if (ok) {
        mark(...Object.keys(patch));
        if (inflight.current === 0) setStatus('saved');
        return;
      }
      setP((x) => ({ ...x, ...restore() }));
      setStatus('failed');
      haptic('error');
      if (error) chReport(new Error(error), { surface: 'settings.coachhelm', action: 'savePhilosophy', severity: 'low' });
      toast({ tone: 'error', title: "Couldn’t save that CoachHelm setting", body: instantFailureBody(error), code: 'CH-8022' });
    });
  };

  const change = (patch: Partial<CoachPhilosophy>, opts: { debounce?: string } = {}) => {
    const before = Object.fromEntries(Object.keys(patch).map((k) => [k, initialOrCurrent(k)])) as Partial<CoachPhilosophy>;
    for (const k of Object.keys(patch)) edits.current.set(k, (edits.current.get(k) ?? 0) + 1);
    setP((x) => ({ ...x, ...patch }));
    if (!opts.debounce) return send(patch, before);
    const t = timers.current;
    const key = opts.debounce;
    const prev = t.get(key);
    if (prev) window.clearTimeout(prev);
    else snapshots.current.set(key, before);
    const run = () => {
      t.delete(key);
      waiting.current.delete(key);
      const snap = snapshots.current.get(key) ?? before;
      snapshots.current.delete(key);
      send(patch, snap);
    };
    waiting.current.set(key, run);
    t.set(key, window.setTimeout(run, 600));
  };
  return { p, change, status, saved, any };
}

function CoachHelmBody({ data, initial, writes }: { data: ChSettingsData; initial: ChCoachHelmSettings; writes: ChSettingsWrites }) {
  const { p, change, saved, any } = usePhilosophy(initial.philosophy, writes);
  const floor = confidenceFloorForSensitivity(p.alertSensitivity);

  return (
    <Columns
      main={<>
      <CoverageLead fact={data.facts?.rounds} minRounds={p.minRoundsForSignal} lookbackDays={p.patternLookbackDays} sure={Math.max(floor, p.minInsightConfidence)} paused={pausedWords(initial)} onRetry={writes.refresh} />
      {/* Every control on this page is one CoachHelm or Stats reads (coachhelm-settings-read.test.ts). The priority order, the
          alert kinds, their thresholds, the delivery choice and the insight, prediction and pattern switches were saved and read
          by nothing, so they are gone; their saved columns stay. */}
      <Card id="set-sensitivity" title="How sure CoachHelm must be" description="Below this, or before a player has enough rounds, CoachHelm says nothing." aside={<SavedMark show={any('minInsightConfidence', 'minRoundsForSignal')} />}>
        {/* First, right under the card whose line it moves. */}
        <div className="ch-set-sliders">
          <Slider
            label="Minimum rounds"
            description="Rounds a player needs before CoachHelm says anything about them."
            value={p.minRoundsForSignal}
            {...SIGNAL_CONTROL_RANGES.minRoundsForSignal}
            format={(v) => `${plural(v, 'round')}`}
            onChange={(v) => change({ minRoundsForSignal: v }, { debounce: 'minRoundsForSignal' })}
          />
        </div>
        <Row label="Alert sensitivity" saved={saved.has('alertSensitivity')} help={`Needs at least ${Math.round(floor * 100)}% confidence.`}>
          <Segmented
            label="Alert sensitivity"
            size="sm"
            value={p.alertSensitivity}
            options={[
              { value: 'aggressive', label: 'More alerts' },
              { value: 'balanced', label: 'Balanced' },
              { value: 'conservative', label: 'Fewer alerts' },
            ]}
            onChange={(v) => change({ alertSensitivity: v })}
          />
        </Row>
        <div className="ch-set-sliders">
          <Slider
            label="Minimum confidence"
            description={
              p.minInsightConfidence <= floor
                ? `Your sensitivity already requires ${Math.round(floor * 100)}%, so this only matters above that.`
                : `Above your sensitivity’s ${Math.round(floor * 100)}% floor, so this is the number in effect.`
            }
            value={p.minInsightConfidence}
            {...SIGNAL_CONTROL_RANGES.minInsightConfidence}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => change({ minInsightConfidence: v }, { debounce: 'minInsightConfidence' })}
          />
        </div>
      </Card>

      </>}
      side={<>
      <PowerCard initial={initial} writes={writes} />
      <Card id="set-windows" title="Analysis windows" description="How far back CoachHelm and Stats look." aside={<SavedMark show={any('minHolePlaysForRanking', 'patternLookbackDays')} />}>
        <div className="ch-set-sliders">
          <Slider
            label="Hole ranking"
            description="Times a hole must be played before it can rank as toughest or easiest."
            value={p.minHolePlaysForRanking}
            {...SIGNAL_CONTROL_RANGES.minHolePlaysForRanking}
            format={(v) => `${v} plays`}
            onChange={(v) => change({ minHolePlaysForRanking: v }, { debounce: 'minHolePlaysForRanking' })}
          />
          <Slider
            label="Pattern lookback"
            description="How far back CoachHelm looks for repeating patterns."
            value={p.patternLookbackDays}
            {...SIGNAL_CONTROL_RANGES.patternLookbackDays}
            format={(v) => `${v} days`}
            onChange={(v) => change({ patternLookbackDays: v }, { debounce: 'patternLookbackDays' })}
          />
        </div>
        <Row label="Stats comparison" saved={saved.has('statsBenchmarkWindowDays')} help={`Stats compares the last ${p.statsBenchmarkWindowDays} days with the ${p.statsBenchmarkWindowDays} before them.`}>
          <Segmented
            label="Stats comparison window"
            size="sm"
            value={String(p.statsBenchmarkWindowDays)}
            options={STATS_BENCHMARK_WINDOWS.map((d) => ({ value: String(d), label: `${d} days` }))}
            onChange={(v) => change({ statsBenchmarkWindowDays: Number(v) })}
          />
        </Row>
      </Card>
      <Card id="set-display" title="Display" description="How much each CoachHelm note says. The strokes-gained baseline follows your team: the Tour for men’s teams, the women’s tour for women’s.">
        {/* DF-C-11: "Show strokes gained" and "Show advanced statistics" were saved but no screen or CoachHelm read either, so
            turning one off changed nothing. They are gone until a screen honours them; the columns stay. */}
        <Row label="Insight detail" saved={saved.has('insightVerbosity')}>
          <Segmented
            label="Insight detail"
            size="sm"
            value={p.insightVerbosity}
            options={[
              { value: 'brief', label: 'Brief' },
              { value: 'detailed', label: 'Detailed' },
            ]}
            onChange={(v) => change({ insightVerbosity: v })}
          />
        </Row>
      </Card>
      </>}
    />
  );
}

/** Why CoachHelm is quiet whatever the sliders say, or null while it is on. */
export const pausedWords = (c: ChCoachHelmSettings): string | null => (c.team && !c.team.enabled ? 'Paused for the team' : c.coach.enabled ? null : 'Off on your pages');

function PowerCard({ initial, writes }: { initial: ChCoachHelmSettings; writes: ChSettingsWrites }) {
  const { coach, team, pending, saved, setCoachOn, setTeamOn } = useCoachHelmPower(initial, writes);
  const [confirmOff, setConfirmOff] = useState(false);
  return (
    <Card id="set-power" title="CoachHelm" description="The AI coaching assistant on your dashboards.">
      {/* CH-8217: the team switch's check or read failed. It says so in its place, never disappears or reads as an assistant's. */}
      {initial.teamFailed && <ReadFailed bare what="Team settings" code="CH-8217" onRetry={writes.refresh} />}
      {team && !initial.teamFailed && (
        <Row
          label="For the whole team"
          help={team.isHeadCoach ? (team.enabled ? 'On for every coach on this team.' : 'Paused for everyone on this team.') : 'Only the head coach can change this.'}
          dim={!team.isHeadCoach}
          saved={saved.has('team')}
        >
          <SettingSwitch
            label="CoachHelm for the whole team"
            hideLabel
            checked={team.enabled}
            disabled={!team.isHeadCoach}
            busy={pending.has('team')}
            onChange={setTeamOn}
          />
        </Row>
      )}
      <Row label="On your dashboards" saved={saved.has('enabled')} help={coach.enabled ? 'CoachHelm’s notes and Ask are on your pages.' : 'Hidden on your pages. Your settings below are kept.'}>
        <SettingSwitch
          label="CoachHelm on your dashboards"
          hideLabel
          checked={coach.enabled}
          busy={pending.has('enabled')}
          onChange={(v) => (v ? setCoachOn(true) : setConfirmOff(true))}
        />
      </Row>
      <Modal
        head="large"
        open={confirmOff}
        code="CH-8505"
        onClose={() => setConfirmOff(false)}
        icon={Sparkles}
        title="Turn off CoachHelm on your dashboards?"
        description="CoachHelm’s notes and Ask stop appearing on your pages. You can turn it back on here any time."
        footer={
          <>
            <Button data-ctl="CTL-P008-012" variant="secondary" onClick={() => setConfirmOff(false)}>
              Keep it on
            </Button>
            <Button data-ctl="CTL-P008-013"
              variant="primary"
              onClick={() => {
                // The confirmed turn-off: its warning plays now, not as the question opened (Article XX).
                haptic('warning');
                setConfirmOff(false);
                setCoachOn(false);
              }}
            >
              Turn off
            </Button>
          </>
        }
      />
    </Card>
  );
}
