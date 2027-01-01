import { readFileSync } from 'node:fs';
import path from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { stationFigures, type ChTeamPlayer } from '../../../../data/coachhelm-team-shape';
import { PREVIEW_TEAM_BOARD } from '../../../../preview/fixtures-coachhelm-team';
import { RosterCard, stretchWords } from '../Cards';
import { SpotCard, spotScales, zeroAt } from '../SpotCard';
import { StoriesCard } from '../Stories';

vi.mock('../../../../lib/use-phone', () => ({ useChPhone: () => false }));

afterEach(cleanup);

const proto = PREVIEW_TEAM_BOARD.players.list[0] as ChTeamPlayer;
const leg = (strokes: number | null) => ({ strokes, rounds: 10, missing: null });
const player = (id: string, first: string, approach: number, over: Partial<ChTeamPlayer> = {}) =>
  ({ ...proto, id, name: `${first} Test`, first, early: false, legs: { tee: leg(0.4), approach: leg(approach), short_game: leg(-0.1), putting: leg(-3.0) }, ...over }) as ChTeamPlayer;

/** A drawn bar's length in percent of the whole track. */
function lengths(container: HTMLElement): number[] {
  const zero = Number((container.querySelector('.spl-l') as HTMLElement).style.getPropertyValue('--ch-spot-zero')) * 100;
  return [...container.querySelectorAll<HTMLElement>('.bars .bf')].map((b) => {
    const share = Number(/scaleX\(([\d.]+)\)/.exec(b.style.transform)?.[1]);
    return share * (b.classList.contains('l') ? zero : 100 - zero);
  });
}

describe('one stroke is one length on both sides of Tour (CH-C44)', () => {
  it('draws 0.5 lost and 0.5 gained the same length', () => {
    const list = [player('a', 'Ann', -0.5), player('b', 'Bea', 0.5)];
    const { container } = render(<SpotCard data={{ ...PREVIEW_TEAM_BOARD, players: { list, error: false }, stations: stationFigures(list) }} station="approach" onRead={() => {}} onPlayer={() => {}} />);
    const [lost, gained] = lengths(container);
    expect(lost).toBeGreaterThan(0);
    expect(gained).toBeCloseTo(lost!, 3);
  });

  it('keeps Tour at the design’s 84% for small figures', () => {
    expect(zeroAt(spotScales([-0.9, 0.2]))).toBeCloseTo(83.9, 1);
  });
});

describe('a roster row names the stretch its figures cover (CH-C46)', () => {
  it('prints the day the first round was played', () => {
    expect(stretchWords({ rounds: 10, since: 'Sep 21' })).toBe('last 10 rounds, since Sep 21');
    expect(stretchWords({ rounds: 1, since: 'Dec 2' })).toBe('1 round, Dec 2');
    render(<RosterCard players={[player('a', 'Ann', -0.5, { rounds: 10, since: 'Apr 4', classYear: 'Junior' })]} phone onPlayer={() => {}} />);
    expect(screen.getByText(/Jr · last 10 rounds, since Apr 4/)).toBeTruthy();
  });

  it('names the four parts in whole words on a phone (CH-C40)', () => {
    render(<RosterCard players={[player('a', 'Ann', -0.5)]} phone onPlayer={() => {}} />);
    expect(screen.queryByText('T · A · S · P')).toBeNull();
    expect(screen.getByText(/^Tee · Approach · /)).toBeTruthy();
  });
});

describe('a swipe down closes the story viewer with its slide (CH-C38)', () => {
  it('clears the drag’s inline transition when it leaves', () => {
    const brief = { week: 'This week', counts: null, cleared: [], reads: [], working: [{ id: 'w1', who: 'Eli Brandt', title: 'Greens', word: 'Working on', line: 'x', since: '', playerId: 'p1', progress: null, href: '/x' }] } as never;
    render(<StoriesCard brief={brief} themes={null} failed={false} players={[]} phone rounds={null} autoOpen onDesk={() => {}} onAction={() => {}} />);
    const story = document.querySelector<HTMLElement>('.story')!;
    story.style.transition = 'none';
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(story.style.transition).toBe('');
  });
});

describe('Ask’s chat history opens and closes on one property (CH-C13)', () => {
  it('opens on transform, as dialog-lifetime.ts closes it', () => {
    const css = readFileSync(path.join(process.cwd(), 'src/clubhouse/styles/motion.css'), 'utf8');
    const frame = /@keyframes ch-drawer-in \{[\s\S]*?\n\}/.exec(css)![0];
    expect(frame).toContain('transform: translateX(-100%)');
    expect(frame).not.toMatch(/\btranslate:/);
  });
});
