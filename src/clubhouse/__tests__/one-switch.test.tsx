// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Switch } from '../ui/Switch';

/**
 * EAR-C61: one switch. A second, hand-drawn one looked almost the same but could not be dragged and did not stretch
 * under a finger. The screens still drawing it are named here, and the list only gets shorter.
 */
const STILL_HAND_DRAWN = [
  'screens/calendar/editor-round.tsx',
  'screens/calendar/editor.tsx',
  'screens/calendar/extras.tsx',
  'screens/messages/details/NewMessage.tsx',
  'screens/tournaments/fields/TournamentFields.tsx',
];

const ROOT = join(process.cwd(), 'src/clubhouse');
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.name === '__tests__' ? [] : e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : []));

afterEach(cleanup);

describe('the switch', () => {
  it('is drawn by hand nowhere new', () => {
    const found = files(ROOT)
      .filter((f) => /ch-switch__t["' ]/.test(readFileSync(f, 'utf8')))
      .map((f) => relative(ROOT, f).replaceAll('\\', '/'));
    expect(found.filter((f) => !STILL_HAND_DRAWN.includes(f))).toEqual([]);
  });

  it('reads its explaining line after its name', () => {
    const onChange = vi.fn();
    render(
      <>
        <Switch checked={false} onChange={onChange} label="Track in Tournaments" describedBy="why" />
        <p id="why">Saves as a calendar entry only.</p>
      </>,
    );
    const sw = screen.getByRole('switch', { name: 'Track in Tournaments', description: 'Saves as a calendar entry only.' });
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
