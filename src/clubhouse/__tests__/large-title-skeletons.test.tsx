import { cleanup, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ClassesSkeleton } from '../screens/classes/ClassesSkeleton';
import { CoachHelmSkeleton } from '../screens/coachhelm/CoachHelmSkeleton';
import { HubSkeleton } from '../screens/hub/HubSkeleton';
import { QualifiersSkeleton } from '../screens/qualifiers/QualifiersSkeleton';
import { RecruitingSkeleton } from '../screens/recruiting/RecruitingSkeleton';
import { RosterSkeleton } from '../screens/roster/RosterSkeleton';
import { RoundsSkeleton } from '../screens/rounds/RoundsSkeleton';
import { TeamRoundsSkeleton } from '../screens/rounds/TeamRoundsSkeleton';
import { SettingsSkeleton } from '../screens/settings/SettingsSkeleton';

/**
 * B10.2 / CONS-13, owner decision 4 (2026-10-24): every phone section root draws the one large title, and its loading
 * skeleton draws the same title block, so the bar's title stays hidden from the skeleton to the page and nothing jumps
 * as the page lands. One case per section root's route skeleton (the one its loading.tsx mounts).
 *
 * Not listed, on purpose (shell/large-title.tsx): Home, whose green hero is its own head, and Calendar, whose month is
 * the content's heading, not the page's name. Both keep the bar's title. (Owner question: decision 4 says "every phone
 * section root"; the exclusion predates it.)
 *
 * Messages left this list on 2026-11-07 (Messages v2, MSG-102 and MSG-112): its phone inbox has no large title, so its
 * route skeleton has none either; screens/messages/__tests__/inbox-skeleton.test.tsx pins its shape instead.
 *
 * Rounds left it on 2026-12-31 (approved design A, Masthead): its title stands in the green masthead (RoundsHead), and the
 * bar takes it over with the scroll. Its two skeletons draw that same masthead, which the second block below pins.
 */
const ROOTS: ReadonlyArray<[string, () => ReactElement]> = [
  ['CoachHelm (coach)', () => <CoachHelmSkeleton view="coach" />],
  ['CoachHelm (player)', () => <CoachHelmSkeleton view="player" />],
  ['Team Hub', () => <HubSkeleton />],
  ['Roster', () => <RosterSkeleton />],
  ['Qualifiers', () => <QualifiersSkeleton />],
  ['Recruiting', () => <RecruitingSkeleton />],
  ['Classes', () => <ClassesSkeleton />],
  ['Settings', () => <SettingsSkeleton />],
];

describe('phone section-root skeletons draw the large title (owner decision 4, CONS-13)', () => {
  const real = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = real;
    cleanup();
  });

  it.each(ROOTS)('%s', (_name, skeleton) => {
    const { container } = render(skeleton());
    const titles = container.querySelectorAll('[data-ch-large-title]');
    expect(titles.length).toBe(1);
    // The skeleton's block, never a real heading: the page's own title arrives with the page.
    expect(titles[0]!.classList.contains('ch-large-title')).toBe(true);
    expect(titles[0]!.getAttribute('aria-hidden')).toBe('true');
  });

  it.each([
    ['Rounds (player)', () => <RoundsSkeleton />, 'Rounds'],
    ['Rounds (coach)', () => <TeamRoundsSkeleton />, 'This season'],
  ] as ReadonlyArray<[string, () => ReactElement, string]>)('%s: the title is the masthead’s own, once, and it is the page’s real one', (_name, skeleton, title) => {
    const { container } = render(skeleton());
    expect(container.querySelector('[data-ch-large-title]')).toBeNull();
    expect([...container.querySelectorAll('h1')].map((h) => h.textContent)).toEqual([title]);
    expect(container.querySelector('main > .ch-rf[aria-busy="true"] h1.ch-rf__t')).not.toBeNull();
  });
});
