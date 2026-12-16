/**
 * @vitest-environment jsdom
 *
 * E-6 (audit 2026-11-19): a row's score travels into the review's hero score over the push, 520 ms on the iOS curve,
 * on the Web Animations API (a phone page change starts no view transition, S4.8). The target waits hidden, the
 * ghost goes when the flight lands or anything interrupts it, and with no target the push plays alone.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { captureShare, CH_SHARING, endShare, flyShare, forgetShare } from '../share-morph';

const rect = (left: number, top: number, width: number, height: number) => () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
type Fake = { cancel: ReturnType<typeof vi.fn>; finished: Promise<void>; land: () => void; keyframes: Keyframe[]; options: KeyframeAnimationOptions };
let anims: Fake[] = [];
const timing = { duration: 520, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };

beforeEach(() => {
  anims = [];
  document.body.innerHTML = `
    <div id="old"><a id="row" href="/golf/dashboard/rounds/r1"><em data-ch-share="round-score">74</em></a></div>
    <div id="layer"><em data-ch-share="round-score" data-ch-share-from="">74</em></div>
    <div id="ch-content" class="ch-frame-route"><b data-ch-share="round-score">74</b></div>`;
  document.querySelector<HTMLElement>('#row em')!.getBoundingClientRect = rect(330, 400, 20, 18);
  document.querySelector<HTMLElement>('#ch-content b')!.getBoundingClientRect = rect(402 + 300, 120, 50, 44);
  HTMLElement.prototype.animate = vi.fn(function (this: HTMLElement, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    let land = () => {};
    const finished = new Promise<void>((r) => (land = r));
    const a: Fake = { cancel: vi.fn(), finished, land, keyframes, options };
    anims.push(a);
    return a as unknown as Animation;
  }) as unknown as HTMLElement['animate'];
});
afterEach(() => {
  endShare();
  forgetShare();
  document.body.innerHTML = '';
});

const page = () => document.getElementById('ch-content')!;
const layer = () => document.getElementById('layer')!;

describe('the shared score (E-6)', () => {
  it('flies from the row to where the hero score rests, over the push, and hides both ends meanwhile', () => {
    captureShare(document.getElementById('row')!);
    flyShare(page(), layer(), timing, 402);
    expect(anims).toHaveLength(2);
    for (const a of anims) expect(a.options).toMatchObject({ duration: 520, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
    // The row's ghost moves to the target's resting place (this frame's place less the push's 402px) and grows to its height.
    expect(anims[0]!.keyframes.at(-1)!.transform).toBe('translate(-30px, -280px) scale(2.4444)');
    // Both ghosts travel one path: the arriving one starts on the row's figure (its own box shifted back by the same
    // dx, dy, unscaled by the translate), and ends at rest where the leaving one ends.
    expect(anims[1]!.keyframes[0]!.transform).toBe('translate(30px, 280px) scale(0.4091)');
    expect(anims[1]!.keyframes.at(-1)!.transform).toBe('none');
    const arrive = document.querySelectorAll<HTMLElement>('.ch-share-host span')[1]!;
    expect(parseFloat(arrive.style.left) + 30).toBe(330);
    expect(parseFloat(arrive.style.top) + 280).toBe(400);
    // Transform and opacity only.
    const props = new Set(anims.flatMap((a) => a.keyframes.flatMap((k) => Object.keys(k))));
    expect(props).toEqual(new Set(['transform', 'opacity']));
    expect(page().hasAttribute(CH_SHARING)).toBe(true);
    expect(layer().querySelector<HTMLElement>('em')!.style.visibility).toBe('hidden');
    expect(document.querySelector('.ch-share-host')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('lands: the ghost goes and both figures show', async () => {
    captureShare(document.getElementById('row')!);
    flyShare(page(), layer(), timing, 402);
    anims[1]!.land();
    await Promise.resolve();
    await Promise.resolve();
    expect(document.querySelector('.ch-share-host')).toBeNull();
    expect(page().hasAttribute(CH_SHARING)).toBe(false);
    expect(layer().querySelector<HTMLElement>('em')!.style.visibility).toBe('');
  });

  it('a Back or a finger ends it at once', () => {
    captureShare(document.getElementById('row')!);
    flyShare(page(), layer(), timing, 402);
    endShare();
    expect(anims.every((a) => a.cancel.mock.calls.length === 1)).toBe(true);
    expect(document.querySelector('.ch-share-host')).toBeNull();
    expect(page().hasAttribute(CH_SHARING)).toBe(false);
  });

  it('with no target on the incoming page (a plain skeleton), the push plays alone', () => {
    page().innerHTML = '<span class="ch-skel"></span>';
    captureShare(document.getElementById('row')!);
    flyShare(page(), layer(), timing, 402);
    expect(anims).toHaveLength(0);
    expect(page().hasAttribute(CH_SHARING)).toBe(false);
    expect(layer().querySelector('[data-ch-share-from]')).toBeNull();
  });
});

/**
 * Continuity pass (2026-12-16): a row carries every figure it marks, one per key. A round card's course flies into the
 * review's title with its score, a roster row's coin into the profile's coin; a marked figure of the page that nothing
 * flies to stays on show, and a row's figure with no target loses its mark in the copy beneath.
 */
