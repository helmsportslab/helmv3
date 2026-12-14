import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { CoachHelmConsentContext, type CoachHelmConsentGate } from '@/hooks/coachhelm/coachhelm-consent';
import { AI_CONSENT_NOT_READ, AI_CONSENT_REFUSAL } from '@/lib/coachhelm/ai-consent';

/**
 * Plan format reads a coach's sample plan with Anthropic's model, so the coach says yes first (App Store 5.1.2(i)): the
 * shell's consent sheet opens before anything is uploaded. Not now sends nothing; a server refusal forgets the grant.
 */

vi.mock('../../../../../lib/use-phone', () => ({ useChPhone: () => false }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/golf/dashboard/practice/format', useSearchParams: () => new URLSearchParams() }));
const actions = vi.hoisted(() => ({ readPlanFormat: vi.fn(), uploadGolfDocument: vi.fn(), createGolfDocument: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-plan-format', () => ({ readPlanFormat: actions.readPlanFormat, setPlanFormat: vi.fn(), undoPlanFormat: vi.fn() }));
vi.mock('@/app/golf/actions/documents', () => ({ createGolfDocument: actions.createGolfDocument, deleteGolfDocument: vi.fn(), uploadGolfDocument: actions.uploadGolfDocument }));

import { PlanFormat } from '../PlanFormat';

const gate = (answer: boolean): CoachHelmConsentGate => ({ status: null, ensure: vi.fn(async () => answer), forget: vi.fn(), review: vi.fn(), withdraw: vi.fn(async () => true) });

function choose(container: HTMLElement) {
  const input = container.querySelector('[data-testid="plan-format-desk-file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File(['x'], 'tuesday.png', { type: 'image/png' })] } });
}

describe('Plan format asks before it sends a sample to Anthropic', () => {
  beforeEach(() => {
    actions.uploadGolfDocument.mockReset().mockResolvedValue({ success: true, file_url: 'https://files.example/t.png' });
    actions.createGolfDocument.mockReset().mockResolvedValue({ data: { id: 'doc-1' } });
    actions.readPlanFormat.mockReset().mockResolvedValue({ success: true, sections: [{ key: 'header', name: 'Header' }] });
  });
  afterEach(() => cleanup());

  it('Not now: nothing is uploaded or read, and the page says why', async () => {
    const g = gate(false);
    const { container } = render(
      <CoachHelmConsentContext.Provider value={g}>
        <PlanFormat teamId="t1" />
      </CoachHelmConsentContext.Provider>,
    );
    choose(container);
    await screen.findByText(AI_CONSENT_NOT_READ);
    expect(g.ensure).toHaveBeenCalledTimes(1);
    expect(actions.uploadGolfDocument).not.toHaveBeenCalled();
    expect(actions.readPlanFormat).not.toHaveBeenCalled();
  });

  it('Allow: the sample is uploaded and read', async () => {
    const g = gate(true);
    const { container } = render(
      <CoachHelmConsentContext.Provider value={g}>
        <PlanFormat teamId="t1" />
      </CoachHelmConsentContext.Provider>,
    );
    choose(container);
    await waitFor(() => expect(actions.readPlanFormat).toHaveBeenCalledWith('doc-1'));
    expect(g.forget).not.toHaveBeenCalled();
  });

  it('a server refusal (no grant on the account) forgets the tab’s grant and says why', async () => {
    actions.readPlanFormat.mockResolvedValue({ success: false, error: AI_CONSENT_REFUSAL, kind: 'consent' });
    const g = gate(true);
    const { container } = render(
      <CoachHelmConsentContext.Provider value={g}>
        <PlanFormat teamId="t1" />
      </CoachHelmConsentContext.Provider>,
    );
    choose(container);
    await screen.findByText(AI_CONSENT_NOT_READ);
    expect(g.forget).toHaveBeenCalledTimes(1);
  });
});
