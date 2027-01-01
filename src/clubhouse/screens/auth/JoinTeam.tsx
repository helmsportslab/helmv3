'use client';

import { useIsPresent } from 'motion/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { haptic } from '../../lib/haptics';
import { useRefresh } from '../../lib/use-refresh';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { chReport } from '../../lib/track';
import { Avatar } from '../../ui/Avatar';
import { AuthNotice } from './AuthNotice';
import { JOINED_SEEN_MS, OPENING_PUSH_MS } from './auth-motion';
import { GateFrame, useGateView } from './GateFrame';
import { GateKey } from './gate-fields';
import { gateWrites, type GateWrites } from './gate-writes';
import { Pass } from './Pass';
import { classLabel, joinFailure, LEAVE_TEAM_HREF } from './join-team-state';

export interface JoinTeamData {
  code: string;
  team: { id: string; name: string; season?: string | null; organization?: { name: string; city?: string | null; state?: string | null; logoUrl?: string | null } };
  player: { name: string; year: string; email?: string | null };
  /** The other team this player is on, by name; absent for a player on no team, on this one, or when it couldn't be read. */
  currentTeam?: string | null;
}

export type JoinStage = 'confirm' | 'joined' | 'already';

/**
 * /golf/join/[code] in Clubhouse: the team the code names, and who is joining, before anything is joined. It is today's
 * confirm screen (`golf-join-team-client.tsx`) with the same call, `processGolfTeamInvitation(code, playerId)`, and the
 * same way on: the dashboard. Who is signed in is shown with a way out of it, so a link opened on someone else's
 * browser cannot join the wrong person. A code that names no team is `JoinInvalid`.
 *
 * `playerId` is not here: the page hands the action what it resolved, and this screen only carries it.
 */
export function JoinTeam({ data, playerId, writes = gateWrites, initial, navigate }: { data: JoinTeamData; playerId: string; writes?: GateWrites; initial?: { stage?: JoinStage; failure?: string }; navigate?: (href: string) => void }) {
  const router = useRouter();
  const reduced = useChReducedMotion();
  const { view, dir, moved, go, stageRef } = useGateView<JoinStage>(initial?.stage ?? 'confirm');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ message: string; tone: 'danger' | 'warning'; code: string } | null>(initial?.failure ? joinFailure(initial.failure) : null);
  const [leaving, setLeaving] = useState(false);
  const inFlight = useRef(false);
  const left = useRef(false);
  const { team, player } = data;
  const to = (href: string) => (navigate ? navigate(href) : router.push(href));
  // Off the page, the walk to the dashboard is off too.
  const leaveTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(leaveTimer.current), []);
  const leave = () => {
    window.clearTimeout(leaveTimer.current);
    if (left.current) return;
    left.current = true;
    setLeaving(true);
    leaveTimer.current = window.setTimeout(() => to('/golf/dashboard'), reduced ? 100 : Math.max(100, OPENING_PUSH_MS));
  };

  async function join() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setFailure(null);
    // No press: the answer (joined, or refused) is this moment's one haptic.
    try {
      const result = await writes.join(data.code, playerId);
      if (!result.success) {
        haptic(/already on|one team/i.test(result.error ?? '') ? 'warning' : 'error');
        setFailure(joinFailure(result.error));
        inFlight.current = false;
        setBusy(false);
        return;
      }
      haptic('success');
      go(result.alreadyMember ? 'already' : 'joined');
      // As today's page: the success is seen for a moment, then the dashboard.
      leaveTimer.current = window.setTimeout(leave, reduced ? 1200 : JOINED_SEEN_MS);
    } catch (err) {
      chReport(err, { surface: 'auth.join', action: 'join', severity: 'high' });
      haptic('error');
      setFailure(joinFailure(null, true));
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <GateFrame
      label={`Join ${team.name}`}
      tall
      say={{ title: view === 'confirm' ? 'You’re invited.' : 'Good to have you.', line: team.organization?.name ?? 'Your team on GolfHelm' }}
      back={{ href: '/golf/join', label: 'Code' }}
      phase={leaving ? 'opening' : 'login'}
      viewKey={view}
      dir={dir}
      stageRef={stageRef}
    >
      {view === 'confirm' ? (
        <div className="ch-au-form" data-ch-code="CH-15934">
          <h1>Join the team</h1>
          <p className="ch-au-sub">Your coach’s code opens this team.</p>
          <TeamPass team={team}>
            <Avatar name={player.name} size="lg" />
            <div>
              <span>Joining as</span>
              <b>{player.name}</b>
              {classLabel(player.year) && <span>{classLabel(player.year)}</span>}
            </div>
            <button data-ctl="CTL-P015-016"
              type="button"
              className="ch-au-plate__swap"
              onClick={() => void writes.switchAccount(`/golf/join/${data.code}`)}
              // CH-15938: the way out of the wrong account.
              data-ch-code="CH-15938"
            >
              Not you?
            </button>
            {player.email && <span className="ch-au-pass__mail">{player.email}</span>}
          </TeamPass>
          {data.currentTeam && (
            <p className="ch-au-body" data-ch-code="CH-15983">
              You’re on {data.currentTeam}, and players are on one team at a time. <Link data-ctl="CTL-P015-104" href={LEAVE_TEAM_HREF}>Leave it in Settings</Link> first, then join.
            </p>
          )}
          {failure && (
            <div className="ch-au-err" key={failure.message}>
              <AuthNotice tone={failure.tone} code={failure.code}>
                {failure.message}
              </AuthNotice>
            </div>
          )}
          <GateKey data-ctl="CTL-P015-017" idle={`Join ${team.name}`} working="Joining…" busy={busy} type="button" onClick={() => void join()} code="CH-15432" />
          <p className="ch-au-alt">
            <Link data-ctl="CTL-P015-018" href="/golf/dashboard">Not now</Link>
          </p>
        </div>
      ) : (
        <Joined team={team} player={player.name} already={view === 'already'} focusOnMount={moved} onContinue={leave} />
      )}
    </GateFrame>
  );
}

