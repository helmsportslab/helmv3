import { describe, expect, it } from 'vitest';
import { askSlashCommands, matchSlash, slashQuery } from '../coachhelm-slash';

const names = (o: Parameters<typeof askSlashCommands>[0]) => askSlashCommands(o).map((c) => c.command);

describe('Ask slash commands', () => {
  it('lists all four for a coach', () => {
    expect(names({ player: false })).toEqual(['/plan', '/lineup', '/recap', '/compare']);
  });
  it('gives a player /recap alone (CP-55)', () => {
    expect(names({ player: true })).toEqual(['/recap']);
  });
  it('reads a command only when it is the whole text', () => {
    expect(slashQuery('/')).toBe('');
    expect(slashQuery('/Pl')).toBe('pl');
    expect(slashQuery('and/or')).toBeNull();
    expect(slashQuery('/plan for Tuesday')).toBeNull();
  });
  it('narrows by what is typed', () => {
    const all = askSlashCommands({ player: false });
    expect(matchSlash(all, 'l').map((c) => c.command)).toEqual(['/lineup']);
    expect(matchSlash(all, 'zzz')).toEqual([]);
  });
});
