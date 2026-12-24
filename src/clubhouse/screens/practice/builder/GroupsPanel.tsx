'use client';

import { groupLabel } from '@/lib/golf/group-label';
import { Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import type { PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { plural } from '../../../lib/plural';
import { Button } from '../../../ui/Button';
import { Icon } from '../../../ui/Icon';
import { Menu, type MenuItem } from '../../../ui/Menu';
import { useToast } from '../../../ui/Toast';
import { addGroup, applySavedGroups, movePlayer, removeGroup, restoreGroup, restoreGroups, savedSplit, type SavedGroup } from './builder-model';

const GROUP_TONES = ['is-a', 'is-b', 'is-c', 'is-d', 'is-e', 'is-f'];

export interface GroupsPanelProps {
  body: PlanBodyV2;
  /** The team's players, for names and for who is out of this practice (ChBuilderData.roster). */
  roster: ReadonlyArray<{ id: string; name: string }>;
  /** Whether the plan has a Stations block: without one, groups are optional and the panel says so. */
  hasStations: boolean;
  /** The builder's plan setter, as `setBody((b) => ...)`. Every change here (add, remove, move, restore) goes through it. */
  setBody: (next: (b: PlanBodyV2) => PlanBodyV2) => void;
  /** "Split evenly" asks how many groups first; the builder owns that question's sheet. */
  onSplitEvenly: () => void;
  /** The team's saved groups (PRAC-C40). The button shows only when they can be this plan's split. */
  saved?: readonly SavedGroup[];
}

/**
 * Who's in which group: today's Groups step, moved out of Builder.tsx with its markup and behaviour as they were (RD-001). The phone holds it in
 * the "Who's coming" sheet and a desk in the inspector. "Use saved groups" swaps in the team's own split, with Undo (PRAC-C40).
 */
export function GroupsPanel({ body, roster, hasStations, setBody, onSplitEvenly, saved = [] }: GroupsPanelProps) {
  const toast = useToast();
  const names = useMemo(() => new Map(roster.map((p) => [p.id, p.name])), [roster]);

  /** No confirm: Undo puts the group back as it was, its name, place and players (owner, 2 Dec 2026). */
  const dropGroup = (id: string, name: string) => {
    const before = body.groups;
    setBody((b) => removeGroup(b, id));
    toast({ title: `${groupLabel(name)} removed`, code: 'CH-13583', action: { label: 'Undo', run: () => setBody((b) => restoreGroup(b, before, id)) } });
  };

  const split = savedSplit(body, saved);
  // Already this split: the button would change nothing.
  const canUseSaved = split !== null && split.some((g, i) => body.groups[i]?.savedGroupId !== g.savedGroupId);
  const takeSaved = () => {
    const before = body.groups;
    setBody((b) => applySavedGroups(b, saved));
    toast({ title: 'Saved groups are in', action: { label: 'Undo', run: () => setBody((b) => restoreGroups(b, before)) } });
  };

  const ungrouped = () => body.players.filter((p) => !body.groups.some((g) => g.players.includes(p)));
  const outOfPractice = () => roster.map((r) => r.id).filter((p) => !body.players.includes(p));
  const playerChip = (p: string, inGroup: string | null, out = false) => {
    const items: MenuItem[] = [
      ...body.groups.filter((g) => g.id !== inGroup).map((g): MenuItem => ({ label: groupLabel(g.name), onSelect: () => setBody((b) => movePlayer(b, p, g.id)) })),
      ...(out ? [{ label: 'Back in this practice', onSelect: () => setBody((b) => movePlayer(b, p, null)) } as MenuItem] : [{ kind: 'separator' } as MenuItem, { label: 'Out of this practice', onSelect: () => setBody((b) => movePlayer(b, p, null, true)) } as MenuItem]),
    ];
    return (
      <li key={p}>
        <Menu
          label={`Move ${names.get(p) ?? 'player'}`}
          align="start"
          items={items}
          trigger={(t) => (
            <button data-ctl="CTL-P017-081" type="button" {...t} className="ch-prc-player">
              {names.get(p) ?? 'A player'}
            </button>
          )}
        />
      </li>
    );
  };

  return (
    <div className="ch-prc-groups">
      <div className="ch-prc-groups__a">
        <Button data-ctl="CTL-P017-078" onClick={onSplitEvenly}>Split evenly</Button>
        {canUseSaved && <Button data-ctl="CTL-P017-280" onClick={takeSaved}>Use saved groups</Button>}
        {body.groups.length < 6 && <Button data-ctl="CTL-P017-079" onClick={() => setBody(addGroup)}>Add group</Button>}
      </div>
      {!hasStations && <p className="ch-prc-note">Groups are optional for this plan.</p>}
      {body.groups.length === 0 && <p className="ch-prc-note">No groups yet. Split your {plural(body.players.length, 'player')} evenly, or add a group.</p>}
      {body.groups.map((g, gi) => (
        <section key={g.id} className={`ch-prc-group ${GROUP_TONES[gi] ?? ''}`} aria-label={groupLabel(g.name)}>
          <header>
            <span className="ch-prc-disc" aria-hidden="true">{g.name}</span>
            <b>{groupLabel(g.name)}</b>
            <span className="ch-num">{plural(g.players.length, 'player')}</span>
            <button data-ctl="CTL-P017-080" type="button" className="ch-prc-more" aria-label={`Remove ${groupLabel(g.name)}`} onClick={() => dropGroup(g.id, g.name)}>
              <Icon icon={Trash2} size={16} />
            </button>
          </header>
          <ul>
            {g.players.map((p) => playerChip(p, g.id))}
            {g.players.length === 0 && <li className="ch-prc-note">No players yet</li>}
          </ul>
        </section>
      ))}
      {ungrouped().length > 0 && (
        <section className="ch-prc-group" aria-label="Not in a group">
          <header>
            <b>Not in a group</b>
            <span className="ch-num">{plural(ungrouped().length, 'player')}</span>
          </header>
          <ul>{ungrouped().map((p) => playerChip(p, null))}</ul>
        </section>
      )}
      {outOfPractice().length > 0 && (
        <section className="ch-prc-group" aria-label="Out of this practice">
          <header>
            <b>Out of this practice</b>
          </header>
          <ul>{outOfPractice().map((p) => playerChip(p, null, true))}</ul>
        </section>
      )}
    </div>
  );
}
