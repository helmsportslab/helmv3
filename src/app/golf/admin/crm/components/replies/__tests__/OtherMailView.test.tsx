import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  link: vi.fn(async () => {}),
  review: vi.fn(async () => {}),
  error: vi.fn(),
}));
vi.mock('@/app/golf/actions/crm-unmatched', () => ({
  listUnmatchedMail: mocks.list,
  linkUnmatchedToCoach: mocks.link,
  markUnmatchedReviewed: mocks.review,
}));
vi.mock('@/components/ui/sonner', () => ({ toast: { success: vi.fn(), error: mocks.error } }));

import { OtherMailView } from '../OtherMailView';

const mail = (id: string, kind: 'school' | 'person' | 'bulk', subject: string) => ({
  id, kind, subject, from: `${id}@example.edu`, body: `Body of ${subject}`, receivedAt: '2026-12-01T00:00:00Z',
  suggestions: kind === 'school' ? [{ id: 'c1', name: 'Head Coach', school: 'Example' }] : [],
});
const coaches = [{ id: 'c9', name: 'Robin Vale', school: 'Lakeside', email: 'robin@lakeside.edu' }];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.list.mockResolvedValue({
    mail: [mail('a', 'school', 'Vendor form'), mail('b', 'bulk', 'Weekly digest')],
    total: 2,
  });
});

const list = () => within(screen.getByRole('region', { name: 'Other mail' }));

describe('OtherMailView', () => {
  it('shows mail from schools and keeps newsletters folded', async () => {
    render(<OtherMailView coaches={coaches} />);
    // The first message is also open beside the list.
    expect(await screen.findAllByText('Vendor form')).toHaveLength(2);
    expect(screen.queryByText('Weekly digest')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Newsletters and alerts \(1\)/ }));
    expect(screen.getByText('Weekly digest')).toBeTruthy();
  });

  it('files a message under the suggested coach and removes it', async () => {
    const onChanged = vi.fn();
    render(<OtherMailView coaches={coaches} onChanged={onChanged} />);
    fireEvent.click(await screen.findByRole('button', { name: /Vendor form/ }));
    fireEvent.click(screen.getByRole('button', { name: 'File under Head Coach, Example' }));
    await waitFor(() => expect(mocks.link).toHaveBeenCalledWith('a', 'c1'));
    await waitFor(() => expect(screen.queryByText('Vendor form')).toBeNull());
    expect(onChanged).toHaveBeenCalled();
  });

  it('finds any coach by school', async () => {
    render(<OtherMailView coaches={coaches} />);
    fireEvent.click(await screen.findByRole('button', { name: /Vendor form/ }));
    fireEvent.change(screen.getByRole('searchbox', { name: 'File under a coach' }), { target: { value: 'lakes' } });
    expect(screen.getByRole('button', { name: 'File under Robin Vale, Lakeside' })).toBeTruthy();
  });

  it('keeps the message when filing fails', async () => {
    mocks.link.mockRejectedValueOnce(new Error('offline'));
    render(<OtherMailView coaches={coaches} />);
    fireEvent.click(await screen.findByRole('button', { name: /Vendor form/ }));
    fireEvent.click(screen.getByRole('button', { name: 'File under Head Coach, Example' }));
    await waitFor(() => expect(mocks.error).toHaveBeenCalled());
    expect(list().getByText('Vendor form')).toBeTruthy();
  });

  it('says it could not load rather than that nothing is waiting', async () => {
    mocks.list.mockRejectedValueOnce(new Error('down'));
    render(<OtherMailView coaches={coaches} />);
    expect(await screen.findByText('Couldn’t load this mail')).toBeTruthy();
    expect(screen.queryByText('Nothing waiting')).toBeNull();
  });
});
