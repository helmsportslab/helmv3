import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }) }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false }) }));
vi.mock('@/app/golf/actions/team-management', () => ({ updatePlayerStatus: vi.fn(), setPlayerAvailability: vi.fn(), setPlayerAvailabilityCoachNote: vi.fn() }));
vi.mock('@/app/golf/actions/v3/intent', () => ({ setIntent: vi.fn() }));
vi.mock('@/app/golf/actions/roster', () => ({ removePlayerFromTeam: vi.fn() }));
vi.mock('@/app/golf/actions/teams', () => ({ acceptJoinRequest: vi.fn(), rejectJoinRequest: vi.fn(), getTeamJoinRequests: vi.fn() }));

import type { ChRosterPlayer } from '../../../data/roster';
import { PREVIEW_ROSTER } from '../../../preview/fixtures-roster';
import { ToastProvider } from '../../../ui/Toast';
import { Roster } from '../Roster';
import { RosterLeaders } from '../RosterLeaders';
import { RosterPeek } from '../RosterPeek';
import { RosterProfileCrh } from '../RosterProfileCrh';

/*
 * F-0005 (audit 2026-11-13): Cole's card read "Strokes gained −6.1 a round" beside "Rounds 2" under "over the season", and the
 * phone profile drew it in the "This season" card; the figure was his last eight rounds with strokes gained, from June and July.
 * Wherever the roster draws the figure it now names its window.
 */

afterEach(cleanup);

const CLOCK = { tz: 'America/New_York', day: '2026-11-13' };
const cole: ChRosterPlayer = { ...PREVIEW_ROSTER.players[0]!, rounds: 2, sgPerRound: -6.08, sgWindow: { n: 8, from: '2026-06-08', to: '2026-07-10' } };
const wrap = (node: React.ReactNode) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <div className="ch-root" data-ui="clubhouse">
        {node}
      </div>
    </ToastProvider>
  </LazyMotion>
);
const availability = { set: vi.fn(), pending: false };

describe('F-0005 a roster strokes gained figure names its window', () => {
  it('the phone profile names it inside the "This season" card', () => {
    const { container } = render(wrap(<RosterProfileCrh p={cole} notesLocked={false} statsError={false} onRetry={vi.fn()} onNoteSaved={vi.fn()} availability={availability} helm={{ status: 'off' }} clock={CLOCK} sgVs="vs Tour" onNoteDirty={vi.fn()} />));
    const sg = [...container.querySelectorAll('.ch-rsx-figs > div')].find((d) => d.querySelector('dt')?.textContent === 'Strokes gained')!;
    expect(within(sg as HTMLElement).getByText('Last 8 · Jun–Jul')).toBeTruthy();
    expect(sg.textContent).toContain('vs Tour');
    // EAR-C47: plain words, and the card says Season once.
    expect(sg.textContent).toContain('a round');
    const card = sg.closest('.ch-surface')!;
    expect(card.textContent!.match(/season/gi)).toHaveLength(1);
    expect(container.textContent).not.toMatch(/SG \/ round|Scoring avg/);
  });

  it('the desktop peek names it under Strokes gained', () => {
    const { container } = render(wrap(<RosterPeek p={cole} notesLocked={false} onClose={vi.fn()} onNoteSaved={vi.fn()} availability={availability} helm={{ status: 'off' }} clock={CLOCK} />));
    const sg = [...container.querySelectorAll('.ch-rs-peek__figs > div')].find((d) => d.querySelector('dt')?.textContent === 'Strokes gained')!;
    expect(sg.textContent).toContain('Last 8 · Jun–Jul');
    expect(sg.textContent).toContain('a round');
    expect(container.textContent).not.toMatch(/SG \/ round|Scoring avg/);
  });

  // #2955 retired the desk cards, which named each player's window under their bar: the desk table's SG/rd header names
  // the window for the column, and the panel beside it (above) names the player's own.
  it('the desktop table names it in the SG/rd header', () => {
    vi.mocked(window.matchMedia).mockImplementation((query: string) => ({ matches: query.includes('hover: hover'), media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList);
    const { container } = render(wrap(<Roster data={{ ...PREVIEW_ROSTER, players: [cole, ...PREVIEW_ROSTER.players.slice(1)] }} />));
    expect(container.querySelector('.ch-rs-fig, .ch-rs-face')).toBeNull();
    const head = container.querySelector('[title^="Strokes gained per round"]')!;
    expect(head.textContent).toBe('SG/rd last 10');
    expect(head.getAttribute('title')).toContain('last 10 counted rounds');
  });

  // REC-C20: the leader card said "SG a round" with no rounds named, so it read as this season's figure.
  it('the Needs a look card says how many rounds its figure covers', () => {
    const p: ChRosterPlayer = { ...cole, status: 'active', rounds: 4, attention: { tone: 'loss', text: 'Scoring up 4.0' } };
    const { container } = render(wrap(<RosterLeaders players={[{ ...PREVIEW_ROSTER.players[1]!, avg: 70, rounds: 5 }, p]} statsError={false} clock={CLOCK} onOpen={vi.fn()} />));
    expect(container.querySelector('.ch-rs-ldr__v.is-loss small')?.textContent).toBe('SG a round, last 8');
  });

  it('a player with no strokes gained draws no window', () => {
    const { container } = render(wrap(<RosterPeek p={{ ...cole, sgPerRound: null, sgWindow: null }} notesLocked={false} onClose={vi.fn()} onNoteSaved={vi.fn()} availability={availability} helm={{ status: 'off' }} clock={CLOCK} />));
    expect(container.textContent).not.toContain('Last ');
  });
});

describe('REC-C25 a handicap a player typed is not called an index', () => {
  const figure = (p: ChRosterPlayer) => {
    const { container } = render(wrap(<RosterProfileCrh p={p} notesLocked={false} statsError={false} onRetry={vi.fn()} onNoteSaved={vi.fn()} availability={availability} helm={{ status: 'off' }} clock={CLOCK} sgVs="vs Tour" onNoteDirty={vi.fn()} />));
    return [...container.querySelectorAll('.ch-rsx-figs > div')].find((d) => d.querySelector('dt')?.textContent === 'Handicap')!.textContent;
  };

  it('says it is self-reported, and says nothing more when there is none', () => {
    expect(figure({ ...cole, handicap: 2.4 })).toBe('Handicap2.4Self-reported');
    cleanup();
    expect(figure({ ...cole, handicap: null })).not.toContain('Self-reported');
  });
});
