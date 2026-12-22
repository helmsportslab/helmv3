import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '@/components/ui/button';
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

  it('gives the focus back to the key that opened it', async () => {
    function Page() {
      const [on, setOn] = useState(false);
      return <><Button onClick={() => setOn(true)}>Write</Button>{on && <CrmDialog title="Edit" onClose={() => setOn(false)}><p>Body</p></CrmDialog>}</>;
    }
    render(<Page />);
    const key = screen.getByRole('button', { name: 'Write' });
    key.focus();
    fireEvent.click(key);
    await waitFor(() => expect(key).not.toHaveFocus());
    escape();
    await waitFor(() => expect(key).toHaveFocus());
  });

  it('goes back to a menu’s key, and past a window that has closed', async () => {
    render(<><Button id="more">More</Button><div role="menu" aria-labelledby="more"><Button>Edit it</Button></div></>);
    screen.getByRole('button', { name: 'Edit it' }).focus();
    const first = render(<CrmDialog title="First" onClose={() => {}}><p>Body</p></CrmDialog>);
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'First' })).toContainElement(document.activeElement as HTMLElement));
    const second = render(<CrmDialog title="Second" onClose={() => {}}><p>Body</p></CrmDialog>);
    first.unmount();
    second.unmount();
    await waitFor(() => expect(document.getElementById('more')).toHaveFocus());
  });
});
