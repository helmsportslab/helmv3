'use client';

import { useEffect, useRef, useState } from 'react';
import { useGolfUserOptional } from '@/contexts/golf-user-context';
import type { ChAskTeam } from '../../../data/coachhelm-chat-shape';
import { teamSwitchFor, useTeamSwitch, type ChTeamSwitch } from '../../../shell/team-switch';
import { useToast } from '../../../ui/Toast';

/**
 * A saved chat opens with its own team. CoachHelm answers from the team the coach is on, so a chat started for another of their teams
 * brings the page to that team first: the same switch as the team menu, and as a notification from another team, with the same words.
 * It happens once, when the chat opens; a coach who then picks another team from the menu stays on it.
 *
 * Nothing happens for a chat without a team, one on the team already open, or a coach who can't switch to its team.
 */
export function FollowChatTeam({ team }: { team: ChAskTeam | null | undefined }) {
  const user = useGolfUserOptional();
  // Decided when the chat opens, never again: the switch itself changes the coach's team.
  const [follows] = useState(() => {
    const teams = team && user ? teamSwitchFor(user) : null;
    return !!team && !!teams && teams.activeId !== team.id && teams.choices.some((c) => c.id === team.id);
  });
  const teams = follows && user ? teamSwitchFor(user) : null;
  return team && teams ? <Follow to={team} teams={teams} /> : null;
}

function Follow({ to, teams }: { to: ChAskTeam; teams: ChTeamSwitch }) {
  const toast = useToast();
  const { pick } = useTeamSwitch(teams, () => toast({ title: `Switched to ${to.label}` }));
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    pick(to.id);
  }, [pick, to.id]);
  return null;
}
