import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/landing/SmoothScroll', () => ({ SmoothScroll: () => null }));

import { KEPT_DATA } from '@/lib/legal/kept-data';

import PrivacyPage from '../page';

/** The privacy policy names every processor (App Store 5.1.1(i)) and says how CoachHelm shares with Anthropic (5.1.2(i)). */

const text = () => document.body.textContent ?? '';

describe('the privacy policy', () => {
  it('lists Anthropic and PostHog among the third-party services', () => {
    render(<PrivacyPage />);
    const items = [...document.querySelectorAll('li')].map((li) => li.textContent ?? '');
    expect(items.some((li) => li.startsWith('Anthropic') && /CoachHelm/.test(li))).toBe(true);
    expect(items.some((li) => li.startsWith('PostHog') && /analytics/i.test(li))).toBe(true);
  });

  it('says what CoachHelm sends to Anthropic and that the app asks first, with a way to withdraw', () => {
    render(<PrivacyPage />);
    const ai = document.getElementById('ai');
    expect(ai).not.toBeNull();
    expect(ai!.textContent).toMatch(/Anthropic/);
    expect(ai!.textContent).toMatch(/asks for your permission/);
    expect(ai!.textContent).toMatch(/Not now/);
    expect(ai!.textContent).toMatch(/Settings → Account → Privacy/);
  });

  it('says the other AI features need the same permission, and which person gives it', () => {
    render(<PrivacyPage />);
    const ai = document.getElementById('ai')!.textContent ?? '';
    expect(ai).toMatch(/The same permission covers the other features/);
    expect(ai).toMatch(/only if the player whose round it is has allowed it/);
    expect(ai).toMatch(/standard summary written by Helm, without AI/);
    expect(ai).toMatch(/only after the person uploading has allowed it/);
    // Nothing deterministic is claimed as AI: CoachHelm's insights are written by rules, not a model.
    expect(ai).not.toMatch(/summaries and insights for coaches/);
  });

  it('draws the whole list of what is kept, why, who sees it and for how long', () => {
    render(<PrivacyPage />);
    for (const d of KEPT_DATA) for (const line of [d.title, d.holds, d.why, d.seenBy, d.keptFor]) expect(text()).toContain(line);
  });

  it('says a deleted player leaves their rounds behind, without a name', () => {
    render(<PrivacyPage />);
    expect(text()).toMatch(/rounds, scores and shots they posted stay with the team, without their name/);
  });

  it('never says a prospect’s name is never sent to Anthropic', () => {
    render(<PrivacyPage />);
    const ai = document.getElementById('ai')!.textContent ?? '';
    expect(ai).toMatch(/prospect's name is swapped for a label/);
    expect(ai).toMatch(/A name can still go/);
  });

  it("says a coach's permission covers the team data their CoachHelm reads, and leaves out a player who said no", () => {
    render(<PrivacyPage />);
    const ai = document.getElementById('ai')!.textContent ?? '';
    expect(ai).toMatch(/A coach's permission covers the team data their CoachHelm reads, except for players who said no/);
    expect(ai).not.toMatch(/whether or not that player has allowed it/);
    expect(ai).not.toMatch(/does not change what your coach/);
    expect(ai).toMatch(/anything a coach types about a player in a question is still sent/);
    expect(ai).toMatch(/A player who hasn't answered yet is included, except for their\s+direct messages/);
    expect(ai).toMatch(/one-to-one chat only when both people have allowed it/);
    const anthropic = [...document.querySelectorAll('li')].map((li) => li.textContent ?? '').find((li) => li.startsWith('Anthropic'))!;
    expect(anthropic).toMatch(/only after the person using the feature allows it/);
    expect(anthropic).toMatch(/a coach's permission covers the team data their CoachHelm reads/);
    expect(anthropic).toMatch(/except the rounds, stats and direct messages of a player who says no/);
    expect(anthropic).not.toMatch(/person concerned/);
  });

  it('names operator error diagnostics as separate processing with identifiers removed', () => {
    render(<PrivacyPage />);
    expect(document.getElementById('ai')!.textContent).toMatch(/operator diagnostics.*email addresses and account and record identifiers are removed/s);
  });

  it('says PostHog captures pages and interactions without the text on screen, and records no sessions', () => {
    render(<PrivacyPage />);
    const posthog = [...document.querySelectorAll('li')].map((li) => li.textContent ?? '').find((li) => li.startsWith('PostHog'))!;
    expect(posthog).toMatch(/pages viewed and interactions/);
    expect(posthog).toMatch(/without the text on screen/);
    expect(posthog).toMatch(/PostHog does not record sessions/);
  });

  it('describes deleting an account in the app as well as by email', () => {
    render(<PrivacyPage />);
    expect(text()).toMatch(/Settings → Account → Delete account/);
    expect(text()).toMatch(/admin@helmsportslabs\.com/);
    expect(text()).not.toMatch(/Settings → Delete Account in the iOS app/);
  });

  it('says session replay is off in the iOS app', () => {
    render(<PrivacyPage />);
    expect(text()).toMatch(/Session replay is off in the iOS app/);
  });
});
