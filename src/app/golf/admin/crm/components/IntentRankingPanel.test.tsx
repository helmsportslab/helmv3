import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { CoachSigns } from '@/lib/crm/coach-signs';
import type { Coach } from '../crm-config';
import { IntentRankingPanel } from './IntentRankingPanel';

const did = (over: Partial<CoachSigns>): CoachSigns => ({ asked_at: null, replied_at: null, toured_at: null, opened_at: null, ...over });
const loaded = (data: Record<string, CoachSigns> | undefined, error: string | null = null) => ({ data, error, loading: false, reload: vi.fn() });
const coach = (id: string, over: Partial<Coach> = {}) => ({ id, name: `Coach ${id}`, school: 'State U', status: 'contacted', ...over }) as Coach;
const show = (signs: ReturnType<typeof loaded>, coaches: Coach[], onCoachClick = vi.fn()) => render(<IntentRankingPanel signs={signs} coaches={coaches} onCoachClick={onCoachClick} />);

describe('IntentRankingPanel', () => {
  it('shows a loading skeleton before the signs are in', () => {
    show(loaded(undefined), []);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('says what each coach did, and puts asking above opening', () => {
    show(loaded({
      opener: did({ opened_at: '2026-12-20T10:00:00Z' }),
      asker: did({ asked_at: '2026-06-01T10:00:00Z', opened_at: '2026-06-01T09:00:00Z' }),
    }), [coach('opener'), coach('asker')]);
    const rows = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(rows[0]).toContain('Asked for a demo, opened an email');
    expect(rows[1]).toContain('Opened an email');
    expect(screen.queryByText(/click/i)).not.toBeInTheDocument();
  });

  it('leaves out customers and lost deals', () => {
    show(loaded({ a: did({ toured_at: '2026-06-01T10:00:00Z' }), b: did({ toured_at: '2026-06-01T10:00:00Z' }) }), [coach('a', { status: 'won' }), coach('b', { status: 'lost' })]);
    expect(screen.getByText('Nobody yet')).toBeInTheDocument();
  });

  it('renders a distinct error state (not the empty state) when the read fails', () => {
    show(loaded(undefined, 'permission denied'), []);
    expect(screen.getByText("Couldn't load who is showing interest")).toBeInTheDocument();
    expect(screen.getByText(/permission denied/)).toBeInTheDocument();
    expect(screen.queryByText('Nobody yet')).not.toBeInTheDocument();
  });

  it('renders an honest empty state when nobody did anything', () => {
    show(loaded({}), [coach('a')]);
    expect(screen.getByText('Nobody yet')).toBeInTheDocument();
    expect(screen.queryByText(/couldn't load/i)).not.toBeInTheDocument();
  });

  it('opens the coach whose row is pressed', async () => {
    const onCoachClick = vi.fn();
    show(loaded({ 'coach-42': did({ toured_at: '2026-06-01T10:00:00Z' }) }), [coach('coach-42', { name: 'Alex Coach' })], onCoachClick);
    await userEvent.click(screen.getByText('Alex Coach'));
    expect(onCoachClick).toHaveBeenCalledWith('coach-42');
  });
});
