'use client';

import { LocateFixed, MapPin } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { isNativeApp } from '@/lib/utils/capacitor';
import { Button, useDoneFlash } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { haptic } from '../../lib/haptics';
import { chReport } from '../../lib/track';
import { Card, ReadFailed, useReportDirty, useSaveAction } from './parts';
import type { ChResult } from './model';
import { ActionSheet, HeldSheetsContext } from './phone/sheets';
import { Group } from './phone/ui';
import { Input } from '../../ui/Input';
import { COURSE_NOTE } from './skeleton-shape';
import { LateCard, LateGroup } from './waiting';
import { SunArc } from './widgets';

/**
 * The team's course location (P001-A1, D3-1; owner 2026-10-08): where the Clubhouse's global light takes its sun from,
 * set once here. The browser's own Geolocation reads where the coach is standing (at the course), rounded to two
 * decimals (about a kilometre); there is no geocoding service. Until it is set the light follows the team's time zone.
 *
 * In the iPhone app this never asks (APP-C20): a page's own location request there puts the website's question on top of
 * the iPhone's. The app says to set it in a browser, and can still rename or clear a course that is set. Asking in the
 * app needs Apple's own location request through a native plugin, which is not in the app yet.
 *
 * The columns arrive with migration 20261008150000 (held for the owner's apply). Until then the select that names them
 * fails and this section draws nothing: a missing column must never trouble the Team section. A read that fails for any
 * other reason says so with Try again, so the setting never goes missing without a word. The fields are typed here until `npm run db:types` runs after the apply.
 */
export interface ChCourseLocation {
  lat: number;
  lng: number;
  label: string | null;
}

export type ChCourseRead = { status: 'off' } | { status: 'failed' } | { status: 'ok'; value: ChCourseLocation | null };

export interface ChCourseSource {
  read(): Promise<ChCourseRead>;
  save(value: ChCourseLocation | null): Promise<ChResult>;
}

export const COURSE_LABEL_MAX = 80;

/** Two decimals: about a kilometre, enough for the sun and no closer to the coach's exact spot. */
export const roundCoord = (v: number): number => Math.round(v * 100) / 100 + 0;

/** The column is not there yet (the migration is unapplied): Postgres 42703, or PostgREST's schema-cache miss. */
export function isMissingColumn(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === '42703' || error.code === 'PGRST204' || /column .* does not exist|could not find the .* column/i.test(error.message ?? '');
}

type Row = { course_latitude: number | null; course_longitude: number | null; course_label: string | null };
type Untyped = {
  select(cols: string): { eq(c: string, v: string): { maybeSingle(): Promise<{ data: Row | null; error: { code?: string; message?: string } | null }> } };
  upsert(row: Record<string, unknown>, opts: { onConflict: string }): Promise<{ error: { code?: string; message?: string } | null }>;
};

export function liveCourseSource(teamId: string): ChCourseSource {
  // The generated types do not have the columns until the migration is applied and db:types runs. The client is made
  // only when a read or a write runs, and a client that can't be made (no Supabase config: tests, a bare preview) reads
  // as "off", so the row draws nothing rather than throwing on mount.
  const table = (): Untyped | null => {
    try {
      return createClient().from('golf_team_settings') as unknown as Untyped;
    } catch {
      // No Supabase config (tests, a bare preview): the row reads as off, by design.
      return null;
    }
  };
  return {
    async read() {
      const t = table();
      if (!t) return { status: 'off' };
      const { data, error } = await t.select('course_latitude, course_longitude, course_label').eq('team_id', teamId).maybeSingle();
      if (isMissingColumn(error)) return { status: 'off' };
      if (error) {
        chReport(error, { surface: 'settings.team', action: 'readCourseLocation' });
        return { status: 'failed' };
      }
      if (!data || data.course_latitude == null || data.course_longitude == null) return { status: 'ok', value: null };
      return { status: 'ok', value: { lat: data.course_latitude, lng: data.course_longitude, label: data.course_label } };
    },
    async save(v) {
      const t = table();
      if (!t) return { success: false, error: 'Settings are not connected.' };
      const { error } = await t.upsert(
        {
          team_id: teamId,
          course_latitude: v ? roundCoord(v.lat) : null,
          course_longitude: v ? roundCoord(v.lng) : null,
          course_label: v?.label?.trim().slice(0, COURSE_LABEL_MAX) || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'team_id' },
      );
      return error ? { success: false, error: error.message || 'failed' } : { success: true };
    },
  };
}

