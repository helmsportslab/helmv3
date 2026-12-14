/**
 * CoachHelm Ask digests: the Message Batches client.
 *
 * Why a batch and not a direct call: a digest is not waited on. It is written with the template's words the moment the event is found
 * finished, so the coach can read it straight away; the model's wording replaces those words when the batch ends (most within an hour,
 * at most 24 hours), which the hourly cron collects on a later tick. That is the batch's exact shape, at half the price, and no request
 * runs inside a function's time limit.
 *
 * Everything else in the feature sees `DigestBatchClient`, so the tests run the whole flow against a scripted fake and never call the API.
 * The shapes are the installed SDK's (`@anthropic-ai/sdk` 1.16: `client.messages.batches.create / retrieve / results`).
 */
import Anthropic from '@anthropic-ai/sdk';

export type DigestBatchRequest = Anthropic.Messages.BatchCreateParams.Request;
export type DigestBatchResult = Anthropic.Messages.MessageBatchIndividualResponse;

export interface DigestBatchClient {
  create(requests: DigestBatchRequest[]): Promise<{ id: string }>;
  /** `ended` once every request has a result (succeeded, errored, canceled or expired). */
  status(id: string): Promise<'in_progress' | 'canceling' | 'ended'>;
  results(id: string): AsyncIterable<DigestBatchResult>;
}

/** The production client: the app's own key, as chat uses it. Null without a key: every digest then keeps the template's words. */
export function anthropicDigestBatchClient(): DigestBatchClient | null {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return null;
  const client = new Anthropic({ apiKey, maxRetries: 2 });
  return {
    create: async (requests) => {
      const batch = await client.messages.batches.create({ requests });
      return { id: batch.id };
    },
    status: async (id) => (await client.messages.batches.retrieve(id)).processing_status,
    results: (id) => ({
      async *[Symbol.asyncIterator]() {
        for await (const r of await client.messages.batches.results(id)) yield r;
      },
    }),
  };
}
