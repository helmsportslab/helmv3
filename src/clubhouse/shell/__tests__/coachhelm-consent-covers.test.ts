import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/client', () => ({ createClient: vi.fn() }));

import { TEAM_QUERY_TABLES } from '@/lib/coachhelm/v3/chat/team-query-allowlist';
import { AI_CONSENT_VERSION } from '@/lib/coachhelm/ai-consent';
import { CONSENT_SENDS } from '../CoachHelmConsent';

/**
 * The permission question names every kind of thing Ask can read (coachhelm-26). The list used to be kept by hand and fell
 * behind: tasks, goals, documents, attendance and travel were read and never named. Here every table Ask's code opens has a
 * word, and the word must be in the coach's question. A new table with no word fails: name it on the sheet, and raise
 * `AI_CONSENT_VERSION` so everyone is asked again.
 */
const NAMED: Record<string, RegExp> = {
  golf_announcement_acknowledgements: /announcements/i,
  golf_announcement_recipients: /announcements/i,
  golf_announcements: /announcements/i,
  golf_coach_insights: /CoachHelm’s own notes/i,
  golf_coachhelm_chat_conversations: /conversation/i,
  golf_coachhelm_coach_facts: /facts you’ve asked it to remember/i,
  golf_conversations: /messages/i,
  golf_message_responses: /messages/i,
  golf_messages: /messages/i,
  golf_documents: /documents/i,
  golf_drills: /drills/i,
  golf_team_drills: /drills/i,
  golf_event_attendance: /attendance/i,
  golf_events: /schedule/i,
  golf_focus_area_criteria: /focus areas/i,
  golf_focus_area_practice_sessions: /focus areas/i,
  golf_player_focus_areas: /focus areas/i,
  golf_goals: /goals/i,
  golf_holes: /rounds/i,
  golf_rounds: /rounds/i,
  golf_round_reviews: /rounds/i,
  golf_round_stats_cache: /stats/i,
  golf_player_stats_cache: /stats/i,
  golf_player_standing: /stats/i,
  golf_shots: /shots/i,
  golf_players: /roster/i,
  golf_team_members: /roster/i,
  golf_coaches: /roster/i,
  golf_team_coach_staff: /roster/i,
  golf_practice_drill_results: /practice/i,
  golf_practice_plan_formats: /practice/i,
  golf_practice_plan_versions: /practice/i,
  golf_practice_plans: /practice/i,
  golf_practice_sessions: /practice/i,
  golf_qualifier_entries: /qualifiers/i,
  golf_qualifier_selections: /qualifiers/i,
  golf_qualifiers: /qualifiers/i,
  golf_recruits: /recruiting notes/i,
  golf_task_assignments: /tasks/i,
  golf_tasks: /tasks/i,
  golf_tournament_entries: /tournaments/i,
  golf_tournament_player_notes: /tournaments/i,
  golf_tournament_player_rounds: /tournaments/i,
  golf_tournament_reflections: /tournaments/i,
  golf_tournament_reviews: /tournaments/i,
  golf_tournament_rounds: /tournaments/i,
  golf_tournaments: /tournaments/i,
  golf_travel_itineraries: /travel/i,
};

/** Not a person's or a team's own content: courses, the tour's figures, the team's name and season dates, and our own ledgers. */
const NOTHING_TO_NAME = new Set(['golf_courses', 'golf_course_tees', 'golf_course_tee_holes', 'golf_metrics', 'golf_pga_standards', 'golf_teams', 'golf_team_seasons', 'golf_team_settings', 'golf_team_terms', 'golf_coachhelm_action_runs', 'golf_coachhelm_llm_calls']);
/** Read by our server for the coach's own card and never put in what the model gets (`registry-tasks.test.ts` pins it). */
const CARD_ONLY = new Set(['golf_player_availability_coach_notes']);

const CHAT = join(process.cwd(), 'src/lib/coachhelm/v3/chat');
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const at = join(dir, name);
    if (statSync(at).isDirectory()) return name === '__tests__' ? [] : sources(at);
    return /\.tsx?$/.test(name) ? [at] : [];
  });
}
const tablesRead = [...new Set([...Object.keys(TEAM_QUERY_TABLES), ...sources(CHAT).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/from\('(golf_[a-z_]+)'\)/g)].map((m) => m[1]!))])].sort();

describe('the permission question covers what Ask reads', () => {
  const coach = CONSENT_SENDS.coach.join(' ');

  it('finds the tables Ask opens', () => {
    expect(tablesRead.length).toBeGreaterThan(40);
  });

  it.each(tablesRead)('%s has a word in the coach’s question', (table) => {
    if (NOTHING_TO_NAME.has(table) || CARD_ONLY.has(table)) return;
    expect(NAMED[table], `${table} is read by Ask and has no word. Name it on the sheet and raise AI_CONSENT_VERSION.`).toBeDefined();
    expect(coach).toMatch(NAMED[table]!);
  });

  it('says what is never looked up', () => {
    expect(coach).toMatch(/except emails, phone numbers and grades/i);
  });

  it('asks everyone again: the wording is newer than version 1', () => {
    expect(AI_CONSENT_VERSION).toBeGreaterThanOrEqual(2);
  });
});
