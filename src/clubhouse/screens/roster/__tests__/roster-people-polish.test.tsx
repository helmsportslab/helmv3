import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { domAnimation, LazyMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** The Roster fixes of 2026-12-23, by cause (REC-C37 to C52, EAR-C49), on made-up players. */
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() }), usePathname: () => '/golf/dashboard/roster', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/app/golf/actions/v3/intent', () => ({ setIntent: vi.fn() }));
vi.mock('@/app/golf/actions/team-management', () => ({ setPlayerAvailabilityCoachNote: vi.fn() }));
vi.mock('@/app/golf/actions/teams', () => ({ acceptJoinRequest: vi.fn(), rejectJoinRequest: vi.fn() }));

import type { ChRosterPlayer } from '../../../data/roster';
import type { ChTeammate } from '../../../data/roster-player';
import { setIntent } from '@/app/golf/actions/v3/intent';
import { coachPlayerHref } from '../../../data/coachhelm-views-shape';
import { PREVIEW_PLAYER_ROSTER, PREVIEW_ROSTER } from '../../../preview/fixtures-roster';
import { ToastProvider } from '../../../ui/Toast';
import { CLASS_NOT_SET, leaderPicks } from '../format';
import { RosterLeaders } from '../RosterLeaders';
import { RosterPeek } from '../RosterPeek';
import { RosterProfileCrh } from '../RosterProfileCrh';
import { RosterTeamCard } from '../RosterTeamCard';
import { sortTeammates } from '../team';
import { TeamRosterPhoneCrh } from '../TeamRosterPhoneCrh';

afterEach(cleanup);
const CLOCK = { tz: 'America/New_York', day: '2026-12-23' };
const ROUND = '10000000-0000-4000-8000-000000000001';
const p = (name: string, over: Partial<ChRosterPlayer> = {}): ChRosterPlayer => ({
  ...PREVIEW_ROSTER.players[0]!,
  id: name.toLowerCase().replace(' ', '-'),
  name,
  firstName: name.split(' ')[0]!,
  lastName: name.split(' ')[1] ?? null,
  availability: 'available',
  attention: null,
  coachNote: null,
  ...over,
});
const wrap = (node: ReactNode) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>{node}</ToastProvider>
  </LazyMotion>
);
const availability = { set: vi.fn(), pending: false, note: { onSaved: vi.fn() } };
const helm = { status: 'on' as const, byPlayer: {} };
const peek = (player: ChRosterPlayer) => render(wrap(<RosterPeek p={player} notesLocked={false} onClose={vi.fn()} onNoteSaved={vi.fn()} availability={availability} helm={helm} clock={CLOCK} />));
const profile = (player: ChRosterPlayer, over: { statsError?: boolean; onRetry?: () => void } = {}) =>
  render(wrap(<RosterProfileCrh p={player} notesLocked={false} statsError={over.statsError ?? false} onRetry={over.onRetry ?? vi.fn()} onNoteSaved={vi.fn()} availability={availability} helm={helm} clock={CLOCK} sgVs="vs Tour" onNoteDirty={vi.fn()} />));

describe('REC-C37 Prep a one-on-one', () => {
  it('opens the same CoachHelm page from the panel and near the top of the phone profile', () => {
    const ada = p('Ada Sample');
    const href = coachPlayerHref('deep-dive', ada.id);
    peek(ada);
    expect(screen.getByRole('link', { name: 'Prep a one-on-one' }).getAttribute('href')).toBe(href);
    cleanup();
    const { container } = profile(ada);
    const link = screen.getByRole('link', { name: 'Prep a one-on-one' });
    expect(link.getAttribute('href')).toBe(href);
    expect(container.querySelector('.ch-rsx-head')!.contains(link)).toBe(true);
  });
});

describe('REC-C39 players level at the figure shown share the card', () => {
  const ada = p('Ada Sample', { avg: 74.02, rounds: 5, trend: [80, 80, 80] });
  const bo = p('Bo Carter', { avg: 73.98, rounds: 5, trend: [79, 79, 79] });
  const cy = p('Cy Young', { avg: 79, rounds: 5, trend: [78, 78, 78] });
  it('names both in last name order whichever way they load, and neither takes another card', () => {
    for (const list of [[ada, bo, cy], [cy, bo, ada]]) {
      const picks = leaderPicks(list);
      expect(picks.map((x) => [x.kind, x.tied.map((t) => t.name)])).toEqual([
        ['low', ['Bo Carter', 'Ada Sample']],
        ['heater', ['Cy Young']],
      ]);
    }
    render(<RosterLeaders players={[ada, bo, cy]} statsError={false} clock={CLOCK} onOpen={vi.fn()} />);
    const card = screen.getByRole('button', { name: /Lowest average/ });
    expect(card.textContent).toContain('T1');
    expect(card.textContent).toContain('Bo Carter and Ada Sample');
  });
});

describe('REC-C40 the panel holds the notes the phone profile holds', () => {
  it('shows the coach’s note, and why an injured player is out, with its day and who can read each', () => {
    peek(p('Ada Sample', { coachNote: 'Ask about the new driver', availability: 'injured', availabilityUpdated: '2026-12-01T15:00:00Z', availabilityCoachNote: 'Left wrist' }));
    expect((screen.getByLabelText(/Coach’s note/) as HTMLTextAreaElement).value).toBe('Ask about the new driver');
    expect(screen.getByText('Only you see this')).toBeTruthy();
    expect((screen.getByLabelText(/^Why/) as HTMLTextAreaElement).value).toBe('Left wrist');
    expect(screen.getByText('Only coaches on this team see this · injured since Dec 1')).toBeTruthy();
  });
  it('an available player has no Why', () => {
    peek(p('Ada Sample'));
    expect(screen.queryByLabelText(/^Why/)).toBeNull();
  });
});

