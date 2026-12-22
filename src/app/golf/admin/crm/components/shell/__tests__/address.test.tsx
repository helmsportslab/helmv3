import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { beforeEach, describe, expect, it } from 'vitest';
import { useBackCloses, writeAddress } from '../address';

function Thing({ name, children }: { name: string; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  useBackCloses(open, () => setOpen(false));
  return (
    <>
      <Button onClick={() => setOpen((v) => !v)}>{name}</Button>
      {open && <p>{name} is open</p>}
      {children}
    </>
  );
}
const press = (name: string) => userEvent.setup().click(screen.getByRole('button', { name }));
const back = () => act(async () => {
  await new Promise<void>((done) => { window.addEventListener('popstate', () => done(), { once: true }); window.history.back(); });
});

beforeEach(() => window.history.pushState(null, '', '/crm?tab=inbox'));

describe('useBackCloses', () => {
  it('closes the top open thing first, and stays on the page', async () => {
    render(<Thing name="Mail"><Thing name="Coach" /></Thing>);
    await press('Mail');
    await press('Coach');
    await back();
    expect(screen.queryByText('Coach is open')).toBeNull();
    expect(screen.getByText('Mail is open')).toBeInTheDocument();
    await back();
    expect(screen.queryByText('Mail is open')).toBeNull();
    expect(window.location.search).toBe('?tab=inbox');
  });

  it('leaves no entry behind when it is closed by its own button', async () => {
    render(<Thing name="Mail" />);
    await press('Mail');
    expect(window.history.state).toEqual({ crmOpen: [expect.any(String)] });
    await press('Mail');
    await waitFor(() => expect(window.history.state?.crmOpen ?? []).toEqual([]));
  });
});

describe('writeAddress', () => {
  it('keeps what is open when only a part of the address changes', async () => {
    render(<Thing name="Mail" />);
    await press('Mail');
    writeAddress({ coach: 'a' });
    expect(window.location.search).toBe('?tab=inbox&coach=a');
    expect(window.history.state.crmOpen).toHaveLength(1);
  });

  it('goes to a new place that Back returns from, straight to the list', async () => {
    render(<Thing name="Mail" />);
    await press('Mail');
    const entries = window.history.length;
    writeAddress({ tab: 'list' }, 'new');
    expect(window.history.length).toBe(entries);
    expect(window.location.search).toBe('?tab=list');
    await back();
    expect(window.location.search).toBe('?tab=inbox');
    expect(window.history.state?.crmOpen ?? []).toEqual([]);
  });
});
