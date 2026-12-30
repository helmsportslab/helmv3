import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { radioKeys, rovingRadios } from '../../hub/radio';

/**
 * A New plan option holds controls of its own (a Select, a second radio group). Arrow, Home and End walk the options only, and
 * the controls inside one keep their keys.
 */
const OPTION = '.opt';
const rovingOptions = (group: HTMLDivElement | null) => rovingRadios(group, OPTION);

function Group() {
  const [on, setOn] = useState('a');
  return (
    <div role="radiogroup" tabIndex={-1} aria-label="Start from" ref={rovingOptions} onKeyDown={radioKeys(true, OPTION)}>
      {['a', 'b', 'c'].map((v) => (
        <div key={v}>
          <button type="button" className="opt" role="radio" aria-checked={on === v} disabled={v === 'b'} onClick={() => setOn(v)}>
            {v}
          </button>
          {on === v && (
            <div role="radiogroup" aria-label="Inner">
              <button type="button" role="radio" aria-checked>
                inner {v}
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

describe('New plan option keys', () => {
  it('keeps one tab stop, walks past a disabled option and leaves inner controls alone', () => {
    render(<Group />);
    const option = (name: string) => screen.getByRole('radio', { name });
    expect(option('a').tabIndex).toBe(0);
    expect(option('c').tabIndex).toBe(-1);
    expect(option('inner a').tabIndex).toBe(0);

    option('a').focus();
    fireEvent.keyDown(option('a'), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(option('c'));
    expect(option('c').getAttribute('aria-checked')).toBe('true');

    option('inner c').focus();
    fireEvent.keyDown(option('inner c'), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(option('inner c'));
    expect(option('c').getAttribute('aria-checked')).toBe('true');
  });
});
