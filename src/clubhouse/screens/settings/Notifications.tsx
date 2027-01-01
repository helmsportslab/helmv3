'use client';

import { BellOff, BookOpen, Moon, RotateCcw, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { BELL_ONLY_FOR_COACH, noticeRowsFor } from '@/lib/coachhelm/v3/notifications/notice-rows';
import type { ChannelPref, PrefsByCategory } from '@/lib/coachhelm/v3/notifications/router';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { channelsFor, mutedPrefs, RESET_UPDATES, resetPrefs, ROUTING_GROUPS, ROUTING_LABEL, ROUTING_QUIET_EXEMPT, type ChDevice, type ChSettingsData, type ChSettingsWrites } from './model';
import { haptic } from '../../lib/haptics';
import { nativePushOff, nativePushWords, useDelivery, usePushToggle, useRouting, useTestPush } from './hooks';
import { useHoldDuringClass } from './hold-during-class';
import { refetchMyClassDay } from '../../lib/use-class-day';
import { InlineNotice } from '../../ui/Notices';
import { LateCard } from './waiting';
import { Columns, InboxLead, PhonesCard } from './widgets';
import { Card, EmailPaused, failedReads, ReadFailed, ReadsFailed, Row, SavedMark, SettingSwitch } from './parts';

/** Notifications' reads that failed, for its one section notice (shared with NotificationsPhone). */
export const notificationReadsFailed = (data: ChSettingsData) =>
  failedReads([
    [data.delivery.error, 'your email and push settings'],
    [data.playerRouting?.error, 'your CoachHelm update settings'],
  ]);

export function NotificationsSection({ data, writes, device }: { data: ChSettingsData; writes: ChSettingsWrites; device: ChDevice }) {
  const failed = notificationReadsFailed(data);
  const covered = failed.length > 1;
  const player = data.role === 'player';
  const delivery = data.delivery.error ? (
        <ReadFailed what="Your email and push settings" code="CH-8202" onRetry={writes.refresh} title="Email and push" description="Which updates reach you, and how. Changes save as you make them." covered={covered} />
      ) : (
        <DeliveryCard role={data.role} noPhone={data.phoneSetUp === false} prefs={data.delivery.value} writes={writes} device={device} digest={data.digest} emailPaused={data.emailPaused} />
      );
  const phones = data.facts && <PhonesCard fact={data.facts.phones} at={data.facts.at} onRetry={writes.refresh} />;
  const routing = data.playerRouting &&
        (data.playerRouting.error ? (
          <ReadFailed what="Your CoachHelm update settings" code="CH-8203" onRetry={writes.refresh} title="CoachHelm updates" description="Round reviews, goals and insights from CoachHelm. Choose how each kind reaches you." covered={covered} />
        ) : (
          <RoutingCard initial={data.playerRouting.value} writes={writes} emailPaused={data.emailPaused} />
        ));
  return (
    <>
      <ReadsFailed parts={failed} onRetry={writes.refresh} />
      <Columns
        main={<>
          <InboxLead data={data} onRetry={writes.refresh} />
          {player ? routing : phones}
        </>}
        side={<>
          {player && phones}
          {delivery}
          <HoldCard data={data} />
        </>}
      />
    </>
  );
}

/**
 * P-10 (CH-8216): "Hold during class", a player's one quiet row in its own card, away from Quiet mode (it defers, never silences).
 * Draws nothing for a coach, with class status off, or while the class day is not there.
 */
function HoldCard({ data }: { data: ChSettingsData }) {
  const hold = useHoldDuringClass(data);
  if (hold === 'loading') return <LateCard of="hold" />;
  if (hold === 'failed') return <ReadFailed what="Hold during class" code="CH-8216" onRetry={() => void refetchMyClassDay()} title="During class" description="Pushes can wait until class ends." />;
  if (!hold) return null;
  return (
    <Card id="set-class-hold" title="During class" description="Pushes can wait until class ends.">
      <Row label={<><span className="ch-set-seat is-light"><Icon icon={BookOpen} size={16} /></span> Hold during class</>} help={hold.help} saved={hold.saved} code="CH-8216">
        <SettingSwitch label="Hold during class" hideLabel checked={hold.checked} disabled={hold.disabled} busy={hold.busy} onChange={hold.onChange} />
      </Row>
    </Card>
  );
}

function DeliveryCard({
  role,
  noPhone,
  prefs,
  writes,
  device,
  digest,
  emailPaused,
}: {
  role: ChSettingsData['role'];
  /** Push goes to the phones signed in to the app, and this account has none (null when that could not be read: say nothing). */
  noPhone: boolean;
  prefs: Record<string, boolean>;
  writes: ChSettingsWrites;
  device: ChDevice;
  digest: ChSettingsData['digest'];
  emailPaused: boolean;
}) {
  const { p, dg, quiet, pending, saved, flip, flipDigest } = useDelivery(prefs, digest, writes);
  const groups = noticeRowsFor(role);
  const lead = `Which updates reach you, and how. Changes save as you make them.${role === 'coach' ? ` ${BELL_ONLY_FOR_COACH}` : ''}`;
  const push = device.push;
  const native = device.nativePush;
  const onDevice = push.status === 'subscribed';
  const togglePush = usePushToggle(push);
  const test = useTestPush(push);

  return (
    <Card
      id="set-delivery"
      title="Email and push"
      description={
        emailPaused ? (
          <>
            {lead} <EmailPaused />
          </>
        ) : (
          lead
        )
      }
    >
      <Row label={<><span className="ch-set-seat is-light"><Icon icon={Moon} size={16} /></span> Quiet mode</>} help="Pauses everything except messages from your team." saved={saved.has('quiet_mode')}>
        <SettingSwitch label="Quiet mode" hideLabel checked={quiet} busy={pending.has('quiet_mode')} onChange={flip('quiet_mode', 'quiet mode')} />
      </Row>
      {/* The iOS app's own push (CH-8902, CH-8903), on the wide layout too: the app in landscape on a large iPhone. */}
      {native ? (
        <Row
          label={<><span className="ch-set-seat is-light"><Icon icon={Smartphone} size={16} /></span> Push on this device</>}
          help={
            native.status === 'granted' ? `${nativePushWords(native).value}. ${nativePushWords(native).help}` : nativePushWords(native).help
          }
        >
          {native.status === 'granted' || native.status === 'denied' ? (
            <span className="ch-set-pair" data-ch-code="CH-8903">
              {native.status === 'granted' && native.connection === 'failed' && (
                <Button data-ctl="CTL-P008-130" size="sm" onClick={() => void native.retry()}>
                  Try again
                </Button>
              )}
              {native.status === 'granted' && native.connection === 'connected' && push.test && (
                <Button data-ctl="CTL-P008-131" size="sm" busy={test.busy} onClick={() => void test.run()}>
                  {test.busy ? 'Sending…' : 'Send a test'}
                </Button>
              )}
              {native.openSettings && (
                <Button data-ctl="CTL-P008-018" size="sm" onClick={native.openSettings}>
                  Open iOS Settings
                </Button>
              )}
            </span>
          ) : (
            <span className="ch-set-pair" data-ch-code="CH-8902">
              <SettingSwitch label="Push on this device" hideLabel checked={false} disabled={native.status === 'checking'} busy={native.pending || native.status === 'checking'} onChange={(v) => v && void native.turnOn()} />
            </span>
          )}
        </Row>
      ) : push.status !== 'unsupported' && (
        <Row
          label={<><span className="ch-set-seat is-light"><Icon icon={Smartphone} size={16} /></span> Push on this device</>}
          help={push.status === 'denied' ? 'Notifications are blocked for GolfHelm in this browser. Allow them in its site settings, then come back.' : 'Lets this browser show push notifications.'}
        >
          <span className="ch-set-pair">
            {/* P008-C3: a test push to this person's own devices (D1-6), once push is on here. */}
            {onDevice && push.test && (
              <Button data-ctl="CTL-P008-019" size="sm" busy={test.busy} onClick={() => void test.run()}>
                {test.busy ? 'Sending…' : 'Send a test'}
              </Button>
            )}
            <SettingSwitch label="Push on this device" hideLabel checked={onDevice} disabled={push.status === 'denied' || push.status === 'checking'} busy={push.pending} onChange={(v) => void togglePush(v)} />
          </span>
        </Row>
      )}

      <div className="ch-set-matrix" role="table" aria-label="Email and push by kind of update" /* CH-8805: a table, row and column headers */>
        <div className="ch-set-matrix__row is-head" role="row">
          <span role="columnheader">Update</span>
          <span role="columnheader">Email</span>
          {/* P008 #4: with push off here, the column still saves for other devices, and says so. */}
          <span role="columnheader">
            Push
            {noPhone && native?.status !== 'granted' ? (
              <> <em className="ch-set-matrix__note">No phone set up yet</em></>
            ) : (
              (native ? nativePushOff(native) : push.status !== 'unsupported' && !onDevice) && <> <em className="ch-set-matrix__note">Off on this device</em></>
            )}
          </span>
        </div>
        {groups.map((g) => {
          const silenced = quiet && !g.quietExempt;
          return (
            <div key={g.id} className={'ch-set-matrix__row' + (silenced ? ' is-dim' : '')} role="row">
              <span role="rowheader" className="ch-set-matrix__what">
                <span className="ch-set-row__top">
                  <b>{g.label}</b>
                  <SavedMark show={(!!g.emailKey && saved.has(g.emailKey)) || (!!g.pushKey && saved.has(g.pushKey))} />
                </span>
                <span>{silenced ? 'Paused by quiet mode' : g.description}</span>
              </span>
              <span role="cell">
                {g.emailKey ? (
                  <SettingSwitch label={`${g.label} by email`} hideLabel checked={!!p[g.emailKey]} disabled={silenced || emailPaused} busy={pending.has(g.emailKey)} onChange={flip(g.emailKey, `${g.label.toLowerCase()} email`)} />
                ) : (
                  <span className="ch-set-na">Push only</span>
                )}
              </span>
              <span role="cell">
                {g.pushKey ? (
                  <SettingSwitch label={`${g.label} by push`} hideLabel checked={!!p[g.pushKey]} disabled={silenced} busy={pending.has(g.pushKey)} onChange={flip(g.pushKey, `${g.label.toLowerCase()} push`)} />
                ) : (
                  <span className="ch-set-na">Email only</span>
                )}
              </span>
            </div>
          );
        })}
      </div>

      {digest &&
        (digest.error ? (
          <InlineNotice code="CH-8204" title="Your weekly team email setting didn’t load" body="Nothing was changed. Try again." onRetry={writes.refresh} />
        ) : (
          <Row label="Weekly team email" help="The weekly summary of your team, by email." dim={emailPaused} saved={saved.has('digest')}>
            <SettingSwitch
              label="Weekly team email"
              hideLabel
              checked={dg}
              disabled={emailPaused}
              busy={pending.has('digest')}
              onChange={flipDigest}
            />
          </Row>
        ))}
    </Card>
  );
}

const CHANNELS: Array<{ key: keyof ChannelPref; label: string }> = [
  { key: 'in_app', label: 'In app' },
  { key: 'push', label: 'Push' },
  { key: 'email', label: 'Email' },
];

function RoutingCard({ initial, writes, emailPaused }: { initial: { prefs: PrefsByCategory; quiet: boolean }; writes: ChSettingsWrites; emailPaused: boolean }) {
  const { prefs, quiet, pending, saved, bulkBusy, cellBusy, all, setCell, bulk, flipQuiet } = useRouting(initial, writes);
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <Card
      id="set-routing"
      title="CoachHelm updates"
      description={
        emailPaused ? (
          <>
            Round reviews, goals and insights from CoachHelm. Choose how each kind reaches you. <EmailPaused />
          </>
        ) : (
          'Round reviews, goals and insights from CoachHelm. Choose how each kind reaches you.'
        )
      }
      aside={
        <div className="ch-set-bulk">
          <SavedMark show={saved.has('bulk')} />
          <Button data-ctl="CTL-P008-020" size="sm" variant="ghost" leftIcon={BellOff} disabled={bulkBusy || cellBusy} onClick={() => void bulk(mutedPrefs(prefs, all, 'push'), "Couldn’t mute push", 'push')}>
            Mute push
          </Button>
          <Button data-ctl="CTL-P008-021" size="sm" variant="ghost" disabled={bulkBusy || cellBusy || emailPaused} onClick={() => void bulk(mutedPrefs(prefs, all, 'email'), "Couldn’t mute email", 'email')}>
            Mute email
          </Button>
          <Button data-ctl="CTL-P008-022" size="sm" variant="ghost" leftIcon={RotateCcw} disabled={bulkBusy || cellBusy} onClick={() => setConfirmReset(true)}>
            Reset
          </Button>
        </div>
      }
    >
      <Row label={<><span className="ch-set-seat is-light"><Icon icon={Moon} size={16} /></span> Quiet mode for CoachHelm</>} help="Pauses these except round reviews and goals from your coach." saved={saved.has('quiet')}>
        <SettingSwitch
          label="Quiet mode for CoachHelm"
          hideLabel
          checked={quiet}
          busy={pending.has('quiet')}
          onChange={flipQuiet}
        />
      </Row>
      <div className="ch-set-matrix is-3" role="table" aria-label="CoachHelm updates by channel">
        <div className="ch-set-matrix__row is-head" role="row">
          <span role="columnheader">Update</span>
          {CHANNELS.map((c) => (
            <span key={c.key} role="columnheader">
              {c.label}
            </span>
          ))}
        </div>
        {ROUTING_GROUPS.map((g) => (
          <div key={g.label} role="rowgroup">
            <div className="ch-set-matrix__group" role="row">
              <span role="rowheader">{g.label}</span>
            </div>
            {g.categories.map((c) => {
              const ch = channelsFor(prefs, c);
              const exempt = ROUTING_QUIET_EXEMPT.has(c);
              const silenced = quiet && !exempt;
              return (
                <div key={c} className={'ch-set-matrix__row' + (silenced ? ' is-dim' : '')} role="row">
                  <span role="rowheader" className="ch-set-matrix__what">
                    <span className="ch-set-row__top">
                      <b>{ROUTING_LABEL[c]}</b>
                      <SavedMark show={CHANNELS.some((x) => saved.has(`cell:${c}:${x.key}`))} />
                    </span>
                    {quiet && (exempt ? <Badge tone="positive">Always delivered</Badge> : <span>Paused by quiet mode</span>)}
                  </span>
                  {CHANNELS.map((x) => (
                    <span key={x.key} role="cell">
                      <SettingSwitch
                        label={`${ROUTING_LABEL[c]}, ${x.label.toLowerCase()}`}
                        hideLabel
                        checked={ch[x.key]}
                        disabled={silenced || bulkBusy || (emailPaused && x.key === 'email')}
                        busy={pending.has(`cell:${c}:${x.key}`)}
                        onChange={(v) => setCell(c, x.key, v)}
                      />
                    </span>
                  ))}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <Modal
        head="large"
        open={confirmReset}
        code="CH-8504"
        onClose={() => setConfirmReset(false)}
        icon={RotateCcw}
        title={RESET_UPDATES.title}
        description={RESET_UPDATES.body}
        footer={
          <>
            <Button data-ctl="CTL-P008-023" variant="secondary" onClick={() => setConfirmReset(false)}>
              Cancel
            </Button>
            <Button data-ctl="CTL-P008-024"
              variant="primary"
              onClick={() => {
                // The confirmed reset: its warning plays now, not as the question opened (Article XX).
                haptic('warning');
                setConfirmReset(false);
                void bulk(resetPrefs(all), "Couldn’t reset your updates");
              }}
            >
              {RESET_UPDATES.action}
            </Button>
          </>
        }
      />
    </Card>
  );
}
