'use client';

import { ArrowRight, CalendarPlus, Check, CircleCheck, Copy, Link2, Share, UserPlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { zoneOptions } from '@/lib/golf/team-zone-options';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { haptic } from '../../lib/haptics';
import { chShareOrCopy, useCanShare } from '../../lib/native-share';
import { AuthNotice } from '../auth/AuthNotice';
import { InviteQr } from './InviteQr';
import { Act, Field, NextRow, Q, Tick, focusField, type NextStep, type StepProps } from './Steps';
import { COACH_INVITE_PATH, DIVISIONS, cleanCity, cleanState, coachNameProblem, deviceTeamZone, photoProblem, programProblem, slotCount, teamNameFor, type ProgramDetails } from './logic';
import { useOnboardWrites } from './writes-context';
import { Input } from '../../ui/Input';
import { Select } from '../../ui/Select';

/** The words under each division's tile (today's list is the abbreviations alone). */
const DIVISION_NAME: Record<(typeof DIVISIONS)[number], string> = { D1: 'Division I', D2: 'Division II', D3: 'Division III', NAIA: 'Intercollegiate', NJCAA: 'Junior college', Club: 'Club golf' };

/**
 * A new head coach's questions (/golf/coach, signed in already): the program and its team, then the coach, then the code
 * to hand to players. Today's three screens, with the same fields and the same `completeCoachOnboarding`. The member
 * card beside the questions is the coach's own and fills in with the program as it is typed.
 */

export function CProgram({ d, up, next, back, dir, phone }: StepProps) {
  const p = d.prog;
  const [err, setErr] = useState<{ field: 'org' | 'state'; message: string } | null>(null);
  // Read after the first paint: the server drawing this page has its own zone, not the coach's.
  const [device, setDevice] = useState('');
  useEffect(() => setDevice(deviceTeamZone()), []);
  const zone = p.timezone || device;
  const set = (patch: Partial<ProgramDetails>) => {
    up({ prog: { ...p, ...patch } });
    if (err) setErr(null);
  };
  const submit = () => {
    const bad = programProblem(p);
    if (bad) {
      setErr(bad);
      focusField(bad.field === 'org' ? 'ch-ox-corg' : 'ch-ox-cstate');
      return;
    }
    next();
  };
  return (
    <Q dir={dir} back={back} title="Set up your program." sub="A few details about your school and squad. Only the school is required." onSubmit={submit}>
      <div className="ch-ox-body">
        <div className="ch-ox-fields">
          <Field id="ch-ox-corg" label="School or organization" error={err?.field === 'org' ? err.message : null}>
            <Input
              kind="text"
              id="ch-ox-corg"
              value={p.org}
              onChange={(e) => set({ org: e.target.value.slice(0, 200) })}
              placeholder="Texas A&M University"
              autoComplete="organization"
              aria-invalid={err?.field === 'org' ? true : undefined}
              aria-describedby={err?.field === 'org' ? 'ch-ox-corg-e' : undefined}
              // eslint-disable-next-line jsx-a11y/no-autofocus -- the first question on this screen
              autoFocus={!phone}
            />
          </Field>
          <div>
            <div className="ch-ox-lbl" id="ch-ox-cdiv-k">
              Division <span className="ch-ox-opt">· optional</span>
            </div>
            <div className="ch-ox-tiles ch-ox-tiles--sm" role="radiogroup" aria-labelledby="ch-ox-cdiv-k">
              {DIVISIONS.map((v) => (
                <button data-ctl="CTL-P015-046"
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={p.division === v}
                  className="ch-ox-tile"
                  onClick={() => {
                    haptic('select');
                    // Choosing the one that is chosen clears it: the division is optional.
                    set({ division: p.division === v ? '' : v });
                  }}
                >
                  <b>{v}</b>
                  <span>{DIVISION_NAME[v]}</span>
                  <Tick />
                </button>
              ))}
            </div>
          </div>
          <Field id="ch-ox-cconf" label="Conference" optional>
            <Input kind="text" id="ch-ox-cconf" value={p.conference} onChange={(e) => set({ conference: e.target.value.slice(0, 100) })} placeholder="SEC" />
          </Field>
          <div>
            <div className="ch-ox-lbl">
              Location <span className="ch-ox-opt">· optional</span>
            </div>
            <div className="ch-ox-city">
              <div className="ch-ox-field">
                <label htmlFor="ch-ox-ccity">City</label>
                <div className="ch-ox-input">
                  <Input kind="text" id="ch-ox-ccity" value={p.city} onChange={(e) => set({ city: cleanCity(e.target.value) })} placeholder="College Station" autoComplete="address-level2" />
                </div>
              </div>
              <div className="ch-ox-field ch-ox-state">
                <label htmlFor="ch-ox-cstate">State</label>
                <div className="ch-ox-input" data-invalid={err?.field === 'state' ? '' : undefined}>
                  <Input
                    kind="text"
                    id="ch-ox-cstate"
                    value={p.state}
                    onChange={(e) => set({ state: cleanState(e.target.value) })}
                    maxLength={2}
                    autoCapitalize="characters"
                    autoComplete="address-level1"
                    placeholder="TX"
                    aria-invalid={err?.field === 'state' ? true : undefined}
                    aria-describedby={err?.field === 'state' ? 'ch-ox-cstate-e' : undefined}
                  />
                </div>
              </div>
            </div>
            {err?.field === 'state' && (
              <span className="ch-ox-error" id="ch-ox-cstate-e">
                {err.message}
              </span>
            )}
          </div>
          <div>
            <div className="ch-ox-lbl" id="ch-ox-cgender-k">
              Team
            </div>
            <div className="ch-ox-tiles ch-ox-tiles--sm ch-ox-tiles--two" role="radiogroup" aria-labelledby="ch-ox-cgender-k">
              {(['mens', 'womens'] as const).map((g) => (
                <button data-ctl="CTL-P015-047"
                  key={g}
                  type="button"
                  role="radio"
                  aria-checked={p.gender === g}
                  className="ch-ox-tile"
                  onClick={() => {
                    haptic('select');
                    set({ gender: g });
                  }}
                >
                  <b>{g === 'mens' ? 'Men’s' : 'Women’s'}</b>
                  <span>Golf team</span>
                  <Tick />
                </button>
              ))}
            </div>
          </div>
          <Field id="ch-ox-cteam" label="Team name" optional help={p.org.trim() ? `Left blank, it’s called “${teamNameFor(p)}”.` : 'For example, Men’s Golf or Women’s Golf.'}>
            <Input kind="text" id="ch-ox-cteam" value={p.team} onChange={(e) => set({ team: e.target.value.slice(0, 200) })} placeholder={p.gender === 'mens' ? 'Men’s Golf' : 'Women’s Golf'} />
          </Field>
          <div className="ch-ox-field">
            <label htmlFor="ch-ox-czone">Team timezone</label>
            <Select id="ch-ox-czone" value={zone} options={zone ? zoneOptions(zone) : [{ value: '', label: 'Your timezone' }]} onChange={(v) => set({ timezone: v })} describedBy="ch-ox-czone-h" />
            <span className="ch-ox-help" id="ch-ox-czone-h">
              Sets the time of every event and reminder.
            </span>
          </div>
        </div>
      </div>
      <Act phone={phone} />
    </Q>
  );
}

export function CProfile({ d, up, next, back, dir, phone }: StepProps) {
  const { finishCoach, uploadPhoto } = useOnboardWrites();
  const file = useRef<HTMLInputElement>(null);
  const [bad, setBad] = useState<'first' | 'last' | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Where a refusal points (the dashboard for a coach already on a program, the approval page for one waiting).
  const [errHref, setErrHref] = useState<string | null>(null);
  // One program per tap: a double tap must not run the setup twice and show the second refusal over the first success.
  const inFlight = useRef(false);
  const name = `${d.first} ${d.last}`.trim();

  // Bumped when they cancel, so a photo that lands late is not added behind them.
  const pick = useRef(0);

  const take = async (f: File | undefined) => {
    if (!f || uploading || inFlight.current) return;
    const p = photoProblem(f);
    if (p) {
      setErr(p);
      haptic('error');
      return;
    }
    setErr(null);
    setUploading(true);
    const mine = ++pick.current;
    const r = await uploadPhoto(f);
    if (mine !== pick.current) return;
    setUploading(false);
    if (!r.ok) {
      setErr(r.error);
      haptic('error');
      return;
    }
    up({ photoUrl: r.url });
    haptic('success');
  };

  const cancel = () => {
    pick.current++;
    setUploading(false);
  };

  const submit = async () => {
    if (busy || uploading || inFlight.current) return;
    const problem = coachNameProblem(d.first, d.last);
    if (problem) {
      setBad(problem.field);
      focusField(`ch-ox-c${problem.field}`);
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setErr(null);
    setErrHref(null);
    const r = await finishCoach(d.prog, name, d.title, d.photoUrl);
    if (!r.ok) {
      inFlight.current = false;
      setBusy(false);
      setErr(r.error);
      setErrHref(r.href ?? null);
      haptic('error');
      return;
    }
    haptic('success');
    next({ teamCode: r.joinCode }, 'cdone');
  };

  return (
    <Q dir={dir} back={back} hold={busy || uploading} title="How should players know you?" sub="Your name and title show on the roster and in messages." onSubmit={() => void submit()}>
      <div className="ch-ox-body">
        <div className="ch-ox-names">
          <label className="ch-ox-big" data-invalid={bad === 'first' ? '' : undefined}>
            <span>First name</span>
            <Input
              kind="name"
              id="ch-ox-cfirst"
              value={d.first}
              onChange={(e) => {
                up({ first: e.target.value.slice(0, 100) });
                setBad(null);
              }}
              placeholder="First"
              autoComplete="given-name"
              aria-invalid={bad === 'first' ? true : undefined}
              aria-describedby={bad === 'first' ? 'ch-ox-cname-e' : undefined}
              // eslint-disable-next-line jsx-a11y/no-autofocus -- the first question on this screen
              autoFocus={!phone}
            />
          </label>
          <label className="ch-ox-big" data-invalid={bad === 'last' ? '' : undefined}>
            <span>Last name</span>
            <Input
              kind="name"
              id="ch-ox-clast"
              value={d.last}
              onChange={(e) => {
                up({ last: e.target.value.slice(0, 100) });
                setBad(null);
              }}
              placeholder="Last"
              autoComplete="family-name"
              aria-invalid={bad === 'last' ? true : undefined}
              aria-describedby={bad === 'last' ? 'ch-ox-cname-e' : undefined}
            />
          </label>
        </div>
        <div className="ch-ox-hello" aria-live="polite" data-error={bad ? '' : undefined}>
          {bad ? <span id="ch-ox-cname-e">Add your {bad} name to continue.</span> : null}
        </div>
        <div className="ch-ox-fields">
          <Field id="ch-ox-ctitle" label="Title" optional>
            <Input kind="text" id="ch-ox-ctitle" value={d.title} onChange={(e) => up({ title: e.target.value.slice(0, 100) })} placeholder="Head coach" autoComplete="organization-title" />
          </Field>
          <div className="ch-ox-avrow">
            {d.photoUrl ? <img className="ch-ox-av ch-ox-in" src={d.photoUrl} alt="" /> : <Avatar name={name || 'Coach'} size={44} />}
            <div>
              <b>Photo</b>
              <span>{uploading ? 'Uploading…' : d.photoUrl ? 'Players see this on your messages.' : 'Optional. Players see it on your messages.'}</span>
            </div>
            <button data-ctl="CTL-P015-048" type="button" className="ch-ox-link" onClick={() => (uploading ? cancel() : file.current?.click())} disabled={busy}>
              {uploading ? 'Cancel upload' : d.photoUrl ? 'Replace' : 'Add a photo'}
            </button>
            {d.photoUrl && !uploading && (
              <button data-ctl="CTL-P015-049" type="button" className="ch-ox-link" onClick={() => up({ photoUrl: null })} disabled={busy}>
                Remove
              </button>
            )}
            <input
              ref={file}
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                // Emptied, so the same photo can be chosen again after a failure or Remove.
                e.target.value = '';
                void take(f);
              }}
            />
          </div>
        </div>
      </div>
      {err && (
        <div className="ch-ox-err">
          <AuthNotice tone="danger" code="CH-15035">
            {err}
            {errHref && (
              <>
                {' '}
                <a data-ctl="CTL-P015-050" href={errHref}>{errHref === '/golf/coach/pending' ? 'See your request' : 'Go to your dashboard'}</a>
              </>
            )}
          </AuthNotice>
        </div>
      )}
      <Act phone={phone} label="Create program" busy={busy} busyLabel="Creating your program…" icon={Check} disabled={uploading} />
    </Q>
  );
}

