import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { WordsEditor } from '../WordsEditor';

const EMAIL = `<body><div style="display:none">A first look</div><h1>Come and see</h1>
<p>Players enter their rounds, and you see <strong>strokes gained</strong> for each of them.</p>
<a href="https://example.edu/demo" style="padding:9px">Open it</a>
<p>See <a href="{unsubscribe_url}">the way out</a></p></body>`;

function open(first = EMAIL) {
  const saw = vi.fn();
  function Held() {
    const [html, setHtml] = useState(first);
    return <WordsEditor html={html} onChange={(next) => { saw(next); setHtml(next); }} />;
  }
  render(<Held />);
  return { now: () => saw.mock.lastCall?.[0] as string | undefined, saw };
}
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

describe('WordsEditor', () => {
  it('has a named field for every piece, with the preview line first', () => {
    open();
    expect(screen.getAllByRole('textbox').map((f) => (f as HTMLInputElement).labels?.[0]?.textContent)).toEqual([
      'Preview line', 'Headline', 'Paragraph 1', 'Button', 'Where “Open it” goes', 'Paragraph 2', 'Where “the way out” goes',
    ]);
    expect(screen.getByLabelText('Preview line')).toHaveAccessibleDescription(/after the subject/);
  });
  it('keeps the same field, and the space just typed, through every keystroke', () => {
    const { now } = open();
    const field = screen.getByLabelText<HTMLInputElement>('Headline');
    field.focus();
    for (const value of ['', '-', 'New ', 'New h', 'New headline that is a good deal longer than the sixty letters it began with']) {
      type(field, value);
      expect(screen.getByLabelText('Headline')).toBe(field);
      expect(field).toHaveFocus();
      expect(field).toHaveValue(value);
    }
    expect(now()).toContain('<h1>New headline that');
  });
  it('keeps the field when a paragraph shrinks to its link', () => {
    open();
    const field = screen.getByLabelText('Paragraph 2');
    field.focus();
    type(field, 'the way out');
    expect(field).toBeInTheDocument();
    expect(field).toHaveFocus();
  });
  it('holds a half-typed link, and says it is not in the email yet', () => {
    const { now, saw } = open();
    const field = screen.getByLabelText('Where “Open it” goes');
    type(field, 'https://');
    expect(field).toHaveValue('https://');
    expect(saw).not.toHaveBeenCalled();
    fireEvent.blur(field);
    expect(field).toBeInvalid();
    type(field, 'https://example.edu/new');
    expect(now()).toContain('href="https://example.edu/new"');
    expect(field).toHaveValue('https://example.edu/new');
    expect(field).toBeValid();
  });
  it('shows what the email says after it was changed elsewhere', () => {
    const { rerender } = render(<WordsEditor html="<p>One</p>" onChange={() => {}} />);
    rerender(<WordsEditor html="<p>Two</p>" onChange={() => {}} />);
    expect(screen.getByLabelText('Paragraph')).toHaveValue('Two');
  });
  it('folds a long email into sections, with the first one open', () => {
    const { container } = render(<WordsEditor html={Array.from({ length: 40 }, (_, i) => `<p>Paragraph number ${i + 1}</p>`).join('')} onChange={() => {}} />);
    const folds = [...container.querySelectorAll('details')];
    expect(folds).toHaveLength(5);
    expect(folds.map((d) => d.open)).toEqual([true, false, false, false, false]);
    expect(folds[1]!.querySelector('summary')).toHaveTextContent('Paragraph number 9');
  });
  it('says so when there is nothing to change', () => {
    open('<table><tr><td>&nbsp;</td></tr></table>');
    expect(screen.getByText('There are no words to change in this email.')).toBeInTheDocument();
  });
});