/** The live source, or the preview's and the tests' stand-in. */
export const CourseSourceContext = createContext<(teamId: string) => ChCourseSource>(liveCourseSource);

/** The iPhone app's answer in place of a location question. */
const SET_ON_THE_WEB = 'Set it in a browser at helmsportslabs.com, while you’re at the course.';

/** Where this device is, rounded; or the reason it can't say, in the coach's words. */
export function locateHere(geo: Geolocation | null | undefined = typeof navigator === 'undefined' ? undefined : navigator.geolocation): Promise<{ lat: number; lng: number } | { problem: string }> {
  if (isNativeApp()) return Promise.resolve({ problem: SET_ON_THE_WEB });
  if (!geo) return Promise.resolve({ problem: 'This browser can’t share its location.' });
  return new Promise((resolve) => {
    geo.getCurrentPosition(
      (p) => resolve({ lat: roundCoord(p.coords.latitude), lng: roundCoord(p.coords.longitude) }),
      (e) =>
        resolve({
          problem: e.code === 1 ? 'Location is off for this app. Allow it in your settings, then try again.' : 'Couldn’t find this device’s location. Try again outdoors.',
        }),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 5 * 60_000 },
    );
  });
}

/** Where the course is, in words: a set course reads by its name; a point just taken, or one with no name, as numbers. */
const whereText = (point: { lat: number; lng: number }, name: string | null) => name || `${point.lat.toFixed(2)}, ${point.lng.toFixed(2)}`;