describe('several shared figures in one push', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="old"><a id="row" href="/golf/dashboard/rounds/r1">
        <span id="clip" style="overflow: hidden"><span id="course" data-ch-share="round-course" data-ch-share-fit="type" style="font-size: 16px">Pebble Beach Golf Links</span></span>
        <em id="score" data-ch-share="round-score">74</em>
        <i id="coin" data-ch-share="avatar:p1" data-ch-share-text="TM"></i>
      </a></div>
      <div id="layer">
        <span data-ch-share="round-course" data-ch-share-from="">Pebble</span>
        <em data-ch-share="round-score" data-ch-share-from="">74</em>
        <i data-ch-share="avatar:p1" data-ch-share-from=""></i>
      </div>
      <div id="ch-content" class="ch-frame-route">
        <h1 id="title" data-ch-share="round-course" data-ch-share-fit="type" style="font-size: 28px">Pebble Beach Golf Links</h1>
        <b id="hero" data-ch-share="round-score">74</b>
        <dd id="other" data-ch-share="roster-sg">+1.2</dd>
      </div>`;
    document.getElementById('course')!.getBoundingClientRect = rect(60, 400, 220, 19);
    document.getElementById('clip')!.getBoundingClientRect = rect(60, 400, 150, 19);
    document.getElementById('score')!.getBoundingClientRect = rect(330, 400, 20, 18);
    document.getElementById('coin')!.getBoundingClientRect = rect(16, 396, 36, 36);
    document.getElementById('title')!.getBoundingClientRect = rect(402 + 20, 80, 362, 56);
    document.getElementById('hero')!.getBoundingClientRect = rect(402 + 300, 120, 50, 44);
  });

  it('takes one ghost per key, the clipped name only as wide as it shows', () => {
    captureShare(document.getElementById('row')!);
    for (const id of ['course', 'score', 'coin']) expect(document.getElementById(id)!.hasAttribute('data-ch-share-from')).toBe(true);
    flyShare(page(), layer(), timing, 402);
    const ghosts = document.querySelectorAll<HTMLElement>('.ch-share-host span');
    // Two figures with targets (course, score): a leaving and an arriving ghost each.
    expect(ghosts).toHaveLength(4);
    expect(anims).toHaveLength(4);
    const course = ghosts[0]!;
    expect(course.textContent).toBe('Pebble Beach Golf Links');
    expect(course.style.width).toBe('150px');
    expect(course.style.overflow).toBe('hidden');
    expect(course.style.textOverflow).toBe('ellipsis');
  });

  it('scales a name by its type (28 / 16), not by its box, which a wrap or a taller line would skew', () => {
    captureShare(document.getElementById('row')!);
    flyShare(page(), layer(), timing, 402);
    expect(anims[0]!.keyframes.at(-1)!.transform).toBe('translate(-40px, -320px) scale(1.75)');
    // The score still scales by its height.
    expect(anims[2]!.keyframes.at(-1)!.transform).toBe('translate(-30px, -280px) scale(2.4444)');
  });

  it('hides what flies at both ends, keeps on show what nothing flies to, and unmarks a figure with no target', () => {
    captureShare(document.getElementById('row')!);
    flyShare(page(), layer(), timing, 402);
    const [lCourse, lScore, lCoin] = Array.from(layer().children) as HTMLElement[];
    expect(lCourse!.style.visibility).toBe('hidden');
    expect(lScore!.style.visibility).toBe('hidden');
    // The coin has no coin to fly to on this page: its copy beneath shows and loses its mark.
    expect(lCoin!.style.visibility).toBe('');
    expect(lCoin!.hasAttribute('data-ch-share-from')).toBe(false);
    expect(document.getElementById('other')!.hasAttribute('data-ch-share-stay')).toBe(true);
    expect(document.getElementById('title')!.hasAttribute('data-ch-share-stay')).toBe(false);
    expect(document.getElementById('hero')!.hasAttribute('data-ch-share-stay')).toBe(false);
    endShare();
    expect(document.getElementById('other')!.hasAttribute('data-ch-share-stay')).toBe(false);
    for (const e of [lCourse!, lScore!]) {
      expect(e.style.visibility).toBe('');
      expect(e.hasAttribute('data-ch-share-from')).toBe(false);
    }
  });

  it('lands when the last ghost does: every ghost goes and every figure shows', async () => {
    captureShare(document.getElementById('row')!);
    flyShare(page(), layer(), timing, 402);
    anims.at(-1)!.land();
    await Promise.resolve();
    await Promise.resolve();
    expect(document.querySelector('.ch-share-host')).toBeNull();
    expect(page().hasAttribute(CH_SHARING)).toBe(false);
  });

  it('a second flight mid-flight replaces the first: one layer of ghosts, no marks left once it ends', () => {
    captureShare(document.getElementById('row')!);
    flyShare(page(), layer(), timing, 402);
    captureShare(document.getElementById('row')!);
    flyShare(page(), layer(), timing, 402);
    expect(document.querySelectorAll('.ch-share-host')).toHaveLength(1);
    expect(document.querySelectorAll('.ch-share-host span')).toHaveLength(4);
    expect(document.querySelectorAll('[data-ch-share-stay]')).toHaveLength(1);
    endShare();
    expect(document.querySelector('.ch-share-host')).toBeNull();
    expect(document.querySelectorAll('[data-ch-share-stay]')).toHaveLength(0);
    expect(page().hasAttribute(CH_SHARING)).toBe(false);
    for (const e of Array.from(layer().children) as HTMLElement[]) expect(e.style.visibility).toBe('');
  });
});
