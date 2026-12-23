import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { shouldSendEmail } from '@/lib/notifications/email';
import { pushDeliveryKeyFor } from '@/lib/notifications/push';
import type { NotificationPreferences, NotificationType } from '@/lib/notifications/types';
import { NOTICE_SENDERS, noticeRowsFor, type NoticeRole } from '../notice-rows';

const ROLES: NoticeRole[] = ['coach', 'player'];

/** The kinds only BaseballHelm sends, through the same helpers (src/lib/notifications/index.ts). */
const BASEBALL = new Set(['watchlist_add', 'pipeline_stage_change', 'profile_view']);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' || e.name === 'baseball' ? [] : sources(p);
    return /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : [];
  });
}

/** Every kind handed to a sender by name, anywhere in the app. */
function sentKinds(): { email: Set<string>; push: Set<string> } {
  const email = new Set<string>();
  const push = new Set<string>();
  for (const file of [...sources('src/app'), ...sources('src/lib')]) {
    const text = readFileSync(file, 'utf8');
    if (!text.includes('Notification(')) continue;
    for (const m of text.matchAll(/send(Email|Push|BulkPush)Notification\(\s*'(\w+)'/g)) {
      if (!BASEBALL.has(m[2]!)) (m[1] === 'Email' ? email : push).add(m[2]!);
    }
  }
  return { email, push };
}

describe('who can get each notice (SET-C9)', () => {
  it('for each role, every switch shown has at least one sender that targets that role', () => {
    for (const role of ROLES) {
      for (const row of noticeRowsFor(role)) {
        expect(row.emailKey ?? row.pushKey, `${role} ${row.id}`).toBeTruthy();
        for (const key of [row.emailKey, row.pushKey]) {
          if (key) expect(NOTICE_SENDERS.some((s) => s.key === key && s.to.includes(role)), `${role} ${key}`).toBe(true);
        }
      }
    }
  });

  it('for each role, the switch of every sender that targets it is shown', () => {
    for (const role of ROLES) {
      const shown = new Set(noticeRowsFor(role).flatMap((r) => [r.emailKey, r.pushKey]));
      for (const s of NOTICE_SENDERS.filter((x) => x.to.includes(role))) expect(shown.has(s.key), `${role} ${s.type} by ${s.by}`).toBe(true);
    }
  });

  it('the table holds exactly the kinds the app sends, by the way it sends them', () => {
    const sent = sentKinds();
    const listed = (by: 'email' | 'push') => [...new Set(NOTICE_SENDERS.filter((s) => s.by === by).map((s) => s.type))].sort();
    expect(listed('push')).toEqual([...sent.push].sort());
    expect(listed('email')).toEqual([...sent.email].sort());
  });

  it('each switch in the table is the one its sender reads', () => {
    const all = (on: boolean) => Object.fromEntries(NOTICE_SENDERS.map((s) => [s.key, on]));
    for (const s of NOTICE_SENDERS) {
      if (s.by === 'push') expect(pushDeliveryKeyFor(s.type as NotificationType), s.type).toBe(s.key);
      else {
        const only = (on: boolean) => ({ ...all(!on), quiet_mode: false, [s.key]: on }) as unknown as NotificationPreferences;
        expect(shouldSendEmail(s.type as NotificationType, only(true)), s.type).toBe(true);
        expect(shouldSendEmail(s.type as NotificationType, only(false)), s.type).toBe(false);
      }
    }
  });

  it("a coach's finished-rounds switch moves nothing but finished rounds (settings-24)", () => {
    const rounds = NOTICE_SENDERS.find((n) => n.type === 'round_submitted')!;
    const toCoaches = NOTICE_SENDERS.filter((n) => n.to.includes('coach'));
    expect(toCoaches.filter((n) => n.key === rounds.key)).toEqual([rounds]);
    // A player's event pushes read the same key on the player's own row of the table, never the coach's.
    expect(rounds.to).toEqual(['coach']);
  });

  it('a coach is offered messages, finished rounds and CoachHelm; a player has the CoachHelm list of their own instead', () => {
    expect(noticeRowsFor('coach').map((r) => [r.label, !!r.emailKey, !!r.pushKey])).toEqual([
      ['Messages', true, true],
      ['Finished rounds', false, true],
      ['CoachHelm AI', false, true],
    ]);
    expect(noticeRowsFor('player').map((r) => [r.label, !!r.emailKey, !!r.pushKey])).toEqual([
      ['Messages', true, true],
      ['Events & reminders', true, true],
      ['Announcements', true, true],
      ['Tasks', true, true],
    ]);
  });
});
