import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ROOT } from './_scan';

/**
 * RD-009 I-78: on the phone the event head stretches its keys to the full width. A pop-up opened from one of them
 * (Reopen the results, Cancel tournament) is inside the head in the page, so its Close key was stretched too and
 * squeezed the title to one letter a line. The stretch reaches the head's own keys only.
 */
const css = readFileSync(join(ROOT, 'styles', 'tournaments.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const stretch = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map((m) => ({ sel: m[1]!.trim(), body: m[2]! }))
  .filter((r) => r.sel.includes('.ch-tour-head__a') && r.sel.includes('.ch-btn') && /width:\s*100%/.test(r.body));

afterEach(() => document.body.replaceChildren());

describe("a pop-up opened from an event's head on the phone", () => {
  it("keeps its own keys' size while the head's keys fill the width", () => {
    document.body.innerHTML = `
      <div class="ch-tour is-phone"><div class="ch-tour-head__a">
        <button class="ch-btn" id="key"></button>
        <span><button class="ch-btn" id="nested"></button></span>
        <dialog class="ch-modal"><div class="ch-modal__panel"><div class="ch-modal__head">
          <button class="ch-btn ch-iconbtn ch-modal__close" id="close"></button>
        </div><button class="ch-btn" id="confirm"></button></div></dialog>
      </div></div>`;
    const hit = (id: string) => stretch.some((r) => document.getElementById(id)!.matches(r.sel));
    expect(stretch.length).toBeGreaterThan(0);
    expect({ key: hit('key'), nested: hit('nested') }).toEqual({ key: true, nested: true });
    expect({ close: hit('close'), confirm: hit('confirm') }).toEqual({ close: false, confirm: false });
  });
});
