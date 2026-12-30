import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chNavKind, chNavShown, chPushTo, grabPush, underFor } from '../nav-motion';
import { endShare } from '../share-morph';

/**
 * MO-1 (owner pick, 2026-12-03): Round posted opens its review (by itself or from its button) through chPushTo, played as
 * a tap on a row is: on a phone with motion on, a push whose copy beneath is the round page alone (never the sheet's
 * dialog), with the sheet's score travelling into the review's hero over the push's own 520 ms on the iOS curve (E-6).
 * The move replaces its history entry (J-4), so the copy is the slide's only: nothing is kept for a swipe back, and a
 * finger cannot take the push. Off the phone, or with motion reduced, it is a plain navigation.
 */
type Fake = { el: Element; keyframes: Keyframe[]; options: KeyframeAnimationOptions };
let anims: Fake[] = [];
let phone = true;
const realMatch = window.matchMedia;
const IOS = 'cubic-bezier(0.29, 0.51, 0.03, 1)';
const rect = (left: number, top: number, width: number, height: number) => () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
const frame = () => new Promise((r) => requestAnimationFrame(r));
const ROUND = '/golf/dashboard/rounds/new';
const REVIEW = '/golf/dashboard/rounds/r-77?just=submitted';

beforeEach(() => {
  anims = [];
  phone = true;
  window.matchMedia = ((q: string) => ({ matches: phone && q.includes('max-width'), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false })) as never;
  HTMLElement.prototype.animate = vi.fn(function (this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    anims.push({ el: this, keyframes, options });
    return { finished: new Promise(() => {}), cancel: vi.fn(), pause: vi.fn(), play: vi.fn(), currentTime: 0 } as unknown as Animation;
  }) as never;
  document.body.innerHTML = `<div class="ch-root" data-ui="clubhouse"><main id="ch-content"><section class="ch-rt">Hole 18</section>
    <dialog open class="ch-rt-scrim" data-ui="clubhouse"><div class="ch-rt-subm"><span class="ch-rt-subm__fig"><b data-ch-share="round-score">74</b><em>+2</em></span></div></dialog></main></div>`;
  document.querySelector<HTMLElement>('.ch-rt-subm [data-ch-share]')!.getBoundingClientRect = rect(160, 240, 70, 50);
  chNavShown(ROUND);
});
afterEach(() => {
  endShare();
  window.matchMedia = realMatch;
  document.body.innerHTML = '';
});

function land() {
  document.getElementById('ch-content')!.innerHTML = '<header class="ch-rv-hero"><b class="ch-num" data-ch-share="round-score">74</b></header>';
  document.querySelector<HTMLElement>('#ch-content [data-ch-share]')!.getBoundingClientRect = rect(390 + 24, 120, 104, 72);
  chNavShown(REVIEW);
}

describe('MO-1: the posted round’s score carries into its review', () => {
  it('a push whose copy beneath is the round page without the sheet; the score flies over the push’s 525 ms on the one curve', async () => {
    const go = vi.fn();
    chPushTo(document.querySelector('.ch-rt-subm'), go, { replaced: true });
    expect(go).toHaveBeenCalledTimes(1);
    expect(chNavKind()).toBe('push');
    await frame();
    const under = document.body.querySelector<HTMLElement>(':scope > .ch-frame-under')!;
    expect(under).not.toBeNull();
    expect(under.querySelector('dialog'), 'the sheet is on the top layer, not in the page').toBeNull();
    expect(under.textContent).toContain('Hole 18');
    land();
    await frame();
    const ghosts = [...document.querySelectorAll<HTMLElement>('.ch-share-host span')];
    expect(ghosts.map((g) => g.textContent)).toEqual(['74', '74']);
    const flight = anims.filter((a) => ghosts.includes(a.el as HTMLElement));
    expect(flight).toHaveLength(2);
    for (const f of flight) expect(f.options).toMatchObject({ duration: 525, easing: IOS });
    expect(new Set(flight.flatMap((f) => f.keyframes.flatMap((k) => Object.keys(k))))).toEqual(new Set(['transform', 'opacity']));
  });

  it('replaced: nothing is kept beneath for a swipe back, not even what lay beneath the round, and a finger cannot take the push', async () => {
    // The round was itself pushed from Rounds: a copy of that library lies beneath it.
    document.body.innerHTML = '<div class="ch-root" data-ui="clubhouse"><main id="ch-content"><a id="go" href="/golf/dashboard/rounds/new">New round</a></main></div>';
    chNavShown('/golf/dashboard/rounds');
    const tap = document.getElementById('go')!;
    tap.addEventListener('click', (e) => e.preventDefault());
    tap.click();
    await frame();
    document.getElementById('ch-content')!.innerHTML =
      '<section class="ch-rt">Hole 18</section><dialog open><div class="ch-rt-subm"><b data-ch-share="round-score">74</b></div></dialog>';
    chNavShown(ROUND);
    expect(underFor(ROUND)).not.toBeNull();
    chPushTo(document.querySelector('.ch-rt-subm'), () => {}, { replaced: true });
    await frame();
    land();
    expect(grabPush()).toBeNull();
    expect(underFor(REVIEW)).toBeNull();
  });

  it('off the phone (or with motion reduced) it is a plain navigation: no copy, no flight', async () => {
    phone = false;
    const go = vi.fn();
    chPushTo(document.querySelector('.ch-rt-subm'), go, { replaced: true });
    expect(go).toHaveBeenCalledTimes(1);
    expect(chNavKind()).toBe('fade');
    await frame();
    expect(document.body.querySelector(':scope > .ch-frame-under')).toBeNull();
    land();
    await frame();
    expect(document.querySelector('.ch-share-host')).toBeNull();
  });
});
