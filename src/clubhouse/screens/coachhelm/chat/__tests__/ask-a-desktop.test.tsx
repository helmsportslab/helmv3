import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));

import { PREVIEW_ASK_DATA } from '../../../../preview/fixtures-ask';
import { AskHomeA } from '../HomeA';
import { AskEvidencePanel } from '../EvidencePanel';
import { AskLook } from '../look';

afterEach(cleanup);

/** CoachHelm Ask option A on a desk (BUILD step 10): the home, and the panel that shows what was read. */
describe('option A home on a desk', () => {
  it('puts the composer in the page and Since Monday as three cards, not a pill that opens a sheet', () => {
    const { container } = render(<AskHomeA data={PREVIEW_ASK_DATA} onAsk={() => undefined} heroComposer={<div data-testid="composer" />} />);
    expect(screen.getByTestId('composer')).toBeTruthy();
    expect(container.querySelector('.ch-aka-home.is-desk')).not.toBeNull();
    expect(container.querySelector('.ch-aka-moved')).toBeNull();
    expect(container.querySelectorAll('.ch-aka-cards li')).toHaveLength(3);
    expect(container.querySelector('.ch-aka-starters.is-desk')).not.toBeNull();
  });

  it('asks about a card’s line when it is pressed', () => {
    const onAsk = vi.fn();
    const { container } = render(<AskHomeA data={PREVIEW_ASK_DATA} onAsk={onAsk} heroComposer={<div />} />);
    (container.querySelector('.ch-aka-cards button') as HTMLButtonElement).click();
    expect(onAsk).toHaveBeenCalledTimes(1);
  });

  it('keeps the phone’s pill and sheet when there is no composer to place', () => {
    const { container } = render(<AskHomeA data={PREVIEW_ASK_DATA} onAsk={() => undefined} />);
    expect(container.querySelector('.ch-aka-moved')).not.toBeNull();
    expect(container.querySelector('.ch-aka-cards')).toBeNull();
    expect(container.querySelector('.ch-aka-home.is-desk')).toBeNull();
  });
});

describe('the panel of what was read', () => {
  const focus = { ref: 'x', label: 'x', kind: 'card' } as never;
  it('is called "What I read" in option A and "Evidence" otherwise', () => {
    const a = render(
      <AskLook.Provider value="a">
        <AskEvidencePanel focus={focus} messages={[]} phone={false} onClose={() => undefined} />
      </AskLook.Provider>,
    );
    expect(a.container.querySelector('aside')!.getAttribute('aria-label')).toBe('What I read');
    expect(a.container.querySelector('.ch-th-evp__titles b')!.textContent).toBe('What I read');
    cleanup();
    const off = render(<AskEvidencePanel focus={focus} messages={[]} phone={false} onClose={() => undefined} />);
    expect(off.container.querySelector('aside')!.getAttribute('aria-label')).toBe('Evidence');
    expect(off.container.querySelector('.ch-th-evp__titles b')!.textContent).toBe('Evidence');
  });
});
