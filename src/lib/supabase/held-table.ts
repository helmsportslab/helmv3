/**
 * Tables and columns a HELD migration adds, which `src/lib/types/database.ts` does not list until the migration is applied and
 * `db:types` is rerun. `heldTable` is the typed stand-in for `client.from(table)` on them: not `any`, but a query builder over a
 * real row type per table (`HeldTables`), so a misspelled table or column, or a value of the wrong type, fails to compile, and a
 * caller has to read `error` and gets `data` typed to the table's columns.
 *
 * When a migration is applied and `db:types` covers its tables, delete that table's entry here and use `client.from()` as usual.
 * The entries are the columns of the held migrations 20261025070000 (class tables, `status_enabled`) and 20261025070300
 * (`notify_anyway`, `notify_anyway_pushed_at`); `golf_player_classes` and `golf_messages` extend the generated rows.
 */
import type { Database, Json } from '@/lib/types/database';

type Rows = Database['public']['Tables'];

export type HeldTables = {
  /** One confirmed term per team (20261025070000). Dates are `YYYY-MM-DD`. */
  golf_team_terms: {
    id: string;
    team_id: string;
    label: string;
    classes_start: string;
    classes_end: string;
    exams_end: string;
    time_zone: string;
    confirmed_by: string | null;
    confirmed_at: string;
    created_at: string;
    updated_at: string;
  };
  /** "No class today", team breaks (`kind` off) and exam blocks (`kind` extra) (20261025070000). `player_id` null is team-wide. */
  golf_class_exceptions: {
    id: string;
    team_id: string;
    player_id: string | null;
    class_id: string | null;
    kind: string;
    starts_on: string;
    ends_on: string;
    start_time: string | null;
    end_time: string | null;
    label: string | null;
    created_by: string | null;
    created_at: string;
  };
  /** The player's sharing and hold switches (20261025070000). */
  golf_player_class_settings: {
    player_id: string;
    share_status: boolean;
    hold_pushes: boolean;
    updated_at: string;
  };
  /** Names of one course on a team's rounds (20261223160000): `from_*` is shown under `to_*`, or kept apart when `same_course` is false. */
  golf_course_same_names: {
    id: string;
    team_id: string;
    from_key: string;
    from_name: string;
    to_key: string;
    to_name: string;
    same_course: boolean;
    created_by: string | null;
    created_at: string;
  };
  /** The generated row plus the column 20261025070000 adds. */
  golf_player_classes: Rows['golf_player_classes']['Row'] & { status_enabled: boolean };
  /** Who left a group by leaving the team (20261223090500). */
  golf_conversation_departures: { conversation_id: string; user_id: string; left_at: string };
  /** What a message said before each edit (20261223090400). */
  golf_message_edits: { id: string; message_id: string; content: string; replaced_at: string };
  /** The generated row plus the column 20261223036000 adds: the message a bell row is about. */
  golf_calendar_notifications: Rows['golf_calendar_notifications']['Row'] & { message_id: string | null };
  /** The generated row plus `sees_from` (20261223050000: the oldest message this seat can read; null reads everything)
   *  and `marked_unread_at` (20261223090200: the holder's Mark as unread). */
  golf_conversation_participants: Rows['golf_conversation_participants']['Row'] & { sees_from: string | null; marked_unread_at: string | null };
  /** The generated row plus the columns 20261223080000 adds. */
  golf_announcements: Rows['golf_announcements']['Row'] & { edited_at: string | null; removed_attachments: number };
  /** The generated row plus the column 20261223080100 adds. */
  golf_travel_itineraries: Rows['golf_travel_itineraries']['Row'] & { whole_team: boolean | null };
  /** Who is on a trip whose `whole_team` is false (20261223080100). */
  golf_trip_travelers: { trip_id: string; player_id: string; created_at: string };
  /** The generated row plus the columns 20261025070300 adds. */
  golf_messages: Rows['golf_messages']['Row'] & { notify_anyway: boolean; notify_anyway_pushed_at: string | null };
  /** One corrected hole of a posted round, both sides kept (20261223170000). Written only by its two functions. */
  golf_round_corrections: {
    id: string;
    round_id: string;
    player_id: string;
    team_id: string | null;
    hole_number: number;
    status: string;
    before: Json;
    after: Json;
    score_before: number;
    score_after: number;
    needs_coach: boolean;
    requested_by: string | null;
    decided_by: string | null;
    created_at: string;
    decided_at: string | null;
  };
};

export type HeldError = { code?: string; message: string } | null;
export type HeldResponse<Data> = { data: Data | null; error: HeldError };

/**
 * A PostgREST query over rows of `Row`. `Data` is what the awaited response carries: a list after `select`, one row after
 * `single` / `maybeSingle`, nothing for a write that selects nothing. Selected columns may be a subset, so rows are `Partial<Row>`.
 */
export interface HeldQuery<Row, Data = Partial<Row>[]> extends PromiseLike<HeldResponse<Data>> {
  select(columns?: string): HeldQuery<Row, Partial<Row>[]>;
  insert(values: Partial<Row> | Partial<Row>[]): HeldQuery<Row, null>;
  upsert(values: Partial<Row> | Partial<Row>[], options?: { onConflict?: string; ignoreDuplicates?: boolean }): HeldQuery<Row, null>;
  update(values: Partial<Row>): HeldQuery<Row, null>;
  delete(): HeldQuery<Row, null>;
  eq<K extends keyof Row & string>(column: K, value: Row[K]): HeldQuery<Row, Data>;
  neq<K extends keyof Row & string>(column: K, value: Row[K]): HeldQuery<Row, Data>;
  in<K extends keyof Row & string>(column: K, values: readonly Row[K][]): HeldQuery<Row, Data>;
  is<K extends keyof Row & string>(column: K, value: null | boolean): HeldQuery<Row, Data>;
  gte<K extends keyof Row & string>(column: K, value: Row[K]): HeldQuery<Row, Data>;
  lte<K extends keyof Row & string>(column: K, value: Row[K]): HeldQuery<Row, Data>;
  or(filters: string): HeldQuery<Row, Data>;
  order<K extends keyof Row & string>(column: K, options?: { ascending?: boolean }): HeldQuery<Row, Data>;
  limit(count: number): HeldQuery<Row, Data>;
  range(from: number, to: number): HeldQuery<Row, Data>;
  maybeSingle(): HeldQuery<Row, Partial<Row>>;
  single(): HeldQuery<Row, Partial<Row>>;
}

/** `client.from(table)` for a table or column a held migration adds, over that table's real row type. */
export function heldTable<T extends keyof HeldTables>(client: object, table: T): HeldQuery<HeldTables[T]> {
  const from = (client as { from: (name: string) => unknown }).from;
  return from.call(client, table) as HeldQuery<HeldTables[T]>;
}