function useCourseLocation(teamId: string) {
  const sourceFor = useContext(CourseSourceContext);
  const [source] = useState(() => sourceFor(teamId));
  const [read, setRead] = useState<ChCourseRead | null>(null);
  const [draft, setDraft] = useState<{ lat: number; lng: number } | null>(null);
  const [label, setLabel] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const router = useRouter();

  useEffect(() => {
    let live = true;
    source
      .read()
      .then((r) => {
        if (!live) return;
        setRead(r);
        if (r.status === 'ok') setLabel(r.value?.label ?? '');
      })
      // A read that throws (a dropped connection) is a failed read like any other: the row offers Try again.
      .catch((err: unknown) => {
        chReport(err, { surface: 'settings.team', action: 'readCourseLocation' });
        if (live) setRead({ status: 'failed' });
      });
    return () => {
      live = false;
    };
  }, [source, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const saved = read?.status === 'ok' ? read.value : null;
  // W1: a saved location shows on the key (a check and "Saved" for a moment), not as a toast; a clear still says so.
  const [justSaved, flashSaved] = useDoneFlash();
  const save = useSaveAction(
    'settings.saveCourseLocation',
    (value: ChCourseLocation | null) => source.save(value),
    (value: ChCourseLocation | null) => (value ? { done: '', failed: 'Couldn’t save the course location' } : { done: 'Course location cleared', failed: 'Couldn’t clear the course location' }),
    (_r, value) => {
      setRead({ status: 'ok', value: value ? { lat: roundCoord(value.lat), lng: roundCoord(value.lng), label: value.label?.trim() || null } : null });
      setDraft(null);
      if (!value) setLabel('');
      else flashSaved();
      // The shell reads the place with the page: a fresh read moves the sun.
      router.refresh();
    },
  );
  // Clearing takes the location away for the whole team, and only someone at the course can set it again: it asks first.
  const [clearing, setClearing] = useState(false);
  const clear = {
    open: clearing,
    ask: () => setClearing(true),
    keep: () => setClearing(false),
    run: () => {
      setClearing(false);
      void save.run(null);
    },
  };

  const locate = useCallback(async () => {
    haptic('press');
    setProblem(null);
    setLocating(true);
    const r = await locateHere();
    setLocating(false);
    if ('problem' in r) setProblem(r.problem);
    else setDraft(r);
  }, []);

  // The rows draw only after the read above, so the server and the first paint never see this answer.
  const inApp = isNativeApp();
  const point = draft ?? (saved ? { lat: saved.lat, lng: saved.lng } : null);
  const dirty = draft !== null || (saved !== null && label.trim() !== (saved.label ?? ''));
  useReportDirty('course', dirty);
  const discard = () => {
    setDraft(null);
    setLabel(saved?.label ?? '');
    setProblem(null);
  };
  const where = point ? whereText(point, draft ? null : (saved?.label ?? null)) : null;
  return { read, retry, saved, point, where, label, setLabel, problem, locating, locate, dirty, save, clear, justSaved, inApp, discard };
}

const SAVES = 'Saves where your home course is, so sunset times match it.';
const UNTIL = 'Your team sees it, to about half a mile. Until it’s set, sunset times follow your team’s time zone.';
const CLEAR_WORDS = { title: 'Clear the course location?', body: 'Sunset times go back to your team’s time zone. To set it again, someone has to be at the course.', action: 'Clear location' };
const NOTE_IN_APP = `${SAVES} ${SET_ON_THE_WEB} ${UNTIL}`;

/** Desktop: a Settings card under Scoring, its place held while it reads. Draws nothing where the columns don't exist. */
export function CourseLocationCard({ teamId }: { teamId: string }) {
  const c = useCourseLocation(teamId);
  const labelId = useId();
  if (c.read?.status === 'failed') return <ReadFailed what="Your course location" code="CH-8320" onRetry={c.retry} title="Course location" />;
  if (!c.read) return <LateCard of="course" />;
  if (c.read.status !== 'ok') return null;
  const value = c.point ? { lat: c.point.lat, lng: c.point.lng, label: c.label } : null;
  // In the app a name with no point could never be saved.
  const nameable = !c.inApp || c.point !== null;
  return (
    <Card
      id="set-course"
      code="CH-8320"
      title="Course location"
      description={c.inApp ? NOTE_IN_APP : COURSE_NOTE}
      foot={
        <>
          <span className="ch-set-course__state">{c.saved ? `Set${c.saved.label ? `: ${c.saved.label}` : ''}` : 'Not set'}</span>
          <span className="ch-set-course__acts">
            {c.saved && (
              <Button data-ctl="CTL-P008-043" variant="ghost" size="sm" onClick={c.clear.ask} disabled={c.save.pending}>
                Clear
              </Button>
            )}
            <Button data-ctl="CTL-P008-044" variant="primary" size="sm" done={c.justSaved} onClick={() => c.dirty && value && void c.save.run(value)} disabled={!c.justSaved && (!c.dirty || !value || c.save.pending)}>
              Save
            </Button>
          </span>
        </>
      }
    >
      <div className="ch-set-course">
        <SunArc />
        <div className="ch-set-course__where">
          <Icon icon={MapPin} size={15} />
          <span className="ch-num">{c.where ?? 'No location yet'}</span>
          {!c.inApp && (
            <Button data-ctl="CTL-P008-045" variant="secondary" size="sm" leftIcon={LocateFixed} onClick={() => void c.locate()} disabled={c.locating}>
              {c.locating ? 'Finding you…' : 'Use this device’s location'}
            </Button>
          )}
        </div>
        {c.problem && (
          <p className="ch-set-course__problem" role="alert">
            {c.problem}
          </p>
        )}
        {nameable && (
          <div className="ch-field">
            <label htmlFor={labelId} className="ch-field__label">
              Name
            </label>
            <Input
              kind="text"
              id={labelId}
              className="ch-input"
              value={c.label}
              maxLength={COURSE_LABEL_MAX}
              placeholder="Home course"
              onChange={(e) => c.setLabel(e.target.value)}
              aria-describedby={c.point ? undefined : `${labelId}-h`}
            />
            {!c.point && (
              <span id={`${labelId}-h`} className="ch-field__help">
                The name saves with the location.
              </span>
            )}
          </div>
        )}
      </div>
      <Modal
        head="large"
        open={c.clear.open}
        onClose={c.clear.keep}
        icon={MapPin}
        title={CLEAR_WORDS.title}
        description={CLEAR_WORDS.body}
        footer={
          <>
            <Button data-ctl="CTL-P008-132" variant="secondary" onClick={c.clear.keep}>
              Keep it
            </Button>
            <Button data-ctl="CTL-P008-133" variant="danger" feel="warning" onClick={c.clear.run}>
              {CLEAR_WORDS.action}
            </Button>
          </>
        }
      />
    </Card>
  );
}

/** Phone: a Settings group with the same three things: where it is, Use this device's location, and Clear. */
export function CourseLocationPhone({ teamId }: { teamId: string }) {
  const c = useCourseLocation(teamId);
  const labelId = useId();
  // Typed here in the page, not in a sheet: Back out of Team asks before it is lost, as a sheet's would (CH-8509).
  const register = useContext(HeldSheetsContext);
  const [leaving, setLeaving] = useState(false);
  const held = useRef(false);
  useEffect(() => {
    held.current = c.dirty;
  }, [c.dirty]);
  useEffect(() => register?.({ held: () => held.current, requestClose: () => setLeaving(true) }), [register]);
  if (c.read?.status === 'failed') {
    return (
      <Group title="Course location" code="CH-8320">
        <ReadFailed bare what="Your course location" code="CH-8320" onRetry={c.retry} />
      </Group>
    );
  }
  if (!c.read) return <LateGroup of="course" />;
  if (c.read.status !== 'ok') return null;
  const value = c.point ? { lat: c.point.lat, lng: c.point.lng, label: c.label } : null;
  // In the app a name with no point could never be saved.
  const nameable = !c.inApp || c.point !== null;
  return (
    <>
    <Group id="set-course" title="Course location" note={c.inApp ? NOTE_IN_APP : COURSE_NOTE} code="CH-8320">
      <div className="ch-setm-row is-info ch-setm-draw">
        <SunArc />
      </div>
      <div className="ch-setm-row ch-set-course__prow">
        <span className="ch-setm-row__l">Location</span>
        <span className="ch-setm-row__v ch-num">{c.where ?? 'Not set'}</span>
      </div>
      {!c.inApp && (
        <button data-ctl="CTL-P008-046" type="button" className="ch-setm-row is-plain" onClick={() => void c.locate()} disabled={c.locating}>
          <span className="ch-setm-row__l">{c.locating ? 'Finding you…' : 'Use this phone’s location'}</span>
        </button>
      )}
      {c.problem && (
        <p className="ch-set-course__problem ch-setm-row" role="alert">
          {c.problem}
        </p>
      )}
      {/* The name is usable before there is a point (a denied or unavailable location); it saves with the location. */}
      {nameable && (
        <label className="ch-setm-row ch-set-course__prow" htmlFor={labelId}>
          <span className="ch-setm-row__l">Name</span>
          <Input kind="text" id={labelId} className="ch-set-course__pin" value={c.label} maxLength={COURSE_LABEL_MAX} placeholder="Home course" onChange={(e) => c.setLabel(e.target.value)} />
        </label>
      )}
      {((c.dirty && value) || c.justSaved) && (
        <button data-ctl="CTL-P008-047" type="button" className="ch-setm-row is-plain" onClick={() => c.dirty && value && void c.save.run(value)} disabled={c.save.pending}>
          <span className="ch-setm-row__l ch-set-course__save">{c.justSaved ? 'Saved' : 'Save'}</span>
        </button>
      )}
      {c.saved && !c.dirty && (
        <button data-ctl="CTL-P008-048" type="button" className="ch-setm-row is-plain" onClick={c.clear.ask} disabled={c.save.pending}>
          <span className="ch-setm-row__l">Clear</span>
        </button>
      )}
    </Group>
    <ActionSheet open={c.clear.open} onClose={c.clear.keep} title={CLEAR_WORDS.title} message={CLEAR_WORDS.body} actions={[{ label: CLEAR_WORDS.action, onClick: c.clear.run }]} />
    <ActionSheet
      open={leaving}
      onClose={() => setLeaving(false)}
      code="CH-8509"
      title="Discard your changes?"
      message="The course location hasn’t been saved."
      cancelLabel="Keep editing"
      actions={[
        {
          label: 'Discard changes',
          onClick: () => {
            setLeaving(false);
            held.current = false;
            c.discard();
            window.history.back();
          },
        },
      ]}
    />
    </>
  );
}
