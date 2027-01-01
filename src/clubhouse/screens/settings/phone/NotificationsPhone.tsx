'use client';

import { useState } from 'react';
import { BELL_ONLY_FOR_COACH, noticeRowsFor } from '@/lib/coachhelm/v3/notifications/notice-rows';
import type { ChannelPref, NotificationCategory, PrefsByCategory } from '@/lib/coachhelm/v3/notifications/router';
import { channelsFor, mutedPrefs, RESET_UPDATES, resetPrefs, ROUTING_GROUPS, ROUTING_QUIET_EXEMPT, type ChDevice, type ChNativePush, type ChSettingsData, type ChSettingsWrites } from '../model';
import { nativePushOff, nativePushWords, useDelivery, usePushToggle, useRouting, useTestPush } from '../hooks';
import { useHoldDuringClass } from '../hold-during-class';
import { refetchMyClassDay } from '../../../lib/use-class-day';
import { InlineNotice } from '../../../ui/Notices';
import { LateGroup } from '../waiting';
import { EmailPaused, ReadFailed, ReadsFailed } from '../parts';
import { notificationReadsFailed } from '../Notifications';
import { InboxLead, PhonesCard } from '../widgets';
import { ActionSheet, ListSheet } from './sheets';
import { ActionRow, Group, InfoRow, NavRow, SwitchRow } from './ui';

/**
 * Notifications on the phone: the notification matrix becomes one row per kind of update, which opens a sheet with
 * its switches and shows what is on ("In app, push") on the row. Same saves and catalog numbers as desktop.
 */
/** What is on, as a row reads it in sentence case: "Email, push", "In app, push (some)"; "Off" when nothing is. */
function onList(on: string[]): string {
  return on.length ? on.map((l, i) => (i ? l.charAt(0).toLowerCase() + l.slice(1) : l)).join(', ') : 'Off';
}

export function NotificationsPhone({ data, writes, device }: { data: ChSettingsData; writes: ChSettingsWrites; device: ChDevice }) {
  const failed = notificationReadsFailed(data);
  const covered = failed.length > 1;
  return (
    <>
      <p className="ch-setm-lead">
        Which updates reach you, and how. Changes save as you make them.{data.role === 'coach' && !data.delivery.error && ` ${BELL_ONLY_FOR_COACH}`}{data.emailPaused && <> <EmailPaused /></>}
      </p>
      <ReadsFailed parts={failed} onRetry={writes.refresh} />
      <InboxLead data={data} onRetry={writes.refresh} />
      {data.delivery.error ? (
        <Group title="Email and push">
          <ReadFailed bare what="Your email and push settings" code="CH-8202" onRetry={writes.refresh} covered={covered} />
        </Group>
      ) : (
        <DeliveryPhone prefs={data.delivery.value} digest={data.digest} writes={writes} device={device} emailPaused={data.emailPaused} data={data} />
      )}
      {data.playerRouting &&
        (data.playerRouting.error ? (
          <Group title="CoachHelm updates">
            <ReadFailed bare what="Your CoachHelm update settings" code="CH-8203" onRetry={writes.refresh} covered={covered} />
          </Group>
        ) : (
          <RoutingPhone initial={data.playerRouting.value} writes={writes} emailPaused={data.emailPaused} />
        ))}
      {data.facts && <PhonesCard fact={data.facts.phones} at={data.facts.at} onRetry={writes.refresh} />}
    </>
  );
}

