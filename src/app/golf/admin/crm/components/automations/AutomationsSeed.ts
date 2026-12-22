// ============================================================================
// AUTOMATIONS SEED — UI-side mirror of the SQL seed
// ============================================================================
//
// This is the source-of-truth list of seeded automation rules that mirror the
// hardcoded webhook side-effects in src/app/api/webhooks/resend/route.ts:103-140
// (open/click → status='engaged' when status='contacted').
//
// The SQL migration (20260429T2_crm_automations.sql) inserts these on apply.
// The UI uses this constant to
//   bring back any of these rules (by name) that was deleted (AutomationsList.tsx).
//
// Keep this in sync with the INSERT statements at the bottom of
// 20260429T2_crm_automations.sql.
// ============================================================================

import type {
  CrmAutomationAction,
  CrmAutomationCondition,
  CrmAutomationTrigger,
} from '@/lib/crm/automations-engine';

export interface SeededAutomation {
  name: string;
  description: string;
  trigger_event: CrmAutomationTrigger;
  conditions: CrmAutomationCondition[];
  actions: CrmAutomationAction[];
  priority: number;
}

export const AUTOMATIONS_SEED: SeededAutomation[] = [
  {
    name: 'Auto-engage on email open',
    description: 'Move coach from contacted → engaged when they open an email.',
    trigger_event: 'email.opened',
    conditions: [
      { field: 'coach.status', op: 'eq', value: 'contacted' },
    ],
    actions: [
      { kind: 'set_coach_status', params: { value: 'engaged' } },
    ],
    priority: 100,
  },
  {
    name: 'Auto-engage on email click',
    description: 'Move coach from contacted → engaged when they click any link.',
    trigger_event: 'email.clicked',
    conditions: [
      { field: 'coach.status', op: 'eq', value: 'contacted' },
    ],
    actions: [
      { kind: 'set_coach_status', params: { value: 'engaged' } },
    ],
    priority: 100,
  },
];

// ----------------------------------------------------------------------------
// Trigger event metadata — for the AutomationEditor select.
// ----------------------------------------------------------------------------
export const TRIGGER_EVENTS: ReadonlyArray<{
  value: CrmAutomationTrigger;
  /** What has to happen, as the start of a sentence. */
  label: string;
  // Whether a real call site evaluates this trigger today. The only caller
  // of evaluateAutomationsForEvent() is src/app/api/webhooks/resend/route.ts,
  // which only reaches it for TRACKED_EVENTS (email.sent/delivered/
  // delivery_delayed/opened/clicked/bounced/complained/unsubscribed,
  // contact.updated). email.replied has no evaluator wired in
  // resend-inbound/route.ts, and status_change.*/no_contact_30d have no
  // evaluator at all (no scheduler, no status-change hook). Keep `wired:
  // false` entries here (rather than deleting them) so any legacy row saved
  // against one of these triggers still renders correctly in AutomationsList
  // and AutomationEditor's edit mode — just exclude them from the
  // "New automation" create dropdown until a real evaluator exists.
  wired: boolean;
}> = [
  { value: 'email.opened', label: 'A coach opens an email', wired: true },
  { value: 'email.clicked', label: 'A coach clicks a link', wired: true },
  { value: 'email.bounced', label: 'An email bounces', wired: true },
  { value: 'email.complained', label: 'A coach marks an email as spam', wired: true },
  { value: 'email.unsubscribed', label: 'A coach unsubscribes', wired: true },
  { value: 'email.replied', label: 'A coach replies', wired: false },
  { value: 'status_change.engaged', label: 'A coach moves to Engaged', wired: false },
  { value: 'status_change.contacted', label: 'A coach moves to Contacted', wired: false },
  { value: 'no_contact_30d', label: 'Nobody contacts a coach for 30 days', wired: false },
];

// ----------------------------------------------------------------------------
// What a rule can do. `paramKey` is the name the webhook reads it by.
// ----------------------------------------------------------------------------
export const ACTION_KINDS: ReadonlyArray<{ value: CrmAutomationAction['kind']; label: string; paramLabel: string; paramKey: string }> = [
  { value: 'set_coach_status', label: 'Move them to a stage', paramLabel: 'Stage', paramKey: 'value' },
  { value: 'add_tag', label: 'Add a tag', paramLabel: 'Tag', paramKey: 'value' },
  { value: 'create_task', label: 'Create a task', paramLabel: 'Task', paramKey: 'title' },
  { value: 'enroll_in_sequence', label: 'Add them to a sequence', paramLabel: 'Sequence', paramKey: 'sequence_id' },
];
