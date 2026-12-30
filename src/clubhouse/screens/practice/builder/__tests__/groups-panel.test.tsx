import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** GroupsPanel is today's Groups step moved out of Builder.tsx: the same markup and the same edits, now driven by props. */
vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

import type { PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { ToastProvider } from '../../../../ui/Toast';
import { emptyBody, type SavedGroup, splitGroups } from '../builder-model';
import { GroupsPanel } from '../GroupsPanel';

const ROSTER = [
  { id: 'p1', name: 'Ava Lind' },
  { id: 'p2', name: 'Eli Brandt' },
  { id: 'p3', name: 'Mia Cole' },
  { id: 'p4', name: 'Zed Out' },
];

function Harness({ start, onSplitEvenly, hasStations = true, seen, saved }: { saved?: SavedGroup[]; start: PlanBodyV2; onSplitEvenly?: () => void; hasStations?: boolean; seen?: (b: PlanBodyV2) => void }) {
  const [body, setBody] = useState(start);
  seen?.(body);
  return (
    <LazyMotion features={domAnimation}>
      <div className="ch-root" data-ui="clubhouse">
        <ToastProvider>
          <GroupsPanel body={body} roster={ROSTER} hasStations={hasStations} setBody={setBody} onSplitEvenly={onSplitEvenly ?? vi.fn()} saved={saved} />
        </ToastProvider>
      </div>
    </LazyMotion>
  );
}

const three = emptyBody('Range', ['p1', 'p2', 'p3'], false);
afterEach(() => cleanup());

describe('GroupsPanel', () => {
  it('Use saved groups fills the plan’s groups with the saved players who are coming, and Undo puts them back (PRAC-C40)', () => {
    const saved: SavedGroup[] = [{ id: 's1', name: 'Putting pod', playerIds: ['p1', 'p4'] }, { id: 's2', name: 'Wedge crew', playerIds: ['p2', 'p3'] }];
    let body = three;
    const start = splitGroups(three, 2);
    render(<Harness start={start} saved={saved} seen={(b) => { body = b; }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Use saved groups' }));
    // p4 is not in this practice.
    expect(body.groups.map((g) => [g.name, g.players, g.savedGroupId])).toEqual([['A', ['p1'], 's1'], ['B', ['p2', 'p3'], 's2']]);
    // In already: nothing left to offer.
    expect(screen.queryByRole('button', { name: 'Use saved groups' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(body.groups).toEqual(start.groups);
  });
  it('does not offer saved groups that can’t be a split: one player in two, or only one with anybody coming', () => {
    const { unmount } = render(<Harness start={three} saved={[{ id: 's1', name: 'A', playerIds: ['p1', 'p2'] }, { id: 's2', name: 'B', playerIds: ['p2', 'p3'] }]} />);
    expect(screen.queryByRole('button', { name: 'Use saved groups' })).toBeNull();
    unmount();
    render(<Harness start={three} saved={[{ id: 's1', name: 'A', playerIds: ['p1'] }, { id: 's2', name: 'B', playerIds: ['p4'] }]} />);
    expect(screen.queryByRole('button', { name: 'Use saved groups' })).toBeNull();
  });
  it('with no groups, says so and offers Split evenly and Add group', () => {
    const onSplitEvenly = vi.fn();
    render(<Harness start={three} onSplitEvenly={onSplitEvenly} hasStations={false} />);
    expect(screen.getByText('Groups are optional for this plan.')).toBeTruthy();
    expect(screen.getByText(/No groups yet. Split your 3 players evenly, or add a group./)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Split evenly' }));
    expect(onSplitEvenly).toHaveBeenCalledTimes(1);
  });

  it('lists each group with its players, those in none, and those out of this practice', () => {
    const body = { ...splitGroups({ ...three, players: ['p1', 'p2'] }, 2), players: ['p1', 'p2', 'p3'] };
    render(<Harness start={body} />);
    expect(screen.getByRole('region', { name: 'Group A' }).textContent).toContain('Ava Lind');
    expect(screen.getByRole('region', { name: 'Group B' }).textContent).toContain('Eli Brandt');
    expect(screen.getByRole('region', { name: 'Not in a group' }).textContent).toContain('Mia Cole');
    expect(screen.getByRole('region', { name: 'Out of this practice' }).textContent).toContain('Zed Out');
  });

  it('Add group adds one, and a removed group comes back with Undo', () => {
    let latest: PlanBodyV2 = three;
    render(<Harness start={splitGroups(three, 2)} seen={(b) => (latest = b)} />);
    expect(latest.groups).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Add group' }));
    expect(latest.groups).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Group A' }));
    expect(latest.groups).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Undo', hidden: true }));
    expect(latest.groups).toHaveLength(3);
    expect(latest.groups[0]!.players).toContain('p1');
  });
});
