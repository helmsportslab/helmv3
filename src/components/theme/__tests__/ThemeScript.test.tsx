import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeScript } from '../ThemeScript';

function bootSource(): string {
  const markup = renderToStaticMarkup(<ThemeScript />);
  const parsed = new DOMParser().parseFromString(markup, 'text/html');
  return parsed.querySelector('script')?.textContent ?? '';
}

function runBoot(): void {
  const execute = new Function(
    'location',
    'localStorage',
    'window',
    'document',
    bootSource(),
  );
  execute(window.location, window.localStorage, window, document);
}

function installLocalStorage(): void {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, String(value)),
      removeItem: (key: string) => void store.delete(key),
      clear: () => store.clear(),
      key: (index: number) => Array.from(store.keys())[index] ?? null,
      get length() {
        return store.size;
      },
    },
  });
}

describe('ThemeScript (#1044)', () => {
  beforeEach(() => {
    installLocalStorage();
    window.localStorage.clear();
    document.documentElement.className = '';
    document.documentElement.removeAttribute('data-fw-theme');
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn(() => ({ matches: false })),
    });
  });

  it('boots the saved GolfHelm theme before paint on a dashboard hard load', () => {
    window.history.replaceState({}, '', '/golf/dashboard/players');
    window.localStorage.setItem('golf_theme', 'dark');

    runBoot();

    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement).toHaveAttribute('data-fw-theme', 'dark');
  });

  it('boots the same saved theme on the Bridge — /admin shares the golf_theme key', () => {
    window.history.replaceState({}, '', '/admin/errors');
    window.localStorage.setItem('golf_theme', 'dark');

    runBoot();

    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement).toHaveAttribute('data-fw-theme', 'dark');
  });

  // The redesigned sign-in screens paint only on Fairway tokens, so they boot
  // the same theme as the dashboard they lead to (and follow the OS on 'system').
  it.each(['/golf/login', '/golf/forgot-password', '/golf/reset-password', '/golf/confirm-email'])('boots the saved theme on %s', (pathname) => {
    window.history.replaceState({}, '', pathname);
    window.localStorage.setItem('golf_theme', 'dark');

    runBoot();

    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement).toHaveAttribute('data-fw-theme', 'dark');
  });

  it('follows an OS dark preference on /golf/login when no choice is saved', () => {
    window.history.replaceState({}, '', '/golf/login');
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn(() => ({ matches: true })),
    });

    runBoot();

    expect(document.documentElement).toHaveClass('dark');
  });

  it('marks golf paths for the golf-only touch rules and nothing else', () => {
    window.history.replaceState({}, '', '/golf/join/abc');
    runBoot();
    expect(document.documentElement).toHaveAttribute('data-helm-sport', 'golf');
    window.history.replaceState({}, '', '/baseball/dashboard');
    runBoot();
    expect(document.documentElement).not.toHaveAttribute('data-helm-sport');
  });

  // '/administration' guards the /admin prefix test: the boot script matches
  // the exact path or the '/admin/' prefix, never a bare startsWith('/admin').
  // '/golf/login-help' guards that the login match is exact, not a prefix.
  it.each(['/baseball/dashboard', '/golf/dashboard-preview', '/administration', '/golf/login-help'])(
    'does not apply a GolfHelm preference on %s',
    (pathname) => {
      window.history.replaceState({}, '', pathname);
      window.localStorage.setItem('golf_theme', 'dark');

      runBoot();

      expect(document.documentElement).not.toHaveClass('dark');
      expect(document.documentElement).not.toHaveAttribute('data-fw-theme');
    },
  );
});

