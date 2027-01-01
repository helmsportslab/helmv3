'use client';

import { useMemo, useState } from 'react';
import type { ChDevice, ChNativePush, ChResult, ChSettingsData, ChSettingsSection, ChSettingsWrites } from '../screens/settings/model';
import { SchoolCalendarContext, type ChSchoolCalendarRead } from '../screens/settings/school-calendar';
import { SettingsSkeleton } from '../screens/settings/SettingsSkeleton';
import { parseSection } from '../screens/settings/model';
import { SettingsView } from '../screens/settings/SettingsView';
import { coachData, failedRead as failed, playerData, PREVIEW_PENDING_COACHES, PREVIEW_STAFF, PREVIEW_STAFF_AS_ASSISTANT } from './fixtures-settings';

/**
 * Settings with the handoff's people and fake writes, for the dev preview.
 *   ?state= loadingcoach | loadingplayer | player | noteam | new | factsfailed | failed | partial | assistant | twoteams | failwrites | nativeprompt | nativeon | nativeoff
 *   (assistant: the viewer is not the head coach, so Team has no requests or invites; failed: Team's staff reads fail)
 *   &section= account | notifications | team | golf | coachhelm | preferences
 */
const wait = <T,>(v: T, ms = 450) => new Promise<T>((r) => setTimeout(() => r(v), ms));
const ok = <T,>(value: T) => ({ value, error: false as const });

const school = (): Promise<ChSchoolCalendarRead> =>
  wait({
    status: 'ok',
    value: {
      terms: [
        { id: 'preview-spring', label: 'Spring 2027', classesStart: '2027-01-11', classesEnd: '2027-04-30', examsEnd: '2027-05-07', timeZone: 'America/New_York', phase: 'classes' },
        { id: 'preview-fall', label: 'Fall 2026', classesStart: '2026-08-24', classesEnd: '2026-12-11', examsEnd: '2026-12-18', timeZone: 'America/New_York', phase: 'classes' },
      ],
      breaks: [{ id: 'preview-break', startsOn: '2027-03-06', endsOn: '2027-03-14', label: 'Spring break' }],
    },
  });
const schoolFailed = (): Promise<ChSchoolCalendarRead> => wait({ status: 'failed' });

export function PreviewSettings({ state, section }: { state?: string; section?: string }) {
  if (state === 'loadingcoach' || state === 'loadingplayer') {
    const role = state === 'loadingcoach' ? 'coach' : 'player';
    return <SettingsSkeleton role={role} section={parseSection(section, role)} opened={!!section} />;
  }
  return <LoadedPreview state={state} section={section} />;
}

