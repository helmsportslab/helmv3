import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: true, updatePreferences: vi.fn() }) }));

import { RouteFrame } from '../shell/RouteFrame';

/** Shot entry's frame resolves the tokens itself (styles/shot-entry.css, 1 Jan 2027); no other page's does. */
it('only a page with its own tokens marks its frame', () => {
  const at = (own: boolean) => (
    <RouteFrame routeKey="/x" scrollKey="/x" ownTokens={own}>
      <main>page</main>
    </RouteFrame>
  );
  const view = render(at(true));
  const frame = () => view.container.querySelector('.ch-frame-route')!;
  expect(frame().getAttribute('data-ui')).toBe('clubhouse');
  view.rerender(at(false));
  expect(frame().hasAttribute('data-ui')).toBe(false);
});
