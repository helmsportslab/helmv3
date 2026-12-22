import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NO_SETTINGS } from '@/lib/crm/settings';
import { EmailKitContext, type EmailKit } from './email/email-kit';
import { TodayQueue } from './TodayQueue';
import type { Coach } from '../crm-config';

function makeCoach(overrides: Partial<Coach> = {}): Coach {
  return {
    id: overrides.id ?? Math.random().toString(36).slice(2),
    name: 'Jamie Coach',
    title: 'Head Coach',
    email: 'jamie@example.edu',
    phone: null,
    school: 'Example State',
    conference: 'Old Dominion',
    division: 'D3',
    program: 'mens',
    status: 'new_lead',
    priority: 0,
    highlight_color: null,
    is_starred: false,
    notes: null,
    internal_comments: null,
    tags: null,
    team_size: null,
    current_software: null,
    budget_range: null,
    decision_timeline: null,
    pain_points: null,
    best_contact_method: null,
    best_contact_time: null,
    timezone: null,
    last_contacted_at: null,
    next_follow_up_at: null,
    email_status: 'valid',
    source: null,
    is_archived: false,
    archived_at: null,
    archived_by: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    athletics_url: null,
    role_level: 'head_coach',
    is_primary_contact: false,
    ...overrides,
  };
}

const noop = () => {};
const idle = { data: undefined, error: null, loading: false, reload: noop };
const idleKit: EmailKit = { coaches: [], templates: idle, details: idle, settings: NO_SETTINGS, gmail: idle, first: null, setFirst: noop, write: noop, fix: noop };