function LoadedPreview({ state, section }: { state?: string; section?: string }) {
  const data = useMemo<ChSettingsData>(() => {
    if (state === 'player') return playerData(true);
    if (state === 'noteam') return playerData(false);
    const d = coachData();
    // The facts' own states: none of them loaded, and a team on its first day.
    if (state === 'factsfailed') return { ...d, facts: { ...d.facts!, phones: failed, inbox: failed, next: failed, roster: failed, reminder: failed, rounds: failed, setUp: failed } };
    if (state === 'new')
      return { ...d, facts: { ...d.facts!, phones: ok([]), inbox: ok({ total: 0, kinds: [] }), next: ok(null), roster: ok({ players: 0, latest: null }), reminder: ok(null), rounds: ok({ engineMin: 4, runsOn: null, players: [] }), setUp: ok({ term: false, course: false }) } };
    if (state === 'failed') return { ...d, profile: failed, delivery: failed, digest: failed, scoring: failed, reminders: failed, team: failed, joinCode: failed, coachhelm: failed };
    if (state === 'partial') return { ...d, delivery: failed, reminders: failed, digest: failed };
    // A men's and women's head coach: both codes on Team, each named.
    if (state === 'twoteams')
      return { ...d, programCodes: [{ teamId: d.teamId!, name: 'Varsity', gender: 'mens', code: 'K7M2Q9XA' }, { teamId: 'preview-team-w', name: 'Varsity Women', gender: 'womens', code: 'W4NP8RTE' }] };
    if (state === 'assistant') {
      const ch = d.coachhelm && !d.coachhelm.error ? d.coachhelm.value : null;
      return { ...d, coachhelm: ch ? ok({ ...ch, team: { enabled: true, disabledAt: null, isHeadCoach: false } }) : d.coachhelm };
    }
    return d;
  }, [state]);

  const writes = useMemo<ChSettingsWrites>(() => {
    const r = (): Promise<ChResult> => wait(state === 'failwrites' ? { success: false, error: 'preview' } : { success: true });
    return {
      saveProfile: r,
      uploadAvatar: () => wait({ success: false, error: 'Uploads are off in the preview.' }),
      changeEmail: r,
      changePassword: r,
      setDelivery: r,
      setDigest: r,
      setRoutingCell: r,
      setRoutingAll: r,
      setRoutingQuiet: r,
      saveScoring: r,
      comingEvents: () => wait({ success: true, data: { count: 14, next: '2026-10-15T19:00:00Z' } }),
      saveReminders: r,
      saveTeam: r,
      regenerateCode: () => wait(state === 'failwrites' ? { success: false } : { success: true, data: { joinCode: 'R4T8W2PL' } }),
      saveGolf: r,
      leaveTeam: r,
      requestJoin: r,
      cancelRequest: r,
      setCoachHelmCoach: r,
      setCoachHelmTeam: r,
      savePhilosophy: (id) => wait(state === 'failwrites' ? { success: false } : { success: true, data: { id: id ?? 'ph1' } }),
      deleteAccount: r,
      signOut: async () => {},
      cleanupAfterDelete: async () => {},
      refresh: () => {},
      staff: {
        list: () => wait(state === 'failed' ? { success: false, error: 'preview' } : { success: true, data: state === 'assistant' ? PREVIEW_STAFF_AS_ASSISTANT : PREVIEW_STAFF }),
        pending: () => wait(state === 'assistant' ? { success: false, error: 'Only a head coach of this team can do that.' } : state === 'failed' ? { success: false, error: 'preview' } : { success: true, data: PREVIEW_PENDING_COACHES }),
        invite: (role) => wait(state === 'failwrites' ? { success: false, error: 'Only a head coach of this team can invite staff.' } : { success: true, data: { token: 'preview-token', code: 'STAFF7QX', role, hours: 72 } }),
        approve: r,
        decline: r,
      },
    };
  }, [state]);

  // `nativeprompt`, `nativeon` and `nativeoff`: the iOS app, where web push is unsupported and the row is Apple's push
  // before iOS has asked, allowed and turned off (CH-8902, CH-8903); `nativefailed` is allowed but not connected.
  const nativeStatus = ({ nativeprompt: 'prompt', nativeon: 'granted', nativeoff: 'denied', nativefailed: 'granted' } as const)[state as 'nativeprompt' | 'nativeon' | 'nativeoff' | 'nativefailed'];
  const [nativeNow, setNativeNow] = useState<ChNativePush['status'] | undefined>(nativeStatus);
  const device: ChDevice = {
    native: true,
    push: nativeStatus
      ? { status: 'unsupported', pending: false, subscribe: () => wait({ ok: false }), unsubscribe: () => wait({ ok: true }) }
      : { status: 'subscribed', pending: false, subscribe: () => wait({ ok: true }), unsubscribe: () => wait({ ok: true }), test: () => wait(state === 'failwrites' ? { ok: false, error: 'No device has push on yet.' } : { ok: true, sent: 1 }) },
    nativePush: nativeNow
      ? { status: nativeNow, connection: state === 'nativefailed' ? 'failed' : 'connected', pending: false, turnOn: async () => setNativeNow('granted'), retry: async () => {}, openSettings: () => {} }
      : undefined,
  };
  const valid = ['account', 'notifications', 'team', 'golf', 'coachhelm', 'preferences'];
  return (
    <SchoolCalendarContext.Provider value={state === 'failed' ? schoolFailed : school}>
      <SettingsView data={data} writes={writes} device={device} initialSection={(valid.includes(section ?? '') ? section : 'account') as ChSettingsSection} opened={valid.includes(section ?? '')} onDeleted={() => {}} />
    </SchoolCalendarContext.Provider>
  );
}
