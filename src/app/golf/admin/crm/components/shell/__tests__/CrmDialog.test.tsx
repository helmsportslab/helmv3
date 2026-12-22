import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { expectClosesOnClickOutside } from '../../__tests__/click-outside';
import { CrmDialog } from '../CrmDialog';

const open = (props: Partial<Parameters<typeof CrmDialog>[0]>) => {
  const onClose = vi.fn();
  render(<CrmDialog title="Edit" onClose={onClose} {...props}><p>Body</p></CrmDialog>);
  return onClose;
};
const escape = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

describe('CrmDialog', () => {
  it('closes on a click outside', async () => { await expectClosesOnClickOutside(open({})); });

  it('asks before it throws away what was typed', () => {
    const onClose = open({ unsaved: true });
    escape();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByText('Close without saving?')).not.toBeInTheDocument();
    escape();
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays open while it is working', () => {
    const onClose = open({ locked: true });
    escape();
    expect(onClose).not.toHaveBeenCalled();
  });
});