describe('a note that arrives with the field open (second read of #3231, B1)', () => {
  const real = p('Ada Sample', { coachNote: 'Real note' });
  const unread = p('Ada Sample', { coachNote: null });
  const panel = (player: ChRosterPlayer, locked: boolean) =>
    wrap(<RosterPeek p={player} notesLocked={locked} onClose={vi.fn()} onNoteSaved={vi.fn()} availability={availability} helm={helm} clock={CLOCK} />);
  const phone = (player: ChRosterPlayer, locked: boolean) =>
    wrap(<RosterProfileCrh p={player} notesLocked={locked} statsError={false} onRetry={vi.fn()} onNoteSaved={vi.fn()} availability={availability} helm={helm} clock={CLOCK} sgVs="vs Tour" onNoteDirty={vi.fn()} />);
  const field = () => screen.getByLabelText(/Coach’s note/) as HTMLTextAreaElement;

  it.each([['the desktop panel', panel], ['the phone profile', phone]])('%s: a retry that brings the real note shows it, so what is typed adds to it', (_where, draw) => {
    vi.mocked(setIntent).mockClear().mockResolvedValue({ ok: true } as never);
    const { rerender } = render(draw(unread, true));
    expect([field().readOnly, field().value]).toEqual([true, '']);
    rerender(draw(real, false));
    expect([field().readOnly, field().value]).toEqual([false, 'Real note']);
    fireEvent.blur(field());
    expect(setIntent).not.toHaveBeenCalled();
    fireEvent.change(field(), { target: { value: `${field().value}. New line` } });
    fireEvent.blur(field());
    expect(setIntent).toHaveBeenCalledWith({ player_id: real.id, notes: 'Real note. New line' });
  });

  it('text being typed is kept when the page reads again', () => {
    const { rerender } = render(panel(real, false));
    fireEvent.change(field(), { target: { value: 'Real note, half typed' } });
    rerender(panel(p('Ada Sample', { coachNote: 'Changed elsewhere' }), false));
    expect(field().value).toBe('Real note, half typed');
  });

  it('the shared Why takes a newer reason when nobody is typing in it', () => {
    const out = (note: string) => p('Ada Sample', { availability: 'injured', availabilityUpdated: '2026-12-01T15:00:00Z', availabilityCoachNote: note });
    const { rerender } = render(panel(out('Left wrist'), false));
    rerender(panel(out('Left wrist, back in January'), false));
    expect((screen.getByLabelText(/^Why/) as HTMLTextAreaElement).value).toBe('Left wrist, back in January');
  });
});

describe('REC-C44 a recent round opens its round', () => {
  it('links the course to the round', () => {
    profile(p('Ada Sample', { recent: [{ id: ROUND, course: 'Sample Links', date: 'Dec 1', score: 74, toPar: 2 }] }));
    expect(screen.getByRole('link', { name: 'Sample Links' }).getAttribute('href')).toBe(`/golf/dashboard/rounds/${ROUND}`);
  });
});

describe('REC-C45 one count, and only the classes with somebody in them', () => {
  it('a team of eight with one freshman says 8 once and only 1 Freshman', () => {
    const players = Array.from({ length: 8 }, (_, i) => ({ gradYear: i === 0 ? 2030 : null }));
    const { container } = render(<RosterTeamCard viewer="player" season="2026–27" players={players} clock={CLOCK} />);
    expect(container.textContent!.match(/8/g)).toHaveLength(1);
    expect(container.querySelector('.ch-rs-mix__lg')!.textContent).toMatch(/^1 Freshman7 not set$/);
  });
});

describe('REC-C46 the classes in order, and one wording for none', () => {
  it('this season’s classes first, then the far one, then the past one, then none', () => {
    const years = [2026, null, 2031, 2030, 2027];
    const list = years.map((gradYear, i) => ({ id: `${i}`, name: `P ${i}`, gradYear })) as ChTeammate[];
    expect(sortTeammates(list, 'class', CLOCK).map((x) => x.gradYear)).toEqual([2027, 2030, 2031, 2026, null]);
  });
  it('a teammate with no class year says so', () => {
    render(<TeamRosterPhoneCrh data={{ ...PREVIEW_PLAYER_ROSTER, players: PREVIEW_PLAYER_ROSTER.players.map((x) => ({ ...x, gradYear: null })) }} onRetry={vi.fn()} />);
    expect(screen.getAllByText(CLASS_NOT_SET)).toHaveLength(PREVIEW_PLAYER_ROSTER.players.length);
  });
});

describe('REC-C47 the coaches stand on their own', () => {
  it('players who didn’t load leave the coaches; coaches who didn’t load say so and can be tried again', () => {
    const onRetry = vi.fn();
    render(<TeamRosterPhoneCrh data={{ ...PREVIEW_PLAYER_ROSTER, players: [], playersError: true }} onRetry={onRetry} />);
    expect(screen.getByRole('heading', { name: 'Coaches' })).toBeTruthy();
    expect(screen.getByText('Maya Reyes')).toBeTruthy();
    cleanup();
    render(<TeamRosterPhoneCrh data={{ ...PREVIEW_PLAYER_ROSTER, coaches: null }} onRetry={onRetry} />);
    const card = screen.getByRole('heading', { name: 'Coaches' }).closest('.ch-surface') as HTMLElement;
    expect(card.textContent).toContain('Coaches didn’t load');
    fireEvent.click(within(card).getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('EAR-C49 season stats that didn’t load can be tried again', () => {
  it('reads the roster again', () => {
    const onRetry = vi.fn();
    profile(p('Ada Sample'), { statsError: true, onRetry });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
