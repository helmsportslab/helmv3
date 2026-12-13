/**
 * The two file readers that send a person's upload to Anthropic, the practice plan format (readPlanFormat) and the
 * schedule photo (extractClassesFromScheduleImage), refuse without the sender's own grant (App Store 5.1.2(i)):
 * nothing is fetched, rate-limited or sent to the model, and the refusal says `kind: 'consent'` so the page can ask.
 * The grant is read from `auth.getUser()` (the auth server), as the chat route reads it. Synthetic ids only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AI_CONSENT_REFUSAL, aiConsentPatch } from '@/lib/coachhelm/ai-consent';

const state = vi.hoisted(() => ({
  metadata: {} as Record<string, unknown>,
  generateText: vi.fn(),
  getPreviewUrl: vi.fn(),
  gate: vi.fn(async () => ({ allowed: true })),
  extract: vi.fn(),
}));

vi.mock('ai', () => ({ generateText: state.generateText, Output: { object: (o: unknown) => o } }));
vi.mock('@/lib/ai/model-provider', () => ({ resolveModelProvider: () => ({}) }));
vi.mock('@/lib/coachhelm/v3/llm/types', () => ({ PLAN_FORMAT_MODEL: 'test-model' }));
vi.mock('@/app/golf/actions/documents', () => ({ getPreviewUrl: state.getPreviewUrl }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_name: string, _meta: unknown, fn: unknown) => fn }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => undefined), logServerException: vi.fn(async () => undefined) }));
vi.mock('@/lib/auth/action-rate-limit', () => ({ gateUserAction: state.gate, VISION_EXTRACT_RATE_LIMIT: {} }));
vi.mock('@/lib/golf/schedule-vision', () => ({
  extractScheduleFromImage: state.extract,
  mapExtractionToParsedClasses: () => ({ classes: [{ name: 'STAT 201' }], warnings: [] }),
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-1', user_metadata: state.metadata } }, error: null }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }),
  }),
}));

import { readPlanFormat } from '../coachhelm-plan-format';
import { extractClassesFromScheduleImage } from '../schedule-image';

const IMAGE = [{ base64: 'aGVsbG8=', mediaType: 'image/png' }];

beforeEach(() => {
  state.metadata = {};
  state.generateText.mockReset();
  state.getPreviewUrl.mockReset();
  state.getPreviewUrl.mockResolvedValue({ data: { url: 'https://files.example/plan.png', mimeType: 'image/png' } });
  state.gate.mockClear();
  state.extract.mockReset();
  state.extract.mockResolvedValue({ is_class_schedule: true, document_kind: 'schedule' });
});

describe('readPlanFormat (a coach’s practice plan sample)', () => {
  it.each([
    ['never asked', {}],
    ['Not now', aiConsentPatch('declined')],
  ])('%s: refused with kind consent, the file is not fetched, the model is not called', async (_label, meta) => {
    state.metadata = meta;
    await expect(readPlanFormat('doc-1')).resolves.toEqual({ success: false, error: AI_CONSENT_REFUSAL, kind: 'consent' });
    expect(state.getPreviewUrl).not.toHaveBeenCalled();
    expect(state.generateText).not.toHaveBeenCalled();
  });

  it('a grant: the sample is read by the model', async () => {
    state.metadata = aiConsentPatch('granted');
    state.generateText.mockResolvedValue({ output: { sections: [{ key: 'header', name: 'Header' }] } });
    await expect(readPlanFormat('doc-1')).resolves.toEqual({ success: true, sections: [{ key: 'header', name: 'Header' }] });
    expect(state.generateText).toHaveBeenCalledTimes(1);
  });
});

describe('extractClassesFromScheduleImage (a schedule photo)', () => {
  it.each([
    ['never asked', {}],
    ['Not now', aiConsentPatch('declined')],
  ])('%s: refused with kind consent before the rate limit and the model', async (_label, meta) => {
    state.metadata = meta;
    await expect(extractClassesFromScheduleImage(IMAGE)).resolves.toEqual({ success: false, error: AI_CONSENT_REFUSAL, kind: 'consent' });
    expect(state.gate).not.toHaveBeenCalled();
    expect(state.extract).not.toHaveBeenCalled();
  });

  it('a grant: the photo is read', async () => {
    state.metadata = aiConsentPatch('granted');
    const result = await extractClassesFromScheduleImage(IMAGE);
    expect(state.extract).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ success: true });
  });
});