function DeliveryPhone({
  prefs,
  digest,
  writes,
  device,
  emailPaused,
  data,
}: {
  prefs: Record<string, boolean>;
  digest: ChSettingsData['digest'];
  writes: ChSettingsWrites;
  device: ChDevice;
  emailPaused: boolean;
  data: ChSettingsData;
}) {
  const { p, dg, quiet, pending, saved, flip, flipDigest } = useDelivery(prefs, digest, writes);
  const hold = useHoldDuringClass(data);
  const push = device.push;
  const togglePush = usePushToggle(push);
  const test = useTestPush(push);
  const [kind, setKind] = useState<string | null>(null);
  const groups = noticeRowsFor(data.role);
  const open = groups.find((g) => g.id === kind);
  const denied = push.status === 'denied';
  const native = device.nativePush;
  // Push is off on this device: the app's own push in the iOS app, the browser's elsewhere.
  const offHere = native ? nativePushOff(native) : push.status !== 'unsupported' && push.status !== 'subscribed';
  // Push goes to the phones signed in to the app: with none on the account, that comes before anything about this device.
  const pushNote =
    data.phoneSetUp === false && native?.status !== 'granted'
      ? 'No phone set up yet. Push starts once you sign in to the app on your phone and allow notifications.'
      : offHere
        ? 'Push is off on this device; push choices still apply to your other devices.'
        : null;
  const silenced = (exempt: boolean) => quiet && !exempt;
  const summary = (g: (typeof groups)[number]) => {
    if (silenced(g.quietExempt)) return 'Paused';
    const on = [g.emailKey && p[g.emailKey] && 'Email', g.pushKey && p[g.pushKey] && 'Push'].filter((l): l is string => !!l);
    return onList(on);
  };

  return (
    <>
      {/* P008 #2: Quiet mode first, as on desktop: it decides what every row below can do. */}
      <Group note="Pauses everything except messages from your team.">
        <SwitchRow label="Quiet mode" checked={quiet} busy={pending.has('quiet_mode')} saved={saved.has('quiet_mode')} onChange={flip('quiet_mode', 'quiet mode')} />
      </Group>
      {/* P-10 (CH-8216): a player's one quiet row, in its own group away from Quiet mode, only with class status on. */}
      {hold === 'loading' && <LateGroup of="hold" />}
      {hold === 'failed' && (
        <Group title="During class">
          <ReadFailed bare what="Hold during class" code="CH-8216" onRetry={() => void refetchMyClassDay()} />
        </Group>
      )}
      {hold && typeof hold === 'object' && (
        <Group title="During class" note={hold.help} code="CH-8216">
          <SwitchRow label="Hold during class" checked={hold.checked} disabled={hold.disabled} busy={hold.busy} saved={hold.saved} onChange={hold.onChange} />
        </Group>
      )}

      {native ? (
        <NativePushGroup push={native} test={push.test ? test : null} />
      ) : push.status !== 'unsupported' && (
        <Group title="This device">
          <SwitchRow
            label="Push on this device"
            help={denied ? 'Notifications are blocked for GolfHelm in this browser. Allow them in its site settings, then come back.' : undefined}
            checked={push.status === 'subscribed'}
            disabled={denied || push.status === 'checking'}
            busy={push.pending}
            onChange={(v) => void togglePush(v)}
          />
          {/* P008-C3: a test push to this person's own devices (D1-6), once push is on here. */}
          {push.status === 'subscribed' && push.test && <ActionRow data-ctl="CTL-P008-064" label={test.busy ? 'Sending a test…' : 'Send a test'} disabled={test.busy} onClick={() => void test.run()} />}
        </Group>
      )}

      <Group title="Email and push" note={pushNote}>
        {groups.map((g) => (
          <NavRow data-ctl="CTL-P008-065" key={g.id} label={g.label} value={summary(g)} onClick={() => setKind(g.id)} />
        ))}
      </Group>

      {/* P008 #1: the weekly email is email, not this device. */}
      {digest && (
        <Group title="Email">
          {digest.error ? (
            <InlineNotice code="CH-8204" title="Your weekly team email setting didn’t load" body="Nothing was changed. Try again." onRetry={writes.refresh} />
          ) : (
            <SwitchRow label="Weekly team email" help={emailPaused ? 'Email is paused for everyone right now.' : undefined} checked={dg} disabled={emailPaused} busy={pending.has('digest')} saved={saved.has('digest')} onChange={flipDigest} />
          )}
        </Group>
      )}

      <ListSheet
        open={!!open}
        onClose={() => setKind(null)}
        title={open?.label ?? ''}
        subtitle={open?.description}
        note={
          open
            ? [
                silenced(open.quietExempt) ? 'Paused by quiet mode. Turn it off to change these.' : open.quietExempt ? `${open.label} always reach you, even in quiet mode.` : null,
                open.pushKey ? null : 'This one is email only.',
                open.emailKey ? null : 'This one is push only.',
                emailPaused && open.emailKey ? 'Email is paused for everyone right now.' : null,
                'Each switch saves as you flip it.',
              ]
                .filter(Boolean)
                .join(' ')
            : undefined
        }
      >
        {open && (
          <div className="ch-setm-card">
            {open.emailKey && (
              <SwitchRow
                label="Email"
                checked={!!p[open.emailKey]}
                disabled={silenced(open.quietExempt) || emailPaused}
                busy={pending.has(open.emailKey)}
                saved={saved.has(open.emailKey)}
                onChange={flip(open.emailKey, `${open.label.toLowerCase()} email`)}
              />
            )}
            {open.pushKey && (
              <SwitchRow
                label="Push"
                checked={!!p[open.pushKey]}
                disabled={silenced(open.quietExempt)}
                busy={pending.has(open.pushKey)}
                saved={saved.has(open.pushKey)}
                onChange={flip(open.pushKey, `${open.label.toLowerCase()} push`)}
              />
            )}
          </div>
        )}
      </ListSheet>
    </>
  );
}

