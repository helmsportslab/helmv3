import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '../../../../__tests__/dialog-polyfill';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));

import { PREVIEW_ASK_DATA } from '../../../../preview/fixtures-ask';
import { AskHomeA } from '../HomeA';
import { AskEvidencePanel } from '../EvidencePanel';

afterEach(cleanup);

/** CoachHelm Ask option A on a desk (BUILD step 10): the home, and the panel that shows what was read. */
describe('option A home on a desk', () => {
  it('puts the composer in the page, with the cards under it', () => {
    const { container } = render(<AskHomeA data={PREVIEW_ASK_DATA} onAsk={() => undefined} heroComposer={<div data-testid="composer" />} />);
    expect(screen.getByTestId('composer')).toBeTruthy();
    expect(container.querySelector('.ch-aka-home.is-desk')).not.toBeNull();
    const box = container.querySelector('.ch-aka-home__box')!;
    expect(box.nextElementSibling).toHaveClass('ch-akb');
  });

  it('asks about a finding’s line when it is pressed', () => {
    const onAsk = vi.fn();
    const { container } = render(<AskHomeA data={PREVIEW_ASK_DATA} onAsk={onAsk} heroComposer={<div />} />);
    // Three found; the replies one is counted on Next up, so it is not said twice.
    expect(container.querySelectorAll('ul[aria-label="Worth a look"] li')).toHaveLength(2);
    fireEvent.click(container.querySelector('.ch-akb-look button')!);
    expect(onAsk).toHaveBeenCalledTimes(1);
  });

  it('leaves the desk layout to the desk', () => {
    const { container } = render(<AskHomeA data={PREVIEW_ASK_DATA} onAsk={() => undefined} />);
    expect(container.querySelector('.is-desk')).toBeNull();
  });
});

describe('the panel of what was read', () => {
  const focus = { ref: 'x', label: 'x', kind: 'card' } as never;
  it('is called "What I read"', () => {
    const a = render(
        <AskEvidencePanel focus={focus} messages={[]} phone={false} onClose={() => undefined} />
      ,
    );
    expect(a.container.querySelector('aside')!.getAttribute('aria-label')).toBe('What I read');
    expect(a.container.querySelector('.ch-th-evp__titles b')!.textContent).toBe('What I read');
  });
});
