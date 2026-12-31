import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QualifierFormSkeleton, QualifierSelectionSkeleton } from '../QualifiersSkeleton';

const shell = vi.hoisted(() => ({ role: 'coach' as 'coach' | 'player' | null }));
vi.mock('../../../shell/context', async (original) => ({ ...(await original<object>()), useClubhouseRole: () => shell.role }));

describe('a coach’s qualifier pages while they load', () => {
  beforeEach(() => {
    shell.role = 'coach';
  });

  it('a coach reads the page’s own headings', () => {
    render(<QualifierSelectionSkeleton />);
    expect(screen.getByText('Manage selections')).toBeTruthy();
    expect(screen.getByText('Corrections and withdrawals')).toBeTruthy();
  });

  it.each([
    ['Manage selections', <QualifierSelectionSkeleton key="s" />, 'CH-09409'],
    ['New qualifier', <QualifierFormSkeleton key="n" creating />, 'CH-09403'],
    ['Edit qualifier', <QualifierFormSkeleton key="e" />, 'CH-09403'],
  ])('a player who follows a link to %s sees none of its words', (_name, page, code) => {
    shell.role = 'player';
    const { container } = render(page);
    const main = container.querySelector(`[data-ch-code="${code}"]`)!;
    expect(main.getAttribute('aria-busy')).toBe('true');
    expect(container.querySelector('h2')).toBeNull();
    expect(container.textContent).not.toMatch(/Manage selections|picks|Corrections|New qualifier|Edit qualifier|Players|Travel squad/);
  });
});
