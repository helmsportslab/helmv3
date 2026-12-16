'use client';

import { ArrowDown, ArrowUp, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SIGNAL_CONTROL_RANGES, STATS_BENCHMARK_WINDOWS, THRESHOLD_RANGES, confidenceFloorForSensitivity } from '@/lib/coachhelm/constants';
import { ALERT_GROUPS, type CoachPhilosophy } from '@/lib/coachhelm/types';
import { Button, IconButton } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { Segmented } from '../../ui/Segmented';
import { Slider } from '../../ui/Slider';
import { useDelayedToast, useToast } from '../../ui/Toast';
import { formatFixed } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { chReport, chTrail } from '../../lib/track';
import { CH_SLOW_SAVE_AFTER, isOffline } from '../../lib/use-action';
import { moveOrder, orderToPriorities, PRIORITY_LABEL, priorityOrder, type ChCoachHelmSettings, type ChSettingsData, type ChSettingsWrites, type PriorityKey } from './model';
import { useCoachHelmPower } from './hooks';
import { Card, ReadFailed, Row, saveFailureBody, SavedMark, SettingSwitch, useSavedKeys } from './parts';
import { plural } from '../../lib/plural';

export type Phil = CoachPhilosophy & { id: string | null };

export function CoachHelmSection({ data, writes }: { data: ChSettingsData; writes: ChSettingsWrites }) {
  if (!data.coachhelm) return null;
  if (data.coachhelm.error) return <ReadFailed what="Your CoachHelm settings" code="CH-8211" onRetry={writes.refresh} title="CoachHelm" description="The AI coaching assistant on your dashboards." />;
  return <CoachHelmBody initial={data.coachhelm.value} writes={writes} />;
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
  // priority moves where the first fails and the second lands (the second carries the whole order) kept the screen on
  // the order before the first move while the server had both (readiness audit, 2026-10-17).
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
      toast({ tone: 'error', title: "Couldn’t save that CoachHelm setting", body: `It’s back where it was. ${saveFailureBody(error)}`, code: 'CH-8022' });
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

function CoachHelmBody({ initial, writes }: { initial: ChCoachHelmSettings; writes: ChSettingsWrites }) {
  const { p, change, saved, any } = usePhilosophy(initial.philosophy, writes);
  const floor = confidenceFloorForSensitivity(p.alertSensitivity);
  const alertsOn = ALERT_GROUPS.reduce((n, g) => n + g.alerts.filter((a) => p[a.key as keyof CoachPhilosophy]).length, 0);
  const alertsTotal = ALERT_GROUPS.reduce((n, g) => n + g.alerts.length, 0);

  return (
    <>
      <PowerCard initial={initial} writes={writes} />

      <Card id="set-priorities" title="What matters most" description="CoachHelm weighs player ratings and needs-attention flags in this order." aside={<SavedMark show={any(...Object.keys(PRIORITY_LABEL))} />}>
        <Priorities p={p} onChange={(order) => change(orderToPriorities(order))} />
      </Card>

      <Card id="set-sensitivity" title="How readily CoachHelm speaks up" description="The preset sets a confidence floor. The thresholds are the numbers that trip each kind of alert." aside={<SavedMark show={any('declineThreshold', 'pressureGapThreshold', 'bubbleZoneRange')} />}>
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
            label="Decline threshold"
            description="Strokes gained lost over five rounds before a decline is flagged."
            value={p.declineThreshold}
            {...THRESHOLD_RANGES.declineThreshold}
            format={(v) => `${formatFixed(v)} SG`}
            onChange={(v) => change({ declineThreshold: v }, { debounce: 'declineThreshold' })}
          />
          <Slider
            label="Pressure gap"
            description="Practice-to-tournament scoring gap that raises a mental-game alert."
            value={p.pressureGapThreshold}
            {...THRESHOLD_RANGES.pressureGapThreshold}
            format={(v) => `${formatFixed(v)} strokes`}
            onChange={(v) => change({ pressureGapThreshold: v }, { debounce: 'pressureGapThreshold' })}
          />
          <Slider
            label="Bubble zone"
            description="Strokes-gained range around the qualifying cutoff that marks a player as on the bubble."
            value={p.bubbleZoneRange}
            {...THRESHOLD_RANGES.bubbleZoneRange}
            format={(v) => `${formatFixed(v)} SG`}
            onChange={(v) => change({ bubbleZoneRange: v }, { debounce: 'bubbleZoneRange' })}
          />
        </div>
      </Card>

      <Card id="set-alerts" title="Alerts" description="The kinds of alert CoachHelm raises." aside={<span className="ch-set-count ch-num">{alertsOn} of {alertsTotal} on</span>}>
        {ALERT_GROUPS.map((g) => (
          <div key={g.title} className="ch-set-group">
            <div className="ch-set-sub">{g.title === 'Roster & Qualifying' ? 'Roster and qualifying' : g.title}</div>
            {g.alerts.map((a) => {
              const k = a.key as keyof CoachPhilosophy;
              const label = a.label.replace('Hot/cold', 'Hot and cold');
              return (
                <Row key={a.key} label={label} saved={saved.has(a.key)}>
                  <SettingSwitch label={label} hideLabel checked={!!p[k]} onChange={(v) => change({ [k]: v } as Partial<CoachPhilosophy>)} />
                </Row>
              );
            })}
          </div>
        ))}
      </Card>

      <Card id="set-signal" title="Signal controls" description="How much evidence CoachHelm needs, and how alerts reach you." aside={<SavedMark show={any('minInsightConfidence', 'minRoundsForSignal')} />}>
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
          <Slider
            label="Minimum rounds"
            description="Rounds a player needs before CoachHelm says anything about them."
            value={p.minRoundsForSignal}
            {...SIGNAL_CONTROL_RANGES.minRoundsForSignal}
            format={(v) => `${plural(v, 'round')}`}
            onChange={(v) => change({ minRoundsForSignal: v }, { debounce: 'minRoundsForSignal' })}
          />
        </div>
        <Row label="Alert delivery" saved={saved.has('alertDigest')}>
          <Segmented
            label="Alert delivery"
            size="sm"
            value={p.alertDigest}
            options={[
              { value: 'immediate', label: 'As they happen' },
              { value: 'daily', label: 'Daily' },
              { value: 'weekly', label: 'Weekly' },
            ]}
            onChange={(v) => change({ alertDigest: v })}
          />
        </Row>
      </Card>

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
            description="The window CoachHelm mines for repeating patterns."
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

      <Card id="set-display" title="Display" description="What CoachHelm shows on your dashboards. The strokes-gained baseline follows your team: the Tour for men’s teams, the women’s tour for women’s.">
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
    </>
  );
}

function Priorities({ p, onChange }: { p: Phil; onChange: (order: PriorityKey[]) => void }) {
  const order = priorityOrder(p);
  const move = (k: PriorityKey, dir: -1 | 1) => {
    const next = moveOrder(order, k, dir);
    if (next === order) return;
    haptic('select');
    onChange(next);
  };
  return (
    <ol className="ch-set-rank" aria-label="Priorities, most important first">
      {order.map((k, i) => (
        // CH-8606: the moved row takes its new place at once, with the select haptic (its green glow, a paint keyframe, is
        // gone: MOTION-AND-VISUAL 3.12); on the phone it lifts while held, phone/Reorder.tsx.
        <li key={k} className="ch-set-rank__i">
          <span className="ch-set-rank__n ch-num">{i + 1}</span>
          <span className="ch-set-rank__txt">
            <b>{PRIORITY_LABEL[k].label}</b>
            <span>{PRIORITY_LABEL[k].hint}</span>
          </span>
          <span className="ch-set-rank__acts">
            <IconButton data-ctl="CTL-P008-010" icon={ArrowUp} size="sm" label={`Move ${PRIORITY_LABEL[k].label} up`} disabled={i === 0} onClick={() => move(k, -1)} />
            <IconButton data-ctl="CTL-P008-011" icon={ArrowDown} size="sm" label={`Move ${PRIORITY_LABEL[k].label} down`} disabled={i === order.length - 1} onClick={() => move(k, 1)} />
          </span>
        </li>
      ))}
    </ol>
  );
}

function PowerCard({ initial, writes }: { initial: ChCoachHelmSettings; writes: ChSettingsWrites }) {
  const { coach, team, pending, saved, setC, setTeamOn } = useCoachHelmPower(initial, writes);
  const [confirmOff, setConfirmOff] = useState(false);
  return (
    <Card id="set-power" title="CoachHelm" description="The AI coaching assistant on your dashboards." aside={<Icon icon={Sparkles} size={17} />}>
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
      <Row label="On your dashboards" saved={saved.has('enabled')} help={coach.enabled ? 'Insights, predictions and patterns appear on your pages.' : 'Hidden on your pages. Your settings below are kept.'}>
        <SettingSwitch
          label="CoachHelm on your dashboards"
          hideLabel
          checked={coach.enabled}
          busy={pending.has('enabled')}
          onChange={(v) => (v ? void setC({ enabled: true }, "Couldn’t turn CoachHelm on") : setConfirmOff(true))}
        />
      </Row>
      {coach.enabled && (
        <>
          <Row label="Insights" saved={saved.has('showInsights')} help="Coaching notes on what changed and why.">
            <SettingSwitch label="Insights" hideLabel checked={coach.showInsights} busy={pending.has('showInsights')} onChange={(v) => void setC({ showInsights: v }, "Couldn’t change insights")} />
          </Row>
          <Row label="Predictions" saved={saved.has('showPredictions')} help="Where each player’s scoring is heading.">
            <SettingSwitch label="Predictions" hideLabel checked={coach.showPredictions} busy={pending.has('showPredictions')} onChange={(v) => void setC({ showPredictions: v }, "Couldn’t change predictions")} />
          </Row>
          <Row label="Patterns" saved={saved.has('showPatterns')} help="Leaks and habits that repeat across rounds.">
            <SettingSwitch label="Patterns" hideLabel checked={coach.showPatterns} busy={pending.has('showPatterns')} onChange={(v) => void setC({ showPatterns: v }, "Couldn’t change patterns")} />
          </Row>
        </>
      )}
      <Modal
        open={confirmOff}
        code="CH-8505"
        onClose={() => setConfirmOff(false)}
        icon={Sparkles}
        title="Turn off CoachHelm on your dashboards?"
        description="Insights, predictions and patterns stop appearing on your pages. You can turn it back on here any time."
        footer={
          <>
            <Button data-ctl="CTL-P008-012" variant="secondary" onClick={() => setConfirmOff(false)}>
              Keep it on
            </Button>
            <Button data-ctl="CTL-P008-013"
              variant="primary"
              onClick={() => {
                // The confirmed turn-off is felt now as `commit`, not as the question opened (Article XX).
                haptic('commit');
                setConfirmOff(false);
                void setC({ enabled: false }, "Couldn’t turn CoachHelm off");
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
