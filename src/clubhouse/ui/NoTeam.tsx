'use client';

import { Users } from 'lucide-react';
import { stillOnTeam } from '@/lib/golf/inactive-team-words';
import { useInactiveTeam } from '../shell/context';
import { rebuiltHref } from '../shell/nav';
import { Button } from './Button';
import { EmptyState } from './States';

/**
 * The one "not on a team" state (CONS-10), a restricted page state: one icon, one title, what the page will hold once
 * there is a team (`body`, in the page's words for this role), and one way on: a coach sets the team up in Team
 * settings, a player joins one from Golf profile (CH-8302). `action={false}` where the page is that setting itself. It
 * fills the page; `inline` sits in a section. `before` is for someone who was on one: "right now", never "yet". The page
 * keeps its own code.
 *
 * A player marked inactive is still on their team, and a join is refused for it, so there the state names that team and
 * who can change it, in the words the refusal uses, with no button to a join that would be refused (SET-C6).
 */
export function NoTeam({ code, coach, body, action = true, inline = false, before = false }: { code: string; coach: boolean; body: string; action?: boolean; inline?: boolean; before?: boolean }) {
  const inactive = useInactiveTeam();
  const still = coach ? null : inactive;
  const settings = action && !still ? rebuiltHref(`/golf/dashboard/settings?section=${coach ? 'team' : 'golf'}`, coach ? 'coach' : 'player') : null;
  return (
    <EmptyState
      size={inline ? undefined : 'page'}
      code={code}
      kind="restricted"
      icon={Users}
      title={still ? stillOnTeam(still.name) : before ? 'You aren’t on a team right now' : 'You aren’t on a team yet'}
      body={still ? 'Ask your coach to make you active again, or to remove you before you join another team.' : body}
      action={
        settings ? (
          <Button data-ctl="CTL-P000-026" variant="primary" href={settings}>
            Open team settings
          </Button>
        ) : undefined
      }
    />
  );
}