// Settings > Preferences > Animations off holds Clubhouse's loops still from the
// first frame, not only once hydration marks the frame (wave-3 a11y, item 6).
describe('ThemeScript Animations off', () => {
  beforeEach(() => {
    installLocalStorage();
    window.localStorage.clear();
    document.documentElement.className = '';
    document.documentElement.removeAttribute('data-fw-theme');
    document.documentElement.removeAttribute('data-motion');
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn(() => ({ matches: false })),
    });
  });

  it('marks <html> on a dashboard hard load when animations are off', () => {
    window.history.replaceState({}, '', '/golf/dashboard/calendar');
    window.localStorage.setItem('golf_appearance_preferences', JSON.stringify({ show_animations: false }));

    runBoot();

    expect(document.documentElement).toHaveAttribute('data-motion', 'off');
  });

  it.each([null, JSON.stringify({ show_animations: true }), JSON.stringify({ date_format: 'YYYY-MM-DD' })])(
    'changes nothing when the stored preference is %s',
    (stored) => {
      window.history.replaceState({}, '', '/golf/dashboard');
      if (stored !== null) window.localStorage.setItem('golf_appearance_preferences', stored);

      runBoot();

      expect(document.documentElement).not.toHaveAttribute('data-motion');
    },
  );

  it.each(['/admin', '/golf/login', '/golf/welcome'])('leaves %s alone', (pathname) => {
    window.history.replaceState({}, '', pathname);
    window.localStorage.setItem('golf_appearance_preferences', JSON.stringify({ show_animations: false }));

    runBoot();

    expect(document.documentElement).not.toHaveAttribute('data-motion');
  });

  it('still boots the theme when the stored preference is malformed', () => {
    window.history.replaceState({}, '', '/golf/dashboard');
    window.localStorage.setItem('golf_theme', 'dark');
    window.localStorage.setItem('golf_appearance_preferences', '{not json');

    runBoot();

    expect(document.documentElement).toHaveAttribute('data-fw-theme', 'dark');
    expect(document.documentElement).not.toHaveAttribute('data-motion');
  });
});

describe('ThemeScript Dynamic Type (OD-06, TYPE-02)', () => {
  /** A touch screen whose `-apple-system-body` reads `px`: jsdom has no system fonts, so the probe's size is stubbed. */
  function phoneBody(px: number): () => void {
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn((q: string) => ({ matches: q === '(pointer: coarse)' })) });
    const proto = CSSStyleDeclaration.prototype;
    const had = Object.getOwnPropertyDescriptor(proto, 'font');
    Object.defineProperty(proto, 'font', {
      configurable: true,
      get(this: { __font?: string }) {
        return this.__font ?? '';
      },
      set(this: { __font?: string }, v: string) {
        this.__font = v;
      },
    });
    const real = window.getComputedStyle.bind(window);
    const spy = vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element, pseudo?: string | null) =>
      el instanceof HTMLElement && el.style.font === '-apple-system-body' ? ({ fontSize: `${px}px` } as unknown as CSSStyleDeclaration) : real(el, pseudo),
    );
    return () => {
      spy.mockRestore();
      if (had) Object.defineProperty(proto, 'font', had);
      else delete (proto as unknown as Record<string, unknown>).font;
      document.documentElement.style.removeProperty('--ch-type-scale');
    };
  }

  // F-0014 (audit 13 Nov 2026, CR-03): this boot stamped Clubhouse's scale at 14/17 under the default Text Size on every
  // /golf path, sign-in included, so the 12 step drew at 9.9px. It follows Text Size upward only, as lib/type-scale.ts.
  it.each([13, 14, 16])('leaves the Clubhouse type scale alone at a %ipx body on /golf/login', (px) => {
    installLocalStorage();
    window.history.replaceState({}, '', '/golf/login');
    const restore = phoneBody(px);
    try {
      runBoot();
      expect(document.documentElement.style.getPropertyValue('--ch-type-scale')).toBe('');
    } finally {
      restore();
    }
  });

  it('stamps the Clubhouse type scale above the default Text Size, capped at XXL', () => {
    installLocalStorage();
    window.history.replaceState({}, '', '/golf/login');
    for (const [px, want] of [
      [21, '1.235'],
      [26, '1.353'],
    ] as const) {
      const restore = phoneBody(px);
      try {
        runBoot();
        expect(document.documentElement.style.getPropertyValue('--ch-type-scale')).toBe(want);
      } finally {
        restore();
      }
    }
  });

  it('reads the iOS body size and caps the reading-text scale at XXL', () => {
    const html = renderToStaticMarkup(<ThemeScript />);
    expect(html).toContain("q.style.font='-apple-system-body'");
    expect(html).toContain('Math.min(23/17,z/17)');
    // Only above the default size, so nothing changes at the default or off iOS.
    expect(html).toContain('if(z>17)');
  });
});
