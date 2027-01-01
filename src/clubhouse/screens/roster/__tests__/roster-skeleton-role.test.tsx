import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ClubhouseMarker } from '../../../shell/context';
import { RosterSkeleton } from '../RosterSkeleton';

afterEach(cleanup);

/**
 * Roster in waiting takes the reader's own desktop page. A player's is TeamRoster: the head with no actions, the team's
 * coaches, the toolbar and the teammates' list (#2955 retired the face cards); nothing of the coach's page (Export, Invite players, Where the team sits). A
 * coach's keeps its head with the two actions.
 */
describe('RosterSkeleton by role', () => {
  it('CH-3401 a player: the head with no actions, then the team’s coaches, the toolbar and the teammates’ list', () => {
    const shellRole = 'player' as const;
    const { container } = render(
      <ClubhouseMarker role={shellRole}>
        <RosterSkeleton />
      </ClubhouseMarker>,
    );
    const desk = container.querySelector('main[data-ch-code="CH-3401"] > .ch-rs-skel-desk')!;
    expect([...desk.children].map((c) => c.className)).toEqual(['ch-rs-head', 'ch-rs-ptop', 'ch-rs-bar', 'ch-rs-list ch-rs-list--team ch-sheet']);
    // More detail (Nick, 1 Jan 2027): the season card beside the coaches, as the loaded page draws them.
    expect([...desk.querySelector('.ch-rs-ptop')!.children].map((c) => c.className)).toEqual(['ch-rs-tcard ch-rs-tcard--skel is-player', 'ch-rs-list ch-rs-list--team ch-rs-coaches ch-sheet']);
    // Nothing the coach's page has.
    expect(container.querySelector('.ch-rs-head__act')).toBeNull();
    expect(container.querySelector('.ch-rs-sp')).toBeNull();
    expect(container.querySelector('.ch-rs-top, .ch-rs-body')).toBeNull();
    expect(desk.querySelector('.ch-rs-head')!.children).toHaveLength(1);
    expect(desk.querySelectorAll('.ch-rs-coaches > .ch-rs-row:not(.ch-rs-row--head)')).toHaveLength(2);
    const teammates = desk.querySelector('.ch-rs-list--team:not(.ch-rs-coaches)')!;
    expect(teammates.querySelectorAll('.ch-rs-row:not(.ch-rs-row--head)')).toHaveLength(6);
    expect(desk.querySelector('.ch-rs-faces, .ch-rs-face')).toBeNull();
    // The phone's list is the player's Players.
    expect(container.querySelector('.ch-surface__title')!.textContent).toBe('Players');
  });

  it('CH-3401 a coach: the head keeps its two actions, and the team card, leaders and table beside the player follow', () => {
    const shellRole = 'coach' as const;
    const { container } = render(
      <ClubhouseMarker role={shellRole}>
        <RosterSkeleton />
      </ClubhouseMarker>,
    );
    expect(container.querySelectorAll('.ch-rs-head__act > .ch-skel')).toHaveLength(2);
    expect(container.querySelector('.ch-rs-top')).not.toBeNull();
    expect(container.querySelector('.ch-rs-coaches, .ch-rs-list--team')).toBeNull();
    expect(container.querySelector('.ch-surface__title')!.textContent).toBe('Can play');
  });
});

describe('REC-C36 · the player’s desktop tables fill the page on one set of columns', () => {
  const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/roster.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1]!.trim(), body: m[2]! }));
  const player = rules.filter((r) => /ch-rs-list--team|ch-rs-coaches/.test(r.sel));

  it('no width limit, and one columns rule that the heads, the players and the coaches share', () => {
    expect(player.filter((r) => /max-width/.test(r.body))).toEqual([]);
    expect(player.filter((r) => /grid-template-columns/.test(r.body)).map((r) => r.sel)).toEqual(['.ch-rs-list--team .ch-rs-row']);
  });
});
