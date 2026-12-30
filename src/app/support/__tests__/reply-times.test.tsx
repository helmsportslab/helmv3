/**
 * APP-C12 (app-store-15): the support page said one business day, the terms said 24 hours, and neither said which was
 * for what. Both pages now print the same two promises, and support answers the five safety questions.
 */
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../SupportHeader', () => ({ SupportHeader: () => null }));

import TermsPage from '@/app/(legal)/terms/page';
import { QUESTION_REPLY_PROMISE, SAFETY_REPLY_PROMISE } from '@/lib/legal/reply-times';
import SupportPage from '../page';

const textOf = (page: React.ReactElement) => (render(page).container.textContent ?? '').replace(/\s+/g, ' ');

describe('how fast Helm replies', () => {
  it('is the same two promises on the support page and in the terms', () => {
    for (const text of [textOf(<SupportPage />), textOf(<TermsPage />)]) {
      expect(text).toContain(SAFETY_REPLY_PROMISE);
      expect(text).toContain(QUESTION_REPLY_PROMISE);
    }
  });

  it('no older promise is left on the support page', () => {
    expect(textOf(<SupportPage />)).not.toMatch(/1 business day|Monday through Friday|typically respond/);
  });
});

describe('the support page answers', () => {
  const questions = () => [...render(<SupportPage />).container.querySelectorAll('summary')].map((s) => (s.textContent ?? '').replace(/\+$/, '').trim());

  it('reporting someone, turning AI off, what a coach sees, deleting an account, and a school that isn’t here', () => {
    const asked = questions().join('\n');
    expect(asked).toMatch(/report a message or block someone/i);
    expect(asked).toMatch(/stop CoachHelm from using AI/i);
    expect(asked).toMatch(/what can my coach see/i);
    expect(asked).toMatch(/delete my account/i);
    expect(asked).toMatch(/school isn’t on GolfHelm/i);
  });

  it('sends people to the rows that exist in Settings', () => {
    const text = textOf(<SupportPage />);
    expect(text).toContain('CoachHelm and Anthropic');
    expect(text).toContain('Withdraw');
    expect(text).toContain('Report');
    expect(text).toContain('Blocked people');
  });
});
