import type { CrmAutomation, CrmAutomationAction, CrmAutomationCondition, CrmAutomationConditionOp } from '@/lib/crm/automations-engine';
import { STATUS_CONFIG } from '../../crm-config';
import { ACTION_KINDS, TRIGGER_EVENTS } from './AutomationsSeed';

type Choice = { value: string; label: string };
export interface RuleField {
  id: string;
  label: string;
  type: 'choice' | 'number' | 'text' | 'tags';
  choices?: readonly Choice[];
}

export const STAGES: Choice[] = Object.entries(STATUS_CONFIG)
  .sort(([, a], [, b]) => a.order - b.order)
  .map(([value, stage]) => ({ value, label: stage.label }));

/** What a rule can look at: the parts of a coach the webhook reads before it runs one. */
export const RULE_FIELDS: readonly RuleField[] = [
  { id: 'coach.status', label: 'Stage', type: 'choice', choices: STAGES },
  { id: 'coach.priority', label: 'Priority', type: 'choice', choices: [{ value: '0', label: 'Normal' }, { value: '1', label: 'High' }, { value: '2', label: 'Hot' }] },
  { id: 'coach.division', label: 'Division', type: 'choice', choices: ['D1', 'D2', 'D3', 'NAIA', 'JUCO'].map((d) => ({ value: d, label: d })) },
  { id: 'coach.conference', label: 'Conference', type: 'text' },
  { id: 'coach.tags', label: 'Tags', type: 'tags' },
  { id: 'coach.email_status', label: 'Email address', type: 'choice', choices: [{ value: 'valid', label: 'Working' }, { value: 'unknown', label: 'Not checked' }, { value: 'bounced', label: 'Bounced' }, { value: 'complained', label: 'Marked as spam' }, { value: 'unsubscribed', label: 'Unsubscribed' }] },
];
const NUMBERS = new Set(['coach.priority']);
export const fieldOf = (id: string): RuleField => RULE_FIELDS.find((f) => f.id === id) ?? { id, label: id, type: 'text' };

export const OPS: Record<CrmAutomationConditionOp, string> = {
  eq: 'is',
  neq: 'isn’t',
  in: 'is one of',
  not_in: 'is none of',
  gt: 'is more than',
  gte: 'is at least',
  lt: 'is less than',
  lte: 'is at most',
  contains: 'includes',
  is_null: 'is empty',
  is_not_null: 'isn’t empty',
};
export const takesValue = (op: CrmAutomationConditionOp) => op !== 'is_null' && op !== 'is_not_null';
export const takesMany = (op: CrmAutomationConditionOp) => op === 'in' || op === 'not_in';
/** The comparisons that can be true for this field. */
export function opsFor(field: RuleField): CrmAutomationConditionOp[] {
  if (field.type === 'tags') return ['contains'];
  if (NUMBERS.has(field.id)) return ['eq', 'neq', 'gte', 'lte', 'in', 'not_in'];
  return field.type === 'choice' ? ['eq', 'neq', 'in', 'not_in'] : ['eq', 'neq', 'contains', 'in', 'not_in', 'is_null', 'is_not_null'];
}

/** A condition's value as text for its field. A list is separated by commas. */
export const valueText = (value: unknown): string => (Array.isArray(value) ? value.map(String).join(', ') : value === null || value === undefined ? '' : String(value));

/**
 * Text back to the value the rule engine compares. It compares types strictly, so "2" is never the priority 2, and
 * "is one of" is never true for anything but a list.
 */
export function parseValue(field: string, op: CrmAutomationConditionOp, text: string): unknown {
  const one = (t: string) => (NUMBERS.has(field) && t !== '' && Number.isFinite(Number(t)) ? Number(t) : t);
  if (!takesValue(op)) return undefined;
  return takesMany(op) ? text.split(',').map((t) => t.trim()).filter(Boolean).map(one) : one(text.trim());
}

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

function conditionWords(c: CrmAutomationCondition): string {
  const field = fieldOf(c.field);
  const values = (Array.isArray(c.value) ? c.value : [c.value]).map((v) => field.choices?.find((o) => o.value === String(v))?.label ?? String(v ?? ''));
  return `their ${lower(field.label)} ${OPS[c.op]}${takesValue(c.op) ? ` ${values.join(' or ')}` : ''}`;
}

function actionWords(a: CrmAutomationAction, sequences: ReadonlyMap<string, string>): string {
  const kind = ACTION_KINDS.find((k) => k.value === a.kind);
  const value = valueText(a.params?.[kind?.paramKey ?? 'value']);
  switch (a.kind) {
    case 'set_coach_status': return `move them to ${STAGES.find((s) => s.value === value)?.label ?? value}`;
    case 'add_tag': return `tag them “${value}”`;
    case 'create_task': return `create the task “${value}”`;
    case 'enroll_in_sequence': return `add them to ${sequences.get(value) ?? 'a sequence that was deleted'}`;
    default: return a.kind;
  }
}

/** The whole rule as a sentence: "When a coach opens an email and their stage is Contacted, move them to Engaged." */
export function ruleWords(rule: Pick<CrmAutomation, 'trigger_event' | 'conditions' | 'actions'>, sequences: ReadonlyMap<string, string> = new Map()): string {
  const when = TRIGGER_EVENTS.find((t) => t.value === rule.trigger_event)?.label ?? rule.trigger_event;
  const conditions = rule.conditions.map((c) => ` and ${conditionWords(c)}`).join('');
  return `When ${lower(when)}${conditions}, ${rule.actions.map((a) => actionWords(a, sequences)).join(', then ')}.`;
}
