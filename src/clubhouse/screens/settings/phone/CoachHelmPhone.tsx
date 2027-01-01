'use client';

import { useState } from 'react';
import { SIGNAL_CONTROL_RANGES, STATS_BENCHMARK_WINDOWS, confidenceFloorForSensitivity } from '@/lib/coachhelm/constants';
import type { ChCoachHelmSettings, ChSettingsData, ChSettingsWrites } from '../model';
import { pausedWords, usePhilosophy } from '../CoachHelm';
import { CoverageLead } from '../widgets';
import { useCoachHelmPower } from '../hooks';
import { ReadFailed } from '../parts';
import { haptic } from '../../../lib/haptics';
import { ActionSheet } from './sheets';
import { Group, PickerRow, SliderRow, SwitchRow } from './ui';
import { plural } from '../../../lib/plural';

/**
 * CoachHelm on the phone (coach): the power switches and every setting the desktop page has, as grouped rows. Choices open a bottom sheet; sliders keep the full width under their label.
 * Same ordered save queue as desktop (CH-8022, CH-8405).
 */
export function CoachHelmPhone({ data, writes }: { data: ChSettingsData; writes: ChSettingsWrites }) {
  if (!data.coachhelm) return null;
  if (data.coachhelm.error) return <ReadFailed bare what="Your CoachHelm settings" code="CH-8211" onRetry={writes.refresh} />;
  return <CoachHelmBody data={data} initial={data.coachhelm.value} writes={writes} />;
}

function CoachHelmBody({ data, initial, writes }: { data: ChSettingsData; initial: ChCoachHelmSettings; writes: ChSettingsWrites }) {
  const { p, change, status, saved, any } = usePhilosophy(initial.philosophy, writes);
  const floor = confidenceFloorForSensitivity(p.alertSensitivity);
  const statusText = status === 'saving' ? 'Saving…' : status === 'saved' ? 'All changes saved' : status === 'failed' ? "A change didn’t save" : 'Changes save as you make them';
  const days = p.statsBenchmarkWindowDays;

  return (
    <>
      <p className={'ch-setm-lead' + (status === 'failed' ? ' is-failed' : '')} aria-live="polite" data-ch-code="CH-8405">
        {statusText}
      </p>
      <CoverageLead fact={data.facts?.rounds} minRounds={p.minRoundsForSignal} lookbackDays={p.patternLookbackDays} sure={Math.max(floor, p.minInsightConfidence)} paused={pausedWords(initial)} onRetry={writes.refresh} />
      <PowerGroup initial={initial} writes={writes} />

      <Group title="How sure CoachHelm must be" saved={any('minInsightConfidence', 'minRoundsForSignal')} note={`This sensitivity needs at least ${Math.round(floor * 100)}% confidence. Below that, or before a player has enough rounds, CoachHelm says nothing.`}>
        <PickerRow
          label="Alert sensitivity"
          value={p.alertSensitivity}
          options={[
            { value: 'aggressive', label: 'More alerts' },
            { value: 'balanced', label: 'Balanced' },
            { value: 'conservative', label: 'Fewer alerts' },
          ]}
          saved={saved.has('alertSensitivity')}
          onPick={(v) => change({ alertSensitivity: v })}
        />
        <SliderRow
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
        <SliderRow
          label="Minimum rounds"
          description="Rounds a player needs before CoachHelm says anything about them."
          value={p.minRoundsForSignal}
          {...SIGNAL_CONTROL_RANGES.minRoundsForSignal}
          format={(v) => `${plural(v, 'round')}`}
          onChange={(v) => change({ minRoundsForSignal: v }, { debounce: 'minRoundsForSignal' })}
        />
      </Group>

      <Group title="Analysis windows" saved={any('minHolePlaysForRanking', 'patternLookbackDays')} note={`How far back CoachHelm and Stats look. Stats compares the last ${days} days with the ${days} before them.`}>
        <SliderRow
          label="Hole ranking"
          description="Times a hole must be played before it can rank as toughest or easiest."
          value={p.minHolePlaysForRanking}
          {...SIGNAL_CONTROL_RANGES.minHolePlaysForRanking}
          format={(v) => `${v} plays`}
          onChange={(v) => change({ minHolePlaysForRanking: v }, { debounce: 'minHolePlaysForRanking' })}
        />
        <SliderRow
          label="Pattern lookback"
          description="How far back CoachHelm looks for repeating patterns."
          value={p.patternLookbackDays}
          {...SIGNAL_CONTROL_RANGES.patternLookbackDays}
          format={(v) => `${v} days`}
          onChange={(v) => change({ patternLookbackDays: v }, { debounce: 'patternLookbackDays' })}
        />
        <PickerRow
          label="Stats comparison"
          value={String(days)}
          options={STATS_BENCHMARK_WINDOWS.map((d) => ({ value: String(d), label: `${d} days` }))}
          saved={saved.has('statsBenchmarkWindowDays')}
          onPick={(v) => change({ statsBenchmarkWindowDays: Number(v) })}
        />
      </Group>

      <Group title="Display" note="How much each CoachHelm note says. The strokes-gained baseline follows your team: the Tour for men’s teams, the women’s tour for women’s.">
        {/* DF-C-11: the strokes gained and advanced statistics switches did nothing anywhere, so they are not offered. */}
        <PickerRow
          label="Insight detail"
          value={p.insightVerbosity}
          options={[
            { value: 'brief', label: 'Brief' },
            { value: 'detailed', label: 'Detailed' },
          ]}
          saved={saved.has('insightVerbosity')}
          onPick={(v) => change({ insightVerbosity: v })}
        />
      </Group>
    </>
  );
}

