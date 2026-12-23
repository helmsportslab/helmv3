import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { LazyMotion, domMax } from 'motion/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataTable } from '../DataTable';
import { GroupList, GroupRow } from '../GroupList';
import { ListPresence, PresenceRow } from '../ListPresence';

const prefs = vi.hoisted(() => ({ showAnimations: true }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => prefs }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const list = (ids: string[], view?: string) => (
  <LazyMotion features={domMax}>
    <ul>
      <ListPresence view={view}>
        {ids.map((id) => (
          <PresenceRow key={id}>{id}</PresenceRow>
        ))}
      </ListPresence>
    </ul>
  </LazyMotion>
);

/** F3 / L1 (motion audit 2026-12-03): the removal sweep's list primitives. */
describe('ListPresence view', () => {
  it('a removal under the same view leaves in place', () => {
    const { rerender } = render(list(['a', 'b', 'c'], 'all'));
    rerender(list(['a', 'c'], 'all'));
    expect(screen.getByText('b').hasAttribute('data-leaving')).toBe(true);
  });

  it('a row a new view takes away goes at once (a cut), not with the shrink', async () => {
    const { rerender } = render(list(['a', 'b', 'c'], 'all'));
    rerender(list(['a', 'c'], 'injured'));
    await waitFor(() => expect(screen.queryByText('b')).toBeNull(), { timeout: 100 });
  });

  it('a row a new view brings appears where it stands, without the rise', () => {
    const { rerender } = render(list(['a'], 'all'));
    rerender(list(['a', 'z'], 'mine'));
    // A rise would start hidden: 0 on Motion 14, 0.001 on Motion 15 (which mounts a fade painted but not yet seen).
    expect(['0', '0.001']).not.toContain(screen.getByText('z').style.opacity);
  });
});

describe('the shared rows join a ListPresence', () => {
  it('a GroupRow is a plain row outside one and leaves in place inside one', () => {
    const rows = (ids: string[]) => (
      <LazyMotion features={domMax}>
        <GroupList>
          <ListPresence>
            {ids.map((id) => (
              <GroupRow key={id}>{id}</GroupRow>
            ))}
          </ListPresence>
        </GroupList>
      </LazyMotion>
    );
    const { rerender } = render(rows(['a', 'b']));
    expect(screen.getByText('a').className).toBe('ch-group__row');
    rerender(rows(['a']));
    expect(screen.getByText('b').hasAttribute('data-leaving')).toBe(true);
  });

  it('a DataTable with `presence` lets a removed row leave in place; without it, the row goes at once', () => {
    type R = { id: string };
    const table = (rows: R[], presence?: string) => (
      <LazyMotion features={domMax}>
        <DataTable<R> label="Roster" rows={rows} rowKey={(r) => r.id} primary="button" presence={presence} columns={[{ id: 'n', header: 'Name', cell: (r) => <button type="button">{r.id}</button> }]} />
      </LazyMotion>
    );
    const { rerender } = render(table([{ id: 'a' }, { id: 'b' }], 'all'));
    rerender(table([{ id: 'a' }], 'all'));
    expect(screen.getByText('b').closest('[role="row"]')!.hasAttribute('data-leaving')).toBe(true);
    cleanup();
    const plain = render(table([{ id: 'a' }, { id: 'b' }]));
    plain.rerender(table([{ id: 'a' }]));
    expect(screen.queryByText('b')).toBeNull();
  });
});