/** What a new program needs after its players. */
const COACH_STEPS: NextStep[] = [
  [CalendarPlus, 'Put the first event on the calendar', 'Players see it the day they join', '/golf/dashboard/calendar?new=1'],
  [UserPlus, 'Bring in your staff', 'An assistant coach gets their own code or link', '/golf/dashboard/settings?section=team'],
];

export function CDone({ d, finish, dir }: StepProps) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [failed, setFailed] = useState(false);
  const code = d.teamCode;
  const org = d.prog.org.trim();
  const copy = async (what: 'code' | 'link') => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(what === 'code' ? code : `${window.location.origin}${COACH_INVITE_PATH(code)}`);
      setFailed(false);
      setCopied(what);
      window.setTimeout(() => setCopied((c) => (c === what ? null : c)), 2000);
    } catch {
      // Nothing was copied, and it is not shown as if it were: the code is on screen to select.
      setFailed(true);
      haptic('error');
    }
  };
  // The system share sheet for the invite link where there is one (lib/native-share.ts); Copy invite link stays beside it.
  const canShare = useCanShare();
  const share = () => {
    if (!code) return;
    void chShareOrCopy({ title: 'Join our team on GolfHelm', text: `Join with code ${code}`, url: `${window.location.origin}${COACH_INVITE_PATH(code)}` }, () => copy('link'));
  };
  const n = code ? slotCount(code) : 8;
  const chars = (code ?? '').split('');
  const slots: Array<number | 'dash'> = [0, 1, 2, 3, 'dash', ...Array.from({ length: n - 4 }, (_, i) => i + 4)];
  return (
    <Q
      dir={dir}
      eyebrow={
        <>
          <Icon icon={CircleCheck} size={15} />
          Program created
        </>
      }
      title={org ? `${org} is ready.` : 'Your program is ready.'}
      sub={code ? 'Share your team code with players and they’ll be on the roster when they sign up.' : 'Your team is set up. Players can be added from the roster.'}
    >
      {code && (
        <div className="ch-ox-body">
          <div className="ch-ox-teamcode" data-ch-code="CH-15950">
            <div className="ch-ox-slots" role="img" aria-label={`Team code ${code.split('').join(' ')}`} style={{ ['--ch-ox-rest' as string]: String(n - 4) }}>
              {slots.map((i) =>
                i === 'dash' ? (
                  <b key="dash" aria-hidden="true" />
                ) : (
                  <span key={i} className="ch-ox-slot" data-filled="">
                    {chars[i] ?? ''}
                  </span>
                ),
              )}
            </div>
            <div className="ch-ox-teamcode__act">
              {/* The key's own done face crossfades to a check and "Copied" (W1); the live line below says it, so the key doesn't. */}
              <Button data-ctl="CTL-P015-051" size="sm" leftIcon={Copy} done={copied === 'code'} doneLabel="Copied" announceDone={false} onClick={() => void copy('code')}>
                Copy code
              </Button>
              <Button data-ctl="CTL-P015-052" size="sm" leftIcon={Link2} done={copied === 'link'} doneLabel="Copied" announceDone={false} onClick={() => void copy('link')}>
                Copy invite link
              </Button>
              {canShare && (
                <Button data-ctl="CTL-P015-094" size="sm" leftIcon={Share} onClick={share}>
                  Share invite link
                </Button>
              )}
            </div>
            {/* The same invitation, to hold up in a team meeting. */}
            <div className="ch-ox-hold">
              <span className="ch-ox-qrframe">
                <InviteQr path={COACH_INVITE_PATH(code)} label="Code that opens your team’s invite link" />
              </span>
              <span className="ch-ox-nextstep__t">
                <b>Hold this up at your next meeting</b>
                <em>Players scan it with their phone’s camera and land on your team.</em>
              </span>
            </div>
            <span className="ch-au-sr" aria-live="polite">
              {copied ? 'Copied to your clipboard' : ''}
            </span>
          </div>
          {failed && (
            <div className="ch-ox-err">
              <AuthNotice tone="warning" code="CH-15951">
                We couldn’t copy it from here. Select the code above and copy it.
              </AuthNotice>
            </div>
          )}
        </div>
      )}
      <div className="ch-ox-act">
        {/* Next (STATE-O3): a new team's dashboard is empty until players join, so the roster, where invites live, is first. */}
        <Button data-ctl="CTL-P015-053" variant="primary" size="lg" rightIcon={ArrowRight} onClick={() => finish('/golf/dashboard/roster')}>
          Invite players
        </Button>
        <Button data-ctl="CTL-P015-054" variant="ghost" size="lg" onClick={() => finish('/golf/dashboard')}>
          Go to your dashboard
        </Button>
      </div>
      <ul className="ch-ox-list" aria-label="Next steps">
        {COACH_STEPS.map((step) => (
          <NextRow key={step[1]} step={step} finish={finish} />
        ))}
      </ul>
    </Q>
  );
}
