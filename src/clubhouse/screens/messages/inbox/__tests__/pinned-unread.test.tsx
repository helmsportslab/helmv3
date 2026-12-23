import { LazyMotion, domMax } from 'motion/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChMessagesApi } from '../../api/types';
import type { ChConv } from '../../model';

/** MSG-C12: a pinned conversation says how many messages are unread, and a filter lists it with everything else that fits. */
vi.mock('../ConvRow', async () => {
  const { PresenceRow } = await import('../../../../ui/ListPresence');
  return {
    useConvActions: () => ({ ctx: { bind: () => ({}), openAt: () => {} }, sheets: null, open: () => {} }),
    ConvRow: ({ c }: { c: ChConv }) => (
      <PresenceRow as="button" data-row={c.id}>
        {c.title}
      </PresenceRow>
    ),
  };
});
vi.mock('../../announcements', () => ({ AnnouncementsSection: () => null }));
vi.mock('../../message-hits', () => ({ MessageHits: () => null }));
vi.mock('../../thread-v2', () => ({ noteTappedFace: () => {} }));

const { PhoneInboxV2 } = await import('../PhoneInboxV2');

const conv = (id: string, title: string, more: Partial<ChConv> = {}): ChConv =>
  ({ id, title, group: false, channel: false, lastText: '', unread: 0, memberIds: [], ...more }) as unknown as ChConv;

const draw = (convs: ChConv[], pins: string[]) =>
  render(
    <LazyMotion features={domMax}>
      <PhoneInboxV2
        api={
          {
            convs,
            convsLoading: false,
            convsError: null,
            annLoading: false,
            announcements: [{ id: 'a' }],
            pins: { ids: pins },
            directory: [],
            viewer: { role: 'coach', userId: 'me' },
            teamName: 'Team',
            typingByConv: new Map(),
            refetchConvs: () => {},
          } as unknown as ChMessagesApi
        }
        onNew={() => {}}
        onTeam={() => {}}
      />
    </LazyMotion>,
  );
const tile = (id: string, root: HTMLElement) => Array.from(root.querySelectorAll('.ch-msv-pinw')).find((t) => t.textContent?.includes(id))!;

afterEach(cleanup);

describe('a pinned conversation with unread messages', () => {
  it('its tile says how many, to the eye and to VoiceOver', () => {
    const { container } = draw([conv('sam', 'Sam', { unread: 3 }), conv('owen', 'Owen')], ['sam', 'owen']);
    expect(tile('Sam', container).querySelector('.ch-msv-pin__n')).toHaveTextContent('3');
    expect(within(tile('Sam', container) as HTMLElement).getByText('3 unread')).toBeInTheDocument();
    expect(tile('Owen', container).querySelector('.ch-msv-pin__n')).toBeNull();
  });

  it('marked unread is a dot with no number, and a big count stops at 99+', () => {
    const { container } = draw([conv('sam', 'Sam', { markedUnread: true }), conv('owen', 'Owen', { unread: 140 })], ['sam', 'owen']);
    expect(tile('Sam', container).querySelector('.ch-msv-pin__n')).toHaveClass('is-dot');
    expect(tile('Sam', container)).toHaveTextContent('Marked unread');
    expect(tile('Owen', container).querySelector('.ch-msv-pin__n')).toHaveTextContent('99+');
  });

  it('the Unread filter lists it, and never says nothing is unread', async () => {
    const { container } = draw([conv('sam', 'Sam', { unread: 3 }), conv('owen', 'Owen')], ['sam']);
    fireEvent.click(screen.getByRole('radio', { name: 'Unread' }));
    expect(container.querySelector('[data-row="sam"]')).not.toBeNull();
    await waitFor(() => expect(container.querySelector('[data-row="owen"]')).toBeNull());
    expect(container.querySelector('.ch-inb-note')).toBeNull();
  });

  it('the Groups filter lists a pinned group', () => {
    const { container } = draw([conv('g', 'Seniors', { group: true }), conv('owen', 'Owen')], ['g']);
    fireEvent.click(screen.getByRole('radio', { name: 'Groups' }));
    expect(container.querySelector('[data-row="g"]')).not.toBeNull();
  });

  it('the Recent heading is a word, not a word and a count', () => {
    draw([conv('sam', 'Sam'), conv('owen', 'Owen')], []);
    expect(screen.getByRole('heading', { name: 'Recent' })).toBeInTheDocument();
  });
});
