import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Team rounds, RD-004 step 7: the preview states that need their own read (A-18 events failure, nomatch, one, long, WD). */
vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../lib/use-phone', () => ({ useChPhone: () => false }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/rounds' }));

import './dialog-polyfill';
import type { ChTeamRounds } from '../data/team-rounds-shape';
import { previewTeamRounds } from '../preview/fixtures-team-rounds';
import { CrumbProvider } from '../shell/crumbs';
import { PhoneChromeProvider } from '../shell/phone-chrome';
import { ToastProvider } from '../ui/Toast';
import { EventBoard } from '../screens/rounds/EventBoard';
import { TeamRounds, teamRoundsLinks } from '../screens/rounds/TeamRounds';

const show = (data: ChTeamRounds, initial?: Parameters<typeof TeamRounds>[0]['initial']) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <CrumbProvider>
          <PhoneChromeProvider>
            <div className="ch-root" data-ui="clubhouse">
              <TeamRounds data={data} teamId="t1" initial={initial} />
            </div>
          </PhoneChromeProvider>
        </CrumbProvider>
      </ToastProvider>
    </LazyMotion>,
  );

const tab = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));

beforeEach(() => sessionStorage.clear());
afterEach(cleanup);

describe('A-18 · the events read fails', () => {
  it('shows CH-11221 with a retry on Events, and Practice and All still work', async () => {
    show(previewTeamRounds('eventserror'));
    expect(document.querySelector('[data-ch-code="CH-11221"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: /try again/i })).toBeTruthy();
    tab('Practice');
    expect(document.querySelector('[data-ch-code="CH-11929"]')).not.toBeNull();
    // A tab change is a swap: the old tab fades where it stood (aria-hidden, inert) before it goes.
    await waitFor(() => expect(screen.queryByText('The team’s rounds didn’t load')).toBeNull());
    tab('All');
    await waitFor(() => expect(screen.queryByText('The team’s rounds didn’t load')).toBeNull());
    expect(screen.getByRole('radio', { name: 'Events' })).toBeTruthy();
    tab('Events');
    expect(document.querySelector('[data-ch-code="CH-11221"]')).not.toBeNull();
  });
});

describe('A-18 · with a search or a player, Events still says it failed', () => {
  it.each([{ q: 'Fall Finale' }, { player: 'theo' }])('%o', (initial) => {
    show(previewTeamRounds('eventserror'), initial);
    expect(document.querySelector('[data-ch-code="CH-11221"]')).not.toBeNull();
    expect(document.querySelector('[data-ch-code="CH-11321"]')).toBeNull();
  });
});

describe('nomatch · a search that finds nothing', () => {
  it('Events says so in the design’s words with a Clear all filters', () => {
    show(previewTeamRounds('loaded'), { q: 'Brenden' });
    expect(screen.getByText('No rounds for “Brenden”')).toBeTruthy();
    expect(screen.getByText('Check the spelling, or search part of a name or course.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Clear all filters' }).length).toBeGreaterThan(0);
  });

  it('All keeps CH-11321 and its own wording', () => {
    show(previewTeamRounds('loaded'), { q: 'Brenden', view: 'all' });
    expect(document.querySelector('[data-ch-code="CH-11321"]')).not.toBeNull();
    expect(screen.getByText('Check the spelling, or search part of a name or course.')).toBeTruthy();
  });

  it('All offers Clear all filters too, and it brings every round back', () => {
    show(previewTeamRounds('loaded'), { q: 'Brenden', view: 'all' });
    fireEvent.click(screen.getByRole('button', { name: 'Clear all filters' }));
    expect(document.querySelector('[data-ch-code="CH-11321"]')).toBeNull();
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('');
    // Pressed from the keyboard, the button that goes hands its focus to the search.
    expect(document.activeElement).toBe(screen.getByRole('searchbox'));
  });

  it('Export keeps its place, off, so the search box never moves while a coach types', () => {
    show(previewTeamRounds('loaded'), { q: 'Brenden' });
    const key = document.querySelector('.ch-trl-export')!;
    expect(key.querySelector('[data-ctl="CTL-P011-024"]')).not.toBeNull();
    expect(key.hasAttribute('inert')).toBe(true);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
    expect(document.querySelector('.ch-trl-export')!.hasAttribute('inert')).toBe(false);
  });
});

describe('one · a single event this season', () => {
  it('is one plain board, not the green feature, with the first-event footnote', () => {
    show(previewTeamRounds('one'));
    expect(document.querySelectorAll('.ch-trb-board')).toHaveLength(1);
    expect(document.querySelector('.ch-trb-feat')).toBeNull();
    expect(screen.queryByText(/^Latest event/)).toBeNull();
    expect(screen.getByText('The first round of the season. Boards fill in as the team plays.')).toBeTruthy();
  });
});

describe('long · long names and many rounds', () => {
  it('keeps long player names in their own cells (ellipsis is CSS) and never widens the page', () => {
    show(previewTeamRounds('long'));
    expect(screen.getAllByText('Alexander Montgomery-Whitfield').length).toBeGreaterThan(0);
    expect(screen.getByText('Springfield Intercollegiate Invitational presented by Carolina Turf')).toBeTruthy();
  });

  it('draws a column for each round of a 4-round event, and folds the rows at 5 or more', () => {
    const e = previewTeamRounds('loaded').events.find((x) => x.name === 'Pinehurst qualifier')!;
    const four = { ...e, roundsPlanned: 4 };
    const { unmount } = render(
      <LazyMotion features={domAnimation}>
        <div className="ch-root ch-trd" data-ui="clubhouse">
          <EventBoard event={four} rowHref={teamRoundsLinks.review} />
        </div>
      </LazyMotion>,
    );
    expect(screen.getByText('R4')).toBeTruthy();
    expect(document.querySelector('.ch-trb-board.is-fold')).toBeNull();
    unmount();
    const five = { ...e, roundsPlanned: 5 };
    render(
      <LazyMotion features={domAnimation}>
        <div className="ch-root ch-trd" data-ui="clubhouse">
          <EventBoard event={five} rowHref={teamRoundsLinks.review} />
        </div>
      </LazyMotion>,
    );
    expect(screen.getByText('R5')).toBeTruthy();
    expect(document.querySelector('.ch-trb-board.is-fold')).not.toBeNull();
  });
});

describe('wd · a withdrawal and a search that keeps some players', () => {
  it('adds the WD footnote to the board, and “Showing N of M” when a search keeps some players', () => {
    show(previewTeamRounds('wd'));
    expect(screen.getByText('WD: withdrew during round 2, not ranked.')).toBeTruthy();
    cleanup();
    const e = previewTeamRounds('loaded').events[0]!;
    render(
      <LazyMotion features={domAnimation}>
        <EventBoard event={e} filter={new Set(e.board.slice(0, 2).map((b) => b.playerId))} rowHref={teamRoundsLinks.review} />
      </LazyMotion>,
    );
    expect(screen.getByText(`Showing 2 of ${e.board.length}`)).toBeTruthy();
  });

  // Approved design A (31 Dec 2026): a search on Events lists the rounds it leaves in one card.
  it('a search on Events lists the matching rounds of the season, named by the words searched', () => {
    const data = previewTeamRounds('loaded');
    show(data, { q: 'springfield' });
    expect(screen.getByRole('heading', { name: 'Rounds for “springfield”' })).toBeTruthy();
    const want = data.rounds.list.filter((r) => r.date >= data.seasonStart && (/springfield/i.test(r.course) || /springfield/i.test(r.event?.name ?? '')));
    expect(want.length).toBeGreaterThan(0);
    expect(document.querySelectorAll('[role="table"] a.ch-trd-open')).toHaveLength(want.length);
    expect(document.querySelector('.ch-trl-book .ch-trl-sub')!.textContent).toBe(`${want.length} posted since August 1`);
  });
});
