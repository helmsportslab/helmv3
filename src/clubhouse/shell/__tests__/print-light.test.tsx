// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PrintHead } from '../../screens/stats/PrintHead';
import { usePrintLight } from '../use-print-light';

const html = document.documentElement;
const theme = () => ({ attr: html.getAttribute('data-fw-theme'), dark: html.classList.contains('dark') });
const print = (when: 'beforeprint' | 'afterprint') => window.dispatchEvent(new Event(when));

function Shell({ stats = false }: { stats?: boolean }) {
  usePrintLight();
  return stats ? <PrintHead subject="Team stats" /> : null;
}

afterEach(() => {
  cleanup();
  html.removeAttribute('data-fw-theme');
  html.classList.remove('dark');
});

describe('printing from dark mode (EAR-C43)', () => {
  it('paper is light on every page, and the dark theme comes back afterwards', () => {
    html.setAttribute('data-fw-theme', 'dark');
    html.classList.add('dark');
    render(<Shell />);
    print('beforeprint');
    expect(theme()).toEqual({ attr: 'light', dark: false });
    print('afterprint');
    expect(theme()).toEqual({ attr: 'dark', dark: true });
  });

  it('a page in light mode is left alone', () => {
    html.setAttribute('data-fw-theme', 'light');
    render(<Shell />);
    print('beforeprint');
    print('afterprint');
    expect(theme()).toEqual({ attr: 'light', dark: false });
  });

  it('a page that leaves while its print is open puts the dark theme back', () => {
    html.setAttribute('data-fw-theme', 'dark');
    html.classList.add('dark');
    const { unmount } = render(<Shell />);
    print('beforeprint');
    unmount();
    expect(theme()).toEqual({ attr: 'dark', dark: true });
  });

  it('Stats, which drops the theme for its own head, still prints light and comes back dark', () => {
    html.setAttribute('data-fw-theme', 'dark');
    html.classList.add('dark');
    render(<Shell stats />);
    print('beforeprint');
    expect(theme().attr).not.toBe('dark');
    expect(theme().dark).toBe(false);
    print('afterprint');
    expect(theme()).toEqual({ attr: 'dark', dark: true });
  });
});
