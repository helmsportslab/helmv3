import { describe, expect, it } from 'vitest';
import { sameClock, zoneForTeam, zoneLabel, zoneOptions } from '../team-zone-options';

describe('the zone a team starts in', () => {
  it.each([
    ['America/Denver', 'America/Denver'],
    ['America/Boise', 'America/Denver'],
    ['America/Detroit', 'America/New_York'],
    ['America/Phoenix', 'America/Phoenix'],
    ['Europe/London', 'Europe/London'],
    ['UTC', 'America/New_York'],
    ['Etc/GMT+5', 'America/New_York'],
    ['not a zone', 'America/New_York'],
    [undefined, 'America/New_York'],
  ])('%s starts the team in %s', (device, team) => {
    expect(zoneForTeam(device)).toBe(team);
  });

  it('tells a zone that only matches in winter from one that always does', () => {
    expect(sameClock('America/Denver', 'America/Phoenix')).toBe(false);
    expect(sameClock('America/New_York', 'America/Detroit')).toBe(true);
  });

  it('a picker always lists the zone in use', () => {
    expect(zoneOptions('America/Denver')).toHaveLength(6);
    expect(zoneOptions('America/Phoenix').at(-1)).toEqual({ value: 'America/Phoenix', label: 'Phoenix' });
    expect(zoneLabel('America/Denver')).toBe('Mountain (MT)');
  });
});