/**
 * The power switches: the team switch (head coach only) and the dashboards switch. Turning
 * CoachHelm off asks in an action sheet first (CH-8505).
 */
function PowerGroup({ initial, writes }: { initial: ChCoachHelmSettings; writes: ChSettingsWrites }) {
  const { coach, team, pending, saved, setCoachOn, setTeamOn } = useCoachHelmPower(initial, writes);
  const [asking, setAsking] = useState(false);
  return (
    <>
      {/* L-087: the page is CoachHelm already; its first group says what it holds, not the page's name again. */}
      <Group title="On and off" note="The AI coaching assistant on your dashboards.">
        {/* CH-8217: the team switch's check or read failed. It says so in its place, never disappears or reads as an assistant's. */}
        {initial.teamFailed && <ReadFailed bare what="Team settings" code="CH-8217" onRetry={writes.refresh} />}
        {team && !initial.teamFailed && (
          <SwitchRow
            label="CoachHelm for the whole team"
            help={team.isHeadCoach ? (team.enabled ? 'On for every coach on this team.' : 'Paused for everyone on this team.') : 'Only the head coach can change this.'}
            checked={team.enabled}
            disabled={!team.isHeadCoach}
            busy={pending.has('team')}
            saved={saved.has('team')}
            onChange={setTeamOn}
          />
        )}
        <SwitchRow
          label="CoachHelm on your dashboards"
          help={coach.enabled ? 'CoachHelm’s notes and Ask are on your pages.' : 'Hidden on your pages. Your settings below are kept.'}
          checked={coach.enabled}
          busy={pending.has('enabled')}
          saved={saved.has('enabled')}
          onChange={(v) => (v ? setCoachOn(true) : setAsking(true))}
        />
      </Group>
      <ActionSheet
        open={asking}
        onClose={() => setAsking(false)}
        code="CH-8505"
        title="Turn off CoachHelm on your dashboards?"
        message="CoachHelm’s notes and Ask stop appearing on your pages. You can turn it back on here any time."
        actions={[
          {
            label: 'Turn off CoachHelm',
            onClick: () => {
              // The confirmed turn-off: its warning plays now, not as the question opened (Article XX).
              haptic('warning');
              setAsking(false);
              setCoachOn(false);
            },
          },
        ]}
      />
    </>
  );
}
