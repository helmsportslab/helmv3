'use server';

import { generateText, Output } from 'ai';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { resolveModelProvider } from '@/lib/ai/model-provider';
import { PLAN_FORMAT_MODEL } from '@/lib/coachhelm/v3/llm/types';
import { logServerError } from '@/lib/server-error-logger';
import { practiceTables } from '@/lib/golf/practice-db';
import { isPracticeMissing } from '@/lib/golf/practice-errors';
import { resolveCoachChatContext } from '@/lib/coachhelm/v3/chat/context';
import { getPreviewUrl } from './documents';
import { readCoachHelmAiConsent } from '@/lib/coachhelm/ai-consent-server';
import { AI_CONSENT_REFUSAL } from '@/lib/coachhelm/ai-consent';

const Sections = z.object({ sections: z.array(z.object({ key: z.enum(['header', 'groups', 'schedule', 'bring', 'notes']), name: z.string().max(40) })).max(8) });
export type FormatSections = z.infer<typeof Sections>['sections'];

/** Layout only: section names and order. A new plan's drills, times and groups never come from the sample. */
async function readPlanFormatImpl(documentId: string): Promise<{ success: true; sections: FormatSections } | { success: false; error: string; kind?: 'consent' }> {
  // App Store 5.1.2(i): the sample goes to Anthropic, so the coach who sent it must have allowed CoachHelm to share with
  // it. Asked before the file is fetched; the page asks first (the consent sheet), and this is the check it can't skip.
  if (!(await readCoachHelmAiConsent(await createClient()))) return { success: false, error: AI_CONSENT_REFUSAL, kind: 'consent' };
  const preview = await getPreviewUrl(documentId);
  if (!preview.data) return { success: false, error: 'That file couldn’t be read.' };
  try {
    const isPdf = preview.data.mimeType.includes('pdf');
    const { output: object } = await generateText({
      model: resolveModelProvider(PLAN_FORMAT_MODEL),
      output: Output.object({ schema: Sections }),
      // The upload is a team's own practice plan: names, drills, times. Spans yes, prompt and reply no.
      experimental_telemetry: { isEnabled: true, functionId: 'golf.practicePlan.format', recordInputs: false, recordOutputs: false },
      messages: [{ role: 'user', content: [{ type: 'text', text: 'This is a golf team\'s practice plan. Name its sections in order, layout only. Never copy a person, a drill or a time.' }, isPdf ? { type: 'file', data: new URL(preview.data.url), mediaType: 'application/pdf' } : { type: 'image', image: new URL(preview.data.url) }] }],
    });
    return { success: true, sections: object.sections };
  } catch (err) {
    await logServerError(`readPlanFormat failed: ${err instanceof Error ? err.message : 'unknown'}`, { action: 'coachhelm.plan.format' }, 'warning');
    return { success: false, error: 'That file couldn’t be read.' };
  }
}

export interface PriorFormat {
  source_document_id: string | null;
  name: string;
  sections: FormatSections;
}

async function setPlanFormatImpl(input: { documentId: string; name: string; sections: FormatSections }): Promise<{ success: boolean; error?: string; id?: string; prior?: PriorFormat | null }> {

  const sb = await createClient();
  const ctx = await resolveCoachChatContext(sb).catch(() => null);
  if (!ctx) return { success: false, error: 'Unauthorized' };
  // There's one row a team, and the upsert overwrites it: keep what it said, so Undo can put it back.
  const { data: was, error: priorError } = await practiceTables(sb).from('golf_practice_plan_formats').select('source_document_id, name, sections').eq('team_id', ctx.team_id).maybeSingle();
  // A failed read is not "no format yet". Writing now would overwrite a format this action never saw, and Undo would then delete the
  // team's format instead of putting it back. So nothing is written.
  if (priorError) {
    if (isPracticeMissing(priorError.code)) return { success: false, error: 'Practice plans can’t be saved right now.' };
    await logServerError(`setPlanFormat: the current format could not be read, nothing written: ${priorError.message}`, { action: 'coachhelm.plan.format', feature: 'practice_plans', userId: ctx.user_id, errorCode: priorError.code, handled: true });
    return { success: false, error: 'The format wasn’t set.' };
  }
  const prior = (was as PriorFormat | null) ?? null;
  const { data, error } = await practiceTables(sb).from('golf_practice_plan_formats').upsert({ team_id: ctx.team_id, source_document_id: input.documentId, name: input.name, sections: input.sections, created_by: ctx.user_id }, { onConflict: 'team_id' }).select('id').maybeSingle();
  if (error) return { success: false, error: isPracticeMissing(error.code) ? 'Practice plans can’t be saved right now.' : 'The format wasn’t set.' };
  return { success: true, id: (data as { id?: string } | null)?.id, prior };
}

/** Undo: the format before this one comes back, or the team's standard sheet if there wasn't one. */
async function undoPlanFormatImpl(input: { id: string; prior: PriorFormat | null }): Promise<{ success: boolean }> {
  const sb = await createClient();
  const table = practiceTables(sb).from('golf_practice_plan_formats');
  const { error } = input.prior ? await table.update({ source_document_id: input.prior.source_document_id, name: input.prior.name, sections: input.prior.sections }).eq('id', input.id) : await table.delete().eq('id', input.id);
  return { success: !error };
}

const obsRead = withAdminObserved('readPlanFormat', { sport: 'golf', feature: 'practice_plans' }, readPlanFormatImpl);
const obsSet = withAdminObserved('setPlanFormat', { sport: 'golf', feature: 'practice_plans' }, setPlanFormatImpl);
const obsUndo = withAdminObserved('undoPlanFormat', { sport: 'golf', feature: 'practice_plans' }, undoPlanFormatImpl);

export async function readPlanFormat(documentId: string) {
  return obsRead(documentId);
}
export async function setPlanFormat(input: Parameters<typeof setPlanFormatImpl>[0]) {
  return obsSet(input);
}
export async function undoPlanFormat(input: { id: string; prior: PriorFormat | null }) {
  return obsUndo(input);
}