/**
 * This device in the iOS app (CH-8902, CH-8903; docs/clubhouse/phone/push-opt-in.md): before iOS has asked, a switch
 * that shows its prompt; after, what iOS says, which only its Settings app changes, and the way there. "On" waits for
 * the phone to reach the server: allowed and not connected is "Not connected", with Try again.
 */
function NativePushGroup({ push, test }: { push: ChNativePush; test: ReturnType<typeof useTestPush> | null }) {
  if (push.status === 'granted' || push.status === 'denied') {
    const words = nativePushWords(push);
    const connected = push.status === 'granted' && push.connection === 'connected';
    return (
      <Group title="This device" code="CH-8903">
        <InfoRow label="Push on this device" value={words.value} help={words.help} />
        {push.status === 'granted' && push.connection === 'failed' && <ActionRow data-ctl="CTL-P008-128" label="Try again" onClick={() => void push.retry()} />}
        {connected && test && <ActionRow data-ctl="CTL-P008-129" label={test.busy ? 'Sending a test…' : 'Send a test'} disabled={test.busy} onClick={() => void test.run()} />}
        {push.openSettings && <ActionRow data-ctl="CTL-P008-066" label="Open iOS Settings" onClick={push.openSettings} />}
      </Group>
    );
  }
  return (
    <Group title="This device" code="CH-8902">
      <SwitchRow
        label="Push on this device"
        checked={false}
        disabled={push.status === 'checking'}
        busy={push.pending || push.status === 'checking'}
        onChange={(v) => v && void push.turnOn()}
      />
    </Group>
  );
}

const CHANNELS: Array<{ key: keyof ChannelPref; label: string }> = [
  { key: 'in_app', label: 'In app' },
  { key: 'push', label: 'Push' },
  { key: 'email', label: 'Email' },
];

/** What a kind of update covers, under its name in the sheet. */
const KIND_HINT: Record<string, string> = {
  'Rounds and reviews': 'A round review your coach made, or your team standing changed',
  Goals: 'A goal assigned, reached, missed or suggested',
  Insights: 'A new insight, a pattern across rounds, or a comment from your coach',
};

/** One channel across a kind of update's categories: on for all, for some, or for none. */
function channelState(prefs: PrefsByCategory, cats: NotificationCategory[], ch: keyof ChannelPref): { state: 'all' | 'some' | 'none'; n: number } {
  const n = cats.filter((c) => channelsFor(prefs, c)[ch]).length;
  return { state: n === cats.length ? 'all' : n === 0 ? 'none' : 'some', n };
}

