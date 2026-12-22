import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PIPELINE_STAGES, type Coach } from '../../crm-config';

vi.mock('@/app/golf/actions/crm-stage-ages', () => ({ getStageAges: async () => ({}) }));
import { PipelineView } from '../PipelineView';

const coach = (id: string, over: Partial<Coach> = {}) => ({
  id, name: `Coach ${id}`, school: 'Lakeside', division: 'D3', status: 'contacted', priority: 0, is_starred: false, updated_at: '2026-12-01T00:00:00Z', last_contacted_at: null, ...over,
}) as Coach;
const onStatusChange = vi.fn();
const show = (coaches: Coach[]) => render(
  <PipelineView coaches={coaches} pipelineStages={PIPELINE_STAGES} onCoachClick={vi.fn()} onStatusChange={onStatusChange} onToggleStar={vi.fn()} onBulkUpdate={vi.fn(async () => true)} onRefresh={vi.fn()} />,
);
const column = (name: RegExp) => screen.getByRole('region', { name });
const drop = (id: string, on: HTMLElement) => fireEvent.drop(on, { dataTransfer: { getData: () => id } });

beforeEach(() => onStatusChange.mockReset());

describe('PipelineView', () => {
  it('starts a long column short, and still counts everyone in it', () => {
    show(Array.from({ length: 30 }, (_, i) => coach(String(i))));
    const active = column(/^Active column, 30 coaches/);
    expect(within(active).getAllByRole('article')).toHaveLength(8);
    fireEvent.click(within(active).getByRole('button', { name: 'Show 20 more' }));
    expect(within(active).getAllByRole('article')).toHaveLength(28);
  });

  it('says a priority in a word', () => {
    show([coach('1', { priority: 2 })]);
    expect(within(column(/^Active/)).getByText('Hot priority')).toBeInTheDocument();
  });

  it('writes nothing when a card is dropped back in its own column', () => {
    // Closed holds won, lost and nurture. A drop there used to write "won" for someone lost.
    show([coach('1', { status: 'lost' })]);
    drop('1', column(/^Closed/));
    expect(onStatusChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks how it ended before closing someone', () => {
    show([coach('1')]);
    drop('1', column(/^Closed/));
    expect(onStatusChange).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Lost' }));
    expect(onStatusChange).toHaveBeenCalledWith('1', 'lost');
  });
});
