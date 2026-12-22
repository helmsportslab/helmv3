import { describe, expect, it } from 'vitest';
import { playerFollowUps } from '../coachhelm-chat-thread';

const env = (metric_id: string) => ({ coverage: 'full', measurements: [{ metric_id, entity: { kind: 'player', id: 'p1', label: 'Cole Bennett' } }] }) as never;

describe("a player's next steps", () => {
  it('never offer a write, a teammate comparison, or a third-person name', () => {
    const coach = ['Create a focus area for Cole Bennett on putting', 'Build a putting practice for Cole Bennett', 'Compare Cole Bennett with the rest of the team'];
    const out = playerFollowUps(coach, [env('sg_putting')]);
    expect(out.length).toBeGreaterThan(0);
    for (const line of out) {
      expect(line).not.toMatch(/Create|Build|Send|Compare .* with the rest|Cole Bennett/);
    }
    expect(out).toContain('Break my putting down by distance');
  });
  it('stay empty when the answer had none', () => {
    expect(playerFollowUps([], [env('sg_putting')])).toEqual([]);
  });

  const some = ['Compare Cole Bennett with the rest of the team'];
  const stats = () => {
    const ids = ['scoring_average', 'sg_total', 'sg_putting', 'sg_approach', 'sg_tee', 'sg_around_green'];
    return { coverage: 'complete', series: [], measurements: ids.map((metric_id) => ({ metric_id, metric_label: metric_id, value: 1, entity: { kind: 'player', id: 'p1', label: 'Cole Bennett' } })) } as never;
  };

  it('each say what they are about: a player’s Ask keeps no conversation, so "this" would mean nothing to it', () => {
    for (const question of ['How is my driving?', 'How am I playing?', 'Why are my three-putts up?', '']) {
      const out = playerFollowUps(some, [stats()], question);
      expect(out.length, question).toBe(2);
      for (const line of out) expect(line, question).not.toMatch(/\bthis\b|\bthat\b|\bit\b/i);
    }
  });

  it('follow what the player asked, not whatever else the Stats page holds', () => {
    expect(playerFollowUps(some, [stats()], 'How is my driving?')).toEqual(['How does my driving compare with the Tour?', 'How has my driving changed over my last 10 rounds?']);
    expect(playerFollowUps(some, [stats()], 'Am I hitting my irons well?')[0]).toBe('How does my approach play compare with the Tour?');
    expect(playerFollowUps(some, [stats()], 'What should I do about my chipping?')[0]).toBe('How does my short game compare with the Tour?');
    // Two parts of the game, or none: the whole of it.
    expect(playerFollowUps(some, [stats()], 'Is it my driving or my putting?')[0]).toBe('How does my game compare with the Tour?');
    expect(playerFollowUps(some, [stats()], 'How am I playing?')[0]).toBe('How does my game compare with the Tour?');
    // Nothing in the question, but every figure read is about one part.
    expect(playerFollowUps(some, [env('sg_putting')], 'Where do I lose the most?')).toContain('Break my putting down by distance');
  });

  it('do not offer the breakdown the answer just gave, nor the question just asked', () => {
    const banded = { coverage: 'partial', measurements: [], series: [{ points: [{ bucket: '10 feet or less' }, { bucket: '10 to 20 feet' }, { bucket: 'Over 30 feet' }] }] } as never;
    expect(playerFollowUps(some, [banded], 'Why are my three-putts up?')).toEqual(['How does my putting compare with the Tour?', 'How has my putting changed over my last 10 rounds?']);
    expect(playerFollowUps(some, [stats()], 'How does my putting compare with the Tour?')).toEqual(['Break my putting down by distance', 'How has my putting changed over my last 10 rounds?']);
  });
});