function RoutingPhone({ initial, writes, emailPaused }: { initial: { prefs: PrefsByCategory; quiet: boolean }; writes: ChSettingsWrites; emailPaused: boolean }) {
  const r = useRouting(initial, writes);
  const [kind, setKind] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const open = ROUTING_GROUPS.find((g) => g.label === kind);
  // Quiet mode silences a kind unless one of its categories is exempt (round reviews, goals your coach assigns).
  const exempt = (cats: NotificationCategory[]) => cats.filter((c) => ROUTING_QUIET_EXEMPT.has(c));
  const silenced = (cats: NotificationCategory[]) => r.quiet && exempt(cats).length === 0;
  const summary = (cats: NotificationCategory[]) => {
    if (silenced(cats)) return 'Paused';
    const on = CHANNELS.flatMap((c) => {
      const { state } = channelState(r.prefs, cats, c.key);
      // L-087: with email paused for everyone (the lead says so), a row never reads as if email were going out.
      const label = emailPaused && c.key === 'email' ? `${c.label} (paused)` : c.label;
      return state === 'all' ? [label] : state === 'some' ? [`${label} (some)`] : [];
    });
    return onList(on);
  };

  return (
    <>
      <Group title="CoachHelm updates" note="Quiet mode pauses these updates. Round reviews and goals your coach assigns are always delivered.">
        {ROUTING_GROUPS.map((g) => (
          <NavRow data-ctl="CTL-P008-067" key={g.label} label={g.label} value={summary(g.categories)} onClick={() => setKind(g.label)} />
        ))}
        <SwitchRow label="Quiet mode for CoachHelm" checked={r.quiet} busy={r.pending.has('quiet')} saved={r.saved.has('quiet')} onChange={r.flipQuiet} />
      </Group>
      {/* The desktop card's three, over every kind at once (settings-61). */}
      <Group title="All CoachHelm updates" saved={r.saved.has('bulk')}>
        <ActionRow data-ctl="CTL-P008-118" label="Mute push" disabled={r.bulkBusy || r.groupBusy} onClick={() => void r.bulk(mutedPrefs(r.prefs, r.all, 'push'), 'Couldn’t mute push', 'push')} />
        <ActionRow data-ctl="CTL-P008-119" label="Mute email" disabled={r.bulkBusy || r.groupBusy || emailPaused} onClick={() => void r.bulk(mutedPrefs(r.prefs, r.all, 'email'), 'Couldn’t mute email', 'email')} />
        <ActionRow data-ctl="CTL-P008-120" label="Reset" disabled={r.bulkBusy || r.groupBusy} onClick={() => setResetting(true)} />
      </Group>
      <ActionSheet
        open={resetting}
        onClose={() => setResetting(false)}
        code="CH-8504"
        title={RESET_UPDATES.title}
        message={RESET_UPDATES.body}
        actions={[
          {
            label: RESET_UPDATES.action,
            onClick: () => {
              setResetting(false);
              void r.bulk(resetPrefs(r.all), 'Couldn’t reset your updates');
            },
          },
        ]}
      />

      <ListSheet
        open={!!open}
        onClose={() => setKind(null)}
        title={open?.label ?? ''}
        subtitle={open ? KIND_HINT[open.label] : undefined}
        note={
          open
            ? [
                silenced(open.categories)
                  ? 'Paused by quiet mode. Turn it off to change these.'
                  : exempt(open.categories).length
                    ? `${open.label === 'Goals' ? 'Goals your coach assigns' : 'Round reviews'} always reach you, even in quiet mode.`
                    : null,
                emailPaused ? 'Email is paused for everyone right now.' : null,
                'Each switch saves as you flip it.',
              ]
                .filter(Boolean)
                .join(' ')
            : undefined
        }
      >
        {open && (
          <div className="ch-setm-card">
            {CHANNELS.map((c) => {
              const { state, n } = channelState(r.prefs, open.categories, c.key);
              const key = `group:${open.label}:${c.key}`;
              return (
                <SwitchRow
                  key={c.key}
                  label={c.label}
                  help={state === 'some' ? `On for ${n} of ${open.categories.length} updates. Turning it on sets all of them.` : undefined}
                  checked={state === 'all'}
                  disabled={silenced(open.categories) || r.bulkBusy || (r.groupBusy && !r.pending.has(key)) || (emailPaused && c.key === 'email')}
                  busy={r.pending.has(key)}
                  saved={r.saved.has(key)}
                  onChange={(v) => void r.setGroup(open.label, open.categories, c.key, v, `Couldn’t change ${open.label.toLowerCase()} ${c.label.toLowerCase()}`)}
                />
              );
            })}
          </div>
        )}
      </ListSheet>
    </>
  );
}
