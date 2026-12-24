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

  it('Arizona is its own choice, an hour behind Mountain in summer (settings-40)', () => {
    expect(zoneOptions('').map((o) => o.label)).toContain('Arizona');
    const hour = (zone: string, at: string) => Number(new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', hourCycle: 'h23' }).format(new Date(at)));
    expect(hour('America/Denver', '2027-07-15T18:00:00Z') - hour('America/Phoenix', '2027-07-15T18:00:00Z')).toBe(1);
    expect(hour('America/Denver', '2027-01-15T18:00:00Z') - hour('America/Phoenix', '2027-01-15T18:00:00Z')).toBe(0);
  });

  it('a picker always lists the zone in use', () => {
    expect(zoneOptions('America/Denver')).toHaveLength(7);
    expect(zoneOptions('America/Puerto_Rico').at(-1)).toEqual({ value: 'America/Puerto_Rico', label: 'Puerto Rico' });
    expect(zoneLabel('America/Denver')).toBe('Mountain (MT)');
  });
});
