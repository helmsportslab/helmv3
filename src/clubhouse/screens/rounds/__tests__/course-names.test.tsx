// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChCoursePageNames } from '../../../data/same-course';

/** RND-C23: the coach's lines on a course page. */
const { save, remove, refresh, toast } = vi.hoisted(() => ({ save: vi.fn(), remove: vi.fn(), refresh: vi.fn(), toast: vi.fn() }));
vi.mock('@/app/golf/actions/course-names', () => ({ saveCourseName: save, removeCourseName: remove }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('../../../ui/Toast', async (orig) => ({ ...(await orig<typeof import('../../../ui/Toast')>()), useToast: () => toast }));

import { CourseNames } from '../CourseNames';

const LINE = { from: 'n-pine', fromName: 'Pine', to: 'n-pine%20hollow', toName: 'Pine Hollow', same: true };
const names = (over: Partial<ChCoursePageNames> = {}): ChCoursePageNames => ({
  teamId: 't1', here: { key: 'n-pine%20hollow', name: 'Pine Hollow' }, joined: [], offer: { key: 'n-pine', name: 'Pine', rounds: 2 }, ...over,
});
const draw = (over?: Partial<ChCoursePageNames>) => render(<CourseNames names={names(over)} who="Lena" />);
const said = () => toast.mock.calls.map(([t]) => t);

beforeEach(() => {
  save.mockResolvedValue({ success: true });
  remove.mockResolvedValue({ success: true });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('CourseNames', () => {
  it('asks in plain words, and says what joining does', () => {
    const { container } = draw();
    expect(container.textContent).toContain('Is Pine the same course?');
    expect(container.textContent).toContain('Lena has 2 rounds logged under that name.');
    expect(container.textContent).toContain('no round is changed');
    expect(save).not.toHaveBeenCalled();
  });

  it('Same course joins the other name to this one, reads the page again and can be undone', async () => {
    const { getByRole } = draw();
    fireEvent.click(getByRole('button', { name: 'Same course' }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith({ teamId: 't1', from: { key: 'n-pine', name: 'Pine' }, to: { key: 'n-pine%20hollow', name: 'Pine Hollow' }, same: true });
    const t = said().find((x) => x.code === 'CH-11941');
    expect(t).toMatchObject({ title: 'Pine now counts as Pine Hollow', action: { label: 'Undo' } });
    t.action.run();
    await waitFor(() => expect(remove).toHaveBeenCalledWith({ teamId: 't1', from: 'n-pine', to: 'n-pine%20hollow' }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
  });

  it('Different course keeps them apart for good', async () => {
    const { getByRole } = draw();
    fireEvent.click(getByRole('button', { name: 'Different course' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(save.mock.calls[0]![0]).toMatchObject({ same: false });
    expect(said().at(-1)).toMatchObject({ title: 'Kept as two courses' });
  });

  it('a save that failed says so (CH-11021) and never that it joined them', async () => {
    save.mockResolvedValue({ success: false, error: 'Only a coach of this team can do that' });
    const { getByRole } = draw();
    fireEvent.click(getByRole('button', { name: 'Same course' }));
    await waitFor(() => expect(said().some((t) => t.code === 'CH-11021')).toBe(true));
    expect(said().some((t) => t.code === 'CH-11941')).toBe(false);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('says which rounds are counted here and separates them (a failure is CH-11022)', async () => {
    const { getByRole, container, queryByRole } = draw({ offer: null, joined: [{ line: LINE, rounds: 1 }] });
    expect(container.textContent).toContain('Includes 1 round logged as Pine');
    expect(queryByRole('button', { name: 'Same course' })).toBeNull();
    remove.mockResolvedValueOnce({ success: false, error: 'Could not save. Try again' });
    fireEvent.click(getByRole('button', { name: 'Separate Pine' }));
    await waitFor(() => expect(said().some((t) => t.code === 'CH-11022')).toBe(true));
    fireEvent.click(getByRole('button', { name: 'Separate Pine' }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(said().at(-1)).toMatchObject({ title: 'Pine is its own course again' });
  });

  it('draws nothing when there is nothing to say', () => {
    expect(draw({ offer: null }).container.innerHTML).toBe('');
  });
});
