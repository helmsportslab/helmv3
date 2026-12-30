import { describe, expect, it } from 'vitest';
import { versionDrills } from '@/lib/coachhelm/v3/practice-plan/lifecycle';
import { playerDrill } from '../player-drill';

/** PRAC-C4: a player opens the drill as the coach published it. The card is stored JSON, so anything odd in it is left out, never shown. */
const frozen = (card: Record<string, unknown>) => versionDrills({ drills: { 'team:d1': { src: 'team', name: 'Clock drill', ...card } } })!['team:d1']!;

describe('the drill a player sees on a stop', () => {
  it('a frozen drill with a set-up and a diagram returns both, with all it needs to be done', () => {
    const d = playerDrill(
      frozen({ area: 'putting', minutes: 20, setup: ' Eight balls round the hole ', goal: 'Make all eight', levels: { par: '5', birdie: '7' }, equipment: [{ item: 'Tees', qty: 8 }], scoring: [{ label: 'Holed', points: 1 }], diagram: 'gate', mediaUrl: 'https://video.example.com/clock' }),
    );
    expect(d).toEqual({
      name: 'Clock drill',
      goal: 'Make all eight',
      more: { line: 'Putting · 20 min', setup: 'Eight balls round the hole', levels: 'Par 5 · Birdie 7', equipment: [{ item: 'Tees', qty: 8 }], scoring: [{ label: 'Holed', points: 1 }], diagram: 'gate', mediaUrl: 'https://video.example.com/clock' },
    });
  });
  it('a drill with only a name and a goal has nothing more to open', () => {
    expect(playerDrill(frozen({ area: 'course', minutes: 20, setup: '', goal: 'Two putts or better', levels: {}, equipment: [], scoring: null, diagram: 'auto', mediaUrl: null }))).toEqual({ name: 'Clock drill', goal: 'Two putts or better' });
  });
  it('a diagram picked by area alone is no set-up: it comes with one, never on its own', () => {
    expect(playerDrill(frozen({ area: 'putting', diagram: 'auto' })).more).toBeUndefined();
    expect(playerDrill(frozen({ area: 'putting', diagram: 'auto', setup: 'Eight balls' })).more?.diagram).toBe('rings');
    expect(playerDrill(frozen({ area: 'putting', diagram: 'ladder' })).more?.diagram).toBe('ladder');
  });
  it('leaves out a link that is not https, and any part that is not what it should be', () => {
    for (const mediaUrl of ['javascript:alert(1)', 'http://video.example.com', 'not a link', 4]) expect(playerDrill(frozen({ setup: 'x', mediaUrl })).more?.mediaUrl).toBeNull();
    const d = playerDrill(frozen({ setup: 'x', diagram: 'circus', equipment: [{ item: 'Tees', qty: 'many' }, { qty: 2 }, 'Cones', { item: 'Rope', qty: 1 }], scoring: [{ label: 'Holed' }, { label: 'In', points: 2 }], levels: 'hard' }));
    expect(d.more).toMatchObject({ diagram: 'none', equipment: [{ item: 'Rope', qty: 1 }], scoring: [{ label: 'In', points: 2 }], levels: null });
  });
  it('a library drill carries its set-up and its minutes', () => {
    const card = versionDrills({ drills: { 'lib:l1': { src: 'lib', name: 'Ladder', category: 'short_game', minutes: 15, setup: 'Five tees', diagram: 'auto' } } })!['lib:l1']!;
    expect(playerDrill(card)).toMatchObject({ name: 'Ladder', goal: null, more: { setup: 'Five tees', line: expect.stringContaining('15 min') } });
  });
});
