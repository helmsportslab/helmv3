'use client';

import { chStayTo } from '../../../lib/nav-motion';
import { ArrowUpRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { COACH_PLAYER_VIEWS, PLAYER_HELM_DEVELOPMENT_HREF, PLAYER_HELM_HREF, PLAYER_HELM_TAB_LABEL, type PlayerHelmView } from '../../../data/coachhelm-views-shape';
import { useChPhone } from '../../../lib/use-phone';
import { useHelmViews } from '../../../shell/context';
import { rebuiltHref } from '../../../shell/nav';
import { Button, IconButton } from '../../../ui/Button';
import { Segmented } from '../../../ui/Segmented';

const VIEWS: readonly PlayerHelmView[] = ['board', 'standing', 'deep-dive'];
/** The player's Ask: a view of this page with its own address, and no read of its own for the strip to wait on. */
export const PLAYER_ASK_HREF = '/golf/dashboard/coachhelm?view=ask';
/** A tab of the player's strip: a view of this page, or Ask. */
export type PlayerHelmTab = PlayerHelmView | 'ask';
type PlayerTab = PlayerHelmTab;
/** A tab's address, for the owner's `useViewSwitch`: Ask's own, or the view's (`viewHref`, the player's own by default). */
export function playerHelmTabHref(tab: PlayerHelmTab, viewHref: (view: PlayerHelmView) => string = (view) => PLAYER_HELM_HREF[view]): string {
  return tab === 'ask' ? PLAYER_ASK_HREF : viewHref(tab);
}

/**
 * The player's CoachHelm sub-navigation, the player's counterpart of the coach's Board and Ask strip (CH-13923): Board, Standing
 * and Deep dive are views of this page, so they are one radiogroup and a choice is a route change, a real address that reloads and
 * shares. Game profile was a fourth until it folded into Standing ("How you play"; design call, Nav). Development is not a view of this page (it is Stats' Development tab), so it is a link after
 * the group, drawn only while that screen is rebuilt, never a radio.
 *
 * One Segmented at both widths (S6, owner, 10 Dec 2026): on the phone it fills the strip's row as the coach's does, and
 * Development is an arrow key after it (the chip row that scrolled sideways under a fade is gone).
 *
 * It is controlled: `active` is the view the tap has chosen (at once, not when the server answers) and `onGo` changes view. The
 * page that draws it owns that state (`useViewSwitch`), because it is the page that dims and is marked busy while the next view loads.
 * Ask goes through `onGo` too (P1-57, GAP-H-07): it is a route that takes seconds, so its tab takes the selection on the tap and
 * the page dims as for any view. Only a strip drawn without an owner pushes Ask's address itself.
 *
 * `coach`: a coach's views of one player (spec A): Deep dive and Standing, in that order. The Board is not one of them
 * (the way back is the header's link and the phone's Back), and Development is the player's own link, so it is not drawn.
 *
 * `held`: drawn by a loading skeleton (desktop), inert and hidden from assistive tech, so the strip stands where and as wide as the
 * page draws it and does not morph from a bar into itself when the page lands.
 */
export function PlayerHelmTabs({ active, onGo, coach = false, held = false }: { active: PlayerTab; onGo?: (view: PlayerTab) => void; coach?: boolean; held?: boolean }) {
  const phone = useChPhone();
  const router = useRouter();
  const helmViews = useHelmViews();
  const ask = !coach && !!helmViews.playerAsk;
  const go = (v: PlayerTab) => (onGo ? onGo(v) : v === 'ask' ? chStayTo(() => router.push(PLAYER_ASK_HREF)) : undefined);
  const development = coach ? null : rebuiltHref(PLAYER_HELM_DEVELOPMENT_HREF, 'player');
  const views: readonly PlayerTab[] = coach ? COACH_PLAYER_VIEWS : ask ? [...VIEWS, 'ask'] : VIEWS;
  const labelOf = (v: PlayerTab) => (v === 'ask' ? 'Ask' : PLAYER_HELM_TAB_LABEL[v]);

  return (
    <div className={'ch-br-seg' + (phone && coach ? '' : ' ch-hv-tabs' + (phone ? ' is-phone' : ''))} data-ch-strip="" data-ch-code={held ? undefined : 'CH-13930'} inert={held || undefined} aria-hidden={held || undefined}>
      {/* A coach's view of one player has no Development key: on the phone the strip is a plain block and the switch spans the
          row with its own `block`, as the file's does (S6); no page CSS restyles it (CONS-31). */}
      <Segmented<PlayerTab> label="CoachHelm view" value={active} options={views.map((v) => ({ value: v, label: labelOf(v) }))} onChange={(v) => go(v)} block={phone && coach} />
      {development &&
        (phone ? (
          // The phone's row holds the four views whole; Development, a link out, is its arrow key after them (a 44pt key named
          // "Development"), so the row no longer scrolls under a fade.
          <IconButton data-ctl="CTL-P013-307" href={development} icon={ArrowUpRight} label="Development" />
        ) : (
          <Button data-ctl="CTL-P013-291" variant="ghost" size="sm" href={development} rightIcon={ArrowUpRight}>
            Development
          </Button>
        ))}
    </div>
  );
}
