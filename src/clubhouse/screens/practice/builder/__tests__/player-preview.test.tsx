import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/** Preview as a player (RD-001, p_more): the plan as one player's copy of it, read-only, with the first player selected. */
const room = vi.hoisted(() => ({ phone: true }));
vi.mock('../../../../lib/use-phone', () => ({ useChPhone: () => room.phone, CH_PHONE_QUERY: '(max-width: 820px)' }));

import type { PlanBodyV2, StationsBlock } from '@/lib/coachhelm/v3/practice-plan/model';
import { addBlock, blocksOf, emptyBody, makeBlock, movePlayer, removeBlock, setStationCount, splitGroups } from '../builder-model';
import { copyDryToRain, withLayout } from '../call-sheet-model';
import { PlayerPreview, type PlayerPreviewProps } from '../PlayerPreview';

const ROSTER = [
  { id: 'p1', name: 'Ava Lind' },
  { id: 'p2', name: 'Eli Brandt' },
  { id: 'p3', name: 'Mia Cole' },
  { id: 'p4', name: 'Noah Reed' },
  { id: 'p5', name: 'Zed Out' },
];
// Thu 5 Nov 2026, 2:00 PM in New York.
const START = '2026-11-05T19:00:00Z';

/** Warm-up (15), then two stations of 20 min each over two groups: Ava and Mia in A, Eli in B, Noah in none. Zed is not on the plan. */
function plan(): PlanBodyV2 {
  let body = emptyBody('Range', ['p1', 'p2', 'p3', 'p4'], true);
  body = splitGroups({ ...body, players: ['p1', 'p2', 'p3'] }, 2);
  body = { ...body, focus: 'Putts inside 6 feet', players: ['p1', 'p2', 'p3', 'p4'] };
  const stations = setStationCount(makeBlock('stations', body) as StationsBlock, 2, body);
  body = addBlock(body, { ...stations, stations: stations.stations.map((s, i) => ({ ...s, place: i === 0 ? 'Putting green' : 'Short game area', note: i === 0 ? 'Clock drill' : '' })) });
  return movePlayer(body, 'p4', null);
}

const show = (over: Partial<PlayerPreviewProps> = {}) =>
  render(
    <LazyMotion features={domAnimation}>
      <div className="ch-root" data-ui="clubhouse">
        <PlayerPreview open onClose={vi.fn()} body={plan()} roster={ROSTER} eventStart={START} zone="America/New_York" {...over} />
      </div>
    </LazyMotion>,
  );

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});
beforeEach(() => {
  room.phone = true;
});
afterEach(() => cleanup());

const dialog = () => document.querySelector('dialog[open]') as HTMLElement;
const picker = () => within(dialog()).getByRole('combobox', { hidden: true }) as HTMLSelectElement;
const rows = () => Array.from(dialog().querySelectorAll('.ch-prb-pv-row')).map((r) => (r.textContent ?? '').replace(/\u00a0/g, ' '));

describe('Preview as a player', () => {
  it('opens on the first player on the plan, with that player’s own stops in the call sheet’s rows', () => {
    show();
    expect(picker().value).toBe('p1');
    expect(Array.from(picker().options).map((o) => o.textContent)).toEqual(['Ava Lind', 'Eli Brandt', 'Mia Cole', 'Noah Reed']);
    expect(dialog().textContent).toContain('Group A');
    expect(dialog().textContent).toContain('Putts inside 6 feet');
    // PRAC-C5: the coach sees the time their players are told to be there.
    expect(dialog().textContent).toMatch(/Starts 2:00\sPM · Be there at 1:45\sPM/);
    const r = rows();
    expect(r).toHaveLength(3);
    expect(r[0]).toContain('Warm-up');
    // Group A starts at the putting green at 2:15, B at the short game area.
    expect(r[1]).toMatch(/^2:15\s*20 min/);
    expect(r[1]).toContain('Putting green');
    expect(r[1]).toContain('Clock drill');
    expect(r[2]).toMatch(/^2:35/);
    expect(r[2]).toContain('Short game area');
  });

  it('shows the picked player’s plan, and none of another group’s stations', () => {
    show();
    fireEvent.change(picker(), { target: { value: 'p2' } });
    expect(dialog().textContent).toContain('Group B');
    const r = rows();
    expect(r[1]).toContain('Short game area');
    expect(r[2]).toContain('Putting green');
  });

  // PRAC-C47: the preview is the player's own copy, so the stations block no longer drops out of it without a word.
  it('gives a player in no group the team’s stops and a line about the stations, with no group or station named', () => {
    show();
    fireEvent.change(picker(), { target: { value: 'p4' } });
    expect(rows()).toHaveLength(2);
    expect(rows()[0]).toContain('Warm-up');
    expect(rows()[1]).toContain('You’re not in a group yet. Ask your coach.');
    expect(dialog().textContent).not.toMatch(/Putting green|Short game area/);
    expect(dialog().textContent).not.toContain('Group ');
  });

  it('says so when there is nothing at all for the player', () => {
    const body = plan();
    show({ body: blocksOf(body).reduce((b, x) => removeBlock(b, x.id), body) });
    fireEvent.change(picker(), { target: { value: 'p4' } });
    expect(rows()).toHaveLength(0);
    expect(dialog().textContent).toContain('Nothing on this plan for Noah yet.');
  });

  it('is read-only: the picker is its one control', () => {
    show();
    expect(dialog().querySelectorAll('input, textarea')).toHaveLength(0);
    expect(dialog().querySelectorAll('select')).toHaveLength(1);
  });

  it('starts on the first player again each time it opens', () => {
    const { rerender } = show();
    fireEvent.change(picker(), { target: { value: 'p3' } });
    const again = (open: boolean) => (
      <LazyMotion features={domAnimation}>
        <div className="ch-root" data-ui="clubhouse">
          <PlayerPreview open={open} onClose={vi.fn()} body={plan()} roster={ROSTER} eventStart={START} zone="America/New_York" />
        </div>
      </LazyMotion>
    );
    rerender(again(false));
    rerender(again(true));
    expect(picker().value).toBe('p1');
  });

  it('shows the rain plan’s stops when players are on it', () => {
    const dry = plan();
    const rain = copyDryToRain(dry.variants.main);
    rain.blocks[0] = { ...rain.blocks[0]!, title: 'Indoor warm-up' };
    show({ body: withLayout(dry, 'rain', rain), layout: 'rain' });
    expect(rows()[0]).toContain('Indoor warm-up');
  });

  it('offers the whole roster when no one is on the plan yet', () => {
    show({ body: { ...plan(), players: [] } });
    expect(Array.from(picker().options)).toHaveLength(ROSTER.length);
  });

  it('with no roster at all, says there is no one to preview', () => {
    show({ roster: [] });
    expect(dialog().textContent).toContain('There are no players to preview yet.');
  });

  it('is a Modal on a desk, with Close', () => {
    room.phone = false;
    show();
    expect(dialog().classList.contains('ch-modal')).toBe(true);
    expect(within(dialog()).getAllByRole('button', { name: 'Close', hidden: true }).length).toBeGreaterThan(0);
    expect(rows()).toHaveLength(3);
  });
});
