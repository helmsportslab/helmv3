/**
 * A conversation's rows with each answer after its own question. They are read in the order they were stored, and an answer is stored
 * when it ends: a coach who left it half written, or whose Stop did not reach it, may have asked something else by then.
 */
export function inTurnOrder<Row extends { role: string; client_turn_id?: string | null }>(rows: readonly Row[]): Row[] {
  const answers = new Map(rows.flatMap((r) => (r.role === 'assistant' && r.client_turn_id ? [[r.client_turn_id, r] as const] : [])));
  const asked = new Set(rows.flatMap((r) => (r.role === 'user' && r.client_turn_id ? [r.client_turn_id] : [])));
  return rows.flatMap((r) => {
    if (r.role === 'assistant' && r.client_turn_id && asked.has(r.client_turn_id)) return [];
    const answer = r.role === 'user' && r.client_turn_id ? answers.get(r.client_turn_id) : undefined;
    return answer ? [r, answer] : [r];
  });
}
