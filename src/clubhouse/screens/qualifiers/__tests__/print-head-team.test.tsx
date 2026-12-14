/**
 * A printed qualifier names its team (qualifiers/PrintHead.tsx). The qualifier's data does not carry the team, so the
 * head reads the top bar's: once from the bar's team mark, now from the bar's `data-team` (top bar package: the phone
 * bar's lead group is the menu and the Glyph, with no team mark to read).
 */
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ChQDetailCore } from '../../../data/qualifiers';
import { PrintHead } from '../PrintHead';

const data = { name: 'Fall Qualifier 2', startDate: '2026-10-12', endDate: null } as unknown as ChQDetailCore;

afterEach(() => document.body.replaceChildren());

describe('the printed head names the team', () => {
  it('reads the team from the top bar', () => {
    const bar = document.createElement('header');
    bar.className = 'ch-topbar';
    bar.dataset.team = 'Guilford College Men’s Golf';
    document.body.append(bar);
    render(<PrintHead data={data} />);
    expect(screen.getByText(/^Guilford College Men’s Golf · /)).toBeTruthy();
  });

  it('says only the dates when the bar names no team', () => {
    const bar = document.createElement('header');
    bar.className = 'ch-topbar';
    document.body.append(bar);
    const { container } = render(<PrintHead data={data} />);
    expect(container.querySelector('.ch-qf-printhead span')!.textContent).not.toContain('·');
  });
});
