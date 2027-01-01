import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('@/lib/error-logging', () => ({ logError: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), back: vi.fn() }) }));
vi.mock('@/app/golf/actions/auth', () => ({ loginAction: vi.fn(), requestPasswordResetAction: vi.fn() }));
vi.mock('@/lib/utils/capacitor', () => ({ isNativeApp: () => false }));
vi.mock('../SceneMount', () => ({ SceneMount: () => null }));

import { SignIn } from '../SignIn';

// Sign in's brass (owner, 2027-01-01) is drawn only: every name, field and refusal reads as it did.
const css = readFileSync(join(__dirname, '..', '..', '..', 'styles', 'auth.css'), 'utf8');

beforeEach(() => {
  window.history.replaceState({}, '', '/golf/login');
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false, onchange: null }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('sign in, its brass', () => {
  it('the seats and the stud are silent: the fields and the key keep their names', () => {
    const { container } = render(<SignIn />);
    for (const name of ['Email', 'Password']) {
      const box = screen.getByLabelText(name).closest('.ch-au-input')!;
      expect(box.querySelector('.ch-br-seat')).toHaveAttribute('aria-hidden', 'true');
    }
    expect(container.querySelector('.ch-au-go')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('button', { name: 'Sign in' })).toHaveAttribute('type', 'submit');
  });

  it('a press on a seat falls through to its field', () => {
    expect(css).toMatch(/\.ch-au-input\[data-seat\] > \.ch-br-seat \{[^}]*pointer-events: none;/);
  });

  it('the brass edge gives way to a refusal and to focus, in a field and in the team code', () => {
    const edged = [...css.matchAll(/([^{}]*)\{[^{}]*var\(--ch-au-field-ring(?:-hover)?\)/g)].map((m) => m[1]!.replace(/\/\*[\s\S]*?\*\//g, '').trim());
    const own = edged.filter((s) => !s.includes('.ch-au-fields'));
    expect(own.length).toBeGreaterThan(2);
    for (const s of own) expect(s).toContain('data-invalid');
  });

  it('more contrast gives the fields the app’s own strong edge', () => {
    const tokens = readFileSync(join(__dirname, '..', '..', '..', 'styles', 'auth-tokens.css'), 'utf8');
    expect(tokens.slice(tokens.lastIndexOf('@media (prefers-contrast: more)'))).toContain('--ch-au-field-edge: var(--ch-input-edge);');
  });

  it('a field still loading stays a quiet shape', () => {
    expect(css).toContain('.ch-au .ch-au-input:not(.ch-au-ghost *) {');
  });

  it('an empty field is still named by its ring and its words', async () => {
    render(<SignIn />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
  });
});