/** The team as its pass: the program, then whatever is known of where it is and the season. */
function TeamPass({ team, stamped, children }: { team: JoinTeamData['team']; stamped?: boolean; children: ReactNode }) {
  const o = team.organization;
  return (
    <Pass
      school={o?.name}
      team={team.name}
      logoUrl={o?.logoUrl}
      stamped={stamped}
      fields={[
        ['Home', o?.city && o.state ? `${o.city}, ${o.state}` : null],
        ['Season', team.season],
      ]}
    >
      {children}
    </Pass>
  );
}

function Joined({ team, player, already, focusOnMount, onContinue }: { team: JoinTeamData['team']; player: string; already: boolean; focusOnMount: boolean; onContinue: () => void }) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const present = useIsPresent();
  useEffect(() => {
    if (present && focusOnMount) titleRef.current?.focus({ preventScroll: true });
  }, [present, focusOnMount]);
  return (
    <div className="ch-au-form ch-au-sent" role="status" data-ch-code={already ? 'CH-15936' : 'CH-15937'}>
      <h1 ref={titleRef} tabIndex={-1}>
        {already ? `You’re already on ${team.name}` : `You’re on ${team.name}`}
      </h1>
      <p className="ch-au-sub">Team schedules, rounds and messages are in your dashboard.</p>
      <TeamPass team={team} stamped>
        <Avatar name={player} size="lg" />
        <div>
          <span>On the roster</span>
          <b>{player}</b>
        </div>
      </TeamPass>
      <GateKey data-ctl="CTL-P015-019" idle="Go to your dashboard" working="Opening…" type="button" onClick={onContinue} />
    </div>
  );
}

/**
 * The code could not be checked (the code lookup failed, or the auth server could not be reached; CH-15291): never
 * "That code doesn't match a team", which would send a player with a good code back to their coach. Try again re-runs
 * the page's read.
 */
export function JoinUnchecked() {
  const { refresh, refreshing } = useRefresh();
  return (
    <GateFrame label="We couldn’t check that code" say={{ title: 'Find your team.', line: 'A code from your coach is all it takes' }} back={{ href: '/golf', label: 'Home' }} viewKey="unchecked">
      <div className="ch-au-form" data-ch-code="CH-15291">
        <h1>We couldn’t check that code</h1>
        <div className="ch-au-err">
          <AuthNotice tone="danger">Your code may be fine. Nothing was joined. Try again in a moment.</AuthNotice>
        </div>
        <GateKey data-ctl="CTL-P015-091" idle="Try again" working="Checking…" busy={refreshing} type="button" onClick={refresh} />
      </div>
    </GateFrame>
  );
}

/** A code that names no team (today's "Invalid Invite Code"): what happened, and the one way forward. */
export function JoinInvalid({ navigate }: { navigate?: (href: string) => void } = {}) {
  const router = useRouter();
  const { view, dir, stageRef } = useGateView('invalid');
  const to = (href: string) => (navigate ? navigate(href) : router.push(href));
  return (
    <GateFrame label="That code doesn’t match a team" say={{ title: 'Find your team.', line: 'A code from your coach is all it takes' }} back={{ href: '/golf', label: 'Home' }} viewKey={view} dir={dir} stageRef={stageRef}>
      <div className="ch-au-form" role="alert" data-ch-code="CH-15935">
        <h1>That code doesn’t match a team</h1>
        <p className="ch-au-sub">It may have been typed wrong, or the team has changed its code. Check it with your coach.</p>
        <GateKey data-ctl="CTL-P015-020" idle="Try another code" working="Opening…" type="button" onClick={() => to('/golf/join')} />
        <p className="ch-au-alt">
          <Link data-ctl="CTL-P015-021" href="/golf/dashboard">Go to dashboard</Link>
        </p>
      </div>
    </GateFrame>
  );
}
