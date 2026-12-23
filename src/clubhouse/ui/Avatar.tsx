import type { ChYearKey } from '../lib/class-year';
import { initials as initialsOf } from '../lib/format';
import { AvatarPhoto } from './AvatarPhoto';

/** B19: the six coin tones (ui.css `.ch-avatar[data-tone]`); `sand` is the calm neutral itself. */
export const AVATAR_TONES = ['sand', 'stone', 'sage', 'mist', 'clay', 'heather'] as const;
export type AvatarTone = (typeof AVATAR_TONES)[number];

/**
 * B19: one tint rule. A person's coin takes its tone from their id, so two people who share a name are told apart and
 * a rename keeps the colour; a coin with no id (an invite, a team, a name read from text) falls back to the name.
 */
export function avatarTone(key: string): AvatarTone {
  let h = 7;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length] ?? 'sand';
}

/** CONS-33: the avatar steps. A number is the old way and is ratcheted (`__tests__/avatar-sizes.test.ts`). */
export const AVATAR_SIZES = { xs: 24, sm: 28, md: 36, lg: 40, xl: 64 } as const;
export type AvatarSize = keyof typeof AVATAR_SIZES;
/** F-0073: each step's initials, on the type scale (px; the coin is a fixed size, so its initials are too). */
export const AVATAR_TYPE: Record<AvatarSize, number> = { xs: 11, sm: 12, md: 13, lg: 14, xl: 22 };

/**
 * A coin too small for two initials (design review, 10 Nov 2026: 16px faces read "D(E(M"). Under 22px it shows one
 * initial at half its width, with the phone's 12px type floor lifted (ui.css `[data-small]`); under 14px it shows none.
 */
export const AVATAR_SMALL = 22;
const AVATAR_BARE = 14;

/** A numeric size takes the initials of the nearest step (the smaller on a tie). */
function typeOf(px: number): number {
  let best: AvatarSize = 'xs';
  for (const k of Object.keys(AVATAR_SIZES) as AvatarSize[]) {
    if (Math.abs(AVATAR_SIZES[k] - px) < Math.abs(AVATAR_SIZES[best] - px)) best = k;
  }
  return AVATAR_TYPE[best];
}

/**
 * A person's coin: their profile photo when they have one, else their initials on a calm neutral.
 * `id`: the person's stable id, the same one wherever they are drawn: a player's player id, else (a coach) their user id.
 */
export function Avatar({
  name,
  id,
  size = 'md',
  ring = false,
  dim = false,
  share,
  photo,
}: {
  name: string;
  id?: string | null;
  size?: AvatarSize | number;
  ring?: boolean;
  /** Accepted and not drawn. Owner, 5 Nov: coins are the calm neutral, whatever the year; the year shows in its chip and the class bar. */
  year?: ChYearKey | null;
  /** An inactive player's coin. */
  dim?: boolean;
  /**
   * The coin rides a push into the same coin on the page pushed in (lib/share-morph.ts, `data-ch-share`): a roster row's
   * coin grows into the profile's. Its ghost draws the initials as text (`data-ch-share-text`), as CSS draws them here.
   */
  share?: string;
  /**
   * Where their photo is read (`photoSrc`), or null for none. The initials stay underneath: they show until it has loaded,
   * and for good when it can't be. A coin with a photo doesn't ride the push, whose ghost can only draw initials.
   */
  photo?: string | null;
}) {
  const px = typeof size === 'number' ? size : AVATAR_SIZES[size];
  const small = px < AVATAR_SMALL;
  const type = small ? Math.round(px / 2) : typeof size === 'number' ? typeOf(size) : AVATAR_TYPE[size];
  const flight = photo ? undefined : share;
  const mark = px < AVATAR_BARE ? '' : small ? initialsOf(name).slice(0, 1) : initialsOf(name);
  return (
    <span
      className={'ch-avatar' + (ring ? ' ch-avatar--ring' : '')}
      data-tone={avatarTone(id || name)}
      data-dim={dim ? '' : undefined}
      data-small={small ? '' : undefined}
      style={{ ['--ch-av-size' as string]: `${px}px`, ['--ch-av-type' as string]: `${type}px` }}
      // The initials are drawn by CSS (ui.css .ch-avatar::before), not as text: a coin sits inside named buttons and links
      // ("Theo Marchetti, 70"), and text in it, hidden or not, counts as the control's visible label (axe
      // label-content-name-mismatch, audit 10 Dec 2026), so a voice user's "tap Theo" would not match a "T".
      data-mark={mark || undefined}
      data-ch-share={flight}
      data-ch-share-text={flight ? mark : undefined}
      aria-hidden="true"
    >
      {photo ? <AvatarPhoto key={photo} src={photo} /> : null}
    </span>
  );
}
