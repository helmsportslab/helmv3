import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Avatar } from '../Avatar';

afterEach(cleanup);

const PHOTO = '/api/golf/photo/0a1b2c3d-0000-4000-8000-000000000001/me.jpg';
const coin = (photo?: string | null) => {
  const { container } = render(<Avatar name="Jo Sample" id="p1" photo={photo} share="avatar:p1" />);
  return container.querySelector<HTMLElement>('.ch-avatar')!;
};

/** roster-09: sign-up promises that a photo is seen by the team, and every coin drew initials. */
describe('a coin with a photo (roster-09)', () => {
  it('draws the photo, silently: the name beside it is the label', () => {
    const el = coin(PHOTO);
    const img = el.querySelector('img')!;
    expect(img.getAttribute('src')).toBe(PHOTO);
    expect(img.getAttribute('alt')).toBe('');
    expect(el.getAttribute('aria-hidden')).toBe('true');
    // The initials are under it until it has loaded.
    expect(el.dataset.mark).toBe('JS');
    expect(img.hasAttribute('data-drawn')).toBe(false);
    fireEvent.load(img);
    expect(img.hasAttribute('data-drawn')).toBe(true);
  });

  it('draws the initials with no photo', () => {
    for (const none of [undefined, null, '']) {
      const el = coin(none);
      expect(el.querySelector('img')).toBeNull();
      expect(el.dataset.mark).toBe('JS');
      expect(el.dataset.chShare).toBe('avatar:p1');
      cleanup();
    }
  });

  it('goes back to the initials when the photo can’t be read', () => {
    const el = coin(PHOTO);
    fireEvent.error(el.querySelector('img')!);
    expect(el.querySelector('img')).toBeNull();
    expect(el.dataset.mark).toBe('JS');
  });

  it('stays out of the push, whose ghost can only draw initials', () => {
    expect(coin(PHOTO).dataset.chShare).toBeUndefined();
  });
});
