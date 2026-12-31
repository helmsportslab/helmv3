import { cleanup, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ROUTE_SKELETON } from '../../shell/StallLine';
import { PageHeader } from '../Header';
import { Modal } from '../Modal';
import { PageLoading } from '../PageLoading';
import { Tile, TileLoading } from '../Tile';

/** The shared parts for the remaining screens (docs/clubhouse/SCREEN-RECIPE.md). */

// jsdom has no dialog methods.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
afterEach(cleanup);

describe('Tile', () => {
  it('is a region named by its title, with the meta and the action at the head', () => {
    render(<Tile title="Standings" meta="3 of 5" action={<button type="button">All</button>} code="CH-1">Rows</Tile>);
    const tile = screen.getByRole('region', { name: 'Standings' });
    expect(within(tile).getByRole('heading', { level: 2, name: 'Standings' })).toBeTruthy();
    expect(within(tile).getByText('3 of 5')).toBeTruthy();
    expect(within(tile).getByRole('button', { name: 'All' })).toBeTruthy();
    expect(tile.getAttribute('data-ch-code')).toBe('CH-1');
    expect(tile.hasAttribute('aria-busy')).toBe(false);
  });

  it('waits with its real title and says it is busy', () => {
    render(<TileLoading title="Standings" rows={4} level={3} flush meta="3 of 5" code="CH-1" />);
    const tile = screen.getByRole('region', { name: 'Standings' });
    expect(tile.getAttribute('aria-busy')).toBe('true');
    expect(within(tile).getByRole('heading', { level: 3 })).toBeTruthy();
    expect(tile.querySelectorAll('.ch-skel-rows__r')).toHaveLength(4);
    expect(tile.classList.contains('ch-tile--flush')).toBe(true);
    expect(tile.getAttribute('data-ch-code')).toBe('CH-1');
    expect(within(tile).getByText('3 of 5')).toBeTruthy();
  });

  it('takes the shape of any body in waiting', () => {
    render(<TileLoading title="Pace"><i data-testid="chart" /></TileLoading>);
    expect(screen.getByTestId('chart')).toBeTruthy();
  });
});

describe('PageLoading', () => {
  it('carries the two marks the fade from loading to loaded looks for', () => {
    render(<PageLoading name="qualifiers" title="Qualifiers" className="ch-qf" code="CH-09401">bars</PageLoading>);
    const main = screen.getByRole('main');
    expect(main.matches(ROUTE_SKELETON)).toBe(true);
    expect(main.getAttribute('aria-label')).toBe('Loading qualifiers');
    expect(main.className).toBe('ch-qf');
    expect(screen.getByRole('heading', { level: 1, name: 'Qualifiers' })).toBeTruthy();
  });

  it('draws a page’s own head instead of the shared one', () => {
    render(<PageLoading name="settings" title="Settings" head={<p>own head</p>} />);
    expect(screen.getByText('own head')).toBeTruthy();
    expect(screen.queryByRole('heading')).toBeNull();
  });
});

describe('opt-in looks', () => {
  it('PageHeader takes Home’s look only when asked', () => {
    const { container, rerender } = render(<PageHeader title="Classes" />);
    expect(container.querySelector('.ch-head--home')).toBeNull();
    rerender(<PageHeader title="Classes" look="home" />);
    expect(container.querySelector('.ch-head--home h1')?.textContent).toBe('Classes');
  });

  it('Modal takes the large head only when asked, and keeps its name', () => {
    const { rerender } = render(<Modal open onClose={() => {}} title="New qualifier">x</Modal>);
    expect(document.querySelector('.ch-modal--large')).toBeNull();
    rerender(<Modal open onClose={() => {}} title="New qualifier" description="Players see it." head="large">x</Modal>);
    expect(document.querySelector('.ch-modal--large')).toBeTruthy();
    const dialog = screen.getByRole('dialog', { name: 'New qualifier' });
    // The description scrolls with the body, and still describes the dialog.
    const said = document.getElementById(dialog.getAttribute('aria-describedby')!);
    expect(said?.closest('.ch-modal__body')).toBeTruthy();
    expect(said?.textContent).toBe('Players see it.');
  });
});

describe('the styles that carry them', () => {
  const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/controls.css'), 'utf8');

  it('the large head outweighs a flagged page’s sheet rules, so Classes draws it too', () => {
    const rules = css.match(/^\s*[^\n{]*\.ch-modal--large[^\n{]*\{/gm) ?? [];
    expect(rules.length).toBeGreaterThan(8);
    for (const r of rules) expect(r).toMatch(/\.ch-modal\.ch-modal--large[ :]/);
  });

  it('Close is the action green, and a bare title on iPhone stands 24 clear (Calendar design A, 30 Dec 2026)', () => {
    expect(css).toMatch(/\.ch-modal--large \.ch-modal__head \.ch-btn\.ch-iconbtn\.ch-modal__close \{[^}]*color: var\(--ch-action-line\)/);
    expect(css).toMatch(/\n {2}\.ch-modal\.ch-modal--large:not\(:has\(\.ch-modal__desc\)\) \.ch-modal__head \{\s*padding-bottom: var\(--ch-space-6\)/);
  });

  it('a pressed option on green keeps its word: the shared press colour is an on-green tint there', () => {
    expect(css.match(/\.ch-seg\.ch-seg--green \{[^}]*\}/)?.[0]).toContain('--ch-sel: var(--ch-on-green-rule)');
  });
});
