import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

/**
 * Root-cause analysis and its verification ensemble send Claude no email address and no row id (security review of
 * #2988, M2): every prompt is passed through redactDiagnosticText first, the healer's echoed analysis included.
 */
const { generateText, recordAi } = vi.hoisted(() => ({ generateText: vi.fn(), recordAi: vi.fn() }));
vi.mock('ai', async (importOriginal) => ({ ...(await importOriginal<typeof import('ai')>()), generateText }));
vi.mock('@/lib/observability/metrics', () => ({ recordAi }));
vi.mock('@/lib/ai/model-provider', () => ({ resolveModelProvider: () => ({}) }));

import { runRcaAnalysis, type RcaAnalysis, type RcaSourceContext } from '@/lib/admin/rca';
import { runVerificationEnsemble } from '@/lib/admin/ensemble/verification-ensemble';

const EMAIL = 'coach.smith@uni.edu';
const ID = '6db574a1-c72f-478a-95ee-44cd0ba3f107';
const context: RcaSourceContext = {
  fingerprint: 'fp-redact',
  incidentReport: `Error: reset failed for ${EMAIL} on player ${ID}`,
  rawStacks: [`at save (src/app/golf/actions/round-recap.ts:42:7) user=${ID}`],
  classificationKind: null,
  sourceFilePath: null,
};
const healer: RcaAnalysis = {
  probableCause: `The save for ${ID} hits a null`,
  suspectFiles: [{ path: 'src/app/golf/actions/round-recap.ts', reason: 'in the stack' }],
  suggestedFix: 'FIX HERE: guard the null',
  confidence: 'high',
  relatedFingerprints: [],
  model: 'test',
  generatedAt: '2026-12-13T00:00:00Z',
};

const prompts = () => generateText.mock.calls.map((c) => String((c[0] as { prompt: string }).prompt));

beforeEach(() => {
  vi.stubEnv('ANTHROPIC_API_KEY', 'sk-test-key');
  generateText.mockReset();
  recordAi.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe('operator diagnostics reach the model without identifiers', () => {
  it('runRcaAnalysis', async () => {
    generateText.mockResolvedValue({
      output: { probableCause: 'x', suspectFiles: [], suggestedFix: 'FIX HERE: y', confidence: 'low', relatedFingerprints: [], category: 'fix-here' },
      usage: {},
    });
    await runRcaAnalysis(context);
    expect(prompts()).toHaveLength(1);
    for (const p of prompts()) {
      expect(p).not.toContain(EMAIL);
      expect(p).not.toContain(ID);
      expect(p).toContain('[email]');
      expect(p).toContain('[id]');
      // The diagnosis itself survives.
      expect(p).toContain('src/app/golf/actions/round-recap.ts:42:7');
    }
  });

  it('runVerificationEnsemble: every role and the judge', async () => {
    generateText.mockImplementation(async (args: { instructions: string }) =>
      /JUDGE/.test(args.instructions)
        ? { output: { verdict: 'ACCEPT', reasons: [`fine for ${ID}`] }, usage: {} }
        : { output: { verdict: 'ACCEPT', findings: [`checked ${EMAIL}`] }, usage: {} },
    );
    await runVerificationEnsemble(context, healer);
    expect(prompts().length).toBeGreaterThanOrEqual(3);
    for (const p of prompts()) {
      expect(p).not.toContain(EMAIL);
      expect(p).not.toContain(ID);
    }
  });
});