describe('TodayQueue eligibility filter', () => {
  it('includes a new_lead coach with a valid (or unset) email_status', () => {
    const coach = makeCoach({ school: 'Valid State', email_status: 'valid' });
    render(
      <TodayQueue
        coaches={[coach]}
        onCoachClick={noop}
        onLogTouch={noop}
      />,
    );
    expect(screen.getByText('Jamie Coach')).toBeTruthy();
  });

  it('excludes a coach whose email_status is bounced', () => {
    const coach = makeCoach({ school: 'Bounced State', email_status: 'bounced' });
    render(
      <TodayQueue
        coaches={[coach]}
        onCoachClick={noop}
        onLogTouch={noop}
      />,
    );
    expect(screen.queryByText('Jamie Coach')).toBeNull();
    expect(screen.getByText('All caught up')).toBeTruthy();
  });

  it('excludes a coach on the do-not-email list', () => {
    render(<TodayQueue coaches={[makeCoach({ email_status: 'blocked' })]} onCoachClick={noop} onLogTouch={noop} />);
    expect(screen.queryByText('Jamie Coach')).toBeNull();
  });

  it('says when it could not check who a sequence is emailing', () => {
    render(<TodayQueue coaches={[makeCoach()]} enrollmentsFailed onCoachClick={noop} onLogTouch={noop} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t check who a sequence is already emailing');
  });

  it('excludes a coach whose email_status is complained', () => {
    const coach = makeCoach({ school: 'Complained State', email_status: 'complained' });
    render(
      <TodayQueue
        coaches={[coach]}
        onCoachClick={noop}
        onLogTouch={noop}
      />,
    );
    expect(screen.queryByText('Jamie Coach')).toBeNull();
  });

  it('excludes a coach whose email_status is unsubscribed', () => {
    const coach = makeCoach({ school: 'Unsub State', email_status: 'unsubscribed' });
    render(
      <TodayQueue
        coaches={[coach]}
        onCoachClick={noop}
        onLogTouch={noop}
      />,
    );
    expect(screen.queryByText('Jamie Coach')).toBeNull();
  });
});

describe('TodayQueue sequence enrollments', () => {
  const daysFromNow = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
  const show = (next_send_at: string | null) =>
    render(
      <TodayQueue
        coaches={[makeCoach({ id: 'enrolled', school: 'Enrolled State' })]}
        enrollmentMap={{ enrolled: { status: 'active', next_send_at } }}
        onCoachClick={noop}
        onLogTouch={noop}
      />,
    );

  it('hides a school whose sequence is about to send', () => {
    show(daysFromNow(1));
    expect(screen.queryByText('Jamie Coach')).toBeNull();
  });

  it('shows a school whose sequence stopped sending months ago', () => {
    show(daysFromNow(-180));
    expect(screen.getByText('Jamie Coach')).toBeTruthy();
  });
});

describe('TodayQueue fit ranking (priority weighting)', () => {
  const odacCustomers = [1, 2, 3, 4].map((n) =>
    makeCoach({ id: `won-${n}`, name: `Customer ${n}`, school: `Customer School ${n}`, status: 'won' }),
  );

  it('ranks a Hot-priority coach above a stronger conference bonus (priority dominates)', () => {
    const conferenceCoach = makeCoach({
      id: 'conf-1',
      name: 'Conference Coach',
      school: 'ODAC State',
      conference: 'Old Dominion', // base fit score 40
      division: 'D3',
      priority: 0,
    });
    const hotCoach = makeCoach({
      id: 'hot-1',
      name: 'Hot Priority Coach',
      school: 'No Conference State',
      conference: '',
      division: 'D1', // base fit score 5, + Hot (priority 2) * 30 = 65
      priority: 2,
    });
    render(
      <TodayQueue
        coaches={[conferenceCoach, hotCoach, ...odacCustomers]}
        onCoachClick={noop}
        onLogTouch={noop}
      />,
    );
    const rows = screen.getAllByRole('listitem').map((li) => li.textContent ?? '');
    const hotIndex = rows.findIndex((t) => t.includes('Hot Priority Coach'));
    const confIndex = rows.findIndex((t) => t.includes('Conference Coach'));
    expect(hotIndex).toBeGreaterThanOrEqual(0);
    expect(confIndex).toBeGreaterThanOrEqual(0);
    expect(hotIndex).toBeLessThan(confIndex);
  });

  it('prefixes the fit reason with "High priority" when the priority weighting dominates', () => {
    const coach = makeCoach({
      name: 'Priority Reason Coach',
      school: 'Reason State',
      conference: '',
      division: 'D1', // base fit score 5
      priority: 1, // High (priority 1) * 30 = 30, dominates the base score of 5
    });
    render(
      <TodayQueue
        coaches={[coach]}
        onCoachClick={noop}
        onLogTouch={noop}
      />,
    );
    expect(screen.getByText(/High priority · D1/)).toBeTruthy();
  });

  it('leaves the fit reason unprefixed when the conference bonus still dominates priority', () => {
    const coach = makeCoach({
      name: 'Conference Wins Coach',
      school: 'Conference Wins State',
      conference: 'Old Dominion', // four customers: base fit score 40
      division: 'D3',
      priority: 1, // High (priority 1) * 30 = 30 < 40, conference still wins
    });
    render(
      <TodayQueue
        coaches={[coach, ...odacCustomers]}
        onCoachClick={noop}
        onLogTouch={noop}
      />,
    );
    expect(screen.queryByText(/High priority/)).toBeNull();
    expect(screen.getByText('Old Dominion · 4 customers')).toBeTruthy();
  });
});

describe('TodayQueue loading state', () => {
  it('renders a loading skeleton instead of "All caught up" when loading and coaches is empty', () => {
    render(
      <TodayQueue
        coaches={[]}
        onCoachClick={noop}
        onLogTouch={noop}
        loading
      />,
    );
    expect(screen.queryByText('All caught up')).toBeNull();
  });

  it('renders "All caught up" when not loading and coaches is empty', () => {
    render(
      <TodayQueue
        coaches={[]}
        onCoachClick={noop}
        onLogTouch={noop}
      />,
    );
    expect(screen.getByText('All caught up')).toBeTruthy();
  });
});

describe('TodayQueue Write button', () => {
  it('works before a template is picked', async () => {
    const write = vi.fn();
    render(
      <EmailKitContext.Provider value={{ ...idleKit, write }}>
        <TodayQueue coaches={[makeCoach({ id: 'jamie' })]} onCoachClick={noop} onLogTouch={noop} />
      </EmailKitContext.Provider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Write to Jamie Coach' }));
    expect(write).toHaveBeenCalledWith({ coachId: 'jamie' });
  });

  it('offers to send to everyone only when the CRM can send from Gmail', () => {
    const two = [makeCoach({ school: 'One' }), makeCoach({ school: 'Two' })];
    const show = (configured: boolean) => render(
      <EmailKitContext.Provider value={{ ...idleKit, gmail: { ...idleKit.gmail, data: { configured } } }}>
        <TodayQueue coaches={two} onCoachClick={noop} onLogTouch={noop} />
      </EmailKitContext.Provider>,
    );
    const { unmount } = show(false);
    expect(screen.queryByRole('button', { name: 'Send to 2 who never had an email' })).not.toBeInTheDocument();
    unmount();
    show(true);
    expect(screen.getByRole('button', { name: 'Send to 2 who never had an email' })).toBeInTheDocument();
  });
});
