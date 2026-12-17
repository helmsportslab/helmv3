import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanBodyV2, StationsBlock } from '@/lib/coachhelm/v3/practice-plan/model';
import { ToastProvider } from '../../../../ui/Toast';
import { BlockSheet, type BlockDone } from '../BlockSheet';
import { emptyBody, makeBlock, splitGroups } from '../builder-model';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

const PLAYERS = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
const body = splitGroups(emptyBody('Lakeside', PLAYERS, false), 3);
const made = makeBlock('stations', body, 's') as StationsBlock;
// The coach's own rotation: every group starts at the last station.
const ids = body.groups.map((g) => g.id);
const grid = made.stations.map((_, turn) => ids.map((_, g) => ids[(g + turn + 1) % ids.length] ?? ''));
const block: StationsBlock = { ...made, grid };

/** Moves the first player of group A into group B: the groups stay the same three. */
const moveOne = (b: PlanBodyV2): PlanBodyV2 => {
  const [a, bb, ...rest] = b.groups;
  const who = a?.players[0];
  if (!a || !bb || !who) throw new Error('the split should leave three groups with players');
  return { ...b, groups: [{ ...a, players: a.players.slice(1) }, { ...bb, players: [...bb.players, who] }, ...rest] };
};

const open = () => {
  const done = vi.fn<(d: BlockDone) => void>();
  render(
    <LazyMotion features={domAnimation}>
      <div className="ch-root" data-ui="clubhouse">
        <ToastProvider>
          <BlockSheet
            draft={{ block, isNew: false }}
            body={body}
            onCancel={vi.fn()}
            onDone={done}
            renderGroups={({ setBody }) => (
              <>
                <button type="button" onClick={() => setBody(moveOne)}>Move a player</button>
                <button type="button" onClick={() => setBody((b) => splitGroups(b, 2))}>Two groups</button>
              </>
            )}
          />
        </ToastProvider>
      </div>
    </LazyMotion>,
  );
  return done;
};
/** The groups line under Stations pushes Who's coming, where the coach moves players or changes the groups. */
const whosComing = () => fireEvent.click(document.querySelector('[data-ctl="CTL-P017-258"]') as HTMLElement);
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name, hidden: true }));

beforeEach(() => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() }));
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open'); };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a Stations block’s rotation in the block sheet', () => {
  it('moving a player between groups keeps the rotation the coach set', () => {
    const done = open();
    whosComing();
    press('Move a player');
    press('Done');
    const out = done.mock.lastCall?.[0];
    expect(out?.edits).toHaveLength(1);
    expect((out?.block as StationsBlock).grid).toEqual(grid);
    expect((out?.block as StationsBlock).groupIds).toEqual(block.groupIds);
  });

  it('changing the groups themselves puts the block back on its automatic rotation', () => {
    const done = open();
    whosComing();
    press('Two groups');
    press('Done');
    const out = done.mock.lastCall?.[0].block as StationsBlock;
    expect(out.grid).toBeNull();
    expect(out.groupIds).toEqual(['g1', 'g2']);
  });
});
