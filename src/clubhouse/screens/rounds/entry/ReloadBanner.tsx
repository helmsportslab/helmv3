'use client';

import { LogIn, RotateCw, TriangleAlert } from 'lucide-react';
import { Button } from '../../../ui/Button';
import { Icon } from '../../../ui/Icon';
import '../../../styles/rounds-track.css';

/*
 * The banners are the shot screen's note with an action, the one the hole
 * review draws when a hole doesn't save (`.ch-rt-note`, CH-11003): an icon, a
 * bold first sentence, what to do, and a small button.
 */

/**
 * CH-11902: the round changed on another device, and this one has stopped
 * saving. The legacy screens set `roundConflictBlocked` when a background poll
 * or a save proves the server moved past this device's copy (the round-write
 * calls are a full replace guarded by `expectedUpdatedAt`), and from then on
 * every write refuses, so a stale device can't overwrite newer holes. The only
 * way forward is a reload, and the legacy banner (the tracking-step error
 * banner in new-round-client, the error display in continue-round-client)
 * says so and shows Reload, with no Dismiss: there is nothing to dismiss.
 *
 * It sits above the shot screen, in amber (a step to take, not a failure).
 * `reloading` is the beat after Reload is tapped while the page goes away;
 * the button waits. The legacy screens draw no "restoring" or "back online"
 * state here (the offline warning banner is a no-op, and the recovery dialog
 * has its own restoring state), so this has none either. It appears silent:
 * a banner drawn by an effect is not the person's own write (Article XX).
 */
export function ReloadBanner({ reloading = false, onReload }: { reloading?: boolean; onReload: () => void }) {
  return (
    <div className="ch-rt-note is-warn" role="alert" data-ch-code="CH-11902">
      <Icon icon={RotateCw} size={15} />
      <span>
        <b>This round was updated on another device.</b> Saving is paused here so this device can’t overwrite the newer round. Reload to continue.
      </span>
      <Button data-ctl="CTL-P011-075" variant="secondary" size="sm" busy={reloading} onClick={onReload}>
        {reloading ? 'Reloading…' : 'Reload'}
      </Button>
    </div>
  );
}

/**
 * CH-11935: the player was signed out mid-round, so no save can land until they sign in (RND-C10). It is a step to take, not a
 * failure: the holes and shots are on this phone, play goes on, and signing in comes back to the round, whose copy here
 * is then sent. It leaves by itself when a save lands (the player signed in on another tab), so there is nothing to dismiss.
 */
export function SignInBanner({ leaving = false, onSignIn }: { leaving?: boolean; onSignIn: () => void }) {
  return (
    <div className="ch-rt-note is-warn" role="alert" data-ch-code="CH-11935">
      <Icon icon={LogIn} size={15} />
      <span>
        <b>You’re signed out.</b> This round is kept on this phone. Sign in to save it, then carry on where you left off.
      </span>
      <Button data-ctl="CTL-P011-194" variant="secondary" size="sm" busy={leaving} onClick={onSignIn}>
        {leaving ? 'Opening…' : 'Sign in'}
      </Button>
    </div>
  );
}

/**
 * CH-11013: an error the round reported while tracking (a failed checkpoint
 * or auto-save, a restore or discard that didn't work). The legacy new-round
 * screen shows it in a dismissible banner above the shot screen (B4: before
 * it, none of these had a visible surface outside a submit); Dismiss hides
 * it and nothing else. `message` is the sentence the round gave.
 *
 * Dismiss is silent: it only hides a message, and D-70 keeps other taps
 * quiet. The banner itself is silent too: it is drawn by the round, not by
 * a tap (Article XX).
 */
export function RoundErrorBanner({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div className="ch-rt-note is-danger" role="alert" data-ch-code="CH-11013">
      <Icon icon={TriangleAlert} size={15} />
      <span>{message}</span>
      <Button data-ctl="CTL-P011-076" variant="ghost" size="sm" onClick={onDismiss}>
        Dismiss
      </Button>
    </div>
  );
}
