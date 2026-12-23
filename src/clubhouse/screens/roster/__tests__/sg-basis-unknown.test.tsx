import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/roster' }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false }) }));
vi.mock('@/app/golf/actions/team-management', () => ({ updatePlayerStatus: vi.fn(), setPlayerAvailability: vi.fn(), setPlayerAvailabilityCoachNote: vi.fn() }));
vi.mock('@/app/golf/actions/v3/intent', () => ({ setIntent: vi.fn() }));
vi.mock('@/app/golf/actions/roster', () => ({ removePlayerFromTeam: vi.fn() }));
vi.mock('@/app/golf/actions/teams', () => ({ acceptJoinRequest: vi.fn(), rejectJoinRequest: vi.fn(), getTeamJoinRequests: vi.fn() }));

import type { ChRoster, ChRosterPlayer } from '../../../data/roster';
import { PREVIEW_ROSTER } from '../../../preview/fixtures-roster';
import { ToastProvider } from '../../../ui/Toast';
import { Roster } from '../Roster';
import { RosterPeek } from '../RosterPeek';
import { RosterRowCrh } from '../RosterPhoneCrh';
import { RosterProfileCrh } from '../RosterProfileCrh';

/*
 * S10 (stats audit 2026-12-02, Codex on PR #2719): when the measured-shots read fails, the roster's strokes gained keeps every
 * stored value, scorecard estimates included, so the loader sets `sgBasisUnknown`. The cards said so; the desk's table (its
 * default view), the panel beside it, and the phone's rows and profile drew the figure as an ordinary measured one.
 */

afterEach(cleanup);
beforeEach(() => localStorage.clear());

const CLOCK = { tz: 'America/New_York', day: '2026-12-02' };
const cole: ChRosterPlayer = { ...PREVIEW_ROSTER.players[0]!, sgPerRound: -2.4, sgWindow: null };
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
const roster = (unknown: boolean): ChRoster => ({ ...PREVIEW_ROSTER, players: [cole, ...PREVIEW_ROSTER.players.slice(1)], ...(unknown ? { sgBasisUnknown: true as const } : {}) });
const peekSg = (container: HTMLElement) => [...container.querySelectorAll('.ch-rs-peek__figs > div')].find((d) => d.querySelector('dt')?.textContent === 'Strokes gained')!;
const profileSg = (container: HTMLElement) => [...container.querySelectorAll('.ch-rsx-figs > div')].find((d) => d.querySelector('dt')?.textContent === 'Strokes gained')!;

describe('S10 the roster says when its strokes gained basis is unknown', () => {
  it('the desk table (the default view) says it once, in the page caption beside the baseline line', () => {
    const { container } = render(wrap(<Roster data={roster(true)} />));
    const caption = container.querySelector('.ch-rs-head p')!;
    expect(caption.querySelector('.ch-badge')?.textContent).toBe('SG basis unknown');
    cleanup();
    const known = render(wrap(<Roster data={roster(false)} />));
    expect(known.container.textContent).not.toContain('SG basis unknown');
  });

  it('the panel beside the table qualifies its strokes gained figure', () => {
    const { container } = render(wrap(<RosterPeek p={cole} notesLocked={false} onClose={vi.fn()} onNoteSaved={vi.fn()} availability={availability} helm={{ status: 'off' }} clock={CLOCK} sgBasisUnknown />));
    expect(peekSg(container).textContent).toContain('SG basis unknown');
  });

  it('the panel says nothing when the read held, or when there is no figure to qualify', () => {
    const known = render(wrap(<RosterPeek p={cole} notesLocked={false} onClose={vi.fn()} onNoteSaved={vi.fn()} availability={availability} helm={{ status: 'off' }} clock={CLOCK} />));
    expect(known.container.textContent).not.toContain('SG basis unknown');
    cleanup();
    const none = render(wrap(<RosterPeek p={{ ...cole, sgPerRound: null }} notesLocked={false} onClose={vi.fn()} onNoteSaved={vi.fn()} availability={availability} helm={{ status: 'off' }} clock={CLOCK} sgBasisUnknown />));
    expect(none.container.textContent).not.toContain('SG basis unknown');
  });

  it('a phone row sorted by SG says it in its caption and in its name', () => {
    const { container, getByRole } = render(<RosterRowCrh p={cole} statsError={false} sgBasisUnknown sort="sg" mean={74} clock={CLOCK} onOpen={() => {}} />);
    expect(container.querySelector('.ch-rsx-row__v')?.textContent).toContain('SG basis unknown');
    expect(getByRole('button').textContent).toMatch(/strokes gained −2\.4 a round, SG basis unknown/);
    cleanup();
    const known = render(<RosterRowCrh p={cole} statsError={false} sort="sg" mean={74} clock={CLOCK} onOpen={() => {}} />);
    expect(known.container.querySelector('.ch-rsx-row__v')?.textContent).toContain('SG a round');
    expect(known.container.textContent).not.toContain('SG basis unknown');
  });

  it('the phone profile qualifies strokes gained inside "This season"', () => {
    const props = { p: cole, notesLocked: false, statsError: false, onRetry: vi.fn(), onNoteSaved: vi.fn(), availability, helm: { status: 'off' as const }, clock: CLOCK, sgVs: 'vs Tour', onNoteDirty: vi.fn() };
    const { container } = render(wrap(<RosterProfileCrh {...props} sgBasisUnknown />));
    expect(profileSg(container).textContent).toContain('SG basis unknown');
    cleanup();
    const known = render(wrap(<RosterProfileCrh {...props} />));
    expect(profileSg(known.container).textContent).not.toContain('SG basis unknown');
  });
});
