'use client';

import { useMemo, useState, type ReactNode } from 'react';
import type { UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { BellSourceProvider, type ChBellApi } from '../shell/Bell';

/** A notification feed shaped like the live one, for the dev preview (`?bell=empty|failed|slow`). */
function fixtures(now: number): UnifiedNotificationItem[] {
  const at = (mins: number) => new Date(now - mins * 60000).toISOString();
  const n = (id: string, category: UnifiedNotificationItem['category'], title: string, body: string | null, mins: number, read: boolean): UnifiedNotificationItem => ({
    id,
    source: category === 'events' ? 'golf_calendar_notifications' : 'notifications',
    category,
    title,
    body,
    action_url: null,
    created_at: at(mins),
    read_at: read ? at(mins - 1) : null,
  });
  return [
    n('n1', 'messages', 'Ava Lindqvist in Varsity team', 'Does the bus leave from Finley or the field house?', 9, false),
    n('n2', 'events', 'Eli replied maybe to Course prep · 9 holes', 'Chemistry lab runs until 4:15 on Wednesday.', 52, false),
    n('n3', 'coachhelm', 'Jonah’s approach play has slipped for three rounds', 'Proximity from 125 to 150 yards is up 6 feet since the Wolfpack Classic.', 140, false),
    n('n4', 'tasks', 'Two players have not submitted travel forms', 'Due before the bus leaves Thursday at 6:15.', 60 * 20, true),
    n('n5', 'announcements', 'Qualifier pairings posted', '5 of 6 players acknowledged.', 60 * 26, true),
    n('n6', 'events', 'Round review moved to Friday at 1:00', null, 60 * 72, true),
  ];
}

/**
 * The one-at-a-time sheet's feed (`&notif=focus`, docs/clubhouse/notifications): the prototype's samples, each carrying the
 * data contract's keys (DATA-CONTRACT.md) so every rich module shows.
 */
function richFixtures(now: number, role: 'coach' | 'player'): UnifiedNotificationItem[] {
  const at = (mins: number) => new Date(now - mins * 60000).toISOString();
  const day = (offset: number, h: number, m: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + offset);
    d.setHours(h, m, 0, 0);
    return d.toISOString();
  };
  type P = NonNullable<UnifiedNotificationItem['preview']>;
  const n = (id: string, category: UnifiedNotificationItem['category'], title: string, body: string | null, mins: number, read: boolean, preview: P, url = '/golf/dashboard'): UnifiedNotificationItem => ({
    id,
    source: category === 'events' ? 'golf_calendar_notifications' : 'notifications',
    category,
    title,
    body,
    action_url: url,
    created_at: at(mins),
    read_at: read ? at(mins - 1) : null,
    preview,
  });
  if (role === 'player') {
    return [
      n('p1', 'messages', 'Coach Bennett in Varsity team', 'Bus leaves the field house at 6:15. Bring your rain gear.', 6, false, { sender_id: 'u-bennett-3', sender_name: 'Coach Bennett', thread_name: 'Varsity team', excerpt: 'Bus leaves the field house at 6:15. Bring your rain gear.' }),
      n('p2', 'coachhelm', 'Your coach made a round review', 'Wolfpack Classic, round 2: 74 (+2). Two things to work on.', 40, false, { source_label: 'CoachHelm AI', preview: { t: 'score', event: 'Wolfpack Classic · Round 2', score: 74, toPar: '+2', vsAverage: '1.3 better than your average', stats: [['Fairways', '9/14'], ['Greens', '11/18'], ['Putts', '31']] } }),
      n('p3', 'tasks', 'Travel form due Thursday', 'Due before the bus leaves at 6:15.', 130, false, { source_label: 'Travel form', due_label: 'Thu, before the 6:15 AM bus', status_label: 'Not started', overdue_risk: true }),
      n('p4', 'events', 'Qualifier on Friday', 'Your tee time is 8:42 AM. Coach Bennett asked everyone to accept.', 190, false, { sender_id: 'u-bennett-3', sender_name: 'Coach Bennett', starts_at: day(2, 8, 42), event_title: 'Qualifier', time_label: 'Tee time 8:42 AM', location: 'Pinehurst No. 2', status_label: 'Not accepted yet' }),
      n('p5', 'coachhelm', 'Comment on your goal', '“Keep the driver in the bag on 7 and 12.”', 300, true, { sender_id: 'u-bennett-3', sender_name: 'Coach Bennett' }),
      n('p6', 'coachhelm', 'You hit your fairways goal', '9 of 14 fairways in your last round, over your 8.', 1200, true, { source_label: 'CoachHelm AI', preview: { t: 'stat', label: 'Fairways hit, last round', from: '8 goal', to: '9 of 14', delta: '+1 over goal', worse: false, series: [6, 7, 7, 8, 8, 9], span: 'Last 6 rounds' } }),
      n('p7', 'announcements', 'Qualifier pairings posted', 'You’re in the 8:42 AM group with Eli and Ava.', 1560, true, { sender_id: 'u-bennett-3', sender_name: 'Coach Bennett', acknowledged: 5, recipients: 6 }),
      n('p8', 'profile_views', 'A coach viewed your profile', 'Someone from Elon University looked at your recruiting profile.', 4400, true, { source_label: 'Elon University', viewed_what: 'Recruiting profile', count_label: '2 views this week' }),
    ];
  }
  return [
    n('c1', 'messages', 'Ava Lindqvist in Varsity team', 'Does the bus leave from Finley or the field house?', 9, false, { sender_id: 'u-ava-2', sender_name: 'Ava Lindqvist', thread_name: 'Varsity team', excerpt: 'Does the bus leave from Finley or the field house?' }),
    n('c2', 'messages', 'Marcus Hale in Varsity team', 'Running 10 minutes late to lift.', 24, false, { sender_id: 'u-marcus-2', sender_name: 'Marcus Hale', thread_name: 'Varsity team', excerpt: 'Running 10 minutes late to lift.' }),
    n('c3', 'events', 'Eli replied maybe', 'Chemistry lab runs until 4:15 on Wednesday.', 52, false, { sender_id: 'u-eli-1', sender_name: 'Eli Park', starts_at: day(1, 15, 30), event_title: 'Course prep · 9 holes', time_label: '3:30 to 5:30 PM', location: 'Lonnie Poole Golf Course', reply_note: '“Chemistry lab runs until 4:15.”' }),
    n('c4', 'pipeline', 'Sam Ortiz asked to join', 'Sophomore, 4.2 handicap. Joining your Guilford College team.', 80, false, { sender_id: 'u-sam-1', sender_name: 'Sam Ortiz', grad_year: 2028, handicap: 4.2, scoring_avg: 74.1, school: 'Green Hope HS · Cary, NC' }),
    n('c5', 'coachhelm', 'Jonah’s approach play has slipped', 'Proximity from 125 to 150 yards is up 6 feet since the Wolfpack Classic.', 140, false, { source_label: 'CoachHelm AI', preview: { t: 'stat', label: 'Proximity from 125 to 150 yards', from: '18 ft', to: '24 ft', delta: '+6 ft', worse: true, series: [18, 17, 19, 18, 21, 23, 24], span: 'Last 7 rounds, Jonah Reyes' } }),
    n('c6', 'tasks', 'Two players haven’t sent travel forms', 'Due before the bus leaves Thursday at 6:15.', 1200, true, { source_label: 'Travel forms', due_label: 'Thu, before the 6:15 AM bus', status_label: '6 of 8 in', overdue_risk: true }),
    n('c7', 'announcements', 'Qualifier pairings posted', '5 of 6 players acknowledged.', 1560, true, { sender_id: 'u-bennett-3', sender_name: 'Coach Bennett', acknowledged: 5, recipients: 6 }),
    n('c8', 'events', 'Round review moved', 'The film room is booked until 12:45.', 4320, true, { source_label: 'Round review', starts_at: day(3, 13, 0), event_title: 'Round review', previous_time_label: 'Thu 2:00 PM', time_label: 'Fri 1:00 PM', location: 'Film room' }),
  ];
}

export function PreviewBell({ state, rich, role = 'coach', children }: { state?: string; rich?: boolean; role?: 'coach' | 'player'; children: ReactNode }) {
  const [items, setItems] = useState(() => (state === 'empty' ? [] : rich ? richFixtures(Date.now(), role) : fixtures(Date.now())));
  const api = useMemo<ChBellApi>(
    () => ({
      unread: items.filter((i) => !i.read_at).length,
      load: async () => {
        await new Promise((r) => setTimeout(r, state === 'slow' ? 60000 : 250));
        return state === 'failed' ? { success: false, error: 'preview' } : { success: true, data: { items } };
      },
      markRead: async (item) => setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, read_at: new Date().toISOString() } : i))),
      markAll: async () => {
        setItems((prev) => prev.map((i) => ({ ...i, read_at: i.read_at ?? new Date().toISOString() })));
        return { success: true };
      },
      refetchCount: () => {},
    }),
    [items, state],
  );
  return <BellSourceProvider api={api}>{children}</BellSourceProvider>;
}
