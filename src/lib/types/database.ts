export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      account_deletion_requests: {
        Row: {
          answer: string | null
          company: string
          done_at: string | null
          due_at: string
          email: string | null
          id: string
          requested_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          answer?: string | null
          company: string
          done_at?: string | null
          due_at?: string
          email?: string | null
          id?: string
          requested_at?: string
          user_id?: string | null
        }
        Update: {
          answer?: string | null
          company?: string
          done_at?: string | null
          due_at?: string
          email?: string | null
          id?: string
          requested_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      admin_allowlist: {
        Row: {
          created_at: string
          email: string
          note: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          note?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string
          note?: string | null
          user_id?: string
        }
        Relationships: []
      }
      admin_analytics_events: {
        Row: {
          created_at: string
          duration_ms: number | null
          event_type: string
          feature_name: string | null
          id: string
          metadata: Json | null
          page_path: string | null
          session_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_ms?: number | null
          event_type: string
          feature_name?: string | null
          id?: string
          metadata?: Json | null
          page_path?: string | null
          session_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          duration_ms?: number | null
          event_type?: string
          feature_name?: string | null
          id?: string
          metadata?: Json | null
          page_path?: string | null
          session_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      admin_error_resolutions: {
        Row: {
          created_at: string
          fingerprint: string
          fixed_in_sha: string | null
          last_seen_at_resolution: string | null
          note: string | null
          pr_number: number | null
          pr_url: string | null
          reopened_at: string | null
          reopened_count: number
          resolution_source: string
          resolved_at: string
          resolved_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fingerprint: string
          fixed_in_sha?: string | null
          last_seen_at_resolution?: string | null
          note?: string | null
          pr_number?: number | null
          pr_url?: string | null
          reopened_at?: string | null
          reopened_count?: number
          resolution_source?: string
          resolved_at?: string
          resolved_by?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          fingerprint?: string
          fixed_in_sha?: string | null
          last_seen_at_resolution?: string | null
          note?: string | null
          pr_number?: number | null
          pr_url?: string | null
          reopened_at?: string | null
          reopened_count?: number
          resolution_source?: string
          resolved_at?: string
          resolved_by?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      admin_events: {
        Row: {
          action_id: string | null
          bridge_id: number | null
          browser_info: Json | null
          ch_code: string | null
          control_id: string | null
          created_at: string | null
          event_type: string
          feature: string | null
          fingerprint: string | null
          id: string
          message: string | null
          metadata: Json | null
          page_id: string | null
          platform: string | null
          release: string | null
          resolved: boolean | null
          resolved_at: string | null
          resolved_by: string | null
          server_code: string | null
          session_id: string | null
          severity: Database["public"]["Enums"]["admin_event_severity"]
          source: string | null
          sport: string | null
          stack_trace: string | null
          team_id: string | null
          title: string
          url: string | null
          user_email: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action_id?: string | null
          bridge_id?: number | null
          browser_info?: Json | null
          ch_code?: string | null
          control_id?: string | null
          created_at?: string | null
          event_type: string
          feature?: string | null
          fingerprint?: string | null
          id?: string
          message?: string | null
          metadata?: Json | null
          page_id?: string | null
          platform?: string | null
          release?: string | null
          resolved?: boolean | null
          resolved_at?: string | null
          resolved_by?: string | null
          server_code?: string | null
          session_id?: string | null
          severity?: Database["public"]["Enums"]["admin_event_severity"]
          source?: string | null
          sport?: string | null
          stack_trace?: string | null
          team_id?: string | null
          title: string
          url?: string | null
          user_email?: string | null
          user_id?: string | null
        }
        Update: {
          action_id?: string | null
          bridge_id?: number | null
          browser_info?: Json | null
          ch_code?: string | null
          control_id?: string | null
          created_at?: string | null
          event_type?: string
          feature?: string | null
          fingerprint?: string | null
          id?: string
          message?: string | null
          metadata?: Json | null
          page_id?: string | null
          platform?: string | null
          release?: string | null
          resolved?: boolean | null
          resolved_at?: string | null
          resolved_by?: string | null
          server_code?: string | null
          session_id?: string | null
          severity?: Database["public"]["Enums"]["admin_event_severity"]
          source?: string | null
          sport?: string | null
          stack_trace?: string | null
          team_id?: string | null
          title?: string
          url?: string | null
          user_email?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_events_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      api_call_logs: {
        Row: {
          avg_duration_ms: number | null
          error_count: number | null
          id: string
          method: string | null
          p50_ms: number | null
          p95_ms: number | null
          p99_ms: number | null
          recorded_at: string | null
          request_count: number | null
          route: string
        }
        ComputedFields: never
        Insert: {
          avg_duration_ms?: number | null
          error_count?: number | null
          id?: string
          method?: string | null
          p50_ms?: number | null
          p95_ms?: number | null
          p99_ms?: number | null
          recorded_at?: string | null
          request_count?: number | null
          route: string
        }
        Update: {
          avg_duration_ms?: number | null
          error_count?: number | null
          id?: string
          method?: string | null
          p50_ms?: number | null
          p95_ms?: number | null
          p99_ms?: number | null
          recorded_at?: string | null
          request_count?: number | null
          route?: string
        }
        Relationships: []
      }
      approach_miss_details: {
        Row: {
          created_at: string | null
          distance_from_green_yards: number | null
          id: string
          lie_type: string | null
          miss_direction: string | null
          shot_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          distance_from_green_yards?: number | null
          id?: string
          lie_type?: string | null
          miss_direction?: string | null
          shot_id: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          distance_from_green_yards?: number | null
          id?: string
          lie_type?: string | null
          miss_direction?: string | null
          shot_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "approach_miss_details_shot_id_fkey"
            columns: ["shot_id"]
            isOneToOne: true
            referencedRelation: "golf_shots"
            referencedColumns: ["id"]
          },
        ]
      }
      ask_credit_requests: {
        Row: {
          created_at: string
          id: string
          note: string
          player_id: string
          release_at: string
          released_at: string | null
          sent_at: string | null
          team_id: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          note?: string
          player_id: string
          release_at: string
          released_at?: string | null
          sent_at?: string | null
          team_id: string
          week_start: string
        }
        Update: {
          created_at?: string
          id?: string
          note?: string
          player_id?: string
          release_at?: string
          released_at?: string | null
          sent_at?: string | null
          team_id?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "ask_credit_requests_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ask_credit_requests_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      ask_usage_weekly: {
        Row: {
          cap_micros: number | null
          cost_micros: number
          player_id: string
          team_id: string
          updated_at: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          cap_micros?: number | null
          cost_micros?: number
          player_id: string
          team_id: string
          updated_at?: string
          week_start: string
        }
        Update: {
          cap_micros?: number | null
          cost_micros?: number
          player_id?: string
          team_id?: string
          updated_at?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "ask_usage_weekly_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ask_usage_weekly_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          created_at: string | null
          id: string
          ip_address: string | null
          new_data: Json | null
          old_data: Json | null
          record_id: string | null
          table_name: string | null
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string | null
          id?: string
          ip_address?: string | null
          new_data?: Json | null
          old_data?: Json | null
          record_id?: string | null
          table_name?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string | null
          id?: string
          ip_address?: string | null
          new_data?: Json | null
          old_data?: Json | null
          record_id?: string | null
          table_name?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      auth_metrics_hourly: {
        Row: {
          active_sessions: number | null
          created_at: string | null
          failed_logins: number | null
          hour: string
          id: string
          new_sessions: number | null
          successful_logins: number | null
        }
        ComputedFields: never
        Insert: {
          active_sessions?: number | null
          created_at?: string | null
          failed_logins?: number | null
          hour: string
          id?: string
          new_sessions?: number | null
          successful_logins?: number | null
        }
        Update: {
          active_sessions?: number | null
          created_at?: string | null
          failed_logins?: number | null
          hour?: string
          id?: string
          new_sessions?: number | null
          successful_logins?: number | null
        }
        Relationships: []
      }
      auth_rate_limits: {
        Row: {
          blocked_until: string | null
          count: number
          key: string
          updated_at: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          blocked_until?: string | null
          count?: number
          key: string
          updated_at?: string
          window_start?: string
        }
        Update: {
          blocked_until?: string | null
          count?: number
          key?: string
          updated_at?: string
          window_start?: string
        }
        Relationships: []
      }
      background_job_logs: {
        Row: {
          completed_at: string | null
          duration_ms: number | null
          error_message: string | null
          id: string
          job_id: string | null
          job_type: string
          metadata: Json | null
          retry_count: number | null
          started_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          job_id?: string | null
          job_type: string
          metadata?: Json | null
          retry_count?: number | null
          started_at?: string | null
          status?: string
        }
        Update: {
          completed_at?: string | null
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          job_id?: string | null
          job_type?: string
          metadata?: Json | null
          retry_count?: number | null
          started_at?: string | null
          status?: string
        }
        Relationships: []
      }
      baseball_academic_eligibility: {
        Row: {
          academic_standing: string | null
          created_at: string | null
          credits_completed: number | null
          credits_required: number | null
          gpa: number | null
          id: string
          is_eligible: boolean | null
          notes: string | null
          player_id: string
          semester: string
          team_id: string | null
          updated_at: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          academic_standing?: string | null
          created_at?: string | null
          credits_completed?: number | null
          credits_required?: number | null
          gpa?: number | null
          id?: string
          is_eligible?: boolean | null
          notes?: string | null
          player_id: string
          semester: string
          team_id?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          academic_standing?: string | null
          created_at?: string | null
          credits_completed?: number | null
          credits_required?: number | null
          gpa?: number | null
          id?: string
          is_eligible?: boolean | null
          notes?: string | null
          player_id?: string
          semester?: string
          team_id?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_academic_eligibility_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_academic_eligibility_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_academic_eligibility_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_academic_eligibility_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_actions: {
        Row: {
          action_type: string
          assignee_coach_id: string | null
          assignee_player_id: string | null
          body: string | null
          completed_at: string | null
          confidence: number | null
          created_at: string
          created_by: string | null
          detail: string | null
          due_date: string | null
          event_id: string | null
          id: string
          outcome: string | null
          outcome_baseline_value: number | null
          outcome_metric: string | null
          outcome_movement: string | null
          outcome_observed_value: number | null
          outcome_recorded_at: string | null
          outcome_sample_n: number | null
          outcome_verdict: string | null
          owner_coach_id: string | null
          player_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          signal_id: string | null
          source_refs: NonNullable<Json>
          status: string
          target_id: string | null
          target_table: string | null
          team_id: string
          title: string
          updated_at: string
          visibility: string | null
        }
        ComputedFields: never
        Insert: {
          action_type?: string
          assignee_coach_id?: string | null
          assignee_player_id?: string | null
          body?: string | null
          completed_at?: string | null
          confidence?: number | null
          created_at?: string
          created_by?: string | null
          detail?: string | null
          due_date?: string | null
          event_id?: string | null
          id?: string
          outcome?: string | null
          outcome_baseline_value?: number | null
          outcome_metric?: string | null
          outcome_movement?: string | null
          outcome_observed_value?: number | null
          outcome_recorded_at?: string | null
          outcome_sample_n?: number | null
          outcome_verdict?: string | null
          owner_coach_id?: string | null
          player_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          signal_id?: string | null
          source_refs?: NonNullable<Json>
          status?: string
          target_id?: string | null
          target_table?: string | null
          team_id: string
          title: string
          updated_at?: string
          visibility?: string | null
        }
        Update: {
          action_type?: string
          assignee_coach_id?: string | null
          assignee_player_id?: string | null
          body?: string | null
          completed_at?: string | null
          confidence?: number | null
          created_at?: string
          created_by?: string | null
          detail?: string | null
          due_date?: string | null
          event_id?: string | null
          id?: string
          outcome?: string | null
          outcome_baseline_value?: number | null
          outcome_metric?: string | null
          outcome_movement?: string | null
          outcome_observed_value?: number | null
          outcome_recorded_at?: string | null
          outcome_sample_n?: number | null
          outcome_verdict?: string | null
          owner_coach_id?: string | null
          player_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          signal_id?: string | null
          source_refs?: NonNullable<Json>
          status?: string
          target_id?: string | null
          target_table?: string | null
          team_id?: string
          title?: string
          updated_at?: string
          visibility?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_actions_assignee_coach_id_fkey"
            columns: ["assignee_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_actions_assignee_coach_id_fkey"
            columns: ["assignee_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_actions_assignee_player_id_fkey"
            columns: ["assignee_player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_actions_owner_coach_id_fkey"
            columns: ["owner_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_actions_owner_coach_id_fkey"
            columns: ["owner_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_actions_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_actions_signal_id_fkey"
            columns: ["signal_id"]
            isOneToOne: false
            referencedRelation: "baseball_signals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_actions_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_actions_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_ai_audit: {
        Row: {
          confidence: number | null
          cost_usd: number | null
          created_at: string
          created_by: string | null
          dedupe_key: string | null
          desired_visibility: string | null
          disposition: string | null
          error_message: string | null
          generated_at: string
          generator: string | null
          guardrail_academic: boolean
          guardrail_medical: boolean
          guardrail_redacted: boolean
          id: string
          input_token_count: number | null
          latency_ms: number | null
          metadata: NonNullable<Json>
          model: string | null
          model_id: string | null
          outcome: string | null
          outcome_at: string | null
          outcome_by: string | null
          output_hash: string | null
          output_id: string | null
          output_kind: string
          output_table: string | null
          output_token_count: number | null
          player_id: string | null
          prompt_hash: string | null
          prompt_version: string | null
          provider: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          source_refs: NonNullable<Json>
          team_id: string
          updated_at: string
          visibility: string | null
          withheld_reason: string | null
        }
        ComputedFields: never
        Insert: {
          confidence?: number | null
          cost_usd?: number | null
          created_at?: string
          created_by?: string | null
          dedupe_key?: string | null
          desired_visibility?: string | null
          disposition?: string | null
          error_message?: string | null
          generated_at?: string
          generator?: string | null
          guardrail_academic?: boolean
          guardrail_medical?: boolean
          guardrail_redacted?: boolean
          id?: string
          input_token_count?: number | null
          latency_ms?: number | null
          metadata?: NonNullable<Json>
          model?: string | null
          model_id?: string | null
          outcome?: string | null
          outcome_at?: string | null
          outcome_by?: string | null
          output_hash?: string | null
          output_id?: string | null
          output_kind: string
          output_table?: string | null
          output_token_count?: number | null
          player_id?: string | null
          prompt_hash?: string | null
          prompt_version?: string | null
          provider?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_refs?: NonNullable<Json>
          team_id: string
          updated_at?: string
          visibility?: string | null
          withheld_reason?: string | null
        }
        Update: {
          confidence?: number | null
          cost_usd?: number | null
          created_at?: string
          created_by?: string | null
          dedupe_key?: string | null
          desired_visibility?: string | null
          disposition?: string | null
          error_message?: string | null
          generated_at?: string
          generator?: string | null
          guardrail_academic?: boolean
          guardrail_medical?: boolean
          guardrail_redacted?: boolean
          id?: string
          input_token_count?: number | null
          latency_ms?: number | null
          metadata?: NonNullable<Json>
          model?: string | null
          model_id?: string | null
          outcome?: string | null
          outcome_at?: string | null
          outcome_by?: string | null
          output_hash?: string | null
          output_id?: string | null
          output_kind?: string
          output_table?: string | null
          output_token_count?: number | null
          player_id?: string | null
          prompt_hash?: string | null
          prompt_version?: string | null
          provider?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_refs?: NonNullable<Json>
          team_id?: string
          updated_at?: string
          visibility?: string | null
          withheld_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_ai_audit_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_ai_audit_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_ai_audit_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_announcement_acknowledgements: {
        Row: {
          acknowledged_at: string | null
          announcement_id: string
          id: string
          player_id: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          announcement_id: string
          id?: string
          player_id: string
        }
        Update: {
          acknowledged_at?: string | null
          announcement_id?: string
          id?: string
          player_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_announcement_acknowledgements_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "baseball_announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_announcement_acknowledgements_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_announcement_recipients: {
        Row: {
          announcement_id: string
          id: string
          player_id: string
        }
        ComputedFields: never
        Insert: {
          announcement_id: string
          id?: string
          player_id: string
        }
        Update: {
          announcement_id?: string
          id?: string
          player_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_announcement_recipients_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "baseball_announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_announcement_recipients_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_announcements: {
        Row: {
          content: string
          created_at: string | null
          created_by_id: string | null
          id: string
          is_pinned: boolean | null
          published_at: string | null
          team_id: string
          title: string
          updated_at: string | null
          urgency: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string | null
          created_by_id?: string | null
          id?: string
          is_pinned?: boolean | null
          published_at?: string | null
          team_id: string
          title: string
          updated_at?: string | null
          urgency?: string
        }
        Update: {
          content?: string
          created_at?: string | null
          created_by_id?: string | null
          id?: string
          is_pinned?: boolean | null
          published_at?: string | null
          team_id?: string
          title?: string
          updated_at?: string | null
          urgency?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_announcements_created_by_id_fkey"
            columns: ["created_by_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_announcements_created_by_id_fkey"
            columns: ["created_by_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_announcements_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_announcements_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_baserunning_events: {
        Row: {
          created_at: string
          data_context: string
          decision_quality: string | null
          event_type: string | null
          from_base: string | null
          game_id: string | null
          home_to_first: number | null
          id: string
          measured_at: string | null
          pa_id: string | null
          player_id: string
          reaction_time: number | null
          result: string | null
          runner_id: string | null
          source_refs: NonNullable<Json>
          sprint_speed: number | null
          stolen_base_attempt: boolean
          team_id: string
          to_base: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_context?: string
          decision_quality?: string | null
          event_type?: string | null
          from_base?: string | null
          game_id?: string | null
          home_to_first?: number | null
          id?: string
          measured_at?: string | null
          pa_id?: string | null
          player_id: string
          reaction_time?: number | null
          result?: string | null
          runner_id?: string | null
          source_refs?: NonNullable<Json>
          sprint_speed?: number | null
          stolen_base_attempt?: boolean
          team_id: string
          to_base?: string | null
        }
        Update: {
          created_at?: string
          data_context?: string
          decision_quality?: string | null
          event_type?: string | null
          from_base?: string | null
          game_id?: string | null
          home_to_first?: number | null
          id?: string
          measured_at?: string | null
          pa_id?: string | null
          player_id?: string
          reaction_time?: number | null
          result?: string | null
          runner_id?: string | null
          source_refs?: NonNullable<Json>
          sprint_speed?: number | null
          stolen_base_attempt?: boolean
          team_id?: string
          to_base?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_baserunning_events_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "baseball_games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_baserunning_events_pa_id_fkey"
            columns: ["pa_id"]
            isOneToOne: false
            referencedRelation: "baseball_plate_appearances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_baserunning_events_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_baserunning_events_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_baserunning_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_baserunning_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_batted_ball_events: {
        Row: {
          batted_ball_type: string | null
          batter_id: string | null
          created_at: string
          data_context: string
          distance: number | null
          exit_velocity: number | null
          external_event_id: string | null
          field_region: string | null
          game_id: string | null
          hang_time: number | null
          hit_distance: number | null
          hit_result: string | null
          id: string
          import_run_id: string | null
          is_barrel: boolean | null
          is_hard_hit: boolean | null
          is_sweet_spot: boolean | null
          launch_angle: number | null
          measured_at: string | null
          pa_id: string | null
          pitch_type: string | null
          player_id: string
          result: string | null
          source_id: string | null
          source_refs: NonNullable<Json>
          spray_angle: number | null
          superseded_at: string | null
          superseded_by_run_id: string | null
          team_id: string
          trust_tier: string
          visibility: string
          xba: number | null
          xslg: number | null
        }
        ComputedFields: never
        Insert: {
          batted_ball_type?: string | null
          batter_id?: string | null
          created_at?: string
          data_context?: string
          distance?: number | null
          exit_velocity?: number | null
          external_event_id?: string | null
          field_region?: string | null
          game_id?: string | null
          hang_time?: number | null
          hit_distance?: number | null
          hit_result?: string | null
          id?: string
          import_run_id?: string | null
          is_barrel?: boolean | null
          is_hard_hit?: boolean | null
          is_sweet_spot?: boolean | null
          launch_angle?: number | null
          measured_at?: string | null
          pa_id?: string | null
          pitch_type?: string | null
          player_id: string
          result?: string | null
          source_id?: string | null
          source_refs?: NonNullable<Json>
          spray_angle?: number | null
          superseded_at?: string | null
          superseded_by_run_id?: string | null
          team_id: string
          trust_tier?: string
          visibility?: string
          xba?: number | null
          xslg?: number | null
        }
        Update: {
          batted_ball_type?: string | null
          batter_id?: string | null
          created_at?: string
          data_context?: string
          distance?: number | null
          exit_velocity?: number | null
          external_event_id?: string | null
          field_region?: string | null
          game_id?: string | null
          hang_time?: number | null
          hit_distance?: number | null
          hit_result?: string | null
          id?: string
          import_run_id?: string | null
          is_barrel?: boolean | null
          is_hard_hit?: boolean | null
          is_sweet_spot?: boolean | null
          launch_angle?: number | null
          measured_at?: string | null
          pa_id?: string | null
          pitch_type?: string | null
          player_id?: string
          result?: string | null
          source_id?: string | null
          source_refs?: NonNullable<Json>
          spray_angle?: number | null
          superseded_at?: string | null
          superseded_by_run_id?: string | null
          team_id?: string
          trust_tier?: string
          visibility?: string
          xba?: number | null
          xslg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_batted_ball_events_batter_id_fkey"
            columns: ["batter_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_batted_ball_events_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "baseball_games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_batted_ball_events_import_run_id_fkey"
            columns: ["import_run_id"]
            isOneToOne: false
            referencedRelation: "baseball_import_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_batted_ball_events_pa_id_fkey"
            columns: ["pa_id"]
            isOneToOne: false
            referencedRelation: "baseball_plate_appearances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_batted_ball_events_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_batted_ball_events_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "baseball_stat_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_batted_ball_events_superseded_by_run_id_fkey"
            columns: ["superseded_by_run_id"]
            isOneToOne: false
            referencedRelation: "baseball_import_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_batted_ball_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_batted_ball_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_box_score_batting: {
        Row: {
          ab: number
          avg: number | null
          batting_order: number | null
          bb: number
          ci: number | null
          created_at: string | null
          cs: number
          def_position: string | null
          doubles: number
          game_id: string
          gidp: number | null
          h: number
          hbp: number
          hr: number
          ibb: number | null
          id: string
          k: number
          lob: number
          obp: number | null
          ops: number | null
          ph_ab: number | null
          ph_h: number | null
          pickoffs: number | null
          player_id: string
          pr_app: number | null
          productive_outs: number | null
          r: number
          rbi: number
          roe: number | null
          runners_advanced: number | null
          sac: number
          sb: number
          sf: number
          slg: number | null
          team_id: string
          triples: number
          two_out_rbi: number | null
        }
        ComputedFields: never
        Insert: {
          ab?: number
          avg?: number | null
          batting_order?: number | null
          bb?: number
          ci?: number | null
          created_at?: string | null
          cs?: number
          def_position?: string | null
          doubles?: number
          game_id: string
          gidp?: number | null
          h?: number
          hbp?: number
          hr?: number
          ibb?: number | null
          id?: string
          k?: number
          lob?: number
          obp?: number | null
          ops?: number | null
          ph_ab?: number | null
          ph_h?: number | null
          pickoffs?: number | null
          player_id: string
          pr_app?: number | null
          productive_outs?: number | null
          r?: number
          rbi?: number
          roe?: number | null
          runners_advanced?: number | null
          sac?: number
          sb?: number
          sf?: number
          slg?: number | null
          team_id: string
          triples?: number
          two_out_rbi?: number | null
        }
        Update: {
          ab?: number
          avg?: number | null
          batting_order?: number | null
          bb?: number
          ci?: number | null
          created_at?: string | null
          cs?: number
          def_position?: string | null
          doubles?: number
          game_id?: string
          gidp?: number | null
          h?: number
          hbp?: number
          hr?: number
          ibb?: number | null
          id?: string
          k?: number
          lob?: number
          obp?: number | null
          ops?: number | null
          ph_ab?: number | null
          ph_h?: number | null
          pickoffs?: number | null
          player_id?: string
          pr_app?: number | null
          productive_outs?: number | null
          r?: number
          rbi?: number
          roe?: number | null
          runners_advanced?: number | null
          sac?: number
          sb?: number
          sf?: number
          slg?: number | null
          team_id?: string
          triples?: number
          two_out_rbi?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_box_score_batting_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "baseball_games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_box_score_batting_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_box_score_batting_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_box_score_batting_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_box_score_pitching: {
        Row: {
          balk: number | null
          bb: number
          bb9: number | null
          bf: number | null
          blown_saves: number | null
          complete_game: boolean | null
          created_at: string | null
          doubles_allowed: number | null
          er: number
          era: number | null
          first_pitch_strikes: number | null
          game_id: string
          gf: number | null
          gs: number | null
          h: number
          hbp: number | null
          holds: number | null
          hr: number
          ibb: number | null
          id: string
          inherited_runners: number | null
          inherited_runners_scored: number | null
          ip: number
          k: number
          k9: number | null
          pitch_count: number | null
          player_id: string
          r: number
          result: string | null
          shutout: boolean | null
          strikes: number | null
          team_id: string
          triples_allowed: number | null
          whip: number | null
          wp: number | null
        }
        ComputedFields: never
        Insert: {
          balk?: number | null
          bb?: number
          bb9?: number | null
          bf?: number | null
          blown_saves?: number | null
          complete_game?: boolean | null
          created_at?: string | null
          doubles_allowed?: number | null
          er?: number
          era?: number | null
          first_pitch_strikes?: number | null
          game_id: string
          gf?: number | null
          gs?: number | null
          h?: number
          hbp?: number | null
          holds?: number | null
          hr?: number
          ibb?: number | null
          id?: string
          inherited_runners?: number | null
          inherited_runners_scored?: number | null
          ip?: number
          k?: number
          k9?: number | null
          pitch_count?: number | null
          player_id: string
          r?: number
          result?: string | null
          shutout?: boolean | null
          strikes?: number | null
          team_id: string
          triples_allowed?: number | null
          whip?: number | null
          wp?: number | null
        }
        Update: {
          balk?: number | null
          bb?: number
          bb9?: number | null
          bf?: number | null
          blown_saves?: number | null
          complete_game?: boolean | null
          created_at?: string | null
          doubles_allowed?: number | null
          er?: number
          era?: number | null
          first_pitch_strikes?: number | null
          game_id?: string
          gf?: number | null
          gs?: number | null
          h?: number
          hbp?: number | null
          holds?: number | null
          hr?: number
          ibb?: number | null
          id?: string
          inherited_runners?: number | null
          inherited_runners_scored?: number | null
          ip?: number
          k?: number
          k9?: number | null
          pitch_count?: number | null
          player_id?: string
          r?: number
          result?: string | null
          shutout?: boolean | null
          strikes?: number | null
          team_id?: string
          triples_allowed?: number | null
          whip?: number | null
          wp?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_box_score_pitching_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "baseball_games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_box_score_pitching_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_box_score_pitching_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_box_score_pitching_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_box_score_uploads: {
        Row: {
          coach_id: string | null
          created_at: string | null
          error_message: string | null
          filename: string
          game_id: string | null
          id: string
          matched_players: Json | null
          parsed_data: Json | null
          raw_content: string | null
          status: string
          team_id: string
          unmatched_players: Json | null
          upload_type: string
        }
        ComputedFields: never
        Insert: {
          coach_id?: string | null
          created_at?: string | null
          error_message?: string | null
          filename: string
          game_id?: string | null
          id?: string
          matched_players?: Json | null
          parsed_data?: Json | null
          raw_content?: string | null
          status?: string
          team_id: string
          unmatched_players?: Json | null
          upload_type?: string
        }
        Update: {
          coach_id?: string | null
          created_at?: string | null
          error_message?: string | null
          filename?: string
          game_id?: string | null
          id?: string
          matched_players?: Json | null
          parsed_data?: Json | null
          raw_content?: string | null
          status?: string
          team_id?: string
          unmatched_players?: Json | null
          upload_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_box_score_uploads_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_box_score_uploads_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_box_score_uploads_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "baseball_games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_box_score_uploads_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_box_score_uploads_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_camp_registrations: {
        Row: {
          attended_at: string | null
          camp_id: string
          created_at: string | null
          id: string
          notes: string | null
          payment_status: string | null
          player_id: string
          registered_at: string | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          attended_at?: string | null
          camp_id: string
          created_at?: string | null
          id?: string
          notes?: string | null
          payment_status?: string | null
          player_id: string
          registered_at?: string | null
          status?: string | null
        }
        Update: {
          attended_at?: string | null
          camp_id?: string
          created_at?: string | null
          id?: string
          notes?: string | null
          payment_status?: string | null
          player_id?: string
          registered_at?: string | null
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_camp_registrations_camp_id_fkey"
            columns: ["camp_id"]
            isOneToOne: false
            referencedRelation: "baseball_camps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_camp_registrations_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_camps: {
        Row: {
          capacity: number | null
          coach_id: string | null
          created_at: string | null
          description: string | null
          end_date: string
          id: string
          is_free: boolean | null
          location: string | null
          name: string
          organization_id: string | null
          price_cents: number | null
          registration_deadline: string | null
          start_date: string
          status: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          capacity?: number | null
          coach_id?: string | null
          created_at?: string | null
          description?: string | null
          end_date: string
          id?: string
          is_free?: boolean | null
          location?: string | null
          name: string
          organization_id?: string | null
          price_cents?: number | null
          registration_deadline?: string | null
          start_date: string
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          capacity?: number | null
          coach_id?: string | null
          created_at?: string | null
          description?: string | null
          end_date?: string
          id?: string
          is_free?: boolean | null
          location?: string | null
          name?: string
          organization_id?: string | null
          price_cents?: number | null
          registration_deadline?: string | null
          start_date?: string
          status?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_camps_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_camps_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_camps_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_camps_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_catching_events: {
        Row: {
          block_result: string | null
          blocking_result: string | null
          catcher_id: string | null
          caught_stealing: boolean
          created_at: string
          data_context: string
          event_type: string | null
          framing_result: string | null
          framing_value: number | null
          game_id: string | null
          id: string
          measured_at: string | null
          pitch_event_id: string | null
          player_id: string
          pop_time: number | null
          pop_time_seconds: number | null
          source_refs: NonNullable<Json>
          steal_result: string | null
          stolen_base_attempt: boolean
          team_id: string
          throw_accuracy: string | null
          throw_velocity: number | null
        }
        ComputedFields: never
        Insert: {
          block_result?: string | null
          blocking_result?: string | null
          catcher_id?: string | null
          caught_stealing?: boolean
          created_at?: string
          data_context?: string
          event_type?: string | null
          framing_result?: string | null
          framing_value?: number | null
          game_id?: string | null
          id?: string
          measured_at?: string | null
          pitch_event_id?: string | null
          player_id: string
          pop_time?: number | null
          pop_time_seconds?: number | null
          source_refs?: NonNullable<Json>
          steal_result?: string | null
          stolen_base_attempt?: boolean
          team_id: string
          throw_accuracy?: string | null
          throw_velocity?: number | null
        }
        Update: {
          block_result?: string | null
          blocking_result?: string | null
          catcher_id?: string | null
          caught_stealing?: boolean
          created_at?: string
          data_context?: string
          event_type?: string | null
          framing_result?: string | null
          framing_value?: number | null
          game_id?: string | null
          id?: string
          measured_at?: string | null
          pitch_event_id?: string | null
          player_id?: string
          pop_time?: number | null
          pop_time_seconds?: number | null
          source_refs?: NonNullable<Json>
          steal_result?: string | null
          stolen_base_attempt?: boolean
          team_id?: string
          throw_accuracy?: string | null
          throw_velocity?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_catching_events_catcher_id_fkey"
            columns: ["catcher_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_catching_events_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "baseball_games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_catching_events_pitch_event_id_fkey"
            columns: ["pitch_event_id"]
            isOneToOne: false
            referencedRelation: "baseball_pitch_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_catching_events_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_catching_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_catching_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_class_conflicts: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          class_day: string | null
          class_end: string | null
          class_id: string | null
          class_name: string | null
          class_start: string | null
          confidence: number | null
          created_at: string
          created_by: string | null
          dedupe_key: string | null
          disposition: string
          event_id: string | null
          expires_at: string | null
          game_id: string | null
          id: string
          is_mandatory: boolean | null
          obligation_end: string | null
          obligation_kind: string
          obligation_label: string | null
          obligation_start: string | null
          overlap_minutes: number | null
          player_id: string
          practice_id: string | null
          recommended_action_label: string | null
          recommended_action_type: string | null
          resolved_at: string | null
          severity: string
          signal_id: string | null
          source_refs: NonNullable<Json>
          team_id: string
          updated_at: string
          visibility: string
          why_it_matters: string | null
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          class_day?: string | null
          class_end?: string | null
          class_id?: string | null
          class_name?: string | null
          class_start?: string | null
          confidence?: number | null
          created_at?: string
          created_by?: string | null
          dedupe_key?: string | null
          disposition?: string
          event_id?: string | null
          expires_at?: string | null
          game_id?: string | null
          id?: string
          is_mandatory?: boolean | null
          obligation_end?: string | null
          obligation_kind?: string
          obligation_label?: string | null
          obligation_start?: string | null
          overlap_minutes?: number | null
          player_id: string
          practice_id?: string | null
          recommended_action_label?: string | null
          recommended_action_type?: string | null
          resolved_at?: string | null
          severity?: string
          signal_id?: string | null
          source_refs?: NonNullable<Json>
          team_id: string
          updated_at?: string
          visibility?: string
          why_it_matters?: string | null
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          class_day?: string | null
          class_end?: string | null
          class_id?: string | null
          class_name?: string | null
          class_start?: string | null
          confidence?: number | null
          created_at?: string
          created_by?: string | null
          dedupe_key?: string | null
          disposition?: string
          event_id?: string | null
          expires_at?: string | null
          game_id?: string | null
          id?: string
          is_mandatory?: boolean | null
          obligation_end?: string | null
          obligation_kind?: string
          obligation_label?: string | null
          obligation_start?: string | null
          overlap_minutes?: number | null
          player_id?: string
          practice_id?: string | null
          recommended_action_label?: string | null
          recommended_action_type?: string | null
          resolved_at?: string | null
          severity?: string
          signal_id?: string | null
          source_refs?: NonNullable<Json>
          team_id?: string
          updated_at?: string
          visibility?: string
          why_it_matters?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_class_conflicts_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "baseball_player_classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_class_conflicts_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_class_conflicts_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_class_conflicts_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_coach_insights: {
        Row: {
          body: string | null
          coach_id: string
          confidence: number | null
          created_at: string | null
          dedupe_key: string | null
          first_detected_at: string | null
          generated_by: string | null
          id: string
          insight_type: string
          last_generated_at: string | null
          last_seen_at: string | null
          lifecycle_state: string | null
          metadata: Json | null
          observation_count: number
          player_id: string | null
          player_visible: boolean
          priority: string | null
          rank_score: number | null
          ranked_at: string | null
          resolved_at: string | null
          source_refs: NonNullable<Json>
          status: string | null
          team_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          coach_id: string
          confidence?: number | null
          created_at?: string | null
          dedupe_key?: string | null
          first_detected_at?: string | null
          generated_by?: string | null
          id?: string
          insight_type: string
          last_generated_at?: string | null
          last_seen_at?: string | null
          lifecycle_state?: string | null
          metadata?: Json | null
          observation_count?: number
          player_id?: string | null
          player_visible?: boolean
          priority?: string | null
          rank_score?: number | null
          ranked_at?: string | null
          resolved_at?: string | null
          source_refs?: NonNullable<Json>
          status?: string | null
          team_id?: string | null
          title: string
        }
        Update: {
          body?: string | null
          coach_id?: string
          confidence?: number | null
          created_at?: string | null
          dedupe_key?: string | null
          first_detected_at?: string | null
          generated_by?: string | null
          id?: string
          insight_type?: string
          last_generated_at?: string | null
          last_seen_at?: string | null
          lifecycle_state?: string | null
          metadata?: Json | null
          observation_count?: number
          player_id?: string | null
          player_visible?: boolean
          priority?: string | null
          rank_score?: number | null
          ranked_at?: string | null
          resolved_at?: string | null
          source_refs?: NonNullable<Json>
          status?: string | null
          team_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_coach_insights_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_coach_insights_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_coach_insights_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_coach_insights_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_coach_insights_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_coach_notes: {
        Row: {
          archived_at: string | null
          author_coach_id: string | null
          body: string
          created_at: string
          created_by: string | null
          id: string
          pinned: boolean
          player_id: string | null
          scope: Database["public"]["Enums"]["baseball_note_scope"]
          source_refs: NonNullable<Json>
          tags: string[] | null
          team_id: string
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          author_coach_id?: string | null
          body: string
          created_at?: string
          created_by?: string | null
          id?: string
          pinned?: boolean
          player_id?: string | null
          scope?: Database["public"]["Enums"]["baseball_note_scope"]
          source_refs?: NonNullable<Json>
          tags?: string[] | null
          team_id: string
          title?: string | null
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          author_coach_id?: string | null
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          pinned?: boolean
          player_id?: string | null
          scope?: Database["public"]["Enums"]["baseball_note_scope"]
          source_refs?: NonNullable<Json>
          tags?: string[] | null
          team_id?: string
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_coach_notes_author_coach_id_fkey"
            columns: ["author_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_coach_notes_author_coach_id_fkey"
            columns: ["author_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_coach_notes_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_coach_notes_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_coach_notes_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_coach_philosophy: {
        Row: {
          alert_sensitivity: string | null
          bubble_zone_range: number | null
          coach_id: string
          created_at: string | null
          decline_threshold: number | null
          id: string
          looking_for_defense: string | null
          looking_for_intangibles: string | null
          looking_for_offense: string | null
          pressure_gap_threshold: number | null
          priority_defense: number | null
          priority_hitting: number | null
          priority_plate_discipline: number | null
          priority_power: number | null
          priority_speed: number | null
          program_values: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          alert_sensitivity?: string | null
          bubble_zone_range?: number | null
          coach_id: string
          created_at?: string | null
          decline_threshold?: number | null
          id?: string
          looking_for_defense?: string | null
          looking_for_intangibles?: string | null
          looking_for_offense?: string | null
          pressure_gap_threshold?: number | null
          priority_defense?: number | null
          priority_hitting?: number | null
          priority_plate_discipline?: number | null
          priority_power?: number | null
          priority_speed?: number | null
          program_values?: string | null
          updated_at?: string | null
        }
        Update: {
          alert_sensitivity?: string | null
          bubble_zone_range?: number | null
          coach_id?: string
          created_at?: string | null
          decline_threshold?: number | null
          id?: string
          looking_for_defense?: string | null
          looking_for_intangibles?: string | null
          looking_for_offense?: string | null
          pressure_gap_threshold?: number | null
          priority_defense?: number | null
          priority_hitting?: number | null
          priority_plate_discipline?: number | null
          priority_power?: number | null
          priority_speed?: number | null
          program_values?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_coach_philosophy_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: true
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_coach_philosophy_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: true
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_coach_player_notes: {
        Row: {
          author_coach_id: string | null
          body: string
          created_at: string
          created_by: string | null
          id: string
          player_id: string
          source_action_id: string | null
          source_refs: NonNullable<Json>
          source_signal_id: string | null
          team_id: string
          title: string | null
          updated_at: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          author_coach_id?: string | null
          body: string
          created_at?: string
          created_by?: string | null
          id?: string
          player_id: string
          source_action_id?: string | null
          source_refs?: NonNullable<Json>
          source_signal_id?: string | null
          team_id: string
          title?: string | null
          updated_at?: string
          visibility?: string
        }
        Update: {
          author_coach_id?: string | null
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          player_id?: string
          source_action_id?: string | null
          source_refs?: NonNullable<Json>
          source_signal_id?: string | null
          team_id?: string
          title?: string | null
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_coach_player_notes_author_coach_id_fkey"
            columns: ["author_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_coach_player_notes_author_coach_id_fkey"
            columns: ["author_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_coach_player_notes_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_coach_player_notes_source_action_id_fkey"
            columns: ["source_action_id"]
            isOneToOne: false
            referencedRelation: "baseball_actions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_coach_player_notes_source_signal_id_fkey"
            columns: ["source_signal_id"]
            isOneToOne: false
            referencedRelation: "baseball_signals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_coach_player_notes_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_coach_player_notes_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_coach_recruiting_philosophy: {
        Row: {
          coach_id: string
          created_at: string | null
          id: string
          is_active: boolean | null
          max_distance_miles: number | null
          max_sixty_time: number | null
          min_exit_velocity: number | null
          min_gpa: number | null
          min_pitch_velocity: number | null
          position_priorities: Json | null
          preferred_states: Json | null
          target_grad_years: Json | null
          updated_at: string | null
          weight_arm_strength: number | null
          weight_exit_velocity: number | null
          weight_gpa: number | null
          weight_height: number | null
          weight_pitch_velocity: number | null
          weight_sixty_time: number | null
          weight_weight: number | null
        }
        ComputedFields: never
        Insert: {
          coach_id: string
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          max_distance_miles?: number | null
          max_sixty_time?: number | null
          min_exit_velocity?: number | null
          min_gpa?: number | null
          min_pitch_velocity?: number | null
          position_priorities?: Json | null
          preferred_states?: Json | null
          target_grad_years?: Json | null
          updated_at?: string | null
          weight_arm_strength?: number | null
          weight_exit_velocity?: number | null
          weight_gpa?: number | null
          weight_height?: number | null
          weight_pitch_velocity?: number | null
          weight_sixty_time?: number | null
          weight_weight?: number | null
        }
        Update: {
          coach_id?: string
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          max_distance_miles?: number | null
          max_sixty_time?: number | null
          min_exit_velocity?: number | null
          min_gpa?: number | null
          min_pitch_velocity?: number | null
          position_priorities?: Json | null
          preferred_states?: Json | null
          target_grad_years?: Json | null
          updated_at?: string | null
          weight_arm_strength?: number | null
          weight_exit_velocity?: number | null
          weight_gpa?: number | null
          weight_height?: number | null
          weight_pitch_velocity?: number | null
          weight_sixty_time?: number | null
          weight_weight?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_coach_recruiting_philosophy_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: true
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_coach_recruiting_philosophy_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: true
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_coaches: {
        Row: {
          avatar_url: string | null
          bio: string | null
          coach_type: Database["public"]["Enums"]["baseball_coach_type"]
          created_at: string | null
          email: string | null
          full_name: string | null
          id: string
          onboarding_completed: boolean | null
          organization_id: string | null
          phone: string | null
          title: string | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          bio?: string | null
          coach_type: Database["public"]["Enums"]["baseball_coach_type"]
          created_at?: string | null
          email?: string | null
          full_name?: string | null
          id?: string
          onboarding_completed?: boolean | null
          organization_id?: string | null
          phone?: string | null
          title?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          bio?: string | null
          coach_type?: Database["public"]["Enums"]["baseball_coach_type"]
          created_at?: string | null
          email?: string | null
          full_name?: string | null
          id?: string
          onboarding_completed?: boolean | null
          organization_id?: string | null
          phone?: string | null
          title?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_coaches_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_coaches_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_coaches_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_conversation_participants: {
        Row: {
          conversation_id: string
          id: string
          joined_at: string | null
          last_read_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          id?: string
          joined_at?: string | null
          last_read_at?: string | null
          user_id: string
        }
        Update: {
          conversation_id?: string
          id?: string
          joined_at?: string | null
          last_read_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_conversation_participants_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "baseball_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_conversation_participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_conversations: {
        Row: {
          created_at: string | null
          created_by: string | null
          id: string
          is_team_chat: boolean | null
          team_id: string | null
          title: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_team_chat?: boolean | null
          team_id?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_team_chat?: boolean | null
          team_id?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_conversations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_conversations_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_conversations_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_decision_log: {
        Row: {
          action_id: string | null
          created_at: string
          created_by: string | null
          decided_at: string
          decided_by: string | null
          decision_kind: string
          detail: string | null
          id: string
          meeting_item_id: string | null
          outcome_summary: string | null
          participants: string[] | null
          player_id: string | null
          rationale: string | null
          signal_id: string | null
          source_refs: NonNullable<Json>
          tags: string[] | null
          team_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          action_id?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string
          decided_by?: string | null
          decision_kind?: string
          detail?: string | null
          id?: string
          meeting_item_id?: string | null
          outcome_summary?: string | null
          participants?: string[] | null
          player_id?: string | null
          rationale?: string | null
          signal_id?: string | null
          source_refs?: NonNullable<Json>
          tags?: string[] | null
          team_id: string
          title: string
        }
        Update: {
          action_id?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string
          decided_by?: string | null
          decision_kind?: string
          detail?: string | null
          id?: string
          meeting_item_id?: string | null
          outcome_summary?: string | null
          participants?: string[] | null
          player_id?: string | null
          rationale?: string | null
          signal_id?: string | null
          source_refs?: NonNullable<Json>
          tags?: string[] | null
          team_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_decision_log_action_id_fkey"
            columns: ["action_id"]
            isOneToOne: false
            referencedRelation: "baseball_actions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_decision_log_meeting_item_id_fkey"
            columns: ["meeting_item_id"]
            isOneToOne: false
            referencedRelation: "baseball_meeting_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_decision_log_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_decision_log_signal_id_fkey"
            columns: ["signal_id"]
            isOneToOne: false
            referencedRelation: "baseball_signals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_decision_log_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_decision_log_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_demo_sessions: {
        Row: {
          crm_coach_id: string | null
          email: string
          entered_at: string
          id: string
          ip: string | null
          metadata: NonNullable<Json>
          name: string
          program: string | null
          quality_reason: string | null
          referrer: string | null
          traffic_quality: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          crm_coach_id?: string | null
          email: string
          entered_at?: string
          id?: string
          ip?: string | null
          metadata?: NonNullable<Json>
          name: string
          program?: string | null
          quality_reason?: string | null
          referrer?: string | null
          traffic_quality?: string | null
          user_agent?: string | null
        }
        Update: {
          crm_coach_id?: string | null
          email?: string
          entered_at?: string
          id?: string
          ip?: string | null
          metadata?: NonNullable<Json>
          name?: string
          program?: string | null
          quality_reason?: string | null
          referrer?: string | null
          traffic_quality?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_demo_sessions_crm_coach_id_fkey"
            columns: ["crm_coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coach_engagement"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "baseball_demo_sessions_crm_coach_id_fkey"
            columns: ["crm_coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_demo_sessions_crm_coach_id_fkey"
            columns: ["crm_coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coach_signal_summary"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "baseball_demo_sessions_crm_coach_id_fkey"
            columns: ["crm_coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coaches_by_school"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_developmental_plans: {
        Row: {
          coach_id: string | null
          created_at: string | null
          description: string | null
          end_date: string | null
          goals: Json | null
          id: string
          player_id: string
          start_date: string | null
          status: string | null
          team_id: string | null
          title: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          coach_id?: string | null
          created_at?: string | null
          description?: string | null
          end_date?: string | null
          goals?: Json | null
          id?: string
          player_id: string
          start_date?: string | null
          status?: string | null
          team_id?: string | null
          title: string
          updated_at?: string | null
        }
        Update: {
          coach_id?: string | null
          created_at?: string | null
          description?: string | null
          end_date?: string | null
          goals?: Json | null
          id?: string
          player_id?: string
          start_date?: string | null
          status?: string | null
          team_id?: string | null
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_developmental_plans_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_developmental_plans_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_developmental_plans_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_developmental_plans_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_developmental_plans_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_document_versions: {
        Row: {
          change_notes: string | null
          created_at: string | null
          document_id: string
          file_name: string | null
          file_size: number | null
          file_url: string
          id: string
          mime_type: string | null
          storage_path: string | null
          uploaded_by: string | null
          version_number: number
        }
        ComputedFields: never
        Insert: {
          change_notes?: string | null
          created_at?: string | null
          document_id: string
          file_name?: string | null
          file_size?: number | null
          file_url: string
          id?: string
          mime_type?: string | null
          storage_path?: string | null
          uploaded_by?: string | null
          version_number?: number
        }
        Update: {
          change_notes?: string | null
          created_at?: string | null
          document_id?: string
          file_name?: string | null
          file_size?: number | null
          file_url?: string
          id?: string
          mime_type?: string | null
          storage_path?: string | null
          uploaded_by?: string | null
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "baseball_document_versions_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "baseball_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_document_versions_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_documents: {
        Row: {
          category: string | null
          created_at: string | null
          description: string | null
          file_size: number | null
          file_type: string | null
          file_url: string
          folder: string | null
          id: string
          is_player_visible: boolean | null
          team_id: string
          title: string
          updated_at: string | null
          uploaded_by: string | null
          version_count: number | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string | null
          description?: string | null
          file_size?: number | null
          file_type?: string | null
          file_url: string
          folder?: string | null
          id?: string
          is_player_visible?: boolean | null
          team_id: string
          title: string
          updated_at?: string | null
          uploaded_by?: string | null
          version_count?: number | null
        }
        Update: {
          category?: string | null
          created_at?: string | null
          description?: string | null
          file_size?: number | null
          file_type?: string | null
          file_url?: string
          folder?: string | null
          id?: string
          is_player_visible?: boolean | null
          team_id?: string
          title?: string
          updated_at?: string | null
          uploaded_by?: string | null
          version_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_documents_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_documents_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_event_acknowledgements: {
        Row: {
          acknowledged_at: string
          event_id: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string
          event_id: string
          id?: string
          user_id: string
        }
        Update: {
          acknowledged_at?: string
          event_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_event_acknowledgements_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "baseball_events"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_event_attendance: {
        Row: {
          absence_reason: string | null
          check_in_at: string | null
          event_id: string
          id: string
          player_id: string
          responded_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          absence_reason?: string | null
          check_in_at?: string | null
          event_id: string
          id?: string
          player_id: string
          responded_at?: string | null
          status?: string
        }
        Update: {
          absence_reason?: string | null
          check_in_at?: string | null
          event_id?: string
          id?: string
          player_id?: string
          responded_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_event_attendance_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "baseball_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_event_attendance_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_events: {
        Row: {
          all_day: boolean | null
          cancellation_reason: string | null
          cancelled_at: string | null
          created_at: string | null
          created_by: string | null
          created_by_id: string | null
          description: string | null
          end_time: string | null
          event_type: string
          id: string
          is_mandatory: boolean | null
          is_recurring: boolean | null
          location: string | null
          max_attendees: number | null
          metadata: Json | null
          recurrence_rule: string | null
          recurring: boolean | null
          rsvp_deadline: string | null
          start_time: string
          status: string | null
          team_id: string
          title: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          all_day?: boolean | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          created_at?: string | null
          created_by?: string | null
          created_by_id?: string | null
          description?: string | null
          end_time?: string | null
          event_type: string
          id?: string
          is_mandatory?: boolean | null
          is_recurring?: boolean | null
          location?: string | null
          max_attendees?: number | null
          metadata?: Json | null
          recurrence_rule?: string | null
          recurring?: boolean | null
          rsvp_deadline?: string | null
          start_time: string
          status?: string | null
          team_id: string
          title: string
          updated_at?: string | null
        }
        Update: {
          all_day?: boolean | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          created_at?: string | null
          created_by?: string | null
          created_by_id?: string | null
          description?: string | null
          end_time?: string | null
          event_type?: string
          id?: string
          is_mandatory?: boolean | null
          is_recurring?: boolean | null
          location?: string | null
          max_attendees?: number | null
          metadata?: Json | null
          recurrence_rule?: string | null
          recurring?: boolean | null
          rsvp_deadline?: string | null
          start_time?: string
          status?: string | null
          team_id?: string
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_exercises: {
        Row: {
          category: string | null
          created_at: string
          created_by_coach_id: string | null
          description: string | null
          id: string
          is_global: boolean
          name: string
          team_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          created_by_coach_id?: string | null
          description?: string | null
          id?: string
          is_global?: boolean
          name: string
          team_id?: string | null
          updated_at?: string
        }
        Update: {
          category?: string | null
          created_at?: string
          created_by_coach_id?: string | null
          description?: string | null
          id?: string
          is_global?: boolean
          name?: string
          team_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_exercises_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_exercises_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_exercises_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_exercises_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_fielding_events: {
        Row: {
          arm_accuracy: string | null
          arm_velocity: number | null
          chance_difficulty: string | null
          created_at: string
          data_context: string
          error_type: string | null
          event_type: string | null
          exchange_time: number | null
          game_id: string | null
          id: string
          inning: number | null
          measured_at: string | null
          player_id: string
          pop_time: number | null
          position: string | null
          result: string | null
          source_refs: NonNullable<Json>
          team_id: string
          throw_velocity: number | null
        }
        ComputedFields: never
        Insert: {
          arm_accuracy?: string | null
          arm_velocity?: number | null
          chance_difficulty?: string | null
          created_at?: string
          data_context?: string
          error_type?: string | null
          event_type?: string | null
          exchange_time?: number | null
          game_id?: string | null
          id?: string
          inning?: number | null
          measured_at?: string | null
          player_id: string
          pop_time?: number | null
          position?: string | null
          result?: string | null
          source_refs?: NonNullable<Json>
          team_id: string
          throw_velocity?: number | null
        }
        Update: {
          arm_accuracy?: string | null
          arm_velocity?: number | null
          chance_difficulty?: string | null
          created_at?: string
          data_context?: string
          error_type?: string | null
          event_type?: string | null
          exchange_time?: number | null
          game_id?: string | null
          id?: string
          inning?: number | null
          measured_at?: string | null
          player_id?: string
          pop_time?: number | null
          position?: string | null
          result?: string | null
          source_refs?: NonNullable<Json>
          team_id?: string
          throw_velocity?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_fielding_events_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "baseball_games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_fielding_events_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_fielding_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_fielding_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_games: {
        Row: {
          created_at: string | null
          created_by: string | null
          event_id: string | null
          game_date: string
          game_type: string
          home_away: string | null
          id: string
          innings_played: number | null
          location: string | null
          notes: string | null
          opponent_name: string | null
          opponent_score: number | null
          our_score: number | null
          status: string
          team_id: string
          updated_at: string | null
          weather: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          event_id?: string | null
          game_date: string
          game_type?: string
          home_away?: string | null
          id?: string
          innings_played?: number | null
          location?: string | null
          notes?: string | null
          opponent_name?: string | null
          opponent_score?: number | null
          our_score?: number | null
          status?: string
          team_id: string
          updated_at?: string | null
          weather?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          event_id?: string | null
          game_date?: string
          game_type?: string
          home_away?: string | null
          id?: string
          innings_played?: number | null
          location?: string | null
          notes?: string | null
          opponent_name?: string | null
          opponent_score?: number | null
          our_score?: number | null
          status?: string
          team_id?: string
          updated_at?: string | null
          weather?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_games_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_games_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_games_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "baseball_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_games_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_games_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_import_runs: {
        Row: {
          committed_at: string | null
          created_at: string
          created_by: string
          error_count: number
          file_bytes: number | null
          file_hash: string | null
          file_name: string | null
          file_url: string | null
          id: string
          import_type: string
          matched_rows: number
          review_state: string
          reviewed_at: string | null
          reviewed_by: string | null
          rolled_back_at: string | null
          source_config_id: string | null
          source_id: string
          source_label: string
          status: string
          team_id: string
          total_rows: number
          unmatched_rows: number
          valid_row_count: number
          warning_count: number
        }
        ComputedFields: never
        Insert: {
          committed_at?: string | null
          created_at?: string
          created_by: string
          error_count?: number
          file_bytes?: number | null
          file_hash?: string | null
          file_name?: string | null
          file_url?: string | null
          id?: string
          import_type?: string
          matched_rows?: number
          review_state?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          rolled_back_at?: string | null
          source_config_id?: string | null
          source_id: string
          source_label?: string
          status?: string
          team_id: string
          total_rows?: number
          unmatched_rows?: number
          valid_row_count?: number
          warning_count?: number
        }
        Update: {
          committed_at?: string | null
          created_at?: string
          created_by?: string
          error_count?: number
          file_bytes?: number | null
          file_hash?: string | null
          file_name?: string | null
          file_url?: string | null
          id?: string
          import_type?: string
          matched_rows?: number
          review_state?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          rolled_back_at?: string | null
          source_config_id?: string | null
          source_id?: string
          source_label?: string
          status?: string
          team_id?: string
          total_rows?: number
          unmatched_rows?: number
          valid_row_count?: number
          warning_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "baseball_import_runs_source_config_id_fkey"
            columns: ["source_config_id"]
            isOneToOne: false
            referencedRelation: "baseball_import_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_import_runs_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_import_runs_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_import_sources: {
        Row: {
          adapter_key: string
          config_json: NonNullable<Json>
          created_at: string
          dedupe_strictness: string
          default_visibility: string
          external_id_namespace: string | null
          id: string
          is_active: boolean
          player_match_strategy: string
          required_review: boolean
          source_name: string
          team_id: string
          trust_level: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          adapter_key: string
          config_json?: NonNullable<Json>
          created_at?: string
          dedupe_strictness?: string
          default_visibility?: string
          external_id_namespace?: string | null
          id?: string
          is_active?: boolean
          player_match_strategy?: string
          required_review?: boolean
          source_name: string
          team_id: string
          trust_level?: string
          updated_at?: string
        }
        Update: {
          adapter_key?: string
          config_json?: NonNullable<Json>
          created_at?: string
          dedupe_strictness?: string
          default_visibility?: string
          external_id_namespace?: string | null
          id?: string
          is_active?: boolean
          player_match_strategy?: string
          required_review?: boolean
          source_name?: string
          team_id?: string
          trust_level?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_import_sources_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_import_sources_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_integration_configs: {
        Row: {
          config: NonNullable<Json>
          config_json: NonNullable<Json>
          created_at: string
          created_by: string | null
          display_name: string | null
          id: string
          integration_key: string | null
          integration_level: number
          is_active: boolean
          last_sync_at: string | null
          last_sync_status: string | null
          last_synced_at: string | null
          provider_key: string | null
          status: string
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          config_json?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          display_name?: string | null
          id?: string
          integration_key?: string | null
          integration_level?: number
          is_active?: boolean
          last_sync_at?: string | null
          last_sync_status?: string | null
          last_synced_at?: string | null
          provider_key?: string | null
          status?: string
          team_id: string
          updated_at?: string
        }
        Update: {
          config?: NonNullable<Json>
          config_json?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          display_name?: string | null
          id?: string
          integration_key?: string | null
          integration_level?: number
          is_active?: boolean
          last_sync_at?: string | null
          last_sync_status?: string | null
          last_synced_at?: string | null
          provider_key?: string | null
          status?: string
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_integration_configs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_integration_configs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_integration_configs_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_integration_configs_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_lineup_positions: {
        Row: {
          batting_order: number
          created_at: string | null
          id: string
          lineup_id: string
          player_id: string
          position: string | null
        }
        ComputedFields: never
        Insert: {
          batting_order: number
          created_at?: string | null
          id?: string
          lineup_id: string
          player_id: string
          position?: string | null
        }
        Update: {
          batting_order?: number
          created_at?: string | null
          id?: string
          lineup_id?: string
          player_id?: string
          position?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_lineup_positions_lineup_id_fkey"
            columns: ["lineup_id"]
            isOneToOne: false
            referencedRelation: "baseball_team_lineups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_lineup_positions_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_meeting_items: {
        Row: {
          created_at: string
          created_by: string | null
          detail: string | null
          discussed_at: string | null
          discussed_by: string | null
          id: string
          owner_coach_id: string | null
          player_id: string | null
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
          source_action_id: string | null
          source_refs: NonNullable<Json>
          source_signal_id: string | null
          status: string
          team_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          detail?: string | null
          discussed_at?: string | null
          discussed_by?: string | null
          id?: string
          owner_coach_id?: string | null
          player_id?: string | null
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          source_action_id?: string | null
          source_refs?: NonNullable<Json>
          source_signal_id?: string | null
          status?: string
          team_id: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          detail?: string | null
          discussed_at?: string | null
          discussed_by?: string | null
          id?: string
          owner_coach_id?: string | null
          player_id?: string | null
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          source_action_id?: string | null
          source_refs?: NonNullable<Json>
          source_signal_id?: string | null
          status?: string
          team_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_meeting_items_owner_coach_id_fkey"
            columns: ["owner_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_meeting_items_owner_coach_id_fkey"
            columns: ["owner_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_meeting_items_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_meeting_items_source_action_id_fkey"
            columns: ["source_action_id"]
            isOneToOne: false
            referencedRelation: "baseball_actions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_meeting_items_source_signal_id_fkey"
            columns: ["source_signal_id"]
            isOneToOne: false
            referencedRelation: "baseball_signals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_meeting_items_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_meeting_items_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string | null
          id: string
          read: boolean | null
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id: string
          created_at?: string | null
          id?: string
          read?: boolean | null
          sender_id: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string | null
          id?: string
          read?: boolean | null
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "baseball_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_notifications: {
        Row: {
          body: string | null
          created_at: string | null
          data: Json | null
          id: string
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string | null
          data?: Json | null
          id?: string
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string | null
          data?: Json | null
          id?: string
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      baseball_pitch_events: {
        Row: {
          batter_handedness: string | null
          batter_id: string | null
          called_strike: boolean
          count_state: string | null
          created_at: string
          data_context: string
          extension: number | null
          external_pitch_id: string | null
          foul: boolean
          game_id: string | null
          horizontal_break: number | null
          id: string
          import_run_id: string | null
          in_play: boolean
          induced_vertical_break: number | null
          is_called_strike: boolean | null
          is_in_zone: boolean | null
          is_swing: boolean | null
          is_whiff: boolean | null
          location_x: number | null
          location_y: number | null
          measured_at: string | null
          pa_id: string | null
          pitch_call: string | null
          pitch_number: number | null
          pitch_result: string | null
          pitch_type: string | null
          pitch_type_classified: string | null
          pitcher_id: string | null
          plate_height: number | null
          plate_side: number | null
          player_id: string
          release_height: number | null
          release_side: number | null
          result: string | null
          source_id: string | null
          source_refs: NonNullable<Json>
          source_trust_level: string | null
          spin_axis: number | null
          spin_efficiency: number | null
          spin_rate: number | null
          superseded_at: string | null
          superseded_by_run_id: string | null
          swinging_strike: boolean
          team_id: string
          trust_tier: string
          velocity: number | null
          visibility: string
        }
        ComputedFields: never
        Insert: {
          batter_handedness?: string | null
          batter_id?: string | null
          called_strike?: boolean
          count_state?: string | null
          created_at?: string
          data_context?: string
          extension?: number | null
          external_pitch_id?: string | null
          foul?: boolean
          game_id?: string | null
          horizontal_break?: number | null
          id?: string
          import_run_id?: string | null
          in_play?: boolean
          induced_vertical_break?: number | null
          is_called_strike?: boolean | null
          is_in_zone?: boolean | null
          is_swing?: boolean | null
          is_whiff?: boolean | null
          location_x?: number | null
          location_y?: number | null
          measured_at?: string | null
          pa_id?: string | null
          pitch_call?: string | null
          pitch_number?: number | null
          pitch_result?: string | null
          pitch_type?: string | null
          pitch_type_classified?: string | null
          pitcher_id?: string | null
          plate_height?: number | null
          plate_side?: number | null
          player_id: string
          release_height?: number | null
          release_side?: number | null
          result?: string | null
          source_id?: string | null
          source_refs?: NonNullable<Json>
          source_trust_level?: string | null
          spin_axis?: number | null
          spin_efficiency?: number | null
          spin_rate?: number | null
          superseded_at?: string | null
          superseded_by_run_id?: string | null
          swinging_strike?: boolean
          team_id: string
          trust_tier?: string
          velocity?: number | null
          visibility?: string
        }
        Update: {
          batter_handedness?: string | null
          batter_id?: string | null
          called_strike?: boolean
          count_state?: string | null
          created_at?: string
          data_context?: string
          extension?: number | null
          external_pitch_id?: string | null
          foul?: boolean
          game_id?: string | null
          horizontal_break?: number | null
          id?: string
          import_run_id?: string | null
          in_play?: boolean
          induced_vertical_break?: number | null
          is_called_strike?: boolean | null
          is_in_zone?: boolean | null
          is_swing?: boolean | null
          is_whiff?: boolean | null
          location_x?: number | null
          location_y?: number | null
          measured_at?: string | null
          pa_id?: string | null
          pitch_call?: string | null
          pitch_number?: number | null
          pitch_result?: string | null
          pitch_type?: string | null
          pitch_type_classified?: string | null
          pitcher_id?: string | null
          plate_height?: number | null
          plate_side?: number | null
          player_id?: string
          release_height?: number | null
          release_side?: number | null
          result?: string | null
          source_id?: string | null
          source_refs?: NonNullable<Json>
          source_trust_level?: string | null
          spin_axis?: number | null
          spin_efficiency?: number | null
          spin_rate?: number | null
          superseded_at?: string | null
          superseded_by_run_id?: string | null
          swinging_strike?: boolean
          team_id?: string
          trust_tier?: string
          velocity?: number | null
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_pitch_events_batter_id_fkey"
            columns: ["batter_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_pitch_events_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "baseball_games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_pitch_events_import_run_id_fkey"
            columns: ["import_run_id"]
            isOneToOne: false
            referencedRelation: "baseball_import_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_pitch_events_pa_id_fkey"
            columns: ["pa_id"]
            isOneToOne: false
            referencedRelation: "baseball_plate_appearances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_pitch_events_pitcher_id_fkey"
            columns: ["pitcher_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_pitch_events_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_pitch_events_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "baseball_stat_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_pitch_events_superseded_by_run_id_fkey"
            columns: ["superseded_by_run_id"]
            isOneToOne: false
            referencedRelation: "baseball_import_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_pitch_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_pitch_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_plate_appearances: {
        Row: {
          created_at: string
          data_context: string
          game_id: string | null
          id: string
          import_run_id: string | null
          inning: number | null
          inning_half: string | null
          men_on_base: number
          outs_before: number
          pa_number: number | null
          pitcher_id: string | null
          player_id: string
          rbi: number
          result: string | null
          runs_scored: number
          source_refs: NonNullable<Json>
          source_trust_level: string | null
          source_visibility: string | null
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_context?: string
          game_id?: string | null
          id?: string
          import_run_id?: string | null
          inning?: number | null
          inning_half?: string | null
          men_on_base?: number
          outs_before?: number
          pa_number?: number | null
          pitcher_id?: string | null
          player_id: string
          rbi?: number
          result?: string | null
          runs_scored?: number
          source_refs?: NonNullable<Json>
          source_trust_level?: string | null
          source_visibility?: string | null
          team_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          data_context?: string
          game_id?: string | null
          id?: string
          import_run_id?: string | null
          inning?: number | null
          inning_half?: string | null
          men_on_base?: number
          outs_before?: number
          pa_number?: number | null
          pitcher_id?: string | null
          player_id?: string
          rbi?: number
          result?: string | null
          runs_scored?: number
          source_refs?: NonNullable<Json>
          source_trust_level?: string | null
          source_visibility?: string | null
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_plate_appearances_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "baseball_games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_plate_appearances_pitcher_id_fkey"
            columns: ["pitcher_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_plate_appearances_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_plate_appearances_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_plate_appearances_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_player_aggregates: {
        Row: {
          career_avg: number | null
          career_obp: number | null
          career_ops: number | null
          career_slg: number | null
          created_at: string | null
          game_avg: number | null
          id: string
          last_10_avg: number | null
          last_5_avg: number | null
          last_session_at: string | null
          player_id: string
          practice_avg: number | null
          pressure_gap: number | null
          recent_trend: string | null
          team_id: string | null
          total_at_bats: number | null
          total_hits: number | null
          total_sessions: number | null
          trend_data: Json | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          career_avg?: number | null
          career_obp?: number | null
          career_ops?: number | null
          career_slg?: number | null
          created_at?: string | null
          game_avg?: number | null
          id?: string
          last_10_avg?: number | null
          last_5_avg?: number | null
          last_session_at?: string | null
          player_id: string
          practice_avg?: number | null
          pressure_gap?: number | null
          recent_trend?: string | null
          team_id?: string | null
          total_at_bats?: number | null
          total_hits?: number | null
          total_sessions?: number | null
          trend_data?: Json | null
          updated_at?: string | null
        }
        Update: {
          career_avg?: number | null
          career_obp?: number | null
          career_ops?: number | null
          career_slg?: number | null
          created_at?: string | null
          game_avg?: number | null
          id?: string
          last_10_avg?: number | null
          last_5_avg?: number | null
          last_session_at?: string | null
          player_id?: string
          practice_avg?: number | null
          pressure_gap?: number | null
          recent_trend?: string | null
          team_id?: string | null
          total_at_bats?: number | null
          total_hits?: number | null
          total_sessions?: number | null
          trend_data?: Json | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_player_aggregates_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_aggregates_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_aggregates_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_player_classes: {
        Row: {
          building: string | null
          class_name: string
          color: string | null
          created_at: string | null
          credits: number | null
          days: string[] | null
          end_time: string | null
          id: string
          instructor: string | null
          notes: string | null
          player_id: string
          room: string | null
          semester: string | null
          start_time: string | null
          team_id: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          building?: string | null
          class_name: string
          color?: string | null
          created_at?: string | null
          credits?: number | null
          days?: string[] | null
          end_time?: string | null
          id?: string
          instructor?: string | null
          notes?: string | null
          player_id: string
          room?: string | null
          semester?: string | null
          start_time?: string | null
          team_id?: string | null
          updated_at?: string | null
        }
        Update: {
          building?: string | null
          class_name?: string
          color?: string | null
          created_at?: string | null
          credits?: number | null
          days?: string[] | null
          end_time?: string | null
          id?: string
          instructor?: string | null
          notes?: string | null
          player_id?: string
          room?: string | null
          semester?: string | null
          start_time?: string | null
          team_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_player_classes_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_classes_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_classes_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_player_comparisons: {
        Row: {
          coach_id: string
          created_at: string | null
          id: string
          name: string | null
          notes: string | null
          player_ids: string[]
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          coach_id: string
          created_at?: string | null
          id?: string
          name?: string | null
          notes?: string | null
          player_ids: string[]
          updated_at?: string | null
        }
        Update: {
          coach_id?: string
          created_at?: string | null
          id?: string
          name?: string | null
          notes?: string | null
          player_ids?: string[]
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_player_comparisons_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_comparisons_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_player_daily_contracts: {
        Row: {
          coach_acknowledged_at: string | null
          coach_acknowledged_by: string | null
          committed_at: string | null
          completed_at: string | null
          contract_date: string
          created_at: string
          id: string
          items: NonNullable<Json>
          missed_at: string | null
          player_id: string
          reflection: string | null
          status: string
          team_id: string
          updated_at: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          coach_acknowledged_at?: string | null
          coach_acknowledged_by?: string | null
          committed_at?: string | null
          completed_at?: string | null
          contract_date?: string
          created_at?: string
          id?: string
          items?: NonNullable<Json>
          missed_at?: string | null
          player_id: string
          reflection?: string | null
          status?: string
          team_id: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          coach_acknowledged_at?: string | null
          coach_acknowledged_by?: string | null
          committed_at?: string | null
          completed_at?: string | null
          contract_date?: string
          created_at?: string
          id?: string
          items?: NonNullable<Json>
          missed_at?: string | null
          player_id?: string
          reflection?: string | null
          status?: string
          team_id?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_player_daily_contracts_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_daily_contracts_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_daily_contracts_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_player_development_metrics: {
        Row: {
          created_at: string
          id: string
          measured_at: string | null
          metric_context: NonNullable<Json>
          metric_key: string
          metric_value: number
          player_id: string
          source_refs: NonNullable<Json>
          team_id: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          measured_at?: string | null
          metric_context?: NonNullable<Json>
          metric_key: string
          metric_value: number
          player_id: string
          source_refs?: NonNullable<Json>
          team_id: string
          visibility?: string
        }
        Update: {
          created_at?: string
          id?: string
          measured_at?: string | null
          metric_context?: NonNullable<Json>
          metric_key?: string
          metric_value?: number
          player_id?: string
          source_refs?: NonNullable<Json>
          team_id?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_player_development_metrics_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_development_metrics_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_development_metrics_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_player_engagement_events: {
        Row: {
          coach_id: string | null
          created_at: string | null
          engagement_date: string | null
          engagement_type: string
          id: string
          metadata: Json | null
          player_id: string
        }
        ComputedFields: never
        Insert: {
          coach_id?: string | null
          created_at?: string | null
          engagement_date?: never
          engagement_type: string
          id?: string
          metadata?: Json | null
          player_id: string
        }
        Update: {
          coach_id?: string | null
          created_at?: string | null
          engagement_date?: never
          engagement_type?: string
          id?: string
          metadata?: Json | null
          player_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_player_engagement_events_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_engagement_events_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_engagement_events_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_player_external_ids: {
        Row: {
          confidence: number | null
          created_at: string
          created_by: string | null
          external_id: string
          id: string
          player_id: string
          source_display_name: string | null
          source_id: string
          team_id: string
          updated_at: string | null
          verified: boolean
        }
        ComputedFields: never
        Insert: {
          confidence?: number | null
          created_at?: string
          created_by?: string | null
          external_id: string
          id?: string
          player_id: string
          source_display_name?: string | null
          source_id: string
          team_id: string
          updated_at?: string | null
          verified?: boolean
        }
        Update: {
          confidence?: number | null
          created_at?: string
          created_by?: string | null
          external_id?: string
          id?: string
          player_id?: string
          source_display_name?: string | null
          source_id?: string
          team_id?: string
          updated_at?: string | null
          verified?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "baseball_player_external_ids_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_external_ids_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_external_ids_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_player_passport_settings: {
        Row: {
          created_at: string
          field_visibility: NonNullable<Json>
          headline: string | null
          id: string
          player_id: string
          team_id: string
          updated_at: string
          updated_by: string | null
          visibility_state: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          field_visibility?: NonNullable<Json>
          headline?: string | null
          id?: string
          player_id: string
          team_id: string
          updated_at?: string
          updated_by?: string | null
          visibility_state?: string
        }
        Update: {
          created_at?: string
          field_visibility?: NonNullable<Json>
          headline?: string | null
          id?: string
          player_id?: string
          team_id?: string
          updated_at?: string
          updated_by?: string | null
          visibility_state?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_player_passport_settings_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_passport_settings_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_passport_settings_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_player_passport_share_tokens: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          label: string | null
          last_viewed_at: string | null
          max_views: number | null
          packet_kind: string
          player_id: string
          revoked_at: string | null
          section_allowlist: string[] | null
          team_id: string
          token: string
          updated_at: string
          view_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          label?: string | null
          last_viewed_at?: string | null
          max_views?: number | null
          packet_kind?: string
          player_id: string
          revoked_at?: string | null
          section_allowlist?: string[] | null
          team_id: string
          token?: string
          updated_at?: string
          view_count?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          label?: string | null
          last_viewed_at?: string | null
          max_views?: number | null
          packet_kind?: string
          player_id?: string
          revoked_at?: string | null
          section_allowlist?: string[] | null
          team_id?: string
          token?: string
          updated_at?: string
          view_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "baseball_player_passport_share_tokens_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_passport_share_tokens_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_passport_share_tokens_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_player_percentiles: {
        Row: {
          calculated_at: string | null
          composite_academic: number | null
          composite_athletic: number | null
          created_at: string | null
          grad_year: number
          id: string
          is_stale: boolean | null
          percentile_exit_velocity: number | null
          percentile_gpa: number | null
          percentile_pitch_velocity: number | null
          percentile_sixty_time: number | null
          player_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          calculated_at?: string | null
          composite_academic?: number | null
          composite_athletic?: number | null
          created_at?: string | null
          grad_year: number
          id?: string
          is_stale?: boolean | null
          percentile_exit_velocity?: number | null
          percentile_gpa?: number | null
          percentile_pitch_velocity?: number | null
          percentile_sixty_time?: number | null
          player_id: string
          updated_at?: string | null
        }
        Update: {
          calculated_at?: string | null
          composite_academic?: number | null
          composite_athletic?: number | null
          created_at?: string | null
          grad_year?: number
          id?: string
          is_stale?: boolean | null
          percentile_exit_velocity?: number | null
          percentile_gpa?: number | null
          percentile_pitch_velocity?: number | null
          percentile_sixty_time?: number | null
          player_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_player_percentiles_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: true
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_player_season_stats: {
        Row: {
          ab: number
          avg: number | null
          bb: number
          bb_allowed: number
          bb9: number | null
          bf: number | null
          blown_saves: number | null
          cs: number
          doubles: number
          er: number
          era: number | null
          g: number
          g_p: number
          gf: number | null
          gidp: number | null
          gs: number
          h: number
          h_allowed: number
          hbp: number
          holds: number | null
          hr: number
          hr_allowed: number
          ibb: number | null
          id: string
          ip: number
          k: number
          k_thrown: number
          k9: number | null
          l: number
          last_updated: string | null
          lob: number | null
          obp: number | null
          ops: number | null
          p_hbp: number | null
          player_id: string
          r: number
          r_allowed: number
          rbi: number
          roe: number | null
          sac: number
          sb: number
          season_year: number
          sf: number
          slg: number | null
          sv: number
          team_id: string
          triples: number
          two_out_rbi: number | null
          w: number
          whip: number | null
          wp: number | null
        }
        ComputedFields: never
        Insert: {
          ab?: number
          avg?: number | null
          bb?: number
          bb_allowed?: number
          bb9?: number | null
          bf?: number | null
          blown_saves?: number | null
          cs?: number
          doubles?: number
          er?: number
          era?: number | null
          g?: number
          g_p?: number
          gf?: number | null
          gidp?: number | null
          gs?: number
          h?: number
          h_allowed?: number
          hbp?: number
          holds?: number | null
          hr?: number
          hr_allowed?: number
          ibb?: number | null
          id?: string
          ip?: number
          k?: number
          k_thrown?: number
          k9?: number | null
          l?: number
          last_updated?: string | null
          lob?: number | null
          obp?: number | null
          ops?: number | null
          p_hbp?: number | null
          player_id: string
          r?: number
          r_allowed?: number
          rbi?: number
          roe?: number | null
          sac?: number
          sb?: number
          season_year?: number
          sf?: number
          slg?: number | null
          sv?: number
          team_id: string
          triples?: number
          two_out_rbi?: number | null
          w?: number
          whip?: number | null
          wp?: number | null
        }
        Update: {
          ab?: number
          avg?: number | null
          bb?: number
          bb_allowed?: number
          bb9?: number | null
          bf?: number | null
          blown_saves?: number | null
          cs?: number
          doubles?: number
          er?: number
          era?: number | null
          g?: number
          g_p?: number
          gf?: number | null
          gidp?: number | null
          gs?: number
          h?: number
          h_allowed?: number
          hbp?: number
          holds?: number | null
          hr?: number
          hr_allowed?: number
          ibb?: number | null
          id?: string
          ip?: number
          k?: number
          k_thrown?: number
          k9?: number | null
          l?: number
          last_updated?: string | null
          lob?: number | null
          obp?: number | null
          ops?: number | null
          p_hbp?: number | null
          player_id?: string
          r?: number
          r_allowed?: number
          rbi?: number
          roe?: number | null
          sac?: number
          sb?: number
          season_year?: number
          sf?: number
          slg?: number | null
          sv?: number
          team_id?: string
          triples?: number
          two_out_rbi?: number | null
          w?: number
          whip?: number | null
          wp?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_player_season_stats_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_season_stats_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_season_stats_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_player_settings: {
        Row: {
          created_at: string | null
          email_notifications: boolean | null
          id: string
          notify_messages: boolean | null
          notify_profile_views: boolean | null
          notify_team_activity: boolean | null
          notify_watchlist_adds: boolean | null
          player_id: string
          profile_visibility: string | null
          push_notifications: boolean | null
          show_academics: boolean | null
          show_contact_info: boolean | null
          show_dream_schools: boolean | null
          timezone: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          email_notifications?: boolean | null
          id?: string
          notify_messages?: boolean | null
          notify_profile_views?: boolean | null
          notify_team_activity?: boolean | null
          notify_watchlist_adds?: boolean | null
          player_id: string
          profile_visibility?: string | null
          push_notifications?: boolean | null
          show_academics?: boolean | null
          show_contact_info?: boolean | null
          show_dream_schools?: boolean | null
          timezone?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          email_notifications?: boolean | null
          id?: string
          notify_messages?: boolean | null
          notify_profile_views?: boolean | null
          notify_team_activity?: boolean | null
          notify_watchlist_adds?: boolean | null
          player_id?: string
          profile_visibility?: string | null
          push_notifications?: boolean | null
          show_academics?: boolean | null
          show_contact_info?: boolean | null
          show_dream_schools?: boolean | null
          timezone?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_player_settings_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: true
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_player_stats: {
        Row: {
          assists: number | null
          at_bats: number | null
          caught_stealing: number | null
          coach_id: string | null
          created_at: string | null
          doubles: number | null
          earned_runs: number | null
          errors: number | null
          exit_velocity: number | null
          hit_by_pitch: number
          hits: number | null
          hits_allowed: number | null
          home_runs: number | null
          id: string
          import_run_id: string | null
          innings_pitched: number | null
          launch_angle: number | null
          notes: string | null
          pitch_velocity: number | null
          pitches_thrown: number | null
          player_id: string
          putouts: number | null
          rbis: number | null
          runs_allowed: number | null
          sacrifice_bunts: number | null
          sacrifice_flies: number
          session_date: string
          session_name: string | null
          source: string | null
          source_external_id: string | null
          source_match_confidence: number | null
          source_match_tier: string | null
          source_trust_level: string | null
          source_visibility: string
          spin_rate: number | null
          stat_type: string
          stolen_bases: number | null
          strikeouts: number | null
          strikeouts_thrown: number | null
          strikes_thrown: number | null
          team_id: string
          triples: number | null
          updated_at: string | null
          walks: number | null
          walks_allowed: number | null
        }
        ComputedFields: never
        Insert: {
          assists?: number | null
          at_bats?: number | null
          caught_stealing?: number | null
          coach_id?: string | null
          created_at?: string | null
          doubles?: number | null
          earned_runs?: number | null
          errors?: number | null
          exit_velocity?: number | null
          hit_by_pitch?: number
          hits?: number | null
          hits_allowed?: number | null
          home_runs?: number | null
          id?: string
          import_run_id?: string | null
          innings_pitched?: number | null
          launch_angle?: number | null
          notes?: string | null
          pitch_velocity?: number | null
          pitches_thrown?: number | null
          player_id: string
          putouts?: number | null
          rbis?: number | null
          runs_allowed?: number | null
          sacrifice_bunts?: number | null
          sacrifice_flies?: number
          session_date: string
          session_name?: string | null
          source?: string | null
          source_external_id?: string | null
          source_match_confidence?: number | null
          source_match_tier?: string | null
          source_trust_level?: string | null
          source_visibility?: string
          spin_rate?: number | null
          stat_type: string
          stolen_bases?: number | null
          strikeouts?: number | null
          strikeouts_thrown?: number | null
          strikes_thrown?: number | null
          team_id: string
          triples?: number | null
          updated_at?: string | null
          walks?: number | null
          walks_allowed?: number | null
        }
        Update: {
          assists?: number | null
          at_bats?: number | null
          caught_stealing?: number | null
          coach_id?: string | null
          created_at?: string | null
          doubles?: number | null
          earned_runs?: number | null
          errors?: number | null
          exit_velocity?: number | null
          hit_by_pitch?: number
          hits?: number | null
          hits_allowed?: number | null
          home_runs?: number | null
          id?: string
          import_run_id?: string | null
          innings_pitched?: number | null
          launch_angle?: number | null
          notes?: string | null
          pitch_velocity?: number | null
          pitches_thrown?: number | null
          player_id?: string
          putouts?: number | null
          rbis?: number | null
          runs_allowed?: number | null
          sacrifice_bunts?: number | null
          sacrifice_flies?: number
          session_date?: string
          session_name?: string | null
          source?: string | null
          source_external_id?: string | null
          source_match_confidence?: number | null
          source_match_tier?: string | null
          source_trust_level?: string | null
          source_visibility?: string
          spin_rate?: number | null
          stat_type?: string
          stolen_bases?: number | null
          strikeouts?: number | null
          strikeouts_thrown?: number | null
          strikes_thrown?: number | null
          team_id?: string
          triples?: number | null
          updated_at?: string | null
          walks?: number | null
          walks_allowed?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_player_stats_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_stats_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_stats_import_run_id_fkey"
            columns: ["import_run_id"]
            isOneToOne: false
            referencedRelation: "baseball_import_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_stats_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_stats_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_stats_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_player_timeline_events: {
        Row: {
          body: string | null
          confidence: number | null
          created_at: string
          created_by: string | null
          event_type: string
          id: string
          occurred_at: string
          player_id: string
          source_id: string | null
          source_type: string | null
          team_id: string
          title: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          confidence?: number | null
          created_at?: string
          created_by?: string | null
          event_type: string
          id?: string
          occurred_at?: string
          player_id: string
          source_id?: string | null
          source_type?: string | null
          team_id: string
          title: string
          visibility?: string
        }
        Update: {
          body?: string | null
          confidence?: number | null
          created_at?: string
          created_by?: string | null
          event_type?: string
          id?: string
          occurred_at?: string
          player_id?: string
          source_id?: string | null
          source_type?: string | null
          team_id?: string
          title?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_player_timeline_events_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_timeline_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_player_timeline_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_players: {
        Row: {
          about_me: string | null
          act_score: number | null
          arm_strength: number | null
          avatar_url: string | null
          bats: string | null
          city: string | null
          created_at: string | null
          email: string | null
          exit_velo: number | null
          first_name: string | null
          gpa: number | null
          grad_year: number | null
          has_video: boolean | null
          height_feet: number | null
          height_inches: number | null
          high_school_city: string | null
          high_school_name: string | null
          high_school_state: string | null
          id: string
          instagram: string | null
          last_name: string | null
          onboarding_completed: boolean | null
          phone: string | null
          pitch_velo: number | null
          player_type: Database["public"]["Enums"]["baseball_player_type"]
          pop_time: number | null
          primary_position: string | null
          profile_completion_percent: number | null
          recruiting_activated: boolean | null
          recruiting_activated_at: string | null
          sat_score: number | null
          secondary_position: string | null
          sixty_time: number | null
          state: string | null
          throws: string | null
          twitter: string | null
          updated_at: string | null
          user_id: string
          weight_lbs: number | null
        }
        ComputedFields: never
        Insert: {
          about_me?: string | null
          act_score?: number | null
          arm_strength?: number | null
          avatar_url?: string | null
          bats?: string | null
          city?: string | null
          created_at?: string | null
          email?: string | null
          exit_velo?: number | null
          first_name?: string | null
          gpa?: number | null
          grad_year?: number | null
          has_video?: boolean | null
          height_feet?: number | null
          height_inches?: number | null
          high_school_city?: string | null
          high_school_name?: string | null
          high_school_state?: string | null
          id?: string
          instagram?: string | null
          last_name?: string | null
          onboarding_completed?: boolean | null
          phone?: string | null
          pitch_velo?: number | null
          player_type: Database["public"]["Enums"]["baseball_player_type"]
          pop_time?: number | null
          primary_position?: string | null
          profile_completion_percent?: number | null
          recruiting_activated?: boolean | null
          recruiting_activated_at?: string | null
          sat_score?: number | null
          secondary_position?: string | null
          sixty_time?: number | null
          state?: string | null
          throws?: string | null
          twitter?: string | null
          updated_at?: string | null
          user_id: string
          weight_lbs?: number | null
        }
        Update: {
          about_me?: string | null
          act_score?: number | null
          arm_strength?: number | null
          avatar_url?: string | null
          bats?: string | null
          city?: string | null
          created_at?: string | null
          email?: string | null
          exit_velo?: number | null
          first_name?: string | null
          gpa?: number | null
          grad_year?: number | null
          has_video?: boolean | null
          height_feet?: number | null
          height_inches?: number | null
          high_school_city?: string | null
          high_school_name?: string | null
          high_school_state?: string | null
          id?: string
          instagram?: string | null
          last_name?: string | null
          onboarding_completed?: boolean | null
          phone?: string | null
          pitch_velo?: number | null
          player_type?: Database["public"]["Enums"]["baseball_player_type"]
          pop_time?: number | null
          primary_position?: string | null
          profile_completion_percent?: number | null
          recruiting_activated?: boolean | null
          recruiting_activated_at?: string | null
          sat_score?: number | null
          secondary_position?: string | null
          sixty_time?: number | null
          state?: string | null
          throws?: string | null
          twitter?: string | null
          updated_at?: string | null
          user_id?: string
          weight_lbs?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_players_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_postgame_review_items: {
        Row: {
          action_label: string | null
          action_type: string
          body: string | null
          category: string
          confidence: number | null
          created_at: string
          dedupe_key: string | null
          detail: string | null
          disposition: string
          id: string
          item_kind: string | null
          item_type: string
          owner_role: string | null
          player_id: string | null
          player_visible: boolean
          priority: string
          review_id: string
          signal_source: string | null
          source_refs: NonNullable<Json>
          team_id: string
          timeline_event_id: string | null
          title: string | null
          updated_at: string | null
          visibility: string
        }
        ComputedFields: never
        Insert: {
          action_label?: string | null
          action_type?: string
          body?: string | null
          category?: string
          confidence?: number | null
          created_at?: string
          dedupe_key?: string | null
          detail?: string | null
          disposition?: string
          id?: string
          item_kind?: string | null
          item_type?: string
          owner_role?: string | null
          player_id?: string | null
          player_visible?: boolean
          priority?: string
          review_id: string
          signal_source?: string | null
          source_refs?: NonNullable<Json>
          team_id: string
          timeline_event_id?: string | null
          title?: string | null
          updated_at?: string | null
          visibility?: string
        }
        Update: {
          action_label?: string | null
          action_type?: string
          body?: string | null
          category?: string
          confidence?: number | null
          created_at?: string
          dedupe_key?: string | null
          detail?: string | null
          disposition?: string
          id?: string
          item_kind?: string | null
          item_type?: string
          owner_role?: string | null
          player_id?: string | null
          player_visible?: boolean
          priority?: string
          review_id?: string
          signal_source?: string | null
          source_refs?: NonNullable<Json>
          team_id?: string
          timeline_event_id?: string | null
          title?: string | null
          updated_at?: string | null
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_postgame_review_items_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_postgame_review_items_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "baseball_postgame_reviews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_postgame_review_items_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_postgame_review_items_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_postgame_review_items_timeline_event_id_fkey"
            columns: ["timeline_event_id"]
            isOneToOne: false
            referencedRelation: "baseball_player_timeline_events"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_postgame_reviews: {
        Row: {
          batting_lines_n: number
          coach_id: string | null
          confidence: number | null
          created_at: string
          created_by_coach_id: string | null
          disposition: string
          expires_at: string | null
          game_id: string
          generated_at: string
          generated_by_model: string | null
          id: string
          import_warnings: NonNullable<Json>
          notes: string | null
          overall_grade: string | null
          pitching_lines_n: number
          source_status: string
          status: string
          summary: string | null
          team_id: string
          title: string | null
          updated_at: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          batting_lines_n?: number
          coach_id?: string | null
          confidence?: number | null
          created_at?: string
          created_by_coach_id?: string | null
          disposition?: string
          expires_at?: string | null
          game_id: string
          generated_at?: string
          generated_by_model?: string | null
          id?: string
          import_warnings?: NonNullable<Json>
          notes?: string | null
          overall_grade?: string | null
          pitching_lines_n?: number
          source_status?: string
          status?: string
          summary?: string | null
          team_id: string
          title?: string | null
          updated_at?: string
          visibility?: string
        }
        Update: {
          batting_lines_n?: number
          coach_id?: string | null
          confidence?: number | null
          created_at?: string
          created_by_coach_id?: string | null
          disposition?: string
          expires_at?: string | null
          game_id?: string
          generated_at?: string
          generated_by_model?: string | null
          id?: string
          import_warnings?: NonNullable<Json>
          notes?: string | null
          overall_grade?: string | null
          pitching_lines_n?: number
          source_status?: string
          status?: string
          summary?: string | null
          team_id?: string
          title?: string | null
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_postgame_reviews_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_postgame_reviews_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_postgame_reviews_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_postgame_reviews_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_postgame_reviews_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "baseball_games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_postgame_reviews_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_postgame_reviews_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_practice_attendance: {
        Row: {
          created_at: string
          id: string
          player_id: string
          practice_id: string
          reason: string | null
          status: string
          team_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          player_id: string
          practice_id: string
          reason?: string | null
          status: string
          team_id: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          player_id?: string
          practice_id?: string
          reason?: string | null
          status?: string
          team_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_practice_attendance_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_attendance_practice_id_fkey"
            columns: ["practice_id"]
            isOneToOne: false
            referencedRelation: "baseball_practices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_attendance_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_attendance_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_practice_block_objectives: {
        Row: {
          block_id: string
          created_at: string
          focus_area: string | null
          id: string
          objective: string
          order_index: number
          player_group_ids: string[] | null
          team_id: string
        }
        ComputedFields: never
        Insert: {
          block_id: string
          created_at?: string
          focus_area?: string | null
          id?: string
          objective: string
          order_index?: number
          player_group_ids?: string[] | null
          team_id: string
        }
        Update: {
          block_id?: string
          created_at?: string
          focus_area?: string | null
          id?: string
          objective?: string
          order_index?: number
          player_group_ids?: string[] | null
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_practice_block_objectives_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "baseball_practice_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_block_objectives_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_block_objectives_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_practice_blocks: {
        Row: {
          activity: string
          actual_duration_minutes: number | null
          coach_owner_id: string | null
          completion_notes: string | null
          completion_status: string
          created_at: string
          description: string | null
          duration_min: number
          equipment: string | null
          group_label: string | null
          id: string
          is_measured: boolean
          location: string | null
          measurement_target: string | null
          practice_id: string
          quality_grade: string | null
          reps_completed: number | null
          source_insight_id: string | null
          source_postgame_item_id: string | null
          source_reason: string | null
          source_signal_id: string | null
          start_offset_min: number
          station_type: string | null
          target_group_ids: string[] | null
          team_id: string
          updated_at: string | null
          visibility: string
        }
        ComputedFields: never
        Insert: {
          activity: string
          actual_duration_minutes?: number | null
          coach_owner_id?: string | null
          completion_notes?: string | null
          completion_status?: string
          created_at?: string
          description?: string | null
          duration_min: number
          equipment?: string | null
          group_label?: string | null
          id?: string
          is_measured?: boolean
          location?: string | null
          measurement_target?: string | null
          practice_id: string
          quality_grade?: string | null
          reps_completed?: number | null
          source_insight_id?: string | null
          source_postgame_item_id?: string | null
          source_reason?: string | null
          source_signal_id?: string | null
          start_offset_min: number
          station_type?: string | null
          target_group_ids?: string[] | null
          team_id: string
          updated_at?: string | null
          visibility?: string
        }
        Update: {
          activity?: string
          actual_duration_minutes?: number | null
          coach_owner_id?: string | null
          completion_notes?: string | null
          completion_status?: string
          created_at?: string
          description?: string | null
          duration_min?: number
          equipment?: string | null
          group_label?: string | null
          id?: string
          is_measured?: boolean
          location?: string | null
          measurement_target?: string | null
          practice_id?: string
          quality_grade?: string | null
          reps_completed?: number | null
          source_insight_id?: string | null
          source_postgame_item_id?: string | null
          source_reason?: string | null
          source_signal_id?: string | null
          start_offset_min?: number
          station_type?: string | null
          target_group_ids?: string[] | null
          team_id?: string
          updated_at?: string | null
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_practice_blocks_coach_owner_id_fkey"
            columns: ["coach_owner_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_blocks_coach_owner_id_fkey"
            columns: ["coach_owner_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_blocks_practice_id_fkey"
            columns: ["practice_id"]
            isOneToOne: false
            referencedRelation: "baseball_practices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_blocks_source_postgame_item_id_fkey"
            columns: ["source_postgame_item_id"]
            isOneToOne: false
            referencedRelation: "baseball_postgame_review_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_blocks_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_blocks_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_practice_effectiveness_reviews: {
        Row: {
          after_scope: string
          block_id: string | null
          conclusion: string | null
          confidence: number | null
          confidence_tier: string
          confounders: NonNullable<Json>
          created_at: string
          dedupe_key: string | null
          direction: string
          disposition: string
          energy_level: number | null
          expires_at: string | null
          focus_area: string | null
          focus_level: number | null
          generated_at: string
          generated_by: string | null
          generated_by_model: string | null
          id: string
          linked_signal_ids: string[]
          metric_after: number | null
          metric_before: number | null
          metric_id: string | null
          notes: string | null
          objective_completion_pct: number | null
          objective_id: string | null
          overall_grade: string | null
          player_ids: string[]
          practice_id: string
          recommended_next_action: Json | null
          reps_quality: number | null
          reviewed_at: string
          reviewed_by_coach_id: string | null
          sample_after: number
          sample_before: number
          signal_raised: boolean
          source_refs: NonNullable<Json>
          team_id: string
          updated_at: string
          verdict: string | null
          visibility: string
          window_after_days: number
          window_before_days: number
        }
        ComputedFields: never
        Insert: {
          after_scope?: string
          block_id?: string | null
          conclusion?: string | null
          confidence?: number | null
          confidence_tier?: string
          confounders?: NonNullable<Json>
          created_at?: string
          dedupe_key?: string | null
          direction?: string
          disposition?: string
          energy_level?: number | null
          expires_at?: string | null
          focus_area?: string | null
          focus_level?: number | null
          generated_at?: string
          generated_by?: string | null
          generated_by_model?: string | null
          id?: string
          linked_signal_ids?: string[]
          metric_after?: number | null
          metric_before?: number | null
          metric_id?: string | null
          notes?: string | null
          objective_completion_pct?: number | null
          objective_id?: string | null
          overall_grade?: string | null
          player_ids?: string[]
          practice_id: string
          recommended_next_action?: Json | null
          reps_quality?: number | null
          reviewed_at?: string
          reviewed_by_coach_id?: string | null
          sample_after?: number
          sample_before?: number
          signal_raised?: boolean
          source_refs?: NonNullable<Json>
          team_id: string
          updated_at?: string
          verdict?: string | null
          visibility?: string
          window_after_days?: number
          window_before_days?: number
        }
        Update: {
          after_scope?: string
          block_id?: string | null
          conclusion?: string | null
          confidence?: number | null
          confidence_tier?: string
          confounders?: NonNullable<Json>
          created_at?: string
          dedupe_key?: string | null
          direction?: string
          disposition?: string
          energy_level?: number | null
          expires_at?: string | null
          focus_area?: string | null
          focus_level?: number | null
          generated_at?: string
          generated_by?: string | null
          generated_by_model?: string | null
          id?: string
          linked_signal_ids?: string[]
          metric_after?: number | null
          metric_before?: number | null
          metric_id?: string | null
          notes?: string | null
          objective_completion_pct?: number | null
          objective_id?: string | null
          overall_grade?: string | null
          player_ids?: string[]
          practice_id?: string
          recommended_next_action?: Json | null
          reps_quality?: number | null
          reviewed_at?: string
          reviewed_by_coach_id?: string | null
          sample_after?: number
          sample_before?: number
          signal_raised?: boolean
          source_refs?: NonNullable<Json>
          team_id?: string
          updated_at?: string
          verdict?: string | null
          visibility?: string
          window_after_days?: number
          window_before_days?: number
        }
        Relationships: [
          {
            foreignKeyName: "baseball_practice_effectiveness_revie_reviewed_by_coach_id_fkey"
            columns: ["reviewed_by_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_effectiveness_revie_reviewed_by_coach_id_fkey"
            columns: ["reviewed_by_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_effectiveness_reviews_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "baseball_practice_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_effectiveness_reviews_objective_id_fkey"
            columns: ["objective_id"]
            isOneToOne: false
            referencedRelation: "baseball_practice_block_objectives"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_effectiveness_reviews_practice_id_fkey"
            columns: ["practice_id"]
            isOneToOne: false
            referencedRelation: "baseball_practices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_effectiveness_reviews_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_effectiveness_reviews_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_practice_lineup_slots: {
        Row: {
          batting_order: number | null
          created_at: string
          id: string
          notes: string | null
          player_id: string
          position: string | null
          scrimmage_id: string
          side: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          batting_order?: number | null
          created_at?: string
          id?: string
          notes?: string | null
          player_id: string
          position?: string | null
          scrimmage_id: string
          side?: string
          team_id: string
        }
        Update: {
          batting_order?: number | null
          created_at?: string
          id?: string
          notes?: string | null
          player_id?: string
          position?: string | null
          scrimmage_id?: string
          side?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_practice_lineup_slots_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_lineup_slots_scrimmage_id_fkey"
            columns: ["scrimmage_id"]
            isOneToOne: false
            referencedRelation: "baseball_practice_scrimmages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_lineup_slots_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_lineup_slots_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_practice_scrimmages: {
        Row: {
          block_id: string | null
          blue_score: number | null
          completed_at: string | null
          created_at: string
          format: string
          id: string
          innings_planned: number | null
          innings_played: number | null
          notes: string | null
          practice_id: string
          result_note: string | null
          status: string
          team_id: string
          title: string | null
          updated_at: string
          white_score: number | null
        }
        ComputedFields: never
        Insert: {
          block_id?: string | null
          blue_score?: number | null
          completed_at?: string | null
          created_at?: string
          format?: string
          id?: string
          innings_planned?: number | null
          innings_played?: number | null
          notes?: string | null
          practice_id: string
          result_note?: string | null
          status?: string
          team_id: string
          title?: string | null
          updated_at?: string
          white_score?: number | null
        }
        Update: {
          block_id?: string | null
          blue_score?: number | null
          completed_at?: string | null
          created_at?: string
          format?: string
          id?: string
          innings_planned?: number | null
          innings_played?: number | null
          notes?: string | null
          practice_id?: string
          result_note?: string | null
          status?: string
          team_id?: string
          title?: string | null
          updated_at?: string
          white_score?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_practice_scrimmages_block_id_fkey"
            columns: ["block_id"]
            isOneToOne: false
            referencedRelation: "baseball_practice_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_scrimmages_practice_id_fkey"
            columns: ["practice_id"]
            isOneToOne: false
            referencedRelation: "baseball_practices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_scrimmages_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practice_scrimmages_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_practices: {
        Row: {
          created_at: string
          event_id: string | null
          focus: string | null
          id: string
          is_backlog: boolean
          published_at: string | null
          status: string
          team_id: string
          title: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id?: string | null
          focus?: string | null
          id?: string
          is_backlog?: boolean
          published_at?: string | null
          status?: string
          team_id: string
          title: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string
          event_id?: string | null
          focus?: string | null
          id?: string
          is_backlog?: boolean
          published_at?: string | null
          status?: string
          team_id?: string
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_practices_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "baseball_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practices_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_practices_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_program_settings: {
        Row: {
          academics_module_enabled: boolean
          ai_academic_privacy_guardrail: boolean
          ai_confidence_threshold: number
          ai_enabled: boolean
          ai_medical_guardrail: boolean
          ai_player_visible_enabled: boolean
          ai_require_source_refs: boolean
          ai_require_staff_approval: boolean
          ai_staff_enabled: boolean
          ai_stale_after_days: number
          announcement_tone: string
          appearance_theme: string
          audit_retention_days: number
          brand_accent: string | null
          created_at: string
          default_task_priority: string
          default_visibility: string
          demo_mode_enabled: boolean
          guardian_access_enabled: boolean
          guardian_can_view_announcements: boolean
          guardian_can_view_schedule: boolean
          guardian_can_view_travel: boolean
          id: string
          import_retention_days: number | null
          max_roster_size: number | null
          notification_defaults: NonNullable<Json>
          performance_module_depth: string
          player_visible_ai_enabled: boolean
          players_can_edit_profile: boolean
          players_can_edit_public_profile: boolean
          players_can_see_ai_summaries: boolean
          players_can_self_join: boolean
          players_can_self_log_lift: boolean
          players_can_self_report_availability: boolean
          players_can_upload_video: boolean
          players_can_view_team_stats: boolean
          players_require_invite: boolean
          public_profiles_enabled: boolean
          quiet_hours_end: string | null
          quiet_hours_start: string | null
          recruiting_active: boolean
          recruiting_exposure_enabled: boolean
          require_coach_review: boolean
          required_document_categories: string[]
          scout_access_enabled: boolean
          scout_can_export: boolean
          scout_packet_visibility: string
          scout_show_unverified_metrics: boolean
          season_archive_policy: string
          team_id: string
          travel_module_enabled: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          academics_module_enabled?: boolean
          ai_academic_privacy_guardrail?: boolean
          ai_confidence_threshold?: number
          ai_enabled?: boolean
          ai_medical_guardrail?: boolean
          ai_player_visible_enabled?: boolean
          ai_require_source_refs?: boolean
          ai_require_staff_approval?: boolean
          ai_staff_enabled?: boolean
          ai_stale_after_days?: number
          announcement_tone?: string
          appearance_theme?: string
          audit_retention_days?: number
          brand_accent?: string | null
          created_at?: string
          default_task_priority?: string
          default_visibility?: string
          demo_mode_enabled?: boolean
          guardian_access_enabled?: boolean
          guardian_can_view_announcements?: boolean
          guardian_can_view_schedule?: boolean
          guardian_can_view_travel?: boolean
          id?: string
          import_retention_days?: number | null
          max_roster_size?: number | null
          notification_defaults?: NonNullable<Json>
          performance_module_depth?: string
          player_visible_ai_enabled?: boolean
          players_can_edit_profile?: boolean
          players_can_edit_public_profile?: boolean
          players_can_see_ai_summaries?: boolean
          players_can_self_join?: boolean
          players_can_self_log_lift?: boolean
          players_can_self_report_availability?: boolean
          players_can_upload_video?: boolean
          players_can_view_team_stats?: boolean
          players_require_invite?: boolean
          public_profiles_enabled?: boolean
          quiet_hours_end?: string | null
          quiet_hours_start?: string | null
          recruiting_active?: boolean
          recruiting_exposure_enabled?: boolean
          require_coach_review?: boolean
          required_document_categories?: string[]
          scout_access_enabled?: boolean
          scout_can_export?: boolean
          scout_packet_visibility?: string
          scout_show_unverified_metrics?: boolean
          season_archive_policy?: string
          team_id: string
          travel_module_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          academics_module_enabled?: boolean
          ai_academic_privacy_guardrail?: boolean
          ai_confidence_threshold?: number
          ai_enabled?: boolean
          ai_medical_guardrail?: boolean
          ai_player_visible_enabled?: boolean
          ai_require_source_refs?: boolean
          ai_require_staff_approval?: boolean
          ai_staff_enabled?: boolean
          ai_stale_after_days?: number
          announcement_tone?: string
          appearance_theme?: string
          audit_retention_days?: number
          brand_accent?: string | null
          created_at?: string
          default_task_priority?: string
          default_visibility?: string
          demo_mode_enabled?: boolean
          guardian_access_enabled?: boolean
          guardian_can_view_announcements?: boolean
          guardian_can_view_schedule?: boolean
          guardian_can_view_travel?: boolean
          id?: string
          import_retention_days?: number | null
          max_roster_size?: number | null
          notification_defaults?: NonNullable<Json>
          performance_module_depth?: string
          player_visible_ai_enabled?: boolean
          players_can_edit_profile?: boolean
          players_can_edit_public_profile?: boolean
          players_can_see_ai_summaries?: boolean
          players_can_self_join?: boolean
          players_can_self_log_lift?: boolean
          players_can_self_report_availability?: boolean
          players_can_upload_video?: boolean
          players_can_view_team_stats?: boolean
          players_require_invite?: boolean
          public_profiles_enabled?: boolean
          quiet_hours_end?: string | null
          quiet_hours_start?: string | null
          recruiting_active?: boolean
          recruiting_exposure_enabled?: boolean
          require_coach_review?: boolean
          required_document_categories?: string[]
          scout_access_enabled?: boolean
          scout_can_export?: boolean
          scout_packet_visibility?: string
          scout_show_unverified_metrics?: boolean
          season_archive_policy?: string
          team_id?: string
          travel_module_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_program_settings_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: true
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_program_settings_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: true
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_program_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_program_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_recruiting_interests: {
        Row: {
          created_at: string | null
          id: string
          interest_level: string | null
          notes: string | null
          organization_id: string
          player_id: string
          status: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          interest_level?: string | null
          notes?: string | null
          organization_id: string
          player_id: string
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          interest_level?: string | null
          notes?: string | null
          organization_id?: string
          player_id?: string
          status?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_recruiting_interests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_recruiting_interests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_recruiting_interests_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_seasons: {
        Row: {
          created_at: string
          created_by_coach_id: string | null
          end_date: string | null
          id: string
          lifting_enabled: boolean
          phase: string
          public_profiles_enabled: boolean
          recruiting_enabled: boolean
          season_name: string | null
          season_year: number
          start_date: string | null
          status: string
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_coach_id?: string | null
          end_date?: string | null
          id?: string
          lifting_enabled?: boolean
          phase?: string
          public_profiles_enabled?: boolean
          recruiting_enabled?: boolean
          season_name?: string | null
          season_year: number
          start_date?: string | null
          status?: string
          team_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by_coach_id?: string | null
          end_date?: string | null
          id?: string
          lifting_enabled?: boolean
          phase?: string
          public_profiles_enabled?: boolean
          recruiting_enabled?: boolean
          season_name?: string | null
          season_year?: number
          start_date?: string | null
          status?: string
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_seasons_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_seasons_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_seasons_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_seasons_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_settings_audit_log: {
        Row: {
          actor_coach_id: string | null
          actor_user_id: string | null
          after_value: Json | null
          before_value: Json | null
          changed_by: string | null
          created_at: string
          event_type: string | null
          id: string
          new_value: Json | null
          old_value: Json | null
          setting_key: string | null
          summary: string | null
          team_id: string
        }
        ComputedFields: never
        Insert: {
          actor_coach_id?: string | null
          actor_user_id?: string | null
          after_value?: Json | null
          before_value?: Json | null
          changed_by?: string | null
          created_at?: string
          event_type?: string | null
          id?: string
          new_value?: Json | null
          old_value?: Json | null
          setting_key?: string | null
          summary?: string | null
          team_id: string
        }
        Update: {
          actor_coach_id?: string | null
          actor_user_id?: string | null
          after_value?: Json | null
          before_value?: Json | null
          changed_by?: string | null
          created_at?: string
          event_type?: string | null
          id?: string
          new_value?: Json | null
          old_value?: Json | null
          setting_key?: string | null
          summary?: string | null
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_settings_audit_log_actor_coach_id_fkey"
            columns: ["actor_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_settings_audit_log_actor_coach_id_fkey"
            columns: ["actor_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_settings_audit_log_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_settings_audit_log_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_signals: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          body: string | null
          category: string
          confidence: number | null
          created_at: string
          created_by: string | null
          dedupe_key: string | null
          disposition: string
          event_id: string | null
          evidence: string | null
          expires_at: string | null
          feedback: string | null
          generated_by: string | null
          id: string
          owner_coach_id: string | null
          player_id: string | null
          recommended_action_label: string | null
          recommended_action_type: string | null
          recommended_owner_role: string | null
          resolved_at: string | null
          sample_n: number | null
          severity: string
          signal_type: string
          source_kind: string
          source_refs: NonNullable<Json>
          status: string
          team_id: string
          title: string
          updated_at: string
          visibility: string
          why_it_matters: string | null
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          body?: string | null
          category?: string
          confidence?: number | null
          created_at?: string
          created_by?: string | null
          dedupe_key?: string | null
          disposition?: string
          event_id?: string | null
          evidence?: string | null
          expires_at?: string | null
          feedback?: string | null
          generated_by?: string | null
          id?: string
          owner_coach_id?: string | null
          player_id?: string | null
          recommended_action_label?: string | null
          recommended_action_type?: string | null
          recommended_owner_role?: string | null
          resolved_at?: string | null
          sample_n?: number | null
          severity?: string
          signal_type: string
          source_kind?: string
          source_refs?: NonNullable<Json>
          status?: string
          team_id: string
          title: string
          updated_at?: string
          visibility?: string
          why_it_matters?: string | null
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          body?: string | null
          category?: string
          confidence?: number | null
          created_at?: string
          created_by?: string | null
          dedupe_key?: string | null
          disposition?: string
          event_id?: string | null
          evidence?: string | null
          expires_at?: string | null
          feedback?: string | null
          generated_by?: string | null
          id?: string
          owner_coach_id?: string | null
          player_id?: string | null
          recommended_action_label?: string | null
          recommended_action_type?: string | null
          recommended_owner_role?: string | null
          resolved_at?: string | null
          sample_n?: number | null
          severity?: string
          signal_type?: string
          source_kind?: string
          source_refs?: NonNullable<Json>
          status?: string
          team_id?: string
          title?: string
          updated_at?: string
          visibility?: string
          why_it_matters?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_signals_owner_coach_id_fkey"
            columns: ["owner_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_signals_owner_coach_id_fkey"
            columns: ["owner_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_signals_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_signals_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_signals_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_staff_audit_events: {
        Row: {
          actor_coach_id: string | null
          coach_id: string | null
          created_at: string
          detail: NonNullable<Json>
          event_type: string
          id: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          actor_coach_id?: string | null
          coach_id?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          event_type?: string
          id?: string
          team_id: string
        }
        Update: {
          actor_coach_id?: string | null
          coach_id?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          event_type?: string
          id?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_staff_audit_events_actor_coach_id_fkey"
            columns: ["actor_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_staff_audit_events_actor_coach_id_fkey"
            columns: ["actor_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_staff_audit_events_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_staff_audit_events_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_staff_audit_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_staff_audit_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_staff_invitations: {
        Row: {
          accepted_at: string | null
          accepted_by_user_id: string | null
          capabilities: NonNullable<Json>
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          invited_by_coach_id: string | null
          invitee_name: string | null
          message: string | null
          role: string | null
          status: string
          team_id: string
          token: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by_user_id?: string | null
          capabilities?: NonNullable<Json>
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          invited_by_coach_id?: string | null
          invitee_name?: string | null
          message?: string | null
          role?: string | null
          status?: string
          team_id: string
          token?: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by_user_id?: string | null
          capabilities?: NonNullable<Json>
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          invited_by_coach_id?: string | null
          invitee_name?: string | null
          message?: string | null
          role?: string | null
          status?: string
          team_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_staff_invitations_invited_by_coach_id_fkey"
            columns: ["invited_by_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_staff_invitations_invited_by_coach_id_fkey"
            columns: ["invited_by_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_staff_invitations_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_staff_invitations_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_staff_invitations_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_staff_invitations_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_stat_sources: {
        Row: {
          ai_can_use: boolean
          config_json: NonNullable<Json>
          created_at: string
          created_by: string | null
          default_visibility: string
          expected_cadence_days: number | null
          external_id_namespace: string | null
          field_mapping_profile: Json | null
          id: string
          is_active: boolean
          is_enabled: boolean
          name: string | null
          requires_review: boolean
          source_category: string | null
          source_key: string | null
          source_name: string
          source_type: string
          team_id: string
          trust_level: string
          trust_tier: string
        }
        ComputedFields: never
        Insert: {
          ai_can_use?: boolean
          config_json?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          default_visibility?: string
          expected_cadence_days?: number | null
          external_id_namespace?: string | null
          field_mapping_profile?: Json | null
          id?: string
          is_active?: boolean
          is_enabled?: boolean
          name?: string | null
          requires_review?: boolean
          source_category?: string | null
          source_key?: string | null
          source_name: string
          source_type?: string
          team_id: string
          trust_level?: string
          trust_tier?: string
        }
        Update: {
          ai_can_use?: boolean
          config_json?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          default_visibility?: string
          expected_cadence_days?: number | null
          external_id_namespace?: string | null
          field_mapping_profile?: Json | null
          id?: string
          is_active?: boolean
          is_enabled?: boolean
          name?: string | null
          requires_review?: boolean
          source_category?: string | null
          source_key?: string | null
          source_name?: string
          source_type?: string
          team_id?: string
          trust_level?: string
          trust_tier?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_stat_sources_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_stat_sources_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_stat_uploads: {
        Row: {
          coach_id: string | null
          completed_at: string | null
          created_at: string | null
          error_message: string | null
          file_url: string | null
          filename: string
          id: string
          import_run_id: string | null
          mapping_config: Json | null
          match_confidence: number | null
          matched_rows: number | null
          processed_count: number | null
          row_count: number | null
          session_date: string | null
          session_name: string | null
          source_id: string | null
          stat_type: string | null
          status: string | null
          team_id: string
          total_rows: number | null
          unmatched_data: Json | null
          unmatched_rows: number | null
        }
        ComputedFields: never
        Insert: {
          coach_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          error_message?: string | null
          file_url?: string | null
          filename: string
          id?: string
          import_run_id?: string | null
          mapping_config?: Json | null
          match_confidence?: number | null
          matched_rows?: number | null
          processed_count?: number | null
          row_count?: number | null
          session_date?: string | null
          session_name?: string | null
          source_id?: string | null
          stat_type?: string | null
          status?: string | null
          team_id: string
          total_rows?: number | null
          unmatched_data?: Json | null
          unmatched_rows?: number | null
        }
        Update: {
          coach_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          error_message?: string | null
          file_url?: string | null
          filename?: string
          id?: string
          import_run_id?: string | null
          mapping_config?: Json | null
          match_confidence?: number | null
          matched_rows?: number | null
          processed_count?: number | null
          row_count?: number | null
          session_date?: string | null
          session_name?: string | null
          source_id?: string | null
          stat_type?: string | null
          status?: string | null
          team_id?: string
          total_rows?: number | null
          unmatched_data?: Json | null
          unmatched_rows?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_stat_uploads_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_stat_uploads_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_stat_uploads_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_stat_uploads_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_stat_visual_views: {
        Row: {
          config_json: NonNullable<Json>
          created_at: string
          created_by_coach_id: string | null
          id: string
          is_pinned: boolean
          is_template: boolean
          period_type: string
          player_id: string | null
          stat_keys: string[]
          team_id: string
          updated_at: string
          view_name: string
          view_type: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          config_json?: NonNullable<Json>
          created_at?: string
          created_by_coach_id?: string | null
          id?: string
          is_pinned?: boolean
          is_template?: boolean
          period_type?: string
          player_id?: string | null
          stat_keys?: string[]
          team_id: string
          updated_at?: string
          view_name: string
          view_type?: string
          visibility?: string
        }
        Update: {
          config_json?: NonNullable<Json>
          created_at?: string
          created_by_coach_id?: string | null
          id?: string
          is_pinned?: boolean
          is_template?: boolean
          period_type?: string
          player_id?: string | null
          stat_keys?: string[]
          team_id?: string
          updated_at?: string
          view_name?: string
          view_type?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_stat_visual_views_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_stat_visual_views_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_stat_visual_views_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_stat_visual_views_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_stat_visual_views_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_swing_events: {
        Row: {
          attack_angle: number | null
          bat_speed: number | null
          chase_swing: boolean
          connection_at_impact: number | null
          connection_score: number | null
          contact_point: string | null
          contact_rate: number | null
          created_at: string
          data_context: string
          early_connection: number | null
          external_swing_id: string | null
          game_id: string | null
          id: string
          impact_momentum: number | null
          import_run_id: string | null
          max_acceleration: number | null
          max_barrel_speed: number | null
          measured_at: string | null
          on_plane_efficiency: number | null
          pa_id: string | null
          peak_hand_speed: number | null
          pitch_event_id: string | null
          player_id: string
          power_score: number | null
          rotational_acceleration: number | null
          source_id: string | null
          source_refs: NonNullable<Json>
          superseded_at: string | null
          superseded_by_run_id: string | null
          team_id: string
          time_to_contact: number | null
          trust_tier: string
          vertical_bat_angle: number | null
          visibility: string
        }
        ComputedFields: never
        Insert: {
          attack_angle?: number | null
          bat_speed?: number | null
          chase_swing?: boolean
          connection_at_impact?: number | null
          connection_score?: number | null
          contact_point?: string | null
          contact_rate?: number | null
          created_at?: string
          data_context?: string
          early_connection?: number | null
          external_swing_id?: string | null
          game_id?: string | null
          id?: string
          impact_momentum?: number | null
          import_run_id?: string | null
          max_acceleration?: number | null
          max_barrel_speed?: number | null
          measured_at?: string | null
          on_plane_efficiency?: number | null
          pa_id?: string | null
          peak_hand_speed?: number | null
          pitch_event_id?: string | null
          player_id: string
          power_score?: number | null
          rotational_acceleration?: number | null
          source_id?: string | null
          source_refs?: NonNullable<Json>
          superseded_at?: string | null
          superseded_by_run_id?: string | null
          team_id: string
          time_to_contact?: number | null
          trust_tier?: string
          vertical_bat_angle?: number | null
          visibility?: string
        }
        Update: {
          attack_angle?: number | null
          bat_speed?: number | null
          chase_swing?: boolean
          connection_at_impact?: number | null
          connection_score?: number | null
          contact_point?: string | null
          contact_rate?: number | null
          created_at?: string
          data_context?: string
          early_connection?: number | null
          external_swing_id?: string | null
          game_id?: string | null
          id?: string
          impact_momentum?: number | null
          import_run_id?: string | null
          max_acceleration?: number | null
          max_barrel_speed?: number | null
          measured_at?: string | null
          on_plane_efficiency?: number | null
          pa_id?: string | null
          peak_hand_speed?: number | null
          pitch_event_id?: string | null
          player_id?: string
          power_score?: number | null
          rotational_acceleration?: number | null
          source_id?: string | null
          source_refs?: NonNullable<Json>
          superseded_at?: string | null
          superseded_by_run_id?: string | null
          team_id?: string
          time_to_contact?: number | null
          trust_tier?: string
          vertical_bat_angle?: number | null
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_swing_events_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "baseball_games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_swing_events_import_run_id_fkey"
            columns: ["import_run_id"]
            isOneToOne: false
            referencedRelation: "baseball_import_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_swing_events_pa_id_fkey"
            columns: ["pa_id"]
            isOneToOne: false
            referencedRelation: "baseball_plate_appearances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_swing_events_pitch_event_id_fkey"
            columns: ["pitch_event_id"]
            isOneToOne: false
            referencedRelation: "baseball_pitch_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_swing_events_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_swing_events_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "baseball_stat_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_swing_events_superseded_by_run_id_fkey"
            columns: ["superseded_by_run_id"]
            isOneToOne: false
            referencedRelation: "baseball_import_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_swing_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_swing_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_task_assignments: {
        Row: {
          completed_at: string | null
          id: string
          notes: string | null
          player_id: string
          status: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          id?: string
          notes?: string | null
          player_id: string
          status?: string
          task_id: string
        }
        Update: {
          completed_at?: string | null
          id?: string
          notes?: string | null
          player_id?: string
          status?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_task_assignments_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_task_assignments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "baseball_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_task_templates: {
        Row: {
          category: string | null
          created_at: string | null
          created_by_id: string | null
          description: string | null
          id: string
          team_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string | null
          created_by_id?: string | null
          description?: string | null
          id?: string
          team_id: string
          title: string
        }
        Update: {
          category?: string | null
          created_at?: string | null
          created_by_id?: string | null
          description?: string | null
          id?: string
          team_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_task_templates_created_by_id_fkey"
            columns: ["created_by_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_task_templates_created_by_id_fkey"
            columns: ["created_by_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_task_templates_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_task_templates_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_tasks: {
        Row: {
          category: string | null
          created_at: string | null
          created_by_id: string | null
          description: string | null
          due_date: string | null
          id: string
          is_recurring: boolean | null
          priority: string | null
          recurrence_rule: string | null
          reminder_at: string | null
          reminder_sent: boolean
          status: string
          team_id: string
          title: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string | null
          created_by_id?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          is_recurring?: boolean | null
          priority?: string | null
          recurrence_rule?: string | null
          reminder_at?: string | null
          reminder_sent?: boolean
          status?: string
          team_id: string
          title: string
          updated_at?: string | null
        }
        Update: {
          category?: string | null
          created_at?: string | null
          created_by_id?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          is_recurring?: boolean | null
          priority?: string | null
          recurrence_rule?: string | null
          reminder_at?: string | null
          reminder_sent?: boolean
          status?: string
          team_id?: string
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_tasks_created_by_id_fkey"
            columns: ["created_by_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_tasks_created_by_id_fkey"
            columns: ["created_by_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_tasks_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_tasks_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_team_coach_staff: {
        Row: {
          bio: string | null
          can_export_reports: boolean
          can_invite_staff: boolean
          can_manage_calendar: boolean
          can_manage_documents: boolean
          can_manage_imports: boolean
          can_manage_lifting: boolean
          can_manage_lineups: boolean
          can_manage_practice: boolean
          can_manage_roster: boolean
          can_manage_settings: boolean
          can_manage_stats: boolean
          can_message_players: boolean
          can_message_team: boolean
          can_modify_availability: boolean
          can_view_academics: boolean
          can_view_medical: boolean
          can_view_private_notes: boolean
          can_view_readiness: boolean
          capabilities: NonNullable<Json>
          coach_id: string
          created_at: string | null
          id: string
          is_head_coach: boolean
          is_primary: boolean | null
          phone: string | null
          role: string | null
          scope_group_ids: string[] | null
          scope_player_ids: string[] | null
          status: string
          team_id: string
          title: string | null
          visible_to_players: boolean
        }
        ComputedFields: never
        Insert: {
          bio?: string | null
          can_export_reports?: boolean
          can_invite_staff?: boolean
          can_manage_calendar?: boolean
          can_manage_documents?: boolean
          can_manage_imports?: boolean
          can_manage_lifting?: boolean
          can_manage_lineups?: boolean
          can_manage_practice?: boolean
          can_manage_roster?: boolean
          can_manage_settings?: boolean
          can_manage_stats?: boolean
          can_message_players?: boolean
          can_message_team?: boolean
          can_modify_availability?: boolean
          can_view_academics?: boolean
          can_view_medical?: boolean
          can_view_private_notes?: boolean
          can_view_readiness?: boolean
          capabilities?: NonNullable<Json>
          coach_id: string
          created_at?: string | null
          id?: string
          is_head_coach?: boolean
          is_primary?: boolean | null
          phone?: string | null
          role?: string | null
          scope_group_ids?: string[] | null
          scope_player_ids?: string[] | null
          status?: string
          team_id: string
          title?: string | null
          visible_to_players?: boolean
        }
        Update: {
          bio?: string | null
          can_export_reports?: boolean
          can_invite_staff?: boolean
          can_manage_calendar?: boolean
          can_manage_documents?: boolean
          can_manage_imports?: boolean
          can_manage_lifting?: boolean
          can_manage_lineups?: boolean
          can_manage_practice?: boolean
          can_manage_roster?: boolean
          can_manage_settings?: boolean
          can_manage_stats?: boolean
          can_message_players?: boolean
          can_message_team?: boolean
          can_modify_availability?: boolean
          can_view_academics?: boolean
          can_view_medical?: boolean
          can_view_private_notes?: boolean
          can_view_readiness?: boolean
          capabilities?: NonNullable<Json>
          coach_id?: string
          created_at?: string | null
          id?: string
          is_head_coach?: boolean
          is_primary?: boolean | null
          phone?: string | null
          role?: string | null
          scope_group_ids?: string[] | null
          scope_player_ids?: string[] | null
          status?: string
          team_id?: string
          title?: string | null
          visible_to_players?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "baseball_team_coach_staff_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_team_coach_staff_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_team_coach_staff_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_team_coach_staff_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_team_invitations: {
        Row: {
          code: string
          created_at: string | null
          created_by_coach_id: string
          expires_at: string | null
          id: string
          is_active: boolean | null
          max_uses: number | null
          team_id: string
          updated_at: string | null
          used_count: number | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string | null
          created_by_coach_id: string
          expires_at?: string | null
          id?: string
          is_active?: boolean | null
          max_uses?: number | null
          team_id: string
          updated_at?: string | null
          used_count?: number | null
        }
        Update: {
          code?: string
          created_at?: string | null
          created_by_coach_id?: string
          expires_at?: string | null
          id?: string
          is_active?: boolean | null
          max_uses?: number | null
          team_id?: string
          updated_at?: string | null
          used_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_team_invitations_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_team_invitations_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_team_invitations_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_team_invitations_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_team_lineups: {
        Row: {
          created_at: string | null
          created_by_coach_id: string | null
          id: string
          name: string
          team_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by_coach_id?: string | null
          id?: string
          name: string
          team_id: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          created_by_coach_id?: string | null
          id?: string
          name?: string
          team_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_team_lineups_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_team_lineups_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_team_lineups_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_team_lineups_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_team_members: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string | null
          id: string
          jersey_number: number | null
          joined_at: string | null
          player_id: string
          position: string | null
          status: Database["public"]["Enums"]["team_member_status"] | null
          team_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string | null
          id?: string
          jersey_number?: number | null
          joined_at?: string | null
          player_id: string
          position?: string | null
          status?: Database["public"]["Enums"]["team_member_status"] | null
          team_id: string
          updated_at?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string | null
          id?: string
          jersey_number?: number | null
          joined_at?: string | null
          player_id?: string
          position?: string | null
          status?: Database["public"]["Enums"]["team_member_status"] | null
          team_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_team_members_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_team_members_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_team_members_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_teams: {
        Row: {
          allow_player_self_join: boolean
          competition_level: string | null
          conference: string | null
          created_at: string | null
          created_by: string | null
          default_team_id: string | null
          description: string | null
          division: string | null
          id: string
          invite_policy: string
          join_code: string
          logo_url: string | null
          name: string
          organization_id: string | null
          player_account_policy: string
          primary_color: string | null
          program_type: string
          public_profile_mode: string
          region_state: string | null
          require_coach_approval: boolean
          season_end_date: string | null
          season_label: string | null
          season_start_date: string | null
          season_year: number | null
          secondary_color: string | null
          team_type: Database["public"]["Enums"]["baseball_coach_type"]
          timezone: string
          updated_at: string | null
          website_url: string | null
        }
        ComputedFields: never
        Insert: {
          allow_player_self_join?: boolean
          competition_level?: string | null
          conference?: string | null
          created_at?: string | null
          created_by?: string | null
          default_team_id?: string | null
          description?: string | null
          division?: string | null
          id?: string
          invite_policy?: string
          join_code: string
          logo_url?: string | null
          name: string
          organization_id?: string | null
          player_account_policy?: string
          primary_color?: string | null
          program_type?: string
          public_profile_mode?: string
          region_state?: string | null
          require_coach_approval?: boolean
          season_end_date?: string | null
          season_label?: string | null
          season_start_date?: string | null
          season_year?: number | null
          secondary_color?: string | null
          team_type: Database["public"]["Enums"]["baseball_coach_type"]
          timezone?: string
          updated_at?: string | null
          website_url?: string | null
        }
        Update: {
          allow_player_self_join?: boolean
          competition_level?: string | null
          conference?: string | null
          created_at?: string | null
          created_by?: string | null
          default_team_id?: string | null
          description?: string | null
          division?: string | null
          id?: string
          invite_policy?: string
          join_code?: string
          logo_url?: string | null
          name?: string
          organization_id?: string | null
          player_account_policy?: string
          primary_color?: string | null
          program_type?: string
          public_profile_mode?: string
          region_state?: string | null
          require_coach_approval?: boolean
          season_end_date?: string | null
          season_label?: string | null
          season_start_date?: string | null
          season_year?: number | null
          secondary_color?: string | null
          team_type?: Database["public"]["Enums"]["baseball_coach_type"]
          timezone?: string
          updated_at?: string | null
          website_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_teams_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_teams_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_teams_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_teams_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_timeline_event_acks: {
        Row: {
          acked_at: string
          acked_by: string
          acknowledged_at: string
          id: string
          note: string | null
          player_id: string
          reaction: string | null
          team_id: string
          timeline_event_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          acked_at?: string
          acked_by: string
          acknowledged_at?: string
          id?: string
          note?: string | null
          player_id: string
          reaction?: string | null
          team_id: string
          timeline_event_id: string
          user_id: string
        }
        Update: {
          acked_at?: string
          acked_by?: string
          acknowledged_at?: string
          id?: string
          note?: string | null
          player_id?: string
          reaction?: string | null
          team_id?: string
          timeline_event_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_timeline_event_acks_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_timeline_event_acks_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_timeline_event_acks_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_timeline_event_acks_timeline_event_id_fkey"
            columns: ["timeline_event_id"]
            isOneToOne: false
            referencedRelation: "baseball_player_timeline_events"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_travel_expenses: {
        Row: {
          amount: number
          category: string
          created_at: string | null
          created_by: string | null
          description: string | null
          expense_date: string | null
          id: string
          itinerary_id: string
          notes: string | null
          paid_by: string | null
          receipt_url: string | null
          team_id: string | null
          vendor_name: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          category: string
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          expense_date?: string | null
          id?: string
          itinerary_id: string
          notes?: string | null
          paid_by?: string | null
          receipt_url?: string | null
          team_id?: string | null
          vendor_name?: string | null
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          expense_date?: string | null
          id?: string
          itinerary_id?: string
          notes?: string | null
          paid_by?: string | null
          receipt_url?: string | null
          team_id?: string | null
          vendor_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_travel_expenses_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_travel_expenses_itinerary_id_fkey"
            columns: ["itinerary_id"]
            isOneToOne: false
            referencedRelation: "baseball_travel_itineraries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_travel_expenses_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_travel_expenses_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_travel_itineraries: {
        Row: {
          accommodation: string | null
          created_at: string | null
          created_by: string | null
          departure_date: string | null
          event_name: string
          id: string
          location: string | null
          notes: string | null
          return_date: string | null
          team_id: string
          transportation: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          accommodation?: string | null
          created_at?: string | null
          created_by?: string | null
          departure_date?: string | null
          event_name: string
          id?: string
          location?: string | null
          notes?: string | null
          return_date?: string | null
          team_id: string
          transportation?: string | null
          updated_at?: string | null
        }
        Update: {
          accommodation?: string | null
          created_at?: string | null
          created_by?: string | null
          departure_date?: string | null
          event_name?: string
          id?: string
          location?: string | null
          notes?: string | null
          return_date?: string | null
          team_id?: string
          transportation?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_travel_itineraries_created_by_id_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_travel_itineraries_created_by_id_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_travel_itineraries_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_travel_itineraries_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_video_events: {
        Row: {
          annotation_author_id: string | null
          captured_at: string | null
          clip_title: string | null
          created_at: string
          created_by: string | null
          disposition: string | null
          duration_seconds: number | null
          frame_end: number | null
          frame_start: number | null
          game_id: string | null
          id: string
          linked_action_id: string | null
          linked_dev_plan_item_id: string | null
          linked_meeting_item_id: string | null
          linked_signal_id: string | null
          notes: string | null
          owner_coach_id: string | null
          owner_kind: string | null
          owner_player_id: string | null
          pitch_event_id: string | null
          plate_appearance_id: string | null
          player_id: string
          player_requested_feedback: boolean | null
          players_tagged: string[] | null
          review_status: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          reviewed_by_player_at: string | null
          source_confidence: number | null
          source_external_id: string | null
          source_label: string | null
          source_refs: NonNullable<Json>
          source_vendor: string | null
          tags: string[]
          team_id: string
          thumbnail_url: string | null
          timestamp_end: number | null
          timestamp_start: number | null
          transcript: string | null
          updated_at: string | null
          video_type: string
          video_url: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          annotation_author_id?: string | null
          captured_at?: string | null
          clip_title?: string | null
          created_at?: string
          created_by?: string | null
          disposition?: string | null
          duration_seconds?: number | null
          frame_end?: number | null
          frame_start?: number | null
          game_id?: string | null
          id?: string
          linked_action_id?: string | null
          linked_dev_plan_item_id?: string | null
          linked_meeting_item_id?: string | null
          linked_signal_id?: string | null
          notes?: string | null
          owner_coach_id?: string | null
          owner_kind?: string | null
          owner_player_id?: string | null
          pitch_event_id?: string | null
          plate_appearance_id?: string | null
          player_id: string
          player_requested_feedback?: boolean | null
          players_tagged?: string[] | null
          review_status?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewed_by_player_at?: string | null
          source_confidence?: number | null
          source_external_id?: string | null
          source_label?: string | null
          source_refs?: NonNullable<Json>
          source_vendor?: string | null
          tags?: string[]
          team_id: string
          thumbnail_url?: string | null
          timestamp_end?: number | null
          timestamp_start?: number | null
          transcript?: string | null
          updated_at?: string | null
          video_type?: string
          video_url: string
          visibility?: string
        }
        Update: {
          annotation_author_id?: string | null
          captured_at?: string | null
          clip_title?: string | null
          created_at?: string
          created_by?: string | null
          disposition?: string | null
          duration_seconds?: number | null
          frame_end?: number | null
          frame_start?: number | null
          game_id?: string | null
          id?: string
          linked_action_id?: string | null
          linked_dev_plan_item_id?: string | null
          linked_meeting_item_id?: string | null
          linked_signal_id?: string | null
          notes?: string | null
          owner_coach_id?: string | null
          owner_kind?: string | null
          owner_player_id?: string | null
          pitch_event_id?: string | null
          plate_appearance_id?: string | null
          player_id?: string
          player_requested_feedback?: boolean | null
          players_tagged?: string[] | null
          review_status?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewed_by_player_at?: string | null
          source_confidence?: number | null
          source_external_id?: string | null
          source_label?: string | null
          source_refs?: NonNullable<Json>
          source_vendor?: string | null
          tags?: string[]
          team_id?: string
          thumbnail_url?: string | null
          timestamp_end?: number | null
          timestamp_start?: number | null
          transcript?: string | null
          updated_at?: string | null
          video_type?: string
          video_url?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "baseball_video_events_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "baseball_games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_video_events_pitch_event_id_fkey"
            columns: ["pitch_event_id"]
            isOneToOne: false
            referencedRelation: "baseball_pitch_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_video_events_plate_appearance_id_fkey"
            columns: ["plate_appearance_id"]
            isOneToOne: false
            referencedRelation: "baseball_plate_appearances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_video_events_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_video_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_video_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_videos: {
        Row: {
          clip_end_time: number | null
          clip_start_time: number | null
          created_at: string | null
          description: string | null
          duration: number | null
          id: string
          is_clip: boolean | null
          is_primary: boolean | null
          parent_video_id: string | null
          player_id: string
          team_id: string | null
          thumbnail_url: string | null
          title: string
          updated_at: string | null
          url: string | null
          video_type: string | null
          view_count: number | null
        }
        ComputedFields: never
        Insert: {
          clip_end_time?: number | null
          clip_start_time?: number | null
          created_at?: string | null
          description?: string | null
          duration?: number | null
          id?: string
          is_clip?: boolean | null
          is_primary?: boolean | null
          parent_video_id?: string | null
          player_id: string
          team_id?: string | null
          thumbnail_url?: string | null
          title: string
          updated_at?: string | null
          url?: string | null
          video_type?: string | null
          view_count?: number | null
        }
        Update: {
          clip_end_time?: number | null
          clip_start_time?: number | null
          created_at?: string | null
          description?: string | null
          duration?: number | null
          id?: string
          is_clip?: boolean | null
          is_primary?: boolean | null
          parent_video_id?: string | null
          player_id?: string
          team_id?: string | null
          thumbnail_url?: string | null
          title?: string
          updated_at?: string | null
          url?: string | null
          video_type?: string | null
          view_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_videos_parent_video_id_fkey"
            columns: ["parent_video_id"]
            isOneToOne: false
            referencedRelation: "baseball_videos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_videos_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_videos_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_videos_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_watchlists: {
        Row: {
          added_at: string | null
          coach_id: string
          created_at: string | null
          fit_score: number | null
          id: string
          last_contact: string | null
          notes: string | null
          pipeline_stage:
            | Database["public"]["Enums"]["baseball_pipeline_stage"]
            | null
          player_id: string
          priority: number | null
          source: string | null
          tags: string[] | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          added_at?: string | null
          coach_id: string
          created_at?: string | null
          fit_score?: number | null
          id?: string
          last_contact?: string | null
          notes?: string | null
          pipeline_stage?:
            | Database["public"]["Enums"]["baseball_pipeline_stage"]
            | null
          player_id: string
          priority?: number | null
          source?: string | null
          tags?: string[] | null
          updated_at?: string | null
        }
        Update: {
          added_at?: string | null
          coach_id?: string
          created_at?: string | null
          fit_score?: number | null
          id?: string
          last_contact?: string | null
          notes?: string | null
          pipeline_stage?:
            | Database["public"]["Enums"]["baseball_pipeline_stage"]
            | null
          player_id?: string
          priority?: number | null
          source?: string | null
          tags?: string[] | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_watchlists_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_watchlists_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_watchlists_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_workload_events: {
        Row: {
          avg_velocity: number | null
          count: number | null
          created_at: string
          event_date: string
          event_type: string
          game_id: string | null
          high_intent_count: number | null
          id: string
          innings_pitched: number | null
          max_velocity: number | null
          pitch_count: number | null
          player_id: string
          source_refs: NonNullable<Json>
          team_id: string
          throw_count: number | null
        }
        ComputedFields: never
        Insert: {
          avg_velocity?: number | null
          count?: number | null
          created_at?: string
          event_date: string
          event_type?: string
          game_id?: string | null
          high_intent_count?: number | null
          id?: string
          innings_pitched?: number | null
          max_velocity?: number | null
          pitch_count?: number | null
          player_id: string
          source_refs?: NonNullable<Json>
          team_id: string
          throw_count?: number | null
        }
        Update: {
          avg_velocity?: number | null
          count?: number | null
          created_at?: string
          event_date?: string
          event_type?: string
          game_id?: string | null
          high_intent_count?: number | null
          id?: string
          innings_pitched?: number | null
          max_velocity?: number | null
          pitch_count?: number | null
          player_id?: string
          source_refs?: NonNullable<Json>
          team_id?: string
          throw_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_workload_events_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "baseball_games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_workload_events_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "baseball_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_workload_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_workload_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_customers: {
        Row: {
          created_at: string
          organization_id: string
          stripe_customer_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          organization_id: string
          stripe_customer_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          organization_id?: string
          stripe_customer_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_customers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_customers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_invoices: {
        Row: {
          amount_paid: number
          created_at: string
          created_by: string | null
          currency: string
          customer_email: string | null
          finalized_at: string | null
          hosted_invoice_url: string | null
          id: string
          invoice_pdf: string | null
          memo: string | null
          organization_id: string | null
          paid_at: string | null
          status: string
          stripe_customer_id: string
          stripe_invoice_id: string
          tax: number | null
          total: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_paid?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          customer_email?: string | null
          finalized_at?: string | null
          hosted_invoice_url?: string | null
          id?: string
          invoice_pdf?: string | null
          memo?: string | null
          organization_id?: string | null
          paid_at?: string | null
          status: string
          stripe_customer_id: string
          stripe_invoice_id: string
          tax?: number | null
          total?: number
          updated_at?: string
        }
        Update: {
          amount_paid?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          customer_email?: string | null
          finalized_at?: string | null
          hosted_invoice_url?: string | null
          id?: string
          invoice_pdf?: string | null
          memo?: string | null
          organization_id?: string | null
          paid_at?: string | null
          status?: string
          stripe_customer_id?: string
          stripe_invoice_id?: string
          tax?: number | null
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_invoices_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_invoices_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      bridge_notes: {
        Row: {
          body: string
          bridge_id: number | null
          code: string | null
          created_at: string
          created_by: string | null
          id: string
          kind: string
          page_id: string | null
          resolved_at: string | null
        }
        ComputedFields: never
        Insert: {
          body?: string
          bridge_id?: number | null
          code?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          page_id?: string | null
          resolved_at?: string | null
        }
        Update: {
          body?: string
          bridge_id?: number | null
          code?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          page_id?: string | null
          resolved_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bridge_notes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      clubhouse_drift: {
        Row: {
          code: string
          drift_count: number
          first_seen: string
          kind: string
          last_seen: string
          release: string
        }
        ComputedFields: never
        Insert: {
          code: string
          drift_count?: number
          first_seen: string
          kind: string
          last_seen: string
          release: string
        }
        Update: {
          code?: string
          drift_count?: number
          first_seen?: string
          kind?: string
          last_seen?: string
          release?: string
        }
        Relationships: []
      }
      clubhouse_session_events: {
        Row: {
          act: string | null
          action_id: string | null
          bridge_id: number | null
          code: string | null
          control_id: string | null
          drift: string[]
          duration_ms: number | null
          kind: string
          message: string | null
          outcome: string | null
          page_id: string | null
          received_at: string
          sent_at: string
          seq: number
          server_code: string | null
          session_id: string
          trail: string[] | null
        }
        ComputedFields: never
        Insert: {
          act?: string | null
          action_id?: string | null
          bridge_id?: number | null
          code?: string | null
          control_id?: string | null
          drift?: string[]
          duration_ms?: number | null
          kind: string
          message?: string | null
          outcome?: string | null
          page_id?: string | null
          received_at?: string
          sent_at: string
          seq: number
          server_code?: string | null
          session_id: string
          trail?: string[] | null
        }
        Update: {
          act?: string | null
          action_id?: string | null
          bridge_id?: number | null
          code?: string | null
          control_id?: string | null
          drift?: string[]
          duration_ms?: number | null
          kind?: string
          message?: string | null
          outcome?: string | null
          page_id?: string | null
          received_at?: string
          sent_at?: string
          seq?: number
          server_code?: string | null
          session_id?: string
          trail?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "clubhouse_session_events_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "clubhouse_sessions"
            referencedColumns: ["session_id"]
          },
        ]
      }
      clubhouse_sessions: {
        Row: {
          ended_at: string | null
          failure_count: number
          last_at: string
          pages: string[]
          platform: string
          release: string
          replay_id: string | null
          role: string
          session_id: string
          signal_count: number
          started_at: string
          team_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          ended_at?: string | null
          failure_count?: number
          last_at: string
          pages?: string[]
          platform: string
          release: string
          replay_id?: string | null
          role: string
          session_id: string
          signal_count?: number
          started_at: string
          team_id?: string | null
          user_id?: string | null
        }
        Update: {
          ended_at?: string | null
          failure_count?: number
          last_at?: string
          pages?: string[]
          platform?: string
          release?: string
          replay_id?: string | null
          role?: string
          session_id?: string
          signal_count?: number
          started_at?: string
          team_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clubhouse_sessions_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clubhouse_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      clubhouse_signal_hourly: {
        Row: {
          act: string
          bridge_id: number | null
          bucket_hour: string
          code: string
          duration_buckets: number[]
          first_at: string
          kind: string
          last_at: string
          outcome: string
          p50_ms: number | null
          p95_ms: number | null
          p99_ms: number | null
          page_id: string
          platform: string
          release: string
          role: string
          route: string
          signal_count: number
          user_ids: string[]
        }
        ComputedFields: never
        Insert: {
          act?: string
          bridge_id?: number | null
          bucket_hour: string
          code: string
          duration_buckets?: number[]
          first_at?: string
          kind: string
          last_at?: string
          outcome?: string
          p50_ms?: number | null
          p95_ms?: number | null
          p99_ms?: number | null
          page_id?: string
          platform: string
          release: string
          role: string
          route?: string
          signal_count?: number
          user_ids?: string[]
        }
        Update: {
          act?: string
          bridge_id?: number | null
          bucket_hour?: string
          code?: string
          duration_buckets?: number[]
          first_at?: string
          kind?: string
          last_at?: string
          outcome?: string
          p50_ms?: number | null
          p95_ms?: number | null
          p99_ms?: number | null
          page_id?: string
          platform?: string
          release?: string
          role?: string
          route?: string
          signal_count?: number
          user_ids?: string[]
        }
        Relationships: []
      }
      crm_automations: {
        Row: {
          actions: NonNullable<Json>
          conditions: NonNullable<Json>
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          name: string
          priority: number
          trigger_event: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actions: NonNullable<Json>
          conditions?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          priority?: number
          trigger_event: string
          updated_at?: string
        }
        Update: {
          actions?: NonNullable<Json>
          conditions?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          priority?: number
          trigger_event?: string
          updated_at?: string
        }
        Relationships: []
      }
      crm_booking_opens: {
        Row: {
          coach_id: string | null
          id: string
          opened_at: string
          source: string
          traffic_quality: string
        }
        ComputedFields: never
        Insert: {
          coach_id?: string | null
          id?: string
          opened_at?: string
          source?: string
          traffic_quality?: string
        }
        Update: {
          coach_id?: string | null
          id?: string
          opened_at?: string
          source?: string
          traffic_quality?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_booking_opens_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coach_engagement"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_booking_opens_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_booking_opens_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coach_signal_summary"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_booking_opens_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coaches_by_school"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_coach_page_checks: {
        Row: {
          checked_at: string
          coach_id: string
          last_listed_at: string | null
          listed: boolean
          page_url: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          coach_id: string
          last_listed_at?: string | null
          listed: boolean
          page_url: string
        }
        Update: {
          checked_at?: string
          coach_id?: string
          last_listed_at?: string | null
          listed?: boolean
          page_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_coach_page_checks_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: true
            referencedRelation: "crm_coach_engagement"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_coach_page_checks_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: true
            referencedRelation: "crm_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_coach_page_checks_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: true
            referencedRelation: "v_crm_coach_signal_summary"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_coach_page_checks_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: true
            referencedRelation: "v_crm_coaches_by_school"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_coach_proposals: {
        Row: {
          coach_id: string | null
          decided_at: string | null
          decided_by: string | null
          dedupe_key: string
          id: string
          kind: string
          new_value: string | null
          old_value: string | null
          page_url: string
          person: Json | null
          school: string
          school_key: string
          seen_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          coach_id?: string | null
          decided_at?: string | null
          decided_by?: string | null
          dedupe_key: string
          id?: string
          kind: string
          new_value?: string | null
          old_value?: string | null
          page_url: string
          person?: Json | null
          school: string
          school_key: string
          seen_at?: string
          status?: string
        }
        Update: {
          coach_id?: string | null
          decided_at?: string | null
          decided_by?: string | null
          dedupe_key?: string
          id?: string
          kind?: string
          new_value?: string | null
          old_value?: string | null
          page_url?: string
          person?: Json | null
          school?: string
          school_key?: string
          seen_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_coach_proposals_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coach_engagement"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_coach_proposals_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_coach_proposals_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coach_signal_summary"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_coach_proposals_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coaches_by_school"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_coach_proposals_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_coaches: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          athletics_url: string | null
          best_contact_method: string | null
          best_contact_time: string | null
          budget_range: string | null
          cell_phone: string | null
          conference: string | null
          created_at: string | null
          created_by: string | null
          current_software: string | null
          decision_timeline: string | null
          division: Database["public"]["Enums"]["ncaa_division"]
          email: string | null
          email_status: Database["public"]["Enums"]["email_status"]
          highlight_color: string | null
          id: string
          internal_comments: string | null
          is_archived: boolean | null
          is_primary_contact: boolean
          is_starred: boolean | null
          last_contacted_at: string | null
          last_email_event_at: string | null
          last_email_event_type: string | null
          name: string
          next_follow_up_at: string | null
          notes: string | null
          pain_points: string[] | null
          phone: string | null
          priority: number | null
          program: Database["public"]["Enums"]["program_type"]
          role_level: string | null
          school: string
          source: string | null
          status: Database["public"]["Enums"]["coach_status"]
          tags: string[] | null
          team_size: number | null
          timezone: string | null
          title: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          assigned_to?: string | null
          athletics_url?: string | null
          best_contact_method?: string | null
          best_contact_time?: string | null
          budget_range?: string | null
          cell_phone?: string | null
          conference?: string | null
          created_at?: string | null
          created_by?: string | null
          current_software?: string | null
          decision_timeline?: string | null
          division: Database["public"]["Enums"]["ncaa_division"]
          email?: string | null
          email_status?: Database["public"]["Enums"]["email_status"]
          highlight_color?: string | null
          id?: string
          internal_comments?: string | null
          is_archived?: boolean | null
          is_primary_contact?: boolean
          is_starred?: boolean | null
          last_contacted_at?: string | null
          last_email_event_at?: string | null
          last_email_event_type?: string | null
          name: string
          next_follow_up_at?: string | null
          notes?: string | null
          pain_points?: string[] | null
          phone?: string | null
          priority?: number | null
          program?: Database["public"]["Enums"]["program_type"]
          role_level?: string | null
          school: string
          source?: string | null
          status?: Database["public"]["Enums"]["coach_status"]
          tags?: string[] | null
          team_size?: number | null
          timezone?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          assigned_to?: string | null
          athletics_url?: string | null
          best_contact_method?: string | null
          best_contact_time?: string | null
          budget_range?: string | null
          cell_phone?: string | null
          conference?: string | null
          created_at?: string | null
          created_by?: string | null
          current_software?: string | null
          decision_timeline?: string | null
          division?: Database["public"]["Enums"]["ncaa_division"]
          email?: string | null
          email_status?: Database["public"]["Enums"]["email_status"]
          highlight_color?: string | null
          id?: string
          internal_comments?: string | null
          is_archived?: boolean | null
          is_primary_contact?: boolean
          is_starred?: boolean | null
          last_contacted_at?: string | null
          last_email_event_at?: string | null
          last_email_event_type?: string | null
          name?: string
          next_follow_up_at?: string | null
          notes?: string | null
          pain_points?: string[] | null
          phone?: string | null
          priority?: number | null
          program?: Database["public"]["Enums"]["program_type"]
          role_level?: string | null
          school?: string
          source?: string | null
          status?: Database["public"]["Enums"]["coach_status"]
          tags?: string[] | null
          team_size?: number | null
          timezone?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_coaches_archived_by_fkey"
            columns: ["archived_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_coaches_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_competitors: {
        Row: {
          closeness: number
          company: string | null
          first_seen_at: string
          id: string
          in_latest: boolean
          kind: string
          last_seen_at: string
          name: string
          price_line: string | null
          profile: NonNullable<Json>
          short_name: string
          source: string
        }
        ComputedFields: never
        Insert: {
          closeness?: number
          company?: string | null
          first_seen_at?: string
          id: string
          in_latest?: boolean
          kind: string
          last_seen_at?: string
          name: string
          price_line?: string | null
          profile?: NonNullable<Json>
          short_name: string
          source?: string
        }
        Update: {
          closeness?: number
          company?: string | null
          first_seen_at?: string
          id?: string
          in_latest?: boolean
          kind?: string
          last_seen_at?: string
          name?: string
          price_line?: string | null
          profile?: NonNullable<Json>
          short_name?: string
          source?: string
        }
        Relationships: []
      }
      crm_contact_log: {
        Row: {
          coach_id: string
          contact_date: string
          contact_type: Database["public"]["Enums"]["contact_type"]
          created_at: string | null
          created_by: string | null
          id: string
          metadata: Json | null
          next_action: string | null
          next_action_date: string | null
          notes: string | null
          resend_message_id: string | null
          subject: string | null
        }
        ComputedFields: never
        Insert: {
          coach_id: string
          contact_date?: string
          contact_type: Database["public"]["Enums"]["contact_type"]
          created_at?: string | null
          created_by?: string | null
          id?: string
          metadata?: Json | null
          next_action?: string | null
          next_action_date?: string | null
          notes?: string | null
          resend_message_id?: string | null
          subject?: string | null
        }
        Update: {
          coach_id?: string
          contact_date?: string
          contact_type?: Database["public"]["Enums"]["contact_type"]
          created_at?: string | null
          created_by?: string | null
          id?: string
          metadata?: Json | null
          next_action?: string | null
          next_action_date?: string | null
          notes?: string | null
          resend_message_id?: string | null
          subject?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_contact_log_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coach_engagement"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_contact_log_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_contact_log_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coach_signal_summary"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_contact_log_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coaches_by_school"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_contact_log_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_demo_opens: {
        Row: {
          coach_id: string
          id: string
          opened_at: string
          source: string
          traffic_quality: string
        }
        ComputedFields: never
        Insert: {
          coach_id: string
          id?: string
          opened_at?: string
          source?: string
          traffic_quality?: string
        }
        Update: {
          coach_id?: string
          id?: string
          opened_at?: string
          source?: string
          traffic_quality?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_demo_opens_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coach_engagement"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_demo_opens_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_demo_opens_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coach_signal_summary"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_demo_opens_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coaches_by_school"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_email_suppressions: {
        Row: {
          email: string
          id: string
          metadata: Json | null
          reason: string
          source: string
          suppressed_at: string
          suppressed_by: string | null
        }
        ComputedFields: never
        Insert: {
          email: string
          id?: string
          metadata?: Json | null
          reason: string
          source: string
          suppressed_at?: string
          suppressed_by?: string | null
        }
        Update: {
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
          source?: string
          suppressed_at?: string
          suppressed_by?: string | null
        }
        Relationships: []
      }
      crm_email_templates: {
        Row: {
          archived_at: string | null
          body: string
          category: string
          created_at: string | null
          created_by: string | null
          format: string
          id: string
          is_default: boolean | null
          last_used_at: string | null
          merge_tags: string[] | null
          name: string
          subject: string
          updated_at: string | null
          usage_count: number | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          body: string
          category?: string
          created_at?: string | null
          created_by?: string | null
          format?: string
          id?: string
          is_default?: boolean | null
          last_used_at?: string | null
          merge_tags?: string[] | null
          name: string
          subject: string
          updated_at?: string | null
          usage_count?: number | null
        }
        Update: {
          archived_at?: string | null
          body?: string
          category?: string
          created_at?: string | null
          created_by?: string | null
          format?: string
          id?: string
          is_default?: boolean | null
          last_used_at?: string | null
          merge_tags?: string[] | null
          name?: string
          subject?: string
          updated_at?: string | null
          usage_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_email_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_events: {
        Row: {
          all_day: boolean | null
          booked_at: string | null
          coach_id: string | null
          completed_at: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          end_time: string
          event_type: Database["public"]["Enums"]["crm_event_type"]
          google_calendar_id: string | null
          google_event_id: string | null
          google_last_synced_at: string | null
          google_sync_status: string | null
          id: string
          is_recurring: boolean | null
          location: string | null
          meeting_url: string | null
          notes: string | null
          outcome: string | null
          parent_event_id: string | null
          recurrence_rule: string | null
          reminder_sent: boolean | null
          reminder_time: number | null
          source: string
          start_time: string
          status: string | null
          title: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          all_day?: boolean | null
          booked_at?: string | null
          coach_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          end_time: string
          event_type?: Database["public"]["Enums"]["crm_event_type"]
          google_calendar_id?: string | null
          google_event_id?: string | null
          google_last_synced_at?: string | null
          google_sync_status?: string | null
          id?: string
          is_recurring?: boolean | null
          location?: string | null
          meeting_url?: string | null
          notes?: string | null
          outcome?: string | null
          parent_event_id?: string | null
          recurrence_rule?: string | null
          reminder_sent?: boolean | null
          reminder_time?: number | null
          source?: string
          start_time: string
          status?: string | null
          title: string
          updated_at?: string | null
        }
        Update: {
          all_day?: boolean | null
          booked_at?: string | null
          coach_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          end_time?: string
          event_type?: Database["public"]["Enums"]["crm_event_type"]
          google_calendar_id?: string | null
          google_event_id?: string | null
          google_last_synced_at?: string | null
          google_sync_status?: string | null
          id?: string
          is_recurring?: boolean | null
          location?: string | null
          meeting_url?: string | null
          notes?: string | null
          outcome?: string | null
          parent_event_id?: string | null
          recurrence_rule?: string | null
          reminder_sent?: boolean | null
          reminder_time?: number | null
          source?: string
          start_time?: string
          status?: string | null
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_events_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coach_engagement"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_events_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_events_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coach_signal_summary"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_events_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coaches_by_school"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_events_parent_event_id_fkey"
            columns: ["parent_event_id"]
            isOneToOne: false
            referencedRelation: "crm_events"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_google_calendar_tokens: {
        Row: {
          access_token: string
          bookings_read_at: string | null
          calendar_id: string | null
          calendar_name: string | null
          created_at: string | null
          expires_at: string
          id: string
          is_active: boolean | null
          last_sync_at: string | null
          refresh_token: string | null
          scope: string | null
          token_type: string | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          bookings_read_at?: string | null
          calendar_id?: string | null
          calendar_name?: string | null
          created_at?: string | null
          expires_at: string
          id?: string
          is_active?: boolean | null
          last_sync_at?: string | null
          refresh_token?: string | null
          scope?: string | null
          token_type?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          access_token?: string
          bookings_read_at?: string | null
          calendar_id?: string | null
          calendar_name?: string | null
          created_at?: string | null
          expires_at?: string
          id?: string
          is_active?: boolean | null
          last_sync_at?: string | null
          refresh_token?: string | null
          scope?: string | null
          token_type?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_google_calendar_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_notes: {
        Row: {
          author_id: string | null
          body: string
          coach_id: string
          created_at: string
          id: string
          is_pinned: boolean
          kind: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          body: string
          coach_id: string
          created_at?: string
          id?: string
          is_pinned?: boolean
          kind?: string
          updated_at?: string
        }
        Update: {
          author_id?: string | null
          body?: string
          coach_id?: string
          created_at?: string
          id?: string
          is_pinned?: boolean
          kind?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_notes_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coach_engagement"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_notes_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_notes_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coach_signal_summary"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_notes_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coaches_by_school"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_replies: {
        Row: {
          body_html: string | null
          body_text: string | null
          coach_id: string | null
          contact_log_id: string | null
          from_address: string
          id: string
          in_reply_to: string | null
          is_read: boolean
          message_id: string
          raw_payload: Json | null
          received_at: string
          subject: string | null
          thread_id: string | null
          to_addresses: string[]
        }
        ComputedFields: never
        Insert: {
          body_html?: string | null
          body_text?: string | null
          coach_id?: string | null
          contact_log_id?: string | null
          from_address: string
          id?: string
          in_reply_to?: string | null
          is_read?: boolean
          message_id: string
          raw_payload?: Json | null
          received_at?: string
          subject?: string | null
          thread_id?: string | null
          to_addresses?: string[]
        }
        Update: {
          body_html?: string | null
          body_text?: string | null
          coach_id?: string | null
          contact_log_id?: string | null
          from_address?: string
          id?: string
          in_reply_to?: string | null
          is_read?: boolean
          message_id?: string
          raw_payload?: Json | null
          received_at?: string
          subject?: string | null
          thread_id?: string | null
          to_addresses?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "crm_replies_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coach_engagement"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_replies_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_replies_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coach_signal_summary"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_replies_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coaches_by_school"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_replies_contact_log_id_fkey"
            columns: ["contact_log_id"]
            isOneToOne: false
            referencedRelation: "crm_contact_log"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_school_answers: {
        Row: {
          answer: string
          answered_at: string
          answered_by: string | null
          came_from: string
          coach_id: string | null
          competitor_id: string
          id: string
          program: string | null
          said: string | null
          school_key: string
          school_name: string
        }
        ComputedFields: never
        Insert: {
          answer: string
          answered_at?: string
          answered_by?: string | null
          came_from: string
          coach_id?: string | null
          competitor_id: string
          id?: string
          program?: string | null
          said?: string | null
          school_key: string
          school_name: string
        }
        Update: {
          answer?: string
          answered_at?: string
          answered_by?: string | null
          came_from?: string
          coach_id?: string | null
          competitor_id?: string
          id?: string
          program?: string | null
          said?: string | null
          school_key?: string
          school_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_school_answers_answered_by_fkey"
            columns: ["answered_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_school_answers_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coach_engagement"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_school_answers_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_school_answers_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coach_signal_summary"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_school_answers_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coaches_by_school"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_school_answers_competitor_id_fkey"
            columns: ["competitor_id"]
            isOneToOne: false
            referencedRelation: "crm_competitors"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_school_evidence: {
        Row: {
          competitor_id: string
          confidence: string
          division: string | null
          evidence_date_text: string | null
          evidence_exact: string | null
          evidence_on: string | null
          evidence_type: string | null
          first_seen_at: string
          id: string
          in_latest: boolean
          last_seen_at: string
          natural_key: string
          page_opened: boolean
          program: string
          school_name: string
          source_url: string
          status: string
          summary: string
        }
        ComputedFields: never
        Insert: {
          competitor_id: string
          confidence: string
          division?: string | null
          evidence_date_text?: string | null
          evidence_exact?: string | null
          evidence_on?: string | null
          evidence_type?: string | null
          first_seen_at?: string
          id?: string
          in_latest?: boolean
          last_seen_at?: string
          natural_key: string
          page_opened: boolean
          program: string
          school_name: string
          source_url: string
          status: string
          summary: string
        }
        Update: {
          competitor_id?: string
          confidence?: string
          division?: string | null
          evidence_date_text?: string | null
          evidence_exact?: string | null
          evidence_on?: string | null
          evidence_type?: string | null
          first_seen_at?: string
          id?: string
          in_latest?: boolean
          last_seen_at?: string
          natural_key?: string
          page_opened?: boolean
          program?: string
          school_name?: string
          source_url?: string
          status?: string
          summary?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_school_evidence_competitor_id_fkey"
            columns: ["competitor_id"]
            isOneToOne: false
            referencedRelation: "crm_competitors"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_school_names: {
        Row: {
          decided_at: string
          found_key: string
          found_name: string
          school_name: string | null
        }
        ComputedFields: never
        Insert: {
          decided_at?: string
          found_key: string
          found_name: string
          school_name?: string | null
        }
        Update: {
          decided_at?: string
          found_key?: string
          found_name?: string
          school_name?: string | null
        }
        Relationships: []
      }
      crm_school_pages: {
        Row: {
          due_at: string
          page_url: string | null
          read_at: string | null
          result: string | null
          school_key: string
          site: string | null
          site_from: string | null
          tried_at: string | null
        }
        ComputedFields: never
        Insert: {
          due_at?: string
          page_url?: string | null
          read_at?: string | null
          result?: string | null
          school_key: string
          site?: string | null
          site_from?: string | null
          tried_at?: string | null
        }
        Update: {
          due_at?: string
          page_url?: string | null
          read_at?: string | null
          result?: string | null
          school_key?: string
          site?: string | null
          site_from?: string | null
          tried_at?: string | null
        }
        Relationships: []
      }
      crm_segments: {
        Row: {
          created_at: string
          created_by: string | null
          definition: NonNullable<Json>
          description: string | null
          id: string
          is_shared: boolean
          name: string
          pin_order: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          definition: NonNullable<Json>
          description?: string | null
          id?: string
          is_shared?: boolean
          name: string
          pin_order?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          definition?: NonNullable<Json>
          description?: string | null
          id?: string
          is_shared?: boolean
          name?: string
          pin_order?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      crm_sequence_enrollments: {
        Row: {
          coach_id: string
          completed_at: string | null
          current_step: number
          enrolled_at: string
          enrolled_by: string | null
          id: string
          metadata: Json | null
          next_send_at: string | null
          sequence_id: string
          status: string
          stop_reason: string | null
          stopped_at: string | null
        }
        ComputedFields: never
        Insert: {
          coach_id: string
          completed_at?: string | null
          current_step?: number
          enrolled_at?: string
          enrolled_by?: string | null
          id?: string
          metadata?: Json | null
          next_send_at?: string | null
          sequence_id: string
          status?: string
          stop_reason?: string | null
          stopped_at?: string | null
        }
        Update: {
          coach_id?: string
          completed_at?: string | null
          current_step?: number
          enrolled_at?: string
          enrolled_by?: string | null
          id?: string
          metadata?: Json | null
          next_send_at?: string | null
          sequence_id?: string
          status?: string
          stop_reason?: string | null
          stopped_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_sequence_enrollments_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coach_engagement"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_sequence_enrollments_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_sequence_enrollments_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coach_signal_summary"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_sequence_enrollments_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coaches_by_school"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_sequence_enrollments_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "crm_sequences"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_sequence_steps: {
        Row: {
          body_override: string | null
          condition: Json | null
          created_at: string
          delay_hours: number
          id: string
          sequence_id: string
          step_order: number
          subject_override: string | null
          template_id: string | null
        }
        ComputedFields: never
        Insert: {
          body_override?: string | null
          condition?: Json | null
          created_at?: string
          delay_hours?: number
          id?: string
          sequence_id: string
          step_order: number
          subject_override?: string | null
          template_id?: string | null
        }
        Update: {
          body_override?: string | null
          condition?: Json | null
          created_at?: string
          delay_hours?: number
          id?: string
          sequence_id?: string
          step_order?: number
          subject_override?: string | null
          template_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_sequence_steps_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "crm_sequences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_sequence_steps_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "crm_email_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_sequences: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          name: string
          trigger_kind: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          trigger_kind?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          trigger_kind?: string
          updated_at?: string
        }
        Relationships: []
      }
      crm_settings: {
        Row: {
          booking_url: string
          daily_goal: number
          id: boolean
          older_mail_read_to: string | null
          older_mail_tries: number
          postal_address: string
          sign_off: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          booking_url?: string
          daily_goal?: number
          id?: boolean
          older_mail_read_to?: string | null
          older_mail_tries?: number
          postal_address?: string
          sign_off?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          booking_url?: string
          daily_goal?: number
          id?: boolean
          older_mail_read_to?: string | null
          older_mail_tries?: number
          postal_address?: string
          sign_off?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_stage_transitions: {
        Row: {
          changed_at: string
          changed_by: string | null
          coach_id: string
          from_status: string | null
          id: string
          source: string
          to_status: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          coach_id: string
          from_status?: string | null
          id?: string
          source?: string
          to_status: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          coach_id?: string
          from_status?: string | null
          id?: string
          source?: string
          to_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_stage_transitions_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coach_engagement"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_stage_transitions_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_stage_transitions_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coach_signal_summary"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_stage_transitions_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coaches_by_school"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_tasks: {
        Row: {
          assignee_id: string | null
          coach_id: string
          completed_at: string | null
          created_at: string
          created_by: string | null
          description: string | null
          due_at: string | null
          id: string
          kind: string | null
          metadata: Json | null
          priority: string
          reminder_at: string | null
          reminder_sent: boolean
          source: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignee_id?: string | null
          coach_id: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_at?: string | null
          id?: string
          kind?: string | null
          metadata?: Json | null
          priority?: string
          reminder_at?: string | null
          reminder_sent?: boolean
          source?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          coach_id?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_at?: string | null
          id?: string
          kind?: string | null
          metadata?: Json | null
          priority?: string
          reminder_at?: string | null
          reminder_sent?: boolean
          source?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_tasks_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coach_engagement"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_tasks_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_tasks_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coach_signal_summary"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_tasks_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coaches_by_school"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_unmatched_inbound: {
        Row: {
          body_html: string | null
          body_text: string | null
          created_at: string
          from_address: string
          id: string
          message_id: string
          promoted_coach_id: string | null
          raw_payload: NonNullable<Json>
          received_at: string
          reviewed: boolean
          subject: string | null
          thread_id: string | null
          to_addresses: string[] | null
        }
        ComputedFields: never
        Insert: {
          body_html?: string | null
          body_text?: string | null
          created_at?: string
          from_address: string
          id?: string
          message_id: string
          promoted_coach_id?: string | null
          raw_payload?: NonNullable<Json>
          received_at: string
          reviewed?: boolean
          subject?: string | null
          thread_id?: string | null
          to_addresses?: string[] | null
        }
        Update: {
          body_html?: string | null
          body_text?: string | null
          created_at?: string
          from_address?: string
          id?: string
          message_id?: string
          promoted_coach_id?: string | null
          raw_payload?: NonNullable<Json>
          received_at?: string
          reviewed?: boolean
          subject?: string | null
          thread_id?: string | null
          to_addresses?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_unmatched_inbound_promoted_coach_id_fkey"
            columns: ["promoted_coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coach_engagement"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_unmatched_inbound_promoted_coach_id_fkey"
            columns: ["promoted_coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_unmatched_inbound_promoted_coach_id_fkey"
            columns: ["promoted_coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coach_signal_summary"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "crm_unmatched_inbound_promoted_coach_id_fkey"
            columns: ["promoted_coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coaches_by_school"
            referencedColumns: ["id"]
          },
        ]
      }
      demo_requests: {
        Row: {
          city: string | null
          contacted_at: string | null
          contacted_by: string | null
          country: string | null
          created_at: string | null
          crm_coach_id: string | null
          email: string
          id: string
          interest_type: string | null
          ip: string | null
          message: string | null
          name: string | null
          notes: string | null
          organization: string | null
          phone: string | null
          referer: string | null
          source: string | null
          status: string | null
          updated_at: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          contacted_at?: string | null
          contacted_by?: string | null
          country?: string | null
          created_at?: string | null
          crm_coach_id?: string | null
          email: string
          id?: string
          interest_type?: string | null
          ip?: string | null
          message?: string | null
          name?: string | null
          notes?: string | null
          organization?: string | null
          phone?: string | null
          referer?: string | null
          source?: string | null
          status?: string | null
          updated_at?: string | null
          user_agent?: string | null
        }
        Update: {
          city?: string | null
          contacted_at?: string | null
          contacted_by?: string | null
          country?: string | null
          created_at?: string | null
          crm_coach_id?: string | null
          email?: string
          id?: string
          interest_type?: string | null
          ip?: string | null
          message?: string | null
          name?: string | null
          notes?: string | null
          organization?: string | null
          phone?: string | null
          referer?: string | null
          source?: string | null
          status?: string | null
          updated_at?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "demo_requests_crm_coach_id_fkey"
            columns: ["crm_coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coach_engagement"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "demo_requests_crm_coach_id_fkey"
            columns: ["crm_coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "demo_requests_crm_coach_id_fkey"
            columns: ["crm_coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coach_signal_summary"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "demo_requests_crm_coach_id_fkey"
            columns: ["crm_coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coaches_by_school"
            referencedColumns: ["id"]
          },
        ]
      }
      device_tokens: {
        Row: {
          active: boolean | null
          created_at: string | null
          device_name: string | null
          failed_count: number | null
          id: string
          last_push_at: string | null
          platform: string
          token: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean | null
          created_at?: string | null
          device_name?: string | null
          failed_count?: number | null
          id?: string
          last_push_at?: string | null
          platform: string
          token: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          active?: boolean | null
          created_at?: string | null
          device_name?: string | null
          failed_count?: number | null
          id?: string
          last_push_at?: string | null
          platform?: string
          token?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "device_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      email_clicks: {
        Row: {
          clicked_url: string | null
          email_event_id: string
          id: string
          inserted_at: string
          ip_address: string | null
          occurred_at: string
          recipient_email: string
          resend_message_id: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          clicked_url?: string | null
          email_event_id: string
          id?: string
          inserted_at?: string
          ip_address?: string | null
          occurred_at: string
          recipient_email: string
          resend_message_id: string
          user_agent?: string | null
        }
        Update: {
          clicked_url?: string | null
          email_event_id?: string
          id?: string
          inserted_at?: string
          ip_address?: string | null
          occurred_at?: string
          recipient_email?: string
          resend_message_id?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "email_clicks_email_event_id_fkey"
            columns: ["email_event_id"]
            isOneToOne: false
            referencedRelation: "crm_email_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_clicks_email_event_id_fkey"
            columns: ["email_event_id"]
            isOneToOne: false
            referencedRelation: "email_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_clicks_email_event_id_fkey"
            columns: ["email_event_id"]
            isOneToOne: false
            referencedRelation: "v_crm_people_events"
            referencedColumns: ["id"]
          },
        ]
      }
      email_events: {
        Row: {
          coach_id: string | null
          contact_log_id: string | null
          created_at: string | null
          event_type: string
          id: string
          occurred_at: string
          raw_payload: Json | null
          recipient_email: string | null
          resend_message_id: string
        }
        ComputedFields: never
        Insert: {
          coach_id?: string | null
          contact_log_id?: string | null
          created_at?: string | null
          event_type: string
          id?: string
          occurred_at: string
          raw_payload?: Json | null
          recipient_email?: string | null
          resend_message_id: string
        }
        Update: {
          coach_id?: string | null
          contact_log_id?: string | null
          created_at?: string | null
          event_type?: string
          id?: string
          occurred_at?: string
          raw_payload?: Json | null
          recipient_email?: string | null
          resend_message_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_email_events_contact_log_id_fkey"
            columns: ["contact_log_id"]
            isOneToOne: false
            referencedRelation: "crm_contact_log"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_events_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coach_engagement"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "email_events_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_events_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coach_signal_summary"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "email_events_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coaches_by_school"
            referencedColumns: ["id"]
          },
        ]
      }
      emails: {
        Row: {
          bounced_at: string | null
          click_count: number
          clicked_at: string | null
          complained_at: string | null
          contact_log_id: string | null
          delivered_at: string | null
          delivery_delayed_at: string | null
          first_seen_at: string
          from_address: string | null
          last_event_at: string | null
          last_event_type: string | null
          open_count: number
          opened_at: string | null
          resend_message_id: string
          sent_at: string | null
          source: string
          subject: string | null
          tags: Json | null
          to_addresses: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bounced_at?: string | null
          click_count?: number
          clicked_at?: string | null
          complained_at?: string | null
          contact_log_id?: string | null
          delivered_at?: string | null
          delivery_delayed_at?: string | null
          first_seen_at?: string
          from_address?: string | null
          last_event_at?: string | null
          last_event_type?: string | null
          open_count?: number
          opened_at?: string | null
          resend_message_id: string
          sent_at?: string | null
          source?: string
          subject?: string | null
          tags?: Json | null
          to_addresses?: string[]
          updated_at?: string
        }
        Update: {
          bounced_at?: string | null
          click_count?: number
          clicked_at?: string | null
          complained_at?: string | null
          contact_log_id?: string | null
          delivered_at?: string | null
          delivery_delayed_at?: string | null
          first_seen_at?: string
          from_address?: string | null
          last_event_at?: string | null
          last_event_type?: string | null
          open_count?: number
          opened_at?: string | null
          resend_message_id?: string
          sent_at?: string | null
          source?: string
          subject?: string | null
          tags?: Json | null
          to_addresses?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "emails_contact_log_id_fkey"
            columns: ["contact_log_id"]
            isOneToOne: false
            referencedRelation: "crm_contact_log"
            referencedColumns: ["id"]
          },
        ]
      }
      error_logs: {
        Row: {
          context: Json | null
          created_at: string | null
          id: string
          ip: string | null
          message: string
          severity: string | null
          stack: string | null
          timestamp: string | null
          url: string | null
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          context?: Json | null
          created_at?: string | null
          id?: string
          ip?: string | null
          message: string
          severity?: string | null
          stack?: string | null
          timestamp?: string | null
          url?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          context?: Json | null
          created_at?: string | null
          id?: string
          ip?: string | null
          message?: string
          severity?: string | null
          stack?: string | null
          timestamp?: string | null
          url?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "error_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      error_rate_hourly: {
        Row: {
          affected_users: number | null
          created_at: string | null
          critical_errors: number | null
          hour: string
          id: string
          internal_errors: number | null
          total_errors: number | null
          user_facing_errors: number | null
        }
        ComputedFields: never
        Insert: {
          affected_users?: number | null
          created_at?: string | null
          critical_errors?: number | null
          hour: string
          id?: string
          internal_errors?: number | null
          total_errors?: number | null
          user_facing_errors?: number | null
        }
        Update: {
          affected_users?: number | null
          created_at?: string | null
          critical_errors?: number | null
          hour?: string
          id?: string
          internal_errors?: number | null
          total_errors?: number | null
          user_facing_errors?: number | null
        }
        Relationships: []
      }
      golf_academic_exclusions: {
        Row: {
          created_at: string | null
          end_date: string
          excluded_by: string | null
          id: string
          player_id: string
          reason: string | null
          start_date: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          end_date: string
          excluded_by?: string | null
          id?: string
          player_id: string
          reason?: string | null
          start_date: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          end_date?: string
          excluded_by?: string | null
          id?: string
          player_id?: string
          reason?: string | null
          start_date?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_academic_exclusions_excluded_by_fkey"
            columns: ["excluded_by"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_academic_exclusions_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_account_suspensions: {
        Row: {
          report_id: string | null
          suspended_at: string
          suspended_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          report_id?: string | null
          suspended_at?: string
          suspended_by?: string | null
          user_id: string
        }
        Update: {
          report_id?: string | null
          suspended_at?: string
          suspended_by?: string | null
          user_id?: string
        }
        Relationships: []
      }
      golf_announcement_acknowledgements: {
        Row: {
          acknowledged_at: string | null
          announcement_id: string
          id: string
          player_id: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          announcement_id: string
          id?: string
          player_id: string
        }
        Update: {
          acknowledged_at?: string | null
          announcement_id?: string
          id?: string
          player_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_announcement_acknowledgements_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "golf_announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_announcement_acknowledgements_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_announcement_documents: {
        Row: {
          announcement_id: string
          created_at: string | null
          document_id: string
          id: string
          sort_order: number | null
        }
        ComputedFields: never
        Insert: {
          announcement_id: string
          created_at?: string | null
          document_id: string
          id?: string
          sort_order?: number | null
        }
        Update: {
          announcement_id?: string
          created_at?: string | null
          document_id?: string
          id?: string
          sort_order?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_announcement_documents_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "golf_announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_announcement_documents_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "golf_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_announcement_recipients: {
        Row: {
          announcement_id: string
          created_at: string | null
          id: string
          player_id: string
        }
        ComputedFields: never
        Insert: {
          announcement_id: string
          created_at?: string | null
          id?: string
          player_id: string
        }
        Update: {
          announcement_id?: string
          created_at?: string | null
          id?: string
          player_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_announcement_recipients_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "golf_announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_announcement_recipients_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_announcement_tasks: {
        Row: {
          announcement_id: string
          created_at: string | null
          id: string
          sort_order: number | null
          task_id: string
        }
        ComputedFields: never
        Insert: {
          announcement_id: string
          created_at?: string | null
          id?: string
          sort_order?: number | null
          task_id: string
        }
        Update: {
          announcement_id?: string
          created_at?: string | null
          id?: string
          sort_order?: number | null
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_announcement_tasks_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "golf_announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_announcement_tasks_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "golf_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_announcements: {
        Row: {
          body: string | null
          created_at: string | null
          created_by: string | null
          edited_at: string | null
          id: string
          is_test: boolean
          publish_at: string | null
          published_at: string | null
          removed_attachments: number
          requires_acknowledgement: boolean | null
          send_email: boolean | null
          send_push: boolean | null
          team_id: string
          title: string
          updated_at: string | null
          urgency: string | null
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string | null
          created_by?: string | null
          edited_at?: string | null
          id?: string
          is_test?: boolean
          publish_at?: string | null
          published_at?: string | null
          removed_attachments?: number
          requires_acknowledgement?: boolean | null
          send_email?: boolean | null
          send_push?: boolean | null
          team_id: string
          title: string
          updated_at?: string | null
          urgency?: string | null
        }
        Update: {
          body?: string | null
          created_at?: string | null
          created_by?: string | null
          edited_at?: string | null
          id?: string
          is_test?: boolean
          publish_at?: string | null
          published_at?: string | null
          removed_attachments?: number
          requires_acknowledgement?: boolean | null
          send_email?: boolean | null
          send_push?: boolean | null
          team_id?: string
          title?: string
          updated_at?: string | null
          urgency?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_announcements_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_attendance_summary: {
        Row: {
          absent_count: number | null
          attendance_percentage: number | null
          attended_count: number | null
          created_at: string | null
          excused_count: number | null
          id: string
          period_end_date: string | null
          period_start_date: string | null
          player_id: string
          team_id: string
          total_events: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          absent_count?: number | null
          attendance_percentage?: number | null
          attended_count?: number | null
          created_at?: string | null
          excused_count?: number | null
          id?: string
          period_end_date?: string | null
          period_start_date?: string | null
          player_id: string
          team_id: string
          total_events?: number | null
          updated_at?: string | null
        }
        Update: {
          absent_count?: number | null
          attendance_percentage?: number | null
          attended_count?: number | null
          created_at?: string | null
          excused_count?: number | null
          id?: string
          period_end_date?: string | null
          period_start_date?: string | null
          player_id?: string
          team_id?: string
          total_events?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_attendance_summary_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_attendance_summary_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_calendar_feeds: {
        Row: {
          created_at: string | null
          feed_token: string
          feed_type: string | null
          id: string
          is_active: boolean | null
          last_synced_at: string | null
          name: string
          player_id: string | null
          team_id: string | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          feed_token?: string
          feed_type?: string | null
          id?: string
          is_active?: boolean | null
          last_synced_at?: string | null
          name?: string
          player_id?: string | null
          team_id?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          feed_token?: string
          feed_type?: string | null
          id?: string
          is_active?: boolean | null
          last_synced_at?: string | null
          name?: string
          player_id?: string | null
          team_id?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_calendar_feeds_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_calendar_feeds_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_calendar_feeds_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_calendar_notifications: {
        Row: {
          action_url: string | null
          created_at: string | null
          data: Json | null
          event_id: string | null
          id: string
          message: string | null
          message_id: string | null
          notification_type: string
          read_at: string | null
          sent_at: string | null
          snoozed_until: string | null
          title: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action_url?: string | null
          created_at?: string | null
          data?: Json | null
          event_id?: string | null
          id?: string
          message?: string | null
          message_id?: string | null
          notification_type: string
          read_at?: string | null
          sent_at?: string | null
          snoozed_until?: string | null
          title?: string | null
          user_id: string
        }
        Update: {
          action_url?: string | null
          created_at?: string | null
          data?: Json | null
          event_id?: string | null
          id?: string
          message?: string | null
          message_id?: string | null
          notification_type?: string
          read_at?: string | null
          sent_at?: string | null
          snoozed_until?: string | null
          title?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_calendar_notifications_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "golf_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_calendar_notifications_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "golf_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_calendar_notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_causal_relationships: {
        Row: {
          cause: string
          cause_metric: string | null
          confidence: number
          confounders: NonNullable<Json>
          created_at: string
          dose_response: boolean
          effect: string
          effect_metric: string | null
          evidence: NonNullable<Json>
          id: string
          intervention_potential: number
          is_active: boolean
          mechanism: string
          player_id: string | null
          relationship_type: string
          strength: number
          team_id: string | null
          updated_at: string
          validation_count: number
        }
        ComputedFields: never
        Insert: {
          cause: string
          cause_metric?: string | null
          confidence?: number
          confounders?: NonNullable<Json>
          created_at?: string
          dose_response?: boolean
          effect: string
          effect_metric?: string | null
          evidence?: NonNullable<Json>
          id?: string
          intervention_potential?: number
          is_active?: boolean
          mechanism: string
          player_id?: string | null
          relationship_type: string
          strength?: number
          team_id?: string | null
          updated_at?: string
          validation_count?: number
        }
        Update: {
          cause?: string
          cause_metric?: string | null
          confidence?: number
          confounders?: NonNullable<Json>
          created_at?: string
          dose_response?: boolean
          effect?: string
          effect_metric?: string | null
          evidence?: NonNullable<Json>
          id?: string
          intervention_potential?: number
          is_active?: boolean
          mechanism?: string
          player_id?: string | null
          relationship_type?: string
          strength?: number
          team_id?: string | null
          updated_at?: string
          validation_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "golf_causal_relationships_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_causal_relationships_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_class_exceptions: {
        Row: {
          class_id: string | null
          created_at: string
          created_by: string | null
          end_time: string | null
          ends_on: string
          id: string
          kind: string
          label: string | null
          player_id: string | null
          start_time: string | null
          starts_on: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          class_id?: string | null
          created_at?: string
          created_by?: string | null
          end_time?: string | null
          ends_on: string
          id?: string
          kind: string
          label?: string | null
          player_id?: string | null
          start_time?: string | null
          starts_on: string
          team_id: string
        }
        Update: {
          class_id?: string | null
          created_at?: string
          created_by?: string | null
          end_time?: string | null
          ends_on?: string
          id?: string
          kind?: string
          label?: string | null
          player_id?: string | null
          start_time?: string | null
          starts_on?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_class_exceptions_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "golf_player_classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_class_exceptions_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_class_exceptions_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_class_hold_dirty: {
        Row: {
          marked_at: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          marked_at?: string
          team_id: string
        }
        Update: {
          marked_at?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_class_hold_dirty_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: true
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coach_behavior_log: {
        Row: {
          action_type: string
          coach_id: string
          created_at: string | null
          id: string
          metadata: Json | null
          target_id: string | null
        }
        ComputedFields: never
        Insert: {
          action_type: string
          coach_id: string
          created_at?: string | null
          id?: string
          metadata?: Json | null
          target_id?: string | null
        }
        Update: {
          action_type?: string
          coach_id?: string
          created_at?: string | null
          id?: string
          metadata?: Json | null
          target_id?: string | null
        }
        Relationships: []
      }
      golf_coach_blocked_time: {
        Row: {
          all_day: boolean | null
          coach_id: string
          created_at: string | null
          description: string | null
          end_date: string
          end_time: string | null
          id: string
          is_recurring: boolean | null
          reason: string | null
          recurrence_rule: string | null
          start_date: string
          start_time: string | null
          title: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          all_day?: boolean | null
          coach_id: string
          created_at?: string | null
          description?: string | null
          end_date: string
          end_time?: string | null
          id?: string
          is_recurring?: boolean | null
          reason?: string | null
          recurrence_rule?: string | null
          start_date: string
          start_time?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Update: {
          all_day?: boolean | null
          coach_id?: string
          created_at?: string | null
          description?: string | null
          end_date?: string
          end_time?: string | null
          id?: string
          is_recurring?: boolean | null
          reason?: string | null
          recurrence_rule?: string | null
          start_date?: string
          start_time?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_coach_blocked_time_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coach_insights: {
        Row: {
          acknowledged_at: string | null
          action_date: string | null
          action_taken: boolean | null
          action_type: string | null
          addressed_at: string | null
          archived_at: string | null
          category: string | null
          coach_id: string | null
          content: string | null
          created_at: string | null
          dismissed: boolean | null
          dismissed_at: string | null
          engine_version: string
          evidence: Json | null
          id: string
          insight_type: string
          lifecycle_state: string
          metadata: Json | null
          outcome_measured_at: string | null
          outcome_metric_after: number | null
          outcome_metric_before: number | null
          outcome_metric_name: string | null
          outcome_notes: string | null
          outcome_status: string | null
          player_id: string | null
          priority: string | null
          resolved_at: string | null
          signature: string | null
          source_id: string | null
          source_type: string | null
          status: string | null
          team_id: string | null
          title: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          action_date?: string | null
          action_taken?: boolean | null
          action_type?: string | null
          addressed_at?: string | null
          archived_at?: string | null
          category?: string | null
          coach_id?: string | null
          content?: string | null
          created_at?: string | null
          dismissed?: boolean | null
          dismissed_at?: string | null
          engine_version?: string
          evidence?: Json | null
          id?: string
          insight_type: string
          lifecycle_state?: string
          metadata?: Json | null
          outcome_measured_at?: string | null
          outcome_metric_after?: number | null
          outcome_metric_before?: number | null
          outcome_metric_name?: string | null
          outcome_notes?: string | null
          outcome_status?: string | null
          player_id?: string | null
          priority?: string | null
          resolved_at?: string | null
          signature?: string | null
          source_id?: string | null
          source_type?: string | null
          status?: string | null
          team_id?: string | null
          title: string
          updated_at?: string | null
        }
        Update: {
          acknowledged_at?: string | null
          action_date?: string | null
          action_taken?: boolean | null
          action_type?: string | null
          addressed_at?: string | null
          archived_at?: string | null
          category?: string | null
          coach_id?: string | null
          content?: string | null
          created_at?: string | null
          dismissed?: boolean | null
          dismissed_at?: string | null
          engine_version?: string
          evidence?: Json | null
          id?: string
          insight_type?: string
          lifecycle_state?: string
          metadata?: Json | null
          outcome_measured_at?: string | null
          outcome_metric_after?: number | null
          outcome_metric_before?: number | null
          outcome_metric_name?: string | null
          outcome_notes?: string | null
          outcome_status?: string | null
          player_id?: string | null
          priority?: string | null
          resolved_at?: string | null
          signature?: string | null
          source_id?: string | null
          source_type?: string | null
          status?: string | null
          team_id?: string | null
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_coach_insights_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coach_insights_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coach_insights_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coach_philosophy: {
        Row: {
          alert_bubble_player: boolean
          alert_closing_holes: boolean
          alert_digest: string
          alert_par_3_issues: boolean
          alert_plateau: boolean
          alert_recurring_weakness: boolean
          alert_scoring_decline: boolean
          alert_sensitivity: string | null
          alert_stat_regression: boolean
          alert_streaks: boolean
          alert_surge_player: boolean
          alert_tournament_pressure: boolean
          bubble_zone_range: number | null
          coach_id: string
          coaching_philosophy: string | null
          created_at: string | null
          decline_threshold: number | null
          email_digest_enabled: boolean
          expectations: string | null
          id: string
          insight_verbosity: string
          min_hole_plays_for_ranking: number
          min_insight_confidence: number
          min_rounds_for_signal: number
          pattern_lookback_days: number
          pressure_gap_threshold: number | null
          priority_ball_striking: number | null
          priority_course_management: number | null
          priority_mental_game: number | null
          priority_putting: number | null
          priority_short_game: number | null
          show_advanced_stats: boolean
          show_strokes_gained: boolean
          stats_benchmark_window_days: number
          updated_at: string | null
          weight_historical: number
          weight_qualifying: number
          weight_recent_form: number
          weight_subjective: number
          weight_tournament: number
        }
        ComputedFields: never
        Insert: {
          alert_bubble_player?: boolean
          alert_closing_holes?: boolean
          alert_digest?: string
          alert_par_3_issues?: boolean
          alert_plateau?: boolean
          alert_recurring_weakness?: boolean
          alert_scoring_decline?: boolean
          alert_sensitivity?: string | null
          alert_stat_regression?: boolean
          alert_streaks?: boolean
          alert_surge_player?: boolean
          alert_tournament_pressure?: boolean
          bubble_zone_range?: number | null
          coach_id: string
          coaching_philosophy?: string | null
          created_at?: string | null
          decline_threshold?: number | null
          email_digest_enabled?: boolean
          expectations?: string | null
          id?: string
          insight_verbosity?: string
          min_hole_plays_for_ranking?: number
          min_insight_confidence?: number
          min_rounds_for_signal?: number
          pattern_lookback_days?: number
          pressure_gap_threshold?: number | null
          priority_ball_striking?: number | null
          priority_course_management?: number | null
          priority_mental_game?: number | null
          priority_putting?: number | null
          priority_short_game?: number | null
          show_advanced_stats?: boolean
          show_strokes_gained?: boolean
          stats_benchmark_window_days?: number
          updated_at?: string | null
          weight_historical?: number
          weight_qualifying?: number
          weight_recent_form?: number
          weight_subjective?: number
          weight_tournament?: number
        }
        Update: {
          alert_bubble_player?: boolean
          alert_closing_holes?: boolean
          alert_digest?: string
          alert_par_3_issues?: boolean
          alert_plateau?: boolean
          alert_recurring_weakness?: boolean
          alert_scoring_decline?: boolean
          alert_sensitivity?: string | null
          alert_stat_regression?: boolean
          alert_streaks?: boolean
          alert_surge_player?: boolean
          alert_tournament_pressure?: boolean
          bubble_zone_range?: number | null
          coach_id?: string
          coaching_philosophy?: string | null
          created_at?: string | null
          decline_threshold?: number | null
          email_digest_enabled?: boolean
          expectations?: string | null
          id?: string
          insight_verbosity?: string
          min_hole_plays_for_ranking?: number
          min_insight_confidence?: number
          min_rounds_for_signal?: number
          pattern_lookback_days?: number
          pressure_gap_threshold?: number | null
          priority_ball_striking?: number | null
          priority_course_management?: number | null
          priority_mental_game?: number | null
          priority_putting?: number | null
          priority_short_game?: number | null
          show_advanced_stats?: boolean
          show_strokes_gained?: boolean
          stats_benchmark_window_days?: number
          updated_at?: string | null
          weight_historical?: number
          weight_qualifying?: number
          weight_recent_form?: number
          weight_subjective?: number
          weight_tournament?: number
        }
        Relationships: [
          {
            foreignKeyName: "golf_coach_philosophy_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: true
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coach_player_intent: {
        Row: {
          alert_posture: string
          coach_id: string
          highlight_categories: string[]
          narrative_goal: string
          notes: string | null
          player_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alert_posture?: string
          coach_id: string
          highlight_categories?: string[]
          narrative_goal?: string
          notes?: string | null
          player_id: string
          updated_at?: string
        }
        Update: {
          alert_posture?: string
          coach_id?: string
          highlight_categories?: string[]
          narrative_goal?: string
          notes?: string | null
          player_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_coach_player_intent_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coach_player_intent_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coach_read_feedback: {
        Row: {
          area: string
          card_key: string
          certainty: string
          coach_id: string
          created_at: string
          id: string
          lost_per_round: number
          player_id: string
          reason: string
          team_id: string
          verdict: string
        }
        ComputedFields: never
        Insert: {
          area: string
          card_key: string
          certainty: string
          coach_id: string
          created_at?: string
          id?: string
          lost_per_round: number
          player_id: string
          reason: string
          team_id: string
          verdict: string
        }
        Update: {
          area?: string
          card_key?: string
          certainty?: string
          coach_id?: string
          created_at?: string
          id?: string
          lost_per_round?: number
          player_id?: string
          reason?: string
          team_id?: string
          verdict?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_coach_read_feedback_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coach_read_feedback_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coach_read_feedback_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coach_read_focus: {
        Row: {
          card_key: string
          coach_id: string
          created_at: string
          focus_area_id: string | null
          id: string
          part: string
          player_id: string
          rounds_on_day: number
          set_on: string
          team_id: string
          team_lost_on_day: number | null
          value_on_day: number
        }
        ComputedFields: never
        Insert: {
          card_key: string
          coach_id: string
          created_at?: string
          focus_area_id?: string | null
          id?: string
          part: string
          player_id: string
          rounds_on_day: number
          set_on: string
          team_id: string
          team_lost_on_day?: number | null
          value_on_day: number
        }
        Update: {
          card_key?: string
          coach_id?: string
          created_at?: string
          focus_area_id?: string | null
          id?: string
          part?: string
          player_id?: string
          rounds_on_day?: number
          set_on?: string
          team_id?: string
          team_lost_on_day?: number | null
          value_on_day?: number
        }
        Relationships: [
          {
            foreignKeyName: "golf_coach_read_focus_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coach_read_focus_focus_area_id_fkey"
            columns: ["focus_area_id"]
            isOneToOne: false
            referencedRelation: "golf_player_focus_areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coach_read_focus_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coach_read_focus_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coach_reads: {
        Row: {
          analyst_version: string
          certainty: string | null
          computed_at: string
          content_hash: string
          id: string
          n_rounds: number
          payload: NonNullable<Json>
          player_id: string
          round_id: string | null
          signature: string | null
          team_id: string
          through_date: string | null
          trigger: string
        }
        ComputedFields: never
        Insert: {
          analyst_version: string
          certainty?: string | null
          computed_at?: string
          content_hash: string
          id?: string
          n_rounds: number
          payload: NonNullable<Json>
          player_id: string
          round_id?: string | null
          signature?: string | null
          team_id: string
          through_date?: string | null
          trigger: string
        }
        Update: {
          analyst_version?: string
          certainty?: string | null
          computed_at?: string
          content_hash?: string
          id?: string
          n_rounds?: number
          payload?: NonNullable<Json>
          player_id?: string
          round_id?: string | null
          signature?: string | null
          team_id?: string
          through_date?: string | null
          trigger?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_coach_reads_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coach_reads_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "golf_rounds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coach_reads_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coaches: {
        Row: {
          avatar_url: string | null
          bio: string | null
          created_at: string | null
          email: string | null
          full_name: string | null
          id: string
          onboarding_completed: boolean | null
          organization_id: string | null
          phone: string | null
          title: string | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string | null
          email?: string | null
          full_name?: string | null
          id?: string
          onboarding_completed?: boolean | null
          organization_id?: string | null
          phone?: string | null
          title?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string | null
          email?: string | null
          full_name?: string | null
          id?: string
          onboarding_completed?: boolean | null
          organization_id?: string | null
          phone?: string | null
          title?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_coaches_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coaches_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coaches_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coachhelm_action_runs: {
        Row: {
          coach_id: string | null
          completed_at: string | null
          conversation_id: string | null
          decided_at: string | null
          error_message: string | null
          id: string
          idempotency_key: string
          message_id: string | null
          partial_failures: Json | null
          player_id: string | null
          proposed_at: string
          proposed_input: NonNullable<Json>
          result: Json | null
          run_at: string | null
          status: string
          team_id: string
          tool_name: string
        }
        ComputedFields: never
        Insert: {
          coach_id?: string | null
          completed_at?: string | null
          conversation_id?: string | null
          decided_at?: string | null
          error_message?: string | null
          id?: string
          idempotency_key: string
          message_id?: string | null
          partial_failures?: Json | null
          player_id?: string | null
          proposed_at?: string
          proposed_input: NonNullable<Json>
          result?: Json | null
          run_at?: string | null
          status?: string
          team_id: string
          tool_name: string
        }
        Update: {
          coach_id?: string | null
          completed_at?: string | null
          conversation_id?: string | null
          decided_at?: string | null
          error_message?: string | null
          id?: string
          idempotency_key?: string
          message_id?: string | null
          partial_failures?: Json | null
          player_id?: string | null
          proposed_at?: string
          proposed_input?: NonNullable<Json>
          result?: Json | null
          run_at?: string | null
          status?: string
          team_id?: string
          tool_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_coachhelm_action_runs_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coachhelm_action_runs_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "golf_coachhelm_chat_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coachhelm_action_runs_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "golf_coachhelm_chat_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coachhelm_action_runs_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coachhelm_action_runs_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coachhelm_ask_digests: {
        Row: {
          coach_id: string
          cost_usd: number
          created_at: string
          event_id: string
          event_kind: string
          event_name: string
          figures: NonNullable<Json>
          finished_at: string
          id: string
          lines: NonNullable<Json>
          push_sent_at: string | null
          team_id: string
          wording: string
          wording_batch_id: string | null
          wording_requested_at: string | null
          wording_settled_at: string | null
        }
        ComputedFields: never
        Insert: {
          coach_id: string
          cost_usd?: number
          created_at?: string
          event_id: string
          event_kind: string
          event_name: string
          figures?: NonNullable<Json>
          finished_at: string
          id?: string
          lines: NonNullable<Json>
          push_sent_at?: string | null
          team_id: string
          wording?: string
          wording_batch_id?: string | null
          wording_requested_at?: string | null
          wording_settled_at?: string | null
        }
        Update: {
          coach_id?: string
          cost_usd?: number
          created_at?: string
          event_id?: string
          event_kind?: string
          event_name?: string
          figures?: NonNullable<Json>
          finished_at?: string
          id?: string
          lines?: NonNullable<Json>
          push_sent_at?: string | null
          team_id?: string
          wording?: string
          wording_batch_id?: string | null
          wording_requested_at?: string | null
          wording_settled_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_coachhelm_ask_digests_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coachhelm_ask_digests_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coachhelm_chat_conversations: {
        Row: {
          archived_at: string | null
          coach_id: string | null
          created_at: string
          id: string
          pinned: boolean
          player_id: string | null
          surface: string | null
          title: string | null
          tone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          coach_id?: string | null
          created_at?: string
          id?: string
          pinned?: boolean
          player_id?: string | null
          surface?: string | null
          title?: string | null
          tone?: string | null
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          coach_id?: string | null
          created_at?: string
          id?: string
          pinned?: boolean
          player_id?: string | null
          surface?: string | null
          title?: string | null
          tone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_coachhelm_chat_conversations_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coachhelm_chat_conversations_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coachhelm_chat_feedback: {
        Row: {
          coach_id: string | null
          conversation_id: string | null
          created_at: string
          id: string
          message_id: string
          player_id: string | null
          rater_user_id: string
          rating: string
          reason: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          coach_id?: string | null
          conversation_id?: string | null
          created_at?: string
          id?: string
          message_id: string
          player_id?: string | null
          rater_user_id?: string
          rating: string
          reason?: string | null
          updated_at?: string
        }
        Update: {
          coach_id?: string | null
          conversation_id?: string | null
          created_at?: string
          id?: string
          message_id?: string
          player_id?: string | null
          rater_user_id?: string
          rating?: string
          reason?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_coachhelm_chat_feedback_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coachhelm_chat_feedback_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "golf_coachhelm_chat_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coachhelm_chat_feedback_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coachhelm_chat_messages: {
        Row: {
          client_turn_id: string | null
          content: string | null
          conversation_id: string
          cost_usd: number | null
          created_at: string
          id: string
          model_messages: Json | null
          pending_decision: Json | null
          role: string
          status: string | null
          tool_calls: Json | null
          tool_results: Json | null
          ui_parts: Json | null
        }
        ComputedFields: never
        Insert: {
          client_turn_id?: string | null
          content?: string | null
          conversation_id: string
          cost_usd?: number | null
          created_at?: string
          id?: string
          model_messages?: Json | null
          pending_decision?: Json | null
          role: string
          status?: string | null
          tool_calls?: Json | null
          tool_results?: Json | null
          ui_parts?: Json | null
        }
        Update: {
          client_turn_id?: string | null
          content?: string | null
          conversation_id?: string
          cost_usd?: number | null
          created_at?: string
          id?: string
          model_messages?: Json | null
          pending_decision?: Json | null
          role?: string
          status?: string | null
          tool_calls?: Json | null
          tool_results?: Json | null
          ui_parts?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_coachhelm_chat_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "golf_coachhelm_chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coachhelm_coach_facts: {
        Row: {
          coach_id: string
          created_at: string
          id: string
          team_id: string
          text: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          coach_id: string
          created_at?: string
          id?: string
          team_id: string
          text: string
          updated_at?: string
        }
        Update: {
          coach_id?: string
          created_at?: string
          id?: string
          team_id?: string
          text?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_coachhelm_coach_facts_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coachhelm_coach_facts_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coachhelm_coach_weights: {
        Row: {
          coach_id: string
          insight_type: string
          intent: string
          sample_n: number
          updated_at: string
          weight: number
        }
        ComputedFields: never
        Insert: {
          coach_id: string
          insight_type: string
          intent: string
          sample_n?: number
          updated_at?: string
          weight?: number
        }
        Update: {
          coach_id?: string
          insight_type?: string
          intent?: string
          sample_n?: number
          updated_at?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "golf_coachhelm_coach_weights_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coachhelm_corrections: {
        Row: {
          alternative_cause_label: string | null
          author_role: string
          author_user_id: string
          checkpoint_round_id: string | null
          created_at: string
          free_text: string | null
          id: string
          insight_id: string
          kind: string
          player_id: string
          reason: string | null
          team_id: string | null
        }
        ComputedFields: never
        Insert: {
          alternative_cause_label?: string | null
          author_role: string
          author_user_id: string
          checkpoint_round_id?: string | null
          created_at?: string
          free_text?: string | null
          id?: string
          insight_id: string
          kind: string
          player_id: string
          reason?: string | null
          team_id?: string | null
        }
        Update: {
          alternative_cause_label?: string | null
          author_role?: string
          author_user_id?: string
          checkpoint_round_id?: string | null
          created_at?: string
          free_text?: string | null
          id?: string
          insight_id?: string
          kind?: string
          player_id?: string
          reason?: string | null
          team_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_coachhelm_corrections_checkpoint_round_id_fkey"
            columns: ["checkpoint_round_id"]
            isOneToOne: false
            referencedRelation: "golf_rounds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coachhelm_corrections_insight_id_fkey"
            columns: ["insight_id"]
            isOneToOne: false
            referencedRelation: "golf_coach_insights"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coachhelm_corrections_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coachhelm_corrections_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coachhelm_llm_budget: {
        Row: {
          budget_usd: number
          coach_id: string
          date: string
          spent_usd: number
          task_class_usage: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          budget_usd: number
          coach_id: string
          date: string
          spent_usd?: number
          task_class_usage?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          budget_usd?: number
          coach_id?: string
          date?: string
          spent_usd?: number
          task_class_usage?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_coachhelm_llm_budget_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coachhelm_llm_calls: {
        Row: {
          cache_read_tokens: number | null
          cache_write_tokens: number | null
          citations: Json | null
          coach_id: string | null
          completion_tokens: number
          cost_usd: number
          created_at: string
          fallback_to_template: boolean
          first_text_ms: number | null
          id: string
          model_id: string
          player_id: string | null
          prompt_hash: string
          prompt_tokens: number
          stop_reason: string | null
          surface: string | null
          task: string
          verified: boolean
        }
        ComputedFields: never
        Insert: {
          cache_read_tokens?: number | null
          cache_write_tokens?: number | null
          citations?: Json | null
          coach_id?: string | null
          completion_tokens: number
          cost_usd: number
          created_at?: string
          fallback_to_template?: boolean
          first_text_ms?: number | null
          id?: string
          model_id: string
          player_id?: string | null
          prompt_hash: string
          prompt_tokens: number
          stop_reason?: string | null
          surface?: string | null
          task: string
          verified: boolean
        }
        Update: {
          cache_read_tokens?: number | null
          cache_write_tokens?: number | null
          citations?: Json | null
          coach_id?: string | null
          completion_tokens?: number
          cost_usd?: number
          created_at?: string
          fallback_to_template?: boolean
          first_text_ms?: number | null
          id?: string
          model_id?: string
          player_id?: string | null
          prompt_hash?: string
          prompt_tokens?: number
          stop_reason?: string | null
          surface?: string | null
          task?: string
          verified?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "golf_coachhelm_llm_calls_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coachhelm_llm_calls_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coachhelm_player_state: {
        Row: {
          attempts_since: NonNullable<Json>
          checkpoint_count: number
          created_at: string
          last_checkpoint_at: string | null
          last_checkpoint_round_id: string | null
          player_id: string
          rounds_since: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts_since?: NonNullable<Json>
          checkpoint_count?: number
          created_at?: string
          last_checkpoint_at?: string | null
          last_checkpoint_round_id?: string | null
          player_id: string
          rounds_since?: number
          updated_at?: string
        }
        Update: {
          attempts_since?: NonNullable<Json>
          checkpoint_count?: number
          created_at?: string
          last_checkpoint_at?: string | null
          last_checkpoint_round_id?: string | null
          player_id?: string
          rounds_since?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_coachhelm_player_state_last_checkpoint_round_id_fkey"
            columns: ["last_checkpoint_round_id"]
            isOneToOne: false
            referencedRelation: "golf_rounds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coachhelm_player_state_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: true
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coachhelm_run_log: {
        Row: {
          candidates: number
          created_at: string
          engine_version: string
          families: NonNullable<Json>
          id: string
          m_gated: number
          m_recorded: number
          m_refused: number
          newest_round_id: string | null
          player_id: string
          run_at: string
          rungs: NonNullable<Json>
          shown: number
          support_version: string
          supported: number
          suppressed: NonNullable<Json>
          testable: number
          tests_in_run: number
          trigger: string
          watching: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          candidates?: number
          created_at?: string
          engine_version?: string
          families?: NonNullable<Json>
          id?: string
          m_gated?: number
          m_recorded?: number
          m_refused?: number
          newest_round_id?: string | null
          player_id: string
          run_at?: string
          rungs?: NonNullable<Json>
          shown?: number
          support_version?: string
          supported?: number
          suppressed?: NonNullable<Json>
          testable?: number
          tests_in_run?: number
          trigger?: string
          watching?: NonNullable<Json>
        }
        Update: {
          candidates?: number
          created_at?: string
          engine_version?: string
          families?: NonNullable<Json>
          id?: string
          m_gated?: number
          m_recorded?: number
          m_refused?: number
          newest_round_id?: string | null
          player_id?: string
          run_at?: string
          rungs?: NonNullable<Json>
          shown?: number
          support_version?: string
          supported?: number
          suppressed?: NonNullable<Json>
          testable?: number
          tests_in_run?: number
          trigger?: string
          watching?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "golf_coachhelm_run_log_newest_round_id_fkey"
            columns: ["newest_round_id"]
            isOneToOne: false
            referencedRelation: "golf_rounds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coachhelm_run_log_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coachhelm_settings: {
        Row: {
          auto_insights: boolean | null
          coach_id: string
          created_at: string | null
          disabled_at: string | null
          disabled_reason: string | null
          enabled: boolean | null
          focus_areas: string[] | null
          goal_assignment_default: string
          id: string
          insight_frequency: string | null
          llm_budget_usd_per_day: number | null
          llm_narrative_enabled: boolean
          min_rounds_for_insights: number | null
          team_id: string | null
          trend_alerts: boolean | null
          updated_at: string | null
          user_id: string | null
          weekly_summary: boolean | null
        }
        ComputedFields: never
        Insert: {
          auto_insights?: boolean | null
          coach_id: string
          created_at?: string | null
          disabled_at?: string | null
          disabled_reason?: string | null
          enabled?: boolean | null
          focus_areas?: string[] | null
          goal_assignment_default?: string
          id?: string
          insight_frequency?: string | null
          llm_budget_usd_per_day?: number | null
          llm_narrative_enabled?: boolean
          min_rounds_for_insights?: number | null
          team_id?: string | null
          trend_alerts?: boolean | null
          updated_at?: string | null
          user_id?: string | null
          weekly_summary?: boolean | null
        }
        Update: {
          auto_insights?: boolean | null
          coach_id?: string
          created_at?: string | null
          disabled_at?: string | null
          disabled_reason?: string | null
          enabled?: boolean | null
          focus_areas?: string[] | null
          goal_assignment_default?: string
          id?: string
          insight_frequency?: string | null
          llm_budget_usd_per_day?: number | null
          llm_narrative_enabled?: boolean
          min_rounds_for_insights?: number | null
          team_id?: string | null
          trend_alerts?: boolean | null
          updated_at?: string | null
          user_id?: string | null
          weekly_summary?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_coachhelm_settings_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: true
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coachhelm_settings_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coachhelm_settings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_confidence_calibration: {
        Row: {
          actual_accuracy: number
          bucket: number
          calibration_error: number
          correct_count: number
          created_at: string
          prediction_type: string
          predictions_count: number
          sample_size: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_accuracy?: number
          bucket: number
          calibration_error?: number
          correct_count?: number
          created_at?: string
          prediction_type: string
          predictions_count?: number
          sample_size?: number
          updated_at?: string
        }
        Update: {
          actual_accuracy?: number
          bucket?: number
          calibration_error?: number
          correct_count?: number
          created_at?: string
          prediction_type?: string
          predictions_count?: number
          sample_size?: number
          updated_at?: string
        }
        Relationships: []
      }
      golf_content_reports: {
        Row: {
          content_snapshot: string
          content_type: string
          conversation_id: string | null
          created_at: string
          id: string
          message_created_at: string | null
          message_id: string | null
          note: string | null
          reason: string
          reported_user_id: string | null
          reporter_id: string | null
          resolved_at: string | null
          resolved_by: string | null
          snapshot_has_attachments: boolean
          status: string
          team_id: string | null
        }
        ComputedFields: never
        Insert: {
          content_snapshot?: string
          content_type?: string
          conversation_id?: string | null
          created_at?: string
          id?: string
          message_created_at?: string | null
          message_id?: string | null
          note?: string | null
          reason: string
          reported_user_id?: string | null
          reporter_id?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          snapshot_has_attachments?: boolean
          status?: string
          team_id?: string | null
        }
        Update: {
          content_snapshot?: string
          content_type?: string
          conversation_id?: string | null
          created_at?: string
          id?: string
          message_created_at?: string | null
          message_id?: string | null
          note?: string | null
          reason?: string
          reported_user_id?: string | null
          reporter_id?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          snapshot_has_attachments?: boolean
          status?: string
          team_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_content_reports_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "golf_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_content_reports_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "golf_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_content_reports_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_conversation_departures: {
        Row: {
          conversation_id: string
          left_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          left_at?: string
          user_id: string
        }
        Update: {
          conversation_id?: string
          left_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_conversation_departures_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "golf_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_conversation_participants: {
        Row: {
          conversation_id: string
          hidden_at: string | null
          id: string
          joined_at: string | null
          last_read_at: string | null
          marked_unread_at: string | null
          muted_until: string | null
          notification_level: string
          sees_from: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          hidden_at?: string | null
          id?: string
          joined_at?: string | null
          last_read_at?: string | null
          marked_unread_at?: string | null
          muted_until?: string | null
          notification_level?: string
          sees_from?: string | null
          user_id: string
        }
        Update: {
          conversation_id?: string
          hidden_at?: string | null
          id?: string
          joined_at?: string | null
          last_read_at?: string | null
          marked_unread_at?: string | null
          muted_until?: string | null
          notification_level?: string
          sees_from?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_conversation_participants_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "golf_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_conversation_participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_conversation_pins: {
        Row: {
          conversation_id: string
          pinned_at: string
          position: number
          team_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          pinned_at?: string
          position: number
          team_id?: string | null
          user_id: string
        }
        Update: {
          conversation_id?: string
          pinned_at?: string
          position?: number
          team_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_conversation_pins_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "golf_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_conversation_read_marks: {
        Row: {
          conversation_id: string
          id: number
          is_baseline: boolean
          read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          id?: never
          is_baseline?: boolean
          read_at: string
          user_id: string
        }
        Update: {
          conversation_id?: string
          id?: never
          is_baseline?: boolean
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_conversation_read_marks_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "golf_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_conversation_read_marks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_conversations: {
        Row: {
          created_at: string | null
          created_by: string | null
          id: string
          is_team_channel: boolean | null
          is_team_chat: boolean | null
          team_id: string | null
          title: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_team_channel?: boolean | null
          is_team_chat?: boolean | null
          team_id?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_team_channel?: boolean | null
          is_team_chat?: boolean | null
          team_id?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_conversations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_conversations_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_course_edit_history: {
        Row: {
          action: string
          changes: Json | null
          course_id: string
          created_at: string
          edited_by_team_id: string | null
          edited_by_user_id: string | null
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          changes?: Json | null
          course_id: string
          created_at?: string
          edited_by_team_id?: string | null
          edited_by_user_id?: string | null
          id?: string
        }
        Update: {
          action?: string
          changes?: Json | null
          course_id?: string
          created_at?: string
          edited_by_team_id?: string | null
          edited_by_user_id?: string | null
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_course_edit_history_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "golf_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_course_edit_history_edited_by_team_id_fkey"
            columns: ["edited_by_team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_course_holes: {
        Row: {
          course_id: string
          created_at: string | null
          handicap_index: number | null
          hole_number: number
          id: string
          par: number
          yardage: number | null
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string | null
          handicap_index?: number | null
          hole_number: number
          id?: string
          par: number
          yardage?: number | null
        }
        Update: {
          course_id?: string
          created_at?: string | null
          handicap_index?: number | null
          hole_number?: number
          id?: string
          par?: number
          yardage?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_course_holes_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "golf_courses"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_course_same_names: {
        Row: {
          created_at: string
          created_by: string | null
          from_key: string
          from_name: string
          id: string
          same_course: boolean
          team_id: string
          to_key: string
          to_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          from_key: string
          from_name: string
          id?: string
          same_course?: boolean
          team_id: string
          to_key: string
          to_name: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          from_key?: string
          from_name?: string
          id?: string
          same_course?: boolean
          team_id?: string
          to_key?: string
          to_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_course_same_names_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_course_tee_edit_history: {
        Row: {
          action: string
          changes: Json | null
          created_at: string
          edited_by_team_id: string | null
          edited_by_user_id: string | null
          id: string
          tee_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          changes?: Json | null
          created_at?: string
          edited_by_team_id?: string | null
          edited_by_user_id?: string | null
          id?: string
          tee_id: string
        }
        Update: {
          action?: string
          changes?: Json | null
          created_at?: string
          edited_by_team_id?: string | null
          edited_by_user_id?: string | null
          id?: string
          tee_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_course_tee_edit_history_edited_by_team_id_fkey"
            columns: ["edited_by_team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_course_tee_edit_history_tee_id_fkey"
            columns: ["tee_id"]
            isOneToOne: false
            referencedRelation: "golf_course_tees"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_course_tee_holes: {
        Row: {
          created_at: string
          handicap_index: number | null
          hole_number: number
          id: string
          par: number
          tee_id: string
          updated_at: string
          yardage: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          handicap_index?: number | null
          hole_number: number
          id?: string
          par: number
          tee_id: string
          updated_at?: string
          yardage?: number | null
        }
        Update: {
          created_at?: string
          handicap_index?: number | null
          hole_number?: number
          id?: string
          par?: number
          tee_id?: string
          updated_at?: string
          yardage?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_course_tee_holes_tee_id_fkey"
            columns: ["tee_id"]
            isOneToOne: false
            referencedRelation: "golf_course_tees"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_course_tees: {
        Row: {
          category: string | null
          course_id: string
          course_rating: number | null
          created_at: string
          created_by_team_id: string | null
          created_by_user_id: string | null
          deleted_at: string | null
          holes_count: number
          id: string
          is_draft: boolean
          last_edited_at: string | null
          last_edited_by_team_id: string | null
          last_edited_by_user_id: string | null
          normalized_tee_name: string
          slope_rating: number | null
          source: string | null
          tee_color: string | null
          tee_name: string
          total_par: number | null
          total_yards: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          course_id: string
          course_rating?: number | null
          created_at?: string
          created_by_team_id?: string | null
          created_by_user_id?: string | null
          deleted_at?: string | null
          holes_count?: number
          id?: string
          is_draft?: boolean
          last_edited_at?: string | null
          last_edited_by_team_id?: string | null
          last_edited_by_user_id?: string | null
          normalized_tee_name: string
          slope_rating?: number | null
          source?: string | null
          tee_color?: string | null
          tee_name: string
          total_par?: number | null
          total_yards?: number | null
          updated_at?: string
        }
        Update: {
          category?: string | null
          course_id?: string
          course_rating?: number | null
          created_at?: string
          created_by_team_id?: string | null
          created_by_user_id?: string | null
          deleted_at?: string | null
          holes_count?: number
          id?: string
          is_draft?: boolean
          last_edited_at?: string | null
          last_edited_by_team_id?: string | null
          last_edited_by_user_id?: string | null
          normalized_tee_name?: string
          slope_rating?: number | null
          source?: string | null
          tee_color?: string | null
          tee_name?: string
          total_par?: number | null
          total_yards?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_course_tees_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "golf_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_course_tees_created_by_team_id_fkey"
            columns: ["created_by_team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_course_tees_last_edited_by_team_id_fkey"
            columns: ["last_edited_by_team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_courses: {
        Row: {
          address: string | null
          city: string | null
          country: string | null
          course_rating: number | null
          created_at: string | null
          created_by_team_id: string | null
          created_by_user_id: string | null
          deleted_at: string | null
          holes: number | null
          id: string
          image_url: string | null
          last_edited_at: string | null
          last_edited_by_team_id: string | null
          last_edited_by_user_id: string | null
          name: string
          normalized_name: string | null
          par: number | null
          slope_rating: number | null
          slug: string | null
          source: string | null
          state: string | null
          updated_at: string | null
          website: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          city?: string | null
          country?: string | null
          course_rating?: number | null
          created_at?: string | null
          created_by_team_id?: string | null
          created_by_user_id?: string | null
          deleted_at?: string | null
          holes?: number | null
          id?: string
          image_url?: string | null
          last_edited_at?: string | null
          last_edited_by_team_id?: string | null
          last_edited_by_user_id?: string | null
          name: string
          normalized_name?: string | null
          par?: number | null
          slope_rating?: number | null
          slug?: string | null
          source?: string | null
          state?: string | null
          updated_at?: string | null
          website?: string | null
        }
        Update: {
          address?: string | null
          city?: string | null
          country?: string | null
          course_rating?: number | null
          created_at?: string | null
          created_by_team_id?: string | null
          created_by_user_id?: string | null
          deleted_at?: string | null
          holes?: number | null
          id?: string
          image_url?: string | null
          last_edited_at?: string | null
          last_edited_by_team_id?: string | null
          last_edited_by_user_id?: string | null
          name?: string
          normalized_name?: string | null
          par?: number | null
          slope_rating?: number | null
          slug?: string | null
          source?: string | null
          state?: string | null
          updated_at?: string | null
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_courses_created_by_team_id_fkey"
            columns: ["created_by_team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_courses_last_edited_by_team_id_fkey"
            columns: ["last_edited_by_team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_demo_sessions: {
        Row: {
          crm_coach_id: string | null
          email: string
          entered_at: string
          id: string
          ip: string | null
          metadata: NonNullable<Json>
          name: string
          quality_reason: string | null
          referrer: string | null
          school: string | null
          traffic_quality: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          crm_coach_id?: string | null
          email: string
          entered_at?: string
          id?: string
          ip?: string | null
          metadata?: NonNullable<Json>
          name: string
          quality_reason?: string | null
          referrer?: string | null
          school?: string | null
          traffic_quality?: string | null
          user_agent?: string | null
        }
        Update: {
          crm_coach_id?: string | null
          email?: string
          entered_at?: string
          id?: string
          ip?: string | null
          metadata?: NonNullable<Json>
          name?: string
          quality_reason?: string | null
          referrer?: string | null
          school?: string | null
          traffic_quality?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_demo_sessions_crm_coach_id_fkey"
            columns: ["crm_coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coach_engagement"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "golf_demo_sessions_crm_coach_id_fkey"
            columns: ["crm_coach_id"]
            isOneToOne: false
            referencedRelation: "crm_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_demo_sessions_crm_coach_id_fkey"
            columns: ["crm_coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coach_signal_summary"
            referencedColumns: ["coach_id"]
          },
          {
            foreignKeyName: "golf_demo_sessions_crm_coach_id_fkey"
            columns: ["crm_coach_id"]
            isOneToOne: false
            referencedRelation: "v_crm_coaches_by_school"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_division_cohort: {
        Row: {
          cohort_avg: number
          cohort_n: number
          computed_at: string
          gender: string
          level: string
          metric_id: string
        }
        ComputedFields: never
        Insert: {
          cohort_avg: number
          cohort_n: number
          computed_at?: string
          gender: string
          level: string
          metric_id: string
        }
        Update: {
          cohort_avg?: number
          cohort_n?: number
          computed_at?: string
          gender?: string
          level?: string
          metric_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_division_cohort_metric_id_fkey"
            columns: ["metric_id"]
            isOneToOne: false
            referencedRelation: "golf_metrics"
            referencedColumns: ["metric_id"]
          },
        ]
      }
      golf_document_versions: {
        Row: {
          change_notes: string | null
          created_at: string | null
          document_id: string
          file_name: string | null
          file_size: number | null
          file_url: string
          id: string
          mime_type: string | null
          storage_path: string | null
          uploaded_by: string | null
          version_number: number
        }
        ComputedFields: never
        Insert: {
          change_notes?: string | null
          created_at?: string | null
          document_id: string
          file_name?: string | null
          file_size?: number | null
          file_url: string
          id?: string
          mime_type?: string | null
          storage_path?: string | null
          uploaded_by?: string | null
          version_number: number
        }
        Update: {
          change_notes?: string | null
          created_at?: string | null
          document_id?: string
          file_name?: string | null
          file_size?: number | null
          file_url?: string
          id?: string
          mime_type?: string | null
          storage_path?: string | null
          uploaded_by?: string | null
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "golf_document_versions_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "golf_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_documents: {
        Row: {
          category: string | null
          created_at: string | null
          current_version_id: string | null
          description: string | null
          file_size: number | null
          file_type: string | null
          file_url: string | null
          folder: string | null
          id: string
          is_public: boolean | null
          is_test: boolean
          practice_plan_id: string | null
          team_id: string
          title: string
          updated_at: string | null
          uploaded_by: string | null
          version_count: number | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string | null
          current_version_id?: string | null
          description?: string | null
          file_size?: number | null
          file_type?: string | null
          file_url?: string | null
          folder?: string | null
          id?: string
          is_public?: boolean | null
          is_test?: boolean
          practice_plan_id?: string | null
          team_id: string
          title: string
          updated_at?: string | null
          uploaded_by?: string | null
          version_count?: number | null
        }
        Update: {
          category?: string | null
          created_at?: string | null
          current_version_id?: string | null
          description?: string | null
          file_size?: number | null
          file_type?: string | null
          file_url?: string | null
          folder?: string | null
          id?: string
          is_public?: boolean | null
          is_test?: boolean
          practice_plan_id?: string | null
          team_id?: string
          title?: string
          updated_at?: string | null
          uploaded_by?: string | null
          version_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_documents_current_version_id_fkey"
            columns: ["current_version_id"]
            isOneToOne: false
            referencedRelation: "golf_document_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_documents_practice_plan_id_fkey"
            columns: ["practice_plan_id"]
            isOneToOne: false
            referencedRelation: "golf_practice_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_documents_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_drills: {
        Row: {
          category: string
          created_at: string | null
          description: string
          difficulty: string
          duration_min: number
          id: string
          impacts_metric_id: string | null
          slug: string
          tags: string[]
          title: string
          video_url: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string | null
          description: string
          difficulty: string
          duration_min: number
          id?: string
          impacts_metric_id?: string | null
          slug: string
          tags?: string[]
          title: string
          video_url?: string | null
        }
        Update: {
          category?: string
          created_at?: string | null
          description?: string
          difficulty?: string
          duration_min?: number
          id?: string
          impacts_metric_id?: string | null
          slug?: string
          tags?: string[]
          title?: string
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_drills_impacts_metric_id_fkey"
            columns: ["impacts_metric_id"]
            isOneToOne: false
            referencedRelation: "golf_metrics"
            referencedColumns: ["metric_id"]
          },
        ]
      }
      golf_event_attendance: {
        Row: {
          attendance_status: string | null
          checked_in: boolean | null
          checked_in_at: string | null
          created_at: string | null
          event_id: string
          id: string
          notes: string | null
          notified_at: string | null
          player_id: string
          rsvp_at: string | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          attendance_status?: string | null
          checked_in?: boolean | null
          checked_in_at?: string | null
          created_at?: string | null
          event_id: string
          id?: string
          notes?: string | null
          notified_at?: string | null
          player_id: string
          rsvp_at?: string | null
          status?: string | null
        }
        Update: {
          attendance_status?: string | null
          checked_in?: boolean | null
          checked_in_at?: string | null
          created_at?: string | null
          event_id?: string
          id?: string
          notes?: string | null
          notified_at?: string | null
          player_id?: string
          rsvp_at?: string | null
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_event_attendance_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "golf_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_event_attendance_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_event_documents: {
        Row: {
          attached_at: string
          attached_by: string | null
          document_id: string
          event_id: string
          note: string | null
        }
        ComputedFields: never
        Insert: {
          attached_at?: string
          attached_by?: string | null
          document_id: string
          event_id: string
          note?: string | null
        }
        Update: {
          attached_at?: string
          attached_by?: string | null
          document_id?: string
          event_id?: string
          note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_event_documents_attached_by_fkey"
            columns: ["attached_by"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_event_documents_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "golf_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_event_documents_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "golf_events"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_events: {
        Row: {
          all_day: boolean | null
          cancellation_reason: string | null
          cancelled_at: string | null
          course_id: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          end_time: string | null
          event_type: string
          id: string
          is_test: boolean
          location: string | null
          max_attendees: number | null
          metadata: Json | null
          parent_event_id: string | null
          plan_id: string | null
          recurrence_rule: string | null
          recurring: boolean | null
          requires_rsvp: boolean | null
          rsvp_deadline: string | null
          start_time: string
          status: string | null
          team_id: string
          title: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          all_day?: boolean | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          course_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          end_time?: string | null
          event_type: string
          id?: string
          is_test?: boolean
          location?: string | null
          max_attendees?: number | null
          metadata?: Json | null
          parent_event_id?: string | null
          plan_id?: string | null
          recurrence_rule?: string | null
          recurring?: boolean | null
          requires_rsvp?: boolean | null
          rsvp_deadline?: string | null
          start_time: string
          status?: string | null
          team_id: string
          title: string
          updated_at?: string | null
        }
        Update: {
          all_day?: boolean | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          course_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          end_time?: string | null
          event_type?: string
          id?: string
          is_test?: boolean
          location?: string | null
          max_attendees?: number | null
          metadata?: Json | null
          parent_event_id?: string | null
          plan_id?: string | null
          recurrence_rule?: string | null
          recurring?: boolean | null
          requires_rsvp?: boolean | null
          rsvp_deadline?: string | null
          start_time?: string
          status?: string | null
          team_id?: string
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_events_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "golf_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_events_parent_event_id_fkey"
            columns: ["parent_event_id"]
            isOneToOne: false
            referencedRelation: "golf_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_events_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "golf_practice_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_focus_area_criteria: {
        Row: {
          created_at: string
          created_by_user_id: string
          focus_area_id: string
          id: string
          label: string
          met: boolean
          met_at: string | null
          player_id: string
          source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_user_id: string
          focus_area_id: string
          id?: string
          label: string
          met?: boolean
          met_at?: string | null
          player_id: string
          source: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by_user_id?: string
          focus_area_id?: string
          id?: string
          label?: string
          met?: boolean
          met_at?: string | null
          player_id?: string
          source?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_focus_area_criteria_focus_area_id_fkey"
            columns: ["focus_area_id"]
            isOneToOne: false
            referencedRelation: "golf_player_focus_areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_focus_area_criteria_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_focus_area_practice_sessions: {
        Row: {
          client_request_id: string
          created_at: string
          drill_id: string | null
          focus_area_id: string
          id: string
          logged_by_role: string
          logged_by_user_id: string
          note: string | null
          player_id: string
          practiced_at: string
          reps: number | null
        }
        ComputedFields: never
        Insert: {
          client_request_id: string
          created_at?: string
          drill_id?: string | null
          focus_area_id: string
          id?: string
          logged_by_role: string
          logged_by_user_id: string
          note?: string | null
          player_id: string
          practiced_at: string
          reps?: number | null
        }
        Update: {
          client_request_id?: string
          created_at?: string
          drill_id?: string | null
          focus_area_id?: string
          id?: string
          logged_by_role?: string
          logged_by_user_id?: string
          note?: string | null
          player_id?: string
          practiced_at?: string
          reps?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_focus_area_practice_sessions_focus_area_id_fkey"
            columns: ["focus_area_id"]
            isOneToOne: false
            referencedRelation: "golf_player_focus_areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_focus_area_practice_sessions_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_global_patterns: {
        Row: {
          average_impact: number
          conditions: NonNullable<Json>
          confidence: number
          contributing_players: string[]
          created_at: string
          id: string
          instance_count: number
          outcomes: NonNullable<Json>
          pattern_type: string
          player_count: number
          prevalence: number
          signature: string
          updated_at: string
          varied_by_handicap: NonNullable<Json>
          varied_by_tier: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          average_impact?: number
          conditions?: NonNullable<Json>
          confidence?: number
          contributing_players?: string[]
          created_at?: string
          id?: string
          instance_count?: number
          outcomes?: NonNullable<Json>
          pattern_type: string
          player_count?: number
          prevalence?: number
          signature: string
          updated_at?: string
          varied_by_handicap?: NonNullable<Json>
          varied_by_tier?: NonNullable<Json>
        }
        Update: {
          average_impact?: number
          conditions?: NonNullable<Json>
          confidence?: number
          contributing_players?: string[]
          created_at?: string
          id?: string
          instance_count?: number
          outcomes?: NonNullable<Json>
          pattern_type?: string
          player_count?: number
          prevalence?: number
          signature?: string
          updated_at?: string
          varied_by_handicap?: NonNullable<Json>
          varied_by_tier?: NonNullable<Json>
        }
        Relationships: []
      }
      golf_goal_suggestions: {
        Row: {
          acted_at: string | null
          expires_at: string
          id: string
          metric_id: string
          origin_insight_id: string | null
          player_id: string
          snooze_until: string | null
          state: string
          suggested_at: string
          suggested_target_value: number | null
          suggested_window_days: number
        }
        ComputedFields: never
        Insert: {
          acted_at?: string | null
          expires_at?: string
          id?: string
          metric_id: string
          origin_insight_id?: string | null
          player_id: string
          snooze_until?: string | null
          state?: string
          suggested_at?: string
          suggested_target_value?: number | null
          suggested_window_days?: number
        }
        Update: {
          acted_at?: string | null
          expires_at?: string
          id?: string
          metric_id?: string
          origin_insight_id?: string | null
          player_id?: string
          snooze_until?: string | null
          state?: string
          suggested_at?: string
          suggested_target_value?: number | null
          suggested_window_days?: number
        }
        Relationships: [
          {
            foreignKeyName: "golf_goal_suggestions_metric_id_fkey"
            columns: ["metric_id"]
            isOneToOne: false
            referencedRelation: "golf_metrics"
            referencedColumns: ["metric_id"]
          },
          {
            foreignKeyName: "golf_goal_suggestions_origin_insight_id_fkey"
            columns: ["origin_insight_id"]
            isOneToOne: false
            referencedRelation: "golf_coach_insights"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_goal_suggestions_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_goals: {
        Row: {
          baseline_value: number | null
          category: string
          coach_assignment_mode: string | null
          coach_id_if_assigned: string | null
          created_at: string
          created_by_user_id: string | null
          creator_role: string
          current_value: number | null
          ends_at: string
          id: string
          metric_id: string
          origin: string
          origin_insight_id: string | null
          outcome_evaluated_at: string | null
          player_accepted_at: string | null
          player_decline_reason: string | null
          player_declined_at: string | null
          player_id: string
          shared_at: string | null
          shared_with_coach: boolean
          snapshots: NonNullable<Json>
          started_at: string
          state: string
          target_source: string | null
          target_value: number | null
          team_id: string | null
          title: string
          transfer_reason: string | null
          updated_at: string
          window_days: number | null
        }
        ComputedFields: never
        Insert: {
          baseline_value?: number | null
          category: string
          coach_assignment_mode?: string | null
          coach_id_if_assigned?: string | null
          created_at?: string
          created_by_user_id?: string | null
          creator_role: string
          current_value?: number | null
          ends_at: string
          id?: string
          metric_id: string
          origin?: string
          origin_insight_id?: string | null
          outcome_evaluated_at?: string | null
          player_accepted_at?: string | null
          player_decline_reason?: string | null
          player_declined_at?: string | null
          player_id: string
          shared_at?: string | null
          shared_with_coach?: boolean
          snapshots?: NonNullable<Json>
          started_at?: string
          state?: string
          target_source?: string | null
          target_value?: number | null
          team_id?: string | null
          title: string
          transfer_reason?: string | null
          updated_at?: string
          window_days?: never
        }
        Update: {
          baseline_value?: number | null
          category?: string
          coach_assignment_mode?: string | null
          coach_id_if_assigned?: string | null
          created_at?: string
          created_by_user_id?: string | null
          creator_role?: string
          current_value?: number | null
          ends_at?: string
          id?: string
          metric_id?: string
          origin?: string
          origin_insight_id?: string | null
          outcome_evaluated_at?: string | null
          player_accepted_at?: string | null
          player_decline_reason?: string | null
          player_declined_at?: string | null
          player_id?: string
          shared_at?: string | null
          shared_with_coach?: boolean
          snapshots?: NonNullable<Json>
          started_at?: string
          state?: string
          target_source?: string | null
          target_value?: number | null
          team_id?: string | null
          title?: string
          transfer_reason?: string | null
          updated_at?: string
          window_days?: never
        }
        Relationships: [
          {
            foreignKeyName: "golf_goals_coach_id_if_assigned_fkey"
            columns: ["coach_id_if_assigned"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_goals_created_by_user_id_fkey"
            columns: ["created_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_goals_metric_id_fkey"
            columns: ["metric_id"]
            isOneToOne: false
            referencedRelation: "golf_metrics"
            referencedColumns: ["metric_id"]
          },
          {
            foreignKeyName: "golf_goals_origin_insight_id_fkey"
            columns: ["origin_insight_id"]
            isOneToOne: false
            referencedRelation: "golf_coach_insights"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_goals_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_goals_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_holes: {
        Row: {
          created_at: string | null
          fairway_hit: boolean | null
          gir: boolean | null
          hole_number: number
          id: string
          notes: string | null
          par: number
          penalty_strokes: number | null
          putts: number | null
          round_id: string
          sand_save: boolean | null
          score: number | null
          up_and_down: boolean | null
          yardage: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          fairway_hit?: boolean | null
          gir?: boolean | null
          hole_number: number
          id?: string
          notes?: string | null
          par: number
          penalty_strokes?: number | null
          putts?: number | null
          round_id: string
          sand_save?: boolean | null
          score?: number | null
          up_and_down?: boolean | null
          yardage?: number | null
        }
        Update: {
          created_at?: string | null
          fairway_hit?: boolean | null
          gir?: boolean | null
          hole_number?: number
          id?: string
          notes?: string | null
          par?: number
          penalty_strokes?: number | null
          putts?: number | null
          round_id?: string
          sand_save?: boolean | null
          score?: number | null
          up_and_down?: boolean | null
          yardage?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_holes_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "golf_rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_hours_adjustments: {
        Row: {
          counted: boolean
          created_by: string | null
          event_id: string
          hours: number | null
          id: string
          note: string | null
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          counted?: boolean
          created_by?: string | null
          event_id: string
          hours?: number | null
          id?: string
          note?: string | null
          team_id: string
          updated_at?: string
        }
        Update: {
          counted?: boolean
          created_by?: string | null
          event_id?: string
          hours?: number | null
          id?: string
          note?: string | null
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_hours_adjustments_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "golf_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_hours_adjustments_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_ingest_connections: {
        Row: {
          access_token_encrypted: string
          created_at: string
          expires_at: string | null
          last_synced_at: string | null
          player_id: string
          provider: string
          refresh_token_encrypted: string | null
          state: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_token_encrypted: string
          created_at?: string
          expires_at?: string | null
          last_synced_at?: string | null
          player_id: string
          provider: string
          refresh_token_encrypted?: string | null
          state?: string
          updated_at?: string
        }
        Update: {
          access_token_encrypted?: string
          created_at?: string
          expires_at?: string | null
          last_synced_at?: string | null
          player_id?: string
          provider?: string
          refresh_token_encrypted?: string | null
          state?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_ingest_connections_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_ingest_sync_log: {
        Row: {
          error_detail: string | null
          errors_count: number
          id: string
          player_id: string
          provider: string
          ran_at: string
          rounds_inserted: number
          shots_inserted: number
        }
        ComputedFields: never
        Insert: {
          error_detail?: string | null
          errors_count?: number
          id?: string
          player_id: string
          provider: string
          ran_at?: string
          rounds_inserted?: number
          shots_inserted?: number
        }
        Update: {
          error_detail?: string | null
          errors_count?: number
          id?: string
          player_id?: string
          provider?: string
          ran_at?: string
          rounds_inserted?: number
          shots_inserted?: number
        }
        Relationships: []
      }
      golf_insight_action: {
        Row: {
          action_type: string
          actor_id: string | null
          actor_role: string | null
          created_at: string
          id: string
          insight_id: string
          metadata: Json | null
          player_id: string
        }
        ComputedFields: never
        Insert: {
          action_type: string
          actor_id?: string | null
          actor_role?: string | null
          created_at?: string
          id?: string
          insight_id: string
          metadata?: Json | null
          player_id: string
        }
        Update: {
          action_type?: string
          actor_id?: string | null
          actor_role?: string | null
          created_at?: string
          id?: string
          insight_id?: string
          metadata?: Json | null
          player_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_insight_action_insight_id_fkey"
            columns: ["insight_id"]
            isOneToOne: false
            referencedRelation: "golf_coach_insights"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_insight_action_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_insight_drill_attachments: {
        Row: {
          drill_id: string
          insight_id: string
          rank: number
        }
        ComputedFields: never
        Insert: {
          drill_id: string
          insight_id: string
          rank?: number
        }
        Update: {
          drill_id?: string
          insight_id?: string
          rank?: number
        }
        Relationships: [
          {
            foreignKeyName: "golf_insight_drill_attachments_drill_id_fkey"
            columns: ["drill_id"]
            isOneToOne: false
            referencedRelation: "golf_drills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_insight_drill_attachments_insight_id_fkey"
            columns: ["insight_id"]
            isOneToOne: false
            referencedRelation: "golf_coach_insights"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_insight_effectiveness: {
        Row: {
          action_rate: number | null
          created_at: string | null
          effectiveness_score: number | null
          id: string
          improvement_rate: number | null
          insight_type: string
          insights_acted_upon: number | null
          insights_dismissed: number | null
          insights_generated: number | null
          insights_with_outcome: number | null
          mean_absolute_error: number | null
          outcomes_improved: number | null
          outcomes_no_change: number | null
          outcomes_worsened: number | null
          period_end: string
          period_start: string
          predictions_accurate: number | null
          predictions_made: number | null
          team_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          action_rate?: number | null
          created_at?: string | null
          effectiveness_score?: number | null
          id?: string
          improvement_rate?: number | null
          insight_type: string
          insights_acted_upon?: number | null
          insights_dismissed?: number | null
          insights_generated?: number | null
          insights_with_outcome?: number | null
          mean_absolute_error?: number | null
          outcomes_improved?: number | null
          outcomes_no_change?: number | null
          outcomes_worsened?: number | null
          period_end: string
          period_start: string
          predictions_accurate?: number | null
          predictions_made?: number | null
          team_id: string
          updated_at?: string | null
        }
        Update: {
          action_rate?: number | null
          created_at?: string | null
          effectiveness_score?: number | null
          id?: string
          improvement_rate?: number | null
          insight_type?: string
          insights_acted_upon?: number | null
          insights_dismissed?: number | null
          insights_generated?: number | null
          insights_with_outcome?: number | null
          mean_absolute_error?: number | null
          outcomes_improved?: number | null
          outcomes_no_change?: number | null
          outcomes_worsened?: number | null
          period_end?: string
          period_start?: string
          predictions_accurate?: number | null
          predictions_made?: number | null
          team_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_insight_effectiveness_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_insight_exposure: {
        Row: {
          coach_id: string | null
          created_at: string
          id: string
          insight_id: string
          player_id: string
          rank_factors: Json | null
          rank_position: number | null
          rank_score: number | null
          shown_at: string
          surface: string | null
        }
        ComputedFields: never
        Insert: {
          coach_id?: string | null
          created_at?: string
          id?: string
          insight_id: string
          player_id: string
          rank_factors?: Json | null
          rank_position?: number | null
          rank_score?: number | null
          shown_at?: string
          surface?: string | null
        }
        Update: {
          coach_id?: string | null
          created_at?: string
          id?: string
          insight_id?: string
          player_id?: string
          rank_factors?: Json | null
          rank_position?: number | null
          rank_score?: number | null
          shown_at?: string
          surface?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_insight_exposure_insight_id_fkey"
            columns: ["insight_id"]
            isOneToOne: false
            referencedRelation: "golf_coach_insights"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_insight_exposure_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_insight_generation_log: {
        Row: {
          created_at: string | null
          duration_ms: number | null
          engine_version: string | null
          id: string
          insight_type: string | null
          insights_generated: number | null
          player_id: string | null
          rounds_analyzed: number | null
          team_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          duration_ms?: number | null
          engine_version?: string | null
          id?: string
          insight_type?: string | null
          insights_generated?: number | null
          player_id?: string | null
          rounds_analyzed?: number | null
          team_id?: string | null
        }
        Update: {
          created_at?: string | null
          duration_ms?: number | null
          engine_version?: string | null
          id?: string
          insight_type?: string | null
          insights_generated?: number | null
          player_id?: string | null
          rounds_analyzed?: number | null
          team_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_insight_generation_log_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_insight_generation_log_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_insight_outcome: {
        Row: {
          baseline_value: number | null
          created_at: string
          id: string
          improvement: number | null
          insight_id: string
          measured_at: string
          metric: string | null
          outcome_value: number | null
          player_id: string
          related_round_id: string | null
          window_days: number | null
        }
        ComputedFields: never
        Insert: {
          baseline_value?: number | null
          created_at?: string
          id?: string
          improvement?: number | null
          insight_id: string
          measured_at?: string
          metric?: string | null
          outcome_value?: number | null
          player_id: string
          related_round_id?: string | null
          window_days?: number | null
        }
        Update: {
          baseline_value?: number | null
          created_at?: string
          id?: string
          improvement?: number | null
          insight_id?: string
          measured_at?: string
          metric?: string | null
          outcome_value?: number | null
          player_id?: string
          related_round_id?: string | null
          window_days?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_insight_outcome_insight_id_fkey"
            columns: ["insight_id"]
            isOneToOne: false
            referencedRelation: "golf_coach_insights"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_insight_outcome_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_insight_outcome_attribution: {
        Row: {
          attributed_at: string
          baseline_value: number
          control_value: number | null
          delta: number
          insight_id: string
          lift: number | null
          lift_ci_high: number | null
          lift_ci_low: number | null
          lift_z: number | null
          method_version: string | null
          n_rounds_after: number
          n_rounds_before: number
          n_rounds_control: number | null
          post_value: number
          surfaced_at: string
          target_metric_id: string
        }
        ComputedFields: never
        Insert: {
          attributed_at?: string
          baseline_value: number
          control_value?: number | null
          delta: number
          insight_id: string
          lift?: number | null
          lift_ci_high?: number | null
          lift_ci_low?: number | null
          lift_z?: number | null
          method_version?: string | null
          n_rounds_after: number
          n_rounds_before: number
          n_rounds_control?: number | null
          post_value: number
          surfaced_at: string
          target_metric_id: string
        }
        Update: {
          attributed_at?: string
          baseline_value?: number
          control_value?: number | null
          delta?: number
          insight_id?: string
          lift?: number | null
          lift_ci_high?: number | null
          lift_ci_low?: number | null
          lift_z?: number | null
          method_version?: string | null
          n_rounds_after?: number
          n_rounds_before?: number
          n_rounds_control?: number | null
          post_value?: number
          surfaced_at?: string
          target_metric_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_insight_outcome_attribution_insight_id_fkey"
            columns: ["insight_id"]
            isOneToOne: true
            referencedRelation: "golf_coach_insights"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_insight_player_feedback: {
        Row: {
          created_at: string
          id: string
          insight_id: string
          note: string | null
          player_id: string
          rating: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          insight_id: string
          note?: string | null
          player_id: string
          rating: string
        }
        Update: {
          created_at?: string
          id?: string
          insight_id?: string
          note?: string | null
          player_id?: string
          rating?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_insight_player_feedback_insight_id_fkey"
            columns: ["insight_id"]
            isOneToOne: false
            referencedRelation: "golf_coach_insights"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_insight_player_feedback_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_learned_behavior: {
        Row: {
          created_at: string | null
          entity_id: string
          entity_type: string
          id: string
          interaction_type: string
          metadata: Json | null
          target_type: string | null
          timestamp: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          entity_id: string
          entity_type: string
          id?: string
          interaction_type: string
          metadata?: Json | null
          target_type?: string | null
          timestamp?: string
        }
        Update: {
          created_at?: string | null
          entity_id?: string
          entity_type?: string
          id?: string
          interaction_type?: string
          metadata?: Json | null
          target_type?: string | null
          timestamp?: string
        }
        Relationships: []
      }
      golf_message_attachments: {
        Row: {
          created_at: string | null
          duration_seconds: number | null
          file_name: string
          file_size: number
          file_type: string
          height: number | null
          id: string
          message_id: string
          mime_type: string
          storage_path: string
          thumbnail_url: string | null
          updated_at: string | null
          url: string | null
          width: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          duration_seconds?: number | null
          file_name: string
          file_size: number
          file_type: string
          height?: number | null
          id?: string
          message_id: string
          mime_type: string
          storage_path: string
          thumbnail_url?: string | null
          updated_at?: string | null
          url?: string | null
          width?: number | null
        }
        Update: {
          created_at?: string | null
          duration_seconds?: number | null
          file_name?: string
          file_size?: number
          file_type?: string
          height?: number | null
          id?: string
          message_id?: string
          mime_type?: string
          storage_path?: string
          thumbnail_url?: string | null
          updated_at?: string | null
          url?: string | null
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_message_attachments_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "golf_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_message_edits: {
        Row: {
          content: string
          id: string
          message_id: string
          replaced_at: string
        }
        ComputedFields: never
        Insert: {
          content: string
          id?: string
          message_id: string
          replaced_at?: string
        }
        Update: {
          content?: string
          id?: string
          message_id?: string
          replaced_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_message_edits_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "golf_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_message_mentions: {
        Row: {
          created_at: string
          id: string
          mention_type: string
          mentioned_user_id: string | null
          message_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          mention_type: string
          mentioned_user_id?: string | null
          message_id: string
        }
        Update: {
          created_at?: string
          id?: string
          mention_type?: string
          mentioned_user_id?: string | null
          message_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_message_mentions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "golf_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_message_reactions: {
        Row: {
          created_at: string
          emoji: string
          id: string
          message_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          emoji: string
          id?: string
          message_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          emoji?: string
          id?: string
          message_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_message_reactions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "golf_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_message_responses: {
        Row: {
          choice: string
          created_at: string
          id: string
          message_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          choice: string
          created_at?: string
          id?: string
          message_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          choice?: string
          created_at?: string
          id?: string
          message_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_message_responses_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "golf_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string | null
          edited_at: string | null
          has_attachments: boolean | null
          id: string
          is_deleted: boolean | null
          is_test: boolean
          kind: string
          notify_anyway: boolean
          notify_anyway_pushed_at: string | null
          payload: Json | null
          pinned_at: string | null
          pinned_by: string | null
          read: boolean | null
          reply_to_id: string | null
          sender_id: string
          hidden_from_me: boolean | null
        }
        ComputedFields: "hidden_from_me"
        Insert: {
          content: string
          conversation_id: string
          created_at?: string | null
          edited_at?: string | null
          has_attachments?: boolean | null
          id?: string
          is_deleted?: boolean | null
          is_test?: boolean
          kind?: string
          notify_anyway?: boolean
          notify_anyway_pushed_at?: string | null
          payload?: Json | null
          pinned_at?: string | null
          pinned_by?: string | null
          read?: boolean | null
          reply_to_id?: string | null
          sender_id: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string | null
          edited_at?: string | null
          has_attachments?: boolean | null
          id?: string
          is_deleted?: boolean | null
          is_test?: boolean
          kind?: string
          notify_anyway?: boolean
          notify_anyway_pushed_at?: string | null
          payload?: Json | null
          pinned_at?: string | null
          pinned_by?: string | null
          read?: boolean | null
          reply_to_id?: string | null
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "golf_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_messages_reply_to_id_fkey"
            columns: ["reply_to_id"]
            isOneToOne: false
            referencedRelation: "golf_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_metrics: {
        Row: {
          active: boolean
          category: string
          created_at: string
          description: string | null
          direction: string
          display_label: string
          introduced_in_wave: string
          metric_id: string
          unit: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category: string
          created_at?: string
          description?: string | null
          direction: string
          display_label: string
          introduced_in_wave?: string
          metric_id: string
          unit: string
        }
        Update: {
          active?: boolean
          category?: string
          created_at?: string
          description?: string | null
          direction?: string
          display_label?: string
          introduced_in_wave?: string
          metric_id?: string
          unit?: string
        }
        Relationships: []
      }
      golf_patterns_v2: {
        Row: {
          actionability: number | null
          conditions: NonNullable<Json>
          confidence: number
          conviction: number | null
          created_at: string | null
          dismissed_at: string | null
          dismissed_reason: string | null
          first_detected: string | null
          id: string
          is_active: boolean | null
          last_occurrence: string | null
          lifecycle_state: string | null
          lift: number | null
          metadata: Json | null
          occurrence_count: number | null
          outcome: Json | null
          pattern_type: string
          player_id: string
          resolution_notes: string | null
          resolved_at: string | null
          sample_size: number | null
          severity: string | null
          source_round_ids: string[] | null
          stroke_impact: number | null
          strokes_impact: number | null
          support: number
          trend: string | null
          updated_at: string | null
          validated_by_coach: boolean | null
          validation_date: string | null
          validator_coach_id: string | null
        }
        ComputedFields: never
        Insert: {
          actionability?: number | null
          conditions?: NonNullable<Json>
          confidence?: number
          conviction?: number | null
          created_at?: string | null
          dismissed_at?: string | null
          dismissed_reason?: string | null
          first_detected?: string | null
          id?: string
          is_active?: boolean | null
          last_occurrence?: string | null
          lifecycle_state?: string | null
          lift?: number | null
          metadata?: Json | null
          occurrence_count?: number | null
          outcome?: Json | null
          pattern_type: string
          player_id: string
          resolution_notes?: string | null
          resolved_at?: string | null
          sample_size?: number | null
          severity?: string | null
          source_round_ids?: string[] | null
          stroke_impact?: number | null
          strokes_impact?: number | null
          support?: number
          trend?: string | null
          updated_at?: string | null
          validated_by_coach?: boolean | null
          validation_date?: string | null
          validator_coach_id?: string | null
        }
        Update: {
          actionability?: number | null
          conditions?: NonNullable<Json>
          confidence?: number
          conviction?: number | null
          created_at?: string | null
          dismissed_at?: string | null
          dismissed_reason?: string | null
          first_detected?: string | null
          id?: string
          is_active?: boolean | null
          last_occurrence?: string | null
          lifecycle_state?: string | null
          lift?: number | null
          metadata?: Json | null
          occurrence_count?: number | null
          outcome?: Json | null
          pattern_type?: string
          player_id?: string
          resolution_notes?: string | null
          resolved_at?: string | null
          sample_size?: number | null
          severity?: string | null
          source_round_ids?: string[] | null
          stroke_impact?: number | null
          strokes_impact?: number | null
          support?: number
          trend?: string | null
          updated_at?: string | null
          validated_by_coach?: boolean | null
          validation_date?: string | null
          validator_coach_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_patterns_v2_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_patterns_v2_validator_coach_id_fkey"
            columns: ["validator_coach_id"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_pga_standards: {
        Row: {
          as_of: string | null
          display_label: string
          div1_avg_value: number | null
          div2_avg_value: number | null
          div3_avg_value: number | null
          hs_avg_value: number | null
          korn_ferry_value: number | null
          metric_id: string
          pga_p25: number | null
          pga_p50: number | null
          pga_p75: number | null
          pga_tour_value: number | null
          season: string
          source: string | null
          source_url: string | null
          tour: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          as_of?: string | null
          display_label: string
          div1_avg_value?: number | null
          div2_avg_value?: number | null
          div3_avg_value?: number | null
          hs_avg_value?: number | null
          korn_ferry_value?: number | null
          metric_id: string
          pga_p25?: number | null
          pga_p50?: number | null
          pga_p75?: number | null
          pga_tour_value?: number | null
          season: string
          source?: string | null
          source_url?: string | null
          tour?: string
          updated_at?: string
        }
        Update: {
          as_of?: string | null
          display_label?: string
          div1_avg_value?: number | null
          div2_avg_value?: number | null
          div3_avg_value?: number | null
          hs_avg_value?: number | null
          korn_ferry_value?: number | null
          metric_id?: string
          pga_p25?: number | null
          pga_p50?: number | null
          pga_p75?: number | null
          pga_tour_value?: number | null
          season?: string
          source?: string | null
          source_url?: string | null
          tour?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_pga_standards_metric_id_fkey"
            columns: ["metric_id"]
            isOneToOne: false
            referencedRelation: "golf_metrics"
            referencedColumns: ["metric_id"]
          },
        ]
      }
      golf_platform_metrics_daily: {
        Row: {
          active_teams: number | null
          avg_engagement_score: number | null
          avg_rounds_per_active_player: number | null
          churn_at_risk_count: number | null
          created_at: string | null
          daily_active_users: number | null
          id: string
          insights_generated: number | null
          monthly_active_users: number | null
          new_signups: number | null
          patterns_detected: number | null
          reviews_created: number | null
          rounds_this_week: number | null
          rounds_today: number | null
          snapshot_date: string
          total_rounds: number | null
          total_users: number | null
          weekly_active_users: number | null
        }
        ComputedFields: never
        Insert: {
          active_teams?: number | null
          avg_engagement_score?: number | null
          avg_rounds_per_active_player?: number | null
          churn_at_risk_count?: number | null
          created_at?: string | null
          daily_active_users?: number | null
          id?: string
          insights_generated?: number | null
          monthly_active_users?: number | null
          new_signups?: number | null
          patterns_detected?: number | null
          reviews_created?: number | null
          rounds_this_week?: number | null
          rounds_today?: number | null
          snapshot_date: string
          total_rounds?: number | null
          total_users?: number | null
          weekly_active_users?: number | null
        }
        Update: {
          active_teams?: number | null
          avg_engagement_score?: number | null
          avg_rounds_per_active_player?: number | null
          churn_at_risk_count?: number | null
          created_at?: string | null
          daily_active_users?: number | null
          id?: string
          insights_generated?: number | null
          monthly_active_users?: number | null
          new_signups?: number | null
          patterns_detected?: number | null
          reviews_created?: number | null
          rounds_this_week?: number | null
          rounds_today?: number | null
          snapshot_date?: string
          total_rounds?: number | null
          total_users?: number | null
          weekly_active_users?: number | null
        }
        Relationships: []
      }
      golf_player_availability_coach_notes: {
        Row: {
          note: string
          player_id: string
          team_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          note: string
          player_id: string
          team_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          note?: string
          player_id?: string
          team_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_player_availability_coach_notes_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_player_availability_coach_notes_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_player_class_settings: {
        Row: {
          hold_pushes: boolean
          player_id: string
          share_status: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          hold_pushes?: boolean
          player_id: string
          share_status?: boolean
          updated_at?: string
        }
        Update: {
          hold_pushes?: boolean
          player_id?: string
          share_status?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_player_class_settings_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: true
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_player_classes: {
        Row: {
          building: string | null
          class_name: string
          color: string | null
          created_at: string | null
          credits: number | null
          days: string[] | null
          end_time: string | null
          id: string
          instructor: string | null
          notes: string | null
          player_id: string
          room: string | null
          semester: string | null
          start_time: string | null
          status_enabled: boolean
          team_id: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          building?: string | null
          class_name: string
          color?: string | null
          created_at?: string | null
          credits?: number | null
          days?: string[] | null
          end_time?: string | null
          id?: string
          instructor?: string | null
          notes?: string | null
          player_id: string
          room?: string | null
          semester?: string | null
          start_time?: string | null
          status_enabled?: boolean
          team_id?: string | null
          updated_at?: string | null
        }
        Update: {
          building?: string | null
          class_name?: string
          color?: string | null
          created_at?: string | null
          credits?: number | null
          days?: string[] | null
          end_time?: string | null
          id?: string
          instructor?: string | null
          notes?: string | null
          player_id?: string
          room?: string | null
          semester?: string | null
          start_time?: string | null
          status_enabled?: boolean
          team_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_player_classes_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_player_classes_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_player_courses: {
        Row: {
          average_score: number | null
          best_score: number | null
          course_id: string | null
          course_name: string | null
          created_at: string | null
          id: string
          last_played_at: string | null
          notes: string | null
          player_id: string
          relationship: string | null
          rounds_played: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          average_score?: number | null
          best_score?: number | null
          course_id?: string | null
          course_name?: string | null
          created_at?: string | null
          id?: string
          last_played_at?: string | null
          notes?: string | null
          player_id: string
          relationship?: string | null
          rounds_played?: number | null
          updated_at?: string | null
        }
        Update: {
          average_score?: number | null
          best_score?: number | null
          course_id?: string | null
          course_name?: string | null
          created_at?: string | null
          id?: string
          last_played_at?: string | null
          notes?: string | null
          player_id?: string
          relationship?: string | null
          rounds_played?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_player_courses_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "golf_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_player_courses_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_player_focus_areas: {
        Row: {
          area_type: string
          assigned_by: string | null
          baseline_n: number | null
          baseline_shrunk: number | null
          baseline_value: number | null
          check_after_rounds: number | null
          coach_id: string | null
          completed_at: string | null
          created_at: string | null
          criterion: Json | null
          current_value: number | null
          description: string | null
          drill_ids: string[] | null
          evidence_revision: string | null
          from_insight_id: string | null
          from_review_id: string | null
          horizon: Json | null
          id: string
          notes: string | null
          outcome_status: string | null
          player_id: string
          priority: number | null
          progress_notes: Json | null
          review_context: string | null
          snapshots: NonNullable<Json>
          started_at: string | null
          status: string | null
          target_date: string | null
          target_kind: string | null
          target_metric: string | null
          target_rounds: number | null
          target_value: number | null
          team_id: string | null
          title: string
          updated_at: string | null
          verdict: Json | null
        }
        ComputedFields: never
        Insert: {
          area_type: string
          assigned_by?: string | null
          baseline_n?: number | null
          baseline_shrunk?: number | null
          baseline_value?: number | null
          check_after_rounds?: number | null
          coach_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          criterion?: Json | null
          current_value?: number | null
          description?: string | null
          drill_ids?: string[] | null
          evidence_revision?: string | null
          from_insight_id?: string | null
          from_review_id?: string | null
          horizon?: Json | null
          id?: string
          notes?: string | null
          outcome_status?: string | null
          player_id: string
          priority?: number | null
          progress_notes?: Json | null
          review_context?: string | null
          snapshots?: NonNullable<Json>
          started_at?: string | null
          status?: string | null
          target_date?: string | null
          target_kind?: string | null
          target_metric?: string | null
          target_rounds?: number | null
          target_value?: number | null
          team_id?: string | null
          title: string
          updated_at?: string | null
          verdict?: Json | null
        }
        Update: {
          area_type?: string
          assigned_by?: string | null
          baseline_n?: number | null
          baseline_shrunk?: number | null
          baseline_value?: number | null
          check_after_rounds?: number | null
          coach_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          criterion?: Json | null
          current_value?: number | null
          description?: string | null
          drill_ids?: string[] | null
          evidence_revision?: string | null
          from_insight_id?: string | null
          from_review_id?: string | null
          horizon?: Json | null
          id?: string
          notes?: string | null
          outcome_status?: string | null
          player_id?: string
          priority?: number | null
          progress_notes?: Json | null
          review_context?: string | null
          snapshots?: NonNullable<Json>
          started_at?: string | null
          status?: string | null
          target_date?: string | null
          target_kind?: string | null
          target_metric?: string | null
          target_rounds?: number | null
          target_value?: number | null
          team_id?: string | null
          title?: string
          updated_at?: string | null
          verdict?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_player_focus_areas_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_player_focus_areas_from_review_id_fkey"
            columns: ["from_review_id"]
            isOneToOne: false
            referencedRelation: "golf_round_reviews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_player_focus_areas_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_player_focus_areas_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_player_genome: {
        Row: {
          computed_at: string
          player_id: string
          rounds_basis: number
          vector: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          computed_at?: string
          player_id: string
          rounds_basis: number
          vector: NonNullable<Json>
        }
        Update: {
          computed_at?: string
          player_id?: string
          rounds_basis?: number
          vector?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "golf_player_genome_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: true
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_player_notification_state: {
        Row: {
          created_at: string | null
          id: string
          last_announcements_seen_at: string | null
          last_travel_seen_at: string | null
          player_id: string
          prefs: NonNullable<Json>
          quiet_mode: boolean
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          last_announcements_seen_at?: string | null
          last_travel_seen_at?: string | null
          player_id: string
          prefs?: NonNullable<Json>
          quiet_mode?: boolean
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          last_announcements_seen_at?: string | null
          last_travel_seen_at?: string | null
          player_id?: string
          prefs?: NonNullable<Json>
          quiet_mode?: boolean
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_player_notification_state_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: true
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_player_standing: {
        Row: {
          basis: string | null
          computed_at: string
          layup_excluded_n: number | null
          level_avg: number | null
          level_n: number
          level_pct: number | null
          metric_id: string
          on_green_proximity_feet: number | null
          pga_delta: number | null
          pga_value: number
          player_id: string
          player_value: number
          team_avg: number | null
          team_n: number
          team_pct: number | null
        }
        ComputedFields: never
        Insert: {
          basis?: string | null
          computed_at?: string
          layup_excluded_n?: number | null
          level_avg?: number | null
          level_n?: number
          level_pct?: number | null
          metric_id: string
          on_green_proximity_feet?: number | null
          pga_delta?: number | null
          pga_value: number
          player_id: string
          player_value: number
          team_avg?: number | null
          team_n?: number
          team_pct?: number | null
        }
        Update: {
          basis?: string | null
          computed_at?: string
          layup_excluded_n?: number | null
          level_avg?: number | null
          level_n?: number
          level_pct?: number | null
          metric_id?: string
          on_green_proximity_feet?: number | null
          pga_delta?: number | null
          pga_value?: number
          player_id?: string
          player_value?: number
          team_avg?: number | null
          team_n?: number
          team_pct?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_player_standing_metric_id_fkey"
            columns: ["metric_id"]
            isOneToOne: false
            referencedRelation: "golf_metrics"
            referencedColumns: ["metric_id"]
          },
          {
            foreignKeyName: "golf_player_standing_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_player_standing_season: {
        Row: {
          basis: string | null
          computed_at: string
          layup_excluded_n: number | null
          level_avg: number | null
          level_n: number
          level_pct: number | null
          metric_id: string
          on_green_proximity_feet: number | null
          pga_delta: number | null
          pga_value: number
          player_id: string
          player_value: number
          rounds_n: number
          season_start: string
          team_avg: number | null
          team_n: number
          team_pct: number | null
        }
        ComputedFields: never
        Insert: {
          basis?: string | null
          computed_at?: string
          layup_excluded_n?: number | null
          level_avg?: number | null
          level_n?: number
          level_pct?: number | null
          metric_id: string
          on_green_proximity_feet?: number | null
          pga_delta?: number | null
          pga_value: number
          player_id: string
          player_value: number
          rounds_n: number
          season_start: string
          team_avg?: number | null
          team_n?: number
          team_pct?: number | null
        }
        Update: {
          basis?: string | null
          computed_at?: string
          layup_excluded_n?: number | null
          level_avg?: number | null
          level_n?: number
          level_pct?: number | null
          metric_id?: string
          on_green_proximity_feet?: number | null
          pga_delta?: number | null
          pga_value?: number
          player_id?: string
          player_value?: number
          rounds_n?: number
          season_start?: string
          team_avg?: number | null
          team_n?: number
          team_pct?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_player_standing_season_metric_id_fkey"
            columns: ["metric_id"]
            isOneToOne: false
            referencedRelation: "golf_metrics"
            referencedColumns: ["metric_id"]
          },
          {
            foreignKeyName: "golf_player_standing_season_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_player_stats_cache: {
        Row: {
          approach_miss_left_pct: number | null
          approach_miss_long_pct: number | null
          approach_miss_right_pct: number | null
          approach_miss_short_pct: number | null
          approach_proximity_average: number | null
          best_round: number | null
          birdies: number | null
          bogeys: number | null
          calculation_period_end: string | null
          calculation_period_start: string | null
          created_at: string | null
          double_bogeys: number | null
          driving_accuracy_percentage: number | null
          driving_distance_average: number | null
          eagles: number | null
          engine_version: string | null
          fairways_hit: number | null
          fairways_total: number | null
          first_round_date: string | null
          gir_percentage: number | null
          greens_hit: number | null
          greens_total: number | null
          id: string
          improvement_trend: number | null
          is_stale: boolean | null
          last_10_average: number | null
          last_5_average: number | null
          last_round_date: string | null
          next_refresh_due: string | null
          one_putt_percentage: number | null
          par3_average: number | null
          par4_average: number | null
          par5_average: number | null
          pars: number | null
          penalty_strokes_per_round: number | null
          player_id: string
          putt_attempts_10_15ft: number | null
          putt_attempts_15_25ft: number | null
          putt_attempts_25_plus_ft: number | null
          putt_attempts_3_5ft: number | null
          putt_attempts_5_10ft: number | null
          putt_make_pct_0_3ft: number | null
          putt_make_pct_10_15ft: number | null
          putt_make_pct_15_20ft: number | null
          putt_make_pct_15_25ft: number | null
          putt_make_pct_20_plus_ft: number | null
          putt_make_pct_25_plus_ft: number | null
          putt_make_pct_3_5ft: number | null
          putt_make_pct_5_10ft: number | null
          putt_make_pct_left_to_right: number | null
          putt_make_pct_right_to_left: number | null
          putt_make_pct_straight: number | null
          putts_per_gir: number | null
          putts_per_round: number | null
          round_ids_included: string[] | null
          rounds_in_calculation: number | null
          rounds_played: number | null
          rounds_this_season: number | null
          sand_attempts: number | null
          sand_save_percentage: number | null
          sand_saves: number | null
          scoring_average: number | null
          scoring_average_vs_par: number | null
          scramble_attempts: number | null
          scrambles_converted: number | null
          scrambling_percentage: number | null
          season_start_date: string | null
          sg_approach_per_round: number | null
          sg_around_green_per_round: number | null
          sg_putting_per_round: number | null
          sg_tee_per_round: number | null
          sg_total_per_round: number | null
          strokes_gained_approach: number | null
          strokes_gained_around_green: number | null
          strokes_gained_putting: number | null
          strokes_gained_tee: number | null
          strokes_gained_total: number | null
          three_putt_percentage: number | null
          total_penalties: number | null
          total_putts: number | null
          trend_direction: string | null
          triple_plus: number | null
          up_and_down_percentage: number | null
          updated_at: string | null
          worst_round: number | null
        }
        ComputedFields: never
        Insert: {
          approach_miss_left_pct?: number | null
          approach_miss_long_pct?: number | null
          approach_miss_right_pct?: number | null
          approach_miss_short_pct?: number | null
          approach_proximity_average?: number | null
          best_round?: number | null
          birdies?: number | null
          bogeys?: number | null
          calculation_period_end?: string | null
          calculation_period_start?: string | null
          created_at?: string | null
          double_bogeys?: number | null
          driving_accuracy_percentage?: number | null
          driving_distance_average?: number | null
          eagles?: number | null
          engine_version?: string | null
          fairways_hit?: number | null
          fairways_total?: number | null
          first_round_date?: string | null
          gir_percentage?: number | null
          greens_hit?: number | null
          greens_total?: number | null
          id?: string
          improvement_trend?: number | null
          is_stale?: boolean | null
          last_10_average?: number | null
          last_5_average?: number | null
          last_round_date?: string | null
          next_refresh_due?: string | null
          one_putt_percentage?: number | null
          par3_average?: number | null
          par4_average?: number | null
          par5_average?: number | null
          pars?: number | null
          penalty_strokes_per_round?: number | null
          player_id: string
          putt_attempts_10_15ft?: number | null
          putt_attempts_15_25ft?: number | null
          putt_attempts_25_plus_ft?: number | null
          putt_attempts_3_5ft?: number | null
          putt_attempts_5_10ft?: number | null
          putt_make_pct_0_3ft?: number | null
          putt_make_pct_10_15ft?: number | null
          putt_make_pct_15_20ft?: number | null
          putt_make_pct_15_25ft?: number | null
          putt_make_pct_20_plus_ft?: number | null
          putt_make_pct_25_plus_ft?: number | null
          putt_make_pct_3_5ft?: number | null
          putt_make_pct_5_10ft?: number | null
          putt_make_pct_left_to_right?: number | null
          putt_make_pct_right_to_left?: number | null
          putt_make_pct_straight?: number | null
          putts_per_gir?: number | null
          putts_per_round?: number | null
          round_ids_included?: string[] | null
          rounds_in_calculation?: number | null
          rounds_played?: number | null
          rounds_this_season?: number | null
          sand_attempts?: number | null
          sand_save_percentage?: number | null
          sand_saves?: number | null
          scoring_average?: number | null
          scoring_average_vs_par?: number | null
          scramble_attempts?: number | null
          scrambles_converted?: number | null
          scrambling_percentage?: number | null
          season_start_date?: string | null
          sg_approach_per_round?: number | null
          sg_around_green_per_round?: number | null
          sg_putting_per_round?: number | null
          sg_tee_per_round?: number | null
          sg_total_per_round?: number | null
          strokes_gained_approach?: number | null
          strokes_gained_around_green?: number | null
          strokes_gained_putting?: number | null
          strokes_gained_tee?: number | null
          strokes_gained_total?: number | null
          three_putt_percentage?: number | null
          total_penalties?: number | null
          total_putts?: number | null
          trend_direction?: string | null
          triple_plus?: number | null
          up_and_down_percentage?: number | null
          updated_at?: string | null
          worst_round?: number | null
        }
        Update: {
          approach_miss_left_pct?: number | null
          approach_miss_long_pct?: number | null
          approach_miss_right_pct?: number | null
          approach_miss_short_pct?: number | null
          approach_proximity_average?: number | null
          best_round?: number | null
          birdies?: number | null
          bogeys?: number | null
          calculation_period_end?: string | null
          calculation_period_start?: string | null
          created_at?: string | null
          double_bogeys?: number | null
          driving_accuracy_percentage?: number | null
          driving_distance_average?: number | null
          eagles?: number | null
          engine_version?: string | null
          fairways_hit?: number | null
          fairways_total?: number | null
          first_round_date?: string | null
          gir_percentage?: number | null
          greens_hit?: number | null
          greens_total?: number | null
          id?: string
          improvement_trend?: number | null
          is_stale?: boolean | null
          last_10_average?: number | null
          last_5_average?: number | null
          last_round_date?: string | null
          next_refresh_due?: string | null
          one_putt_percentage?: number | null
          par3_average?: number | null
          par4_average?: number | null
          par5_average?: number | null
          pars?: number | null
          penalty_strokes_per_round?: number | null
          player_id?: string
          putt_attempts_10_15ft?: number | null
          putt_attempts_15_25ft?: number | null
          putt_attempts_25_plus_ft?: number | null
          putt_attempts_3_5ft?: number | null
          putt_attempts_5_10ft?: number | null
          putt_make_pct_0_3ft?: number | null
          putt_make_pct_10_15ft?: number | null
          putt_make_pct_15_20ft?: number | null
          putt_make_pct_15_25ft?: number | null
          putt_make_pct_20_plus_ft?: number | null
          putt_make_pct_25_plus_ft?: number | null
          putt_make_pct_3_5ft?: number | null
          putt_make_pct_5_10ft?: number | null
          putt_make_pct_left_to_right?: number | null
          putt_make_pct_right_to_left?: number | null
          putt_make_pct_straight?: number | null
          putts_per_gir?: number | null
          putts_per_round?: number | null
          round_ids_included?: string[] | null
          rounds_in_calculation?: number | null
          rounds_played?: number | null
          rounds_this_season?: number | null
          sand_attempts?: number | null
          sand_save_percentage?: number | null
          sand_saves?: number | null
          scoring_average?: number | null
          scoring_average_vs_par?: number | null
          scramble_attempts?: number | null
          scrambles_converted?: number | null
          scrambling_percentage?: number | null
          season_start_date?: string | null
          sg_approach_per_round?: number | null
          sg_around_green_per_round?: number | null
          sg_putting_per_round?: number | null
          sg_tee_per_round?: number | null
          sg_total_per_round?: number | null
          strokes_gained_approach?: number | null
          strokes_gained_around_green?: number | null
          strokes_gained_putting?: number | null
          strokes_gained_tee?: number | null
          strokes_gained_total?: number | null
          three_putt_percentage?: number | null
          total_penalties?: number | null
          total_putts?: number | null
          trend_direction?: string | null
          triple_plus?: number | null
          up_and_down_percentage?: number | null
          updated_at?: string | null
          worst_round?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_player_stats_cache_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: true
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_players: {
        Row: {
          anonymized_at: string | null
          avatar_url: string | null
          created_at: string | null
          email: string | null
          first_name: string | null
          gpa: number | null
          graduation_year: number | null
          handicap: number | null
          handicap_index: number | null
          high_school_name: string | null
          hometown: string | null
          id: string
          is_test: boolean
          last_name: string | null
          onboarding_completed: boolean | null
          phone: string | null
          profile_complete: boolean | null
          state: string | null
          updated_at: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          anonymized_at?: string | null
          avatar_url?: string | null
          created_at?: string | null
          email?: string | null
          first_name?: string | null
          gpa?: number | null
          graduation_year?: number | null
          handicap?: number | null
          handicap_index?: number | null
          high_school_name?: string | null
          hometown?: string | null
          id?: string
          is_test?: boolean
          last_name?: string | null
          onboarding_completed?: boolean | null
          phone?: string | null
          profile_complete?: boolean | null
          state?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          anonymized_at?: string | null
          avatar_url?: string | null
          created_at?: string | null
          email?: string | null
          first_name?: string | null
          gpa?: number | null
          graduation_year?: number | null
          handicap?: number | null
          handicap_index?: number | null
          high_school_name?: string | null
          hometown?: string | null
          id?: string
          is_test?: boolean
          last_name?: string | null
          onboarding_completed?: boolean | null
          phone?: string | null
          profile_complete?: boolean | null
          state?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_players_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_practice_drill_results: {
        Row: {
          attempts: number | null
          block_id: string
          drill_id: string
          entered_at: string
          entered_by: string
          format: string
          id: string
          plan_id: string
          player_id: string
          team_id: string
          value: number
          version: number
        }
        ComputedFields: never
        Insert: {
          attempts?: number | null
          block_id: string
          drill_id: string
          entered_at?: string
          entered_by: string
          format: string
          id?: string
          plan_id: string
          player_id: string
          team_id: string
          value: number
          version: number
        }
        Update: {
          attempts?: number | null
          block_id?: string
          drill_id?: string
          entered_at?: string
          entered_by?: string
          format?: string
          id?: string
          plan_id?: string
          player_id?: string
          team_id?: string
          value?: number
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "golf_practice_drill_results_drill_id_fkey"
            columns: ["drill_id"]
            isOneToOne: false
            referencedRelation: "golf_team_drills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_practice_drill_results_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "golf_practice_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_practice_drill_results_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_practice_drill_results_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_practice_drill_results_version_fk"
            columns: ["plan_id", "version"]
            isOneToOne: false
            referencedRelation: "golf_practice_plan_versions"
            referencedColumns: ["plan_id", "version"]
          },
        ]
      }
      golf_practice_groups: {
        Row: {
          created_at: string
          created_by: string
          id: string
          name: string
          player_ids: string[]
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          name: string
          player_ids?: string[]
          team_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          player_ids?: string[]
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_practice_groups_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_practice_plan_formats: {
        Row: {
          created_at: string
          created_by: string
          id: string
          name: string
          sections: NonNullable<Json>
          source_document_id: string | null
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          name: string
          sections: NonNullable<Json>
          source_document_id?: string | null
          team_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          sections?: NonNullable<Json>
          source_document_id?: string | null
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_practice_plan_formats_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "golf_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_practice_plan_formats_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: true
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_practice_plan_line_done: {
        Row: {
          block_id: string
          done_at: string
          plan_id: string
          player_id: string
          team_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          block_id: string
          done_at?: string
          plan_id: string
          player_id: string
          team_id: string
          version: number
        }
        Update: {
          block_id?: string
          done_at?: string
          plan_id?: string
          player_id?: string
          team_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "golf_practice_plan_line_done_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "golf_practice_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_practice_plan_line_done_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_practice_plan_line_done_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_practice_plan_lines: {
        Row: {
          block_id: string
          line: string
          plan_id: string
          player_id: string
          team_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          block_id: string
          line: string
          plan_id: string
          player_id: string
          team_id: string
          version: number
        }
        Update: {
          block_id?: string
          line?: string
          plan_id?: string
          player_id?: string
          team_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "golf_practice_plan_lines_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_practice_plan_lines_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_practice_plan_lines_version_fk"
            columns: ["plan_id", "version"]
            isOneToOne: false
            referencedRelation: "golf_practice_plan_versions"
            referencedColumns: ["plan_id", "version"]
          },
        ]
      }
      golf_practice_plan_opens: {
        Row: {
          first_opened_at: string
          last_opened_at: string
          plan_id: string
          player_id: string
          team_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          first_opened_at?: string
          last_opened_at?: string
          plan_id: string
          player_id: string
          team_id: string
          version: number
        }
        Update: {
          first_opened_at?: string
          last_opened_at?: string
          plan_id?: string
          player_id?: string
          team_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "golf_practice_plan_opens_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "golf_practice_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_practice_plan_opens_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_practice_plan_opens_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_practice_plan_versions: {
        Row: {
          body: NonNullable<Json>
          changes: NonNullable<Json>
          event_id: string | null
          for_player_id: string | null
          id: string
          is_live: boolean
          kind: string
          notified: boolean
          plan_id: string
          published_at: string
          published_by: string
          team_id: string
          title: string
          version: number
        }
        ComputedFields: never
        Insert: {
          body: NonNullable<Json>
          changes?: NonNullable<Json>
          event_id?: string | null
          for_player_id?: string | null
          id?: string
          is_live?: boolean
          kind: string
          notified?: boolean
          plan_id: string
          published_at?: string
          published_by: string
          team_id: string
          title: string
          version: number
        }
        Update: {
          body?: NonNullable<Json>
          changes?: NonNullable<Json>
          event_id?: string | null
          for_player_id?: string | null
          id?: string
          is_live?: boolean
          kind?: string
          notified?: boolean
          plan_id?: string
          published_at?: string
          published_by?: string
          team_id?: string
          title?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "golf_practice_plan_versions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "golf_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_practice_plan_versions_for_player_id_fkey"
            columns: ["for_player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_practice_plan_versions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "golf_practice_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_practice_plan_versions_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_practice_plans: {
        Row: {
          active_variant: string
          body: NonNullable<Json>
          chat_message_id: string | null
          coach_why: NonNullable<Json>
          completed_at: string | null
          created_at: string
          created_by: string
          due_on: string | null
          edited_after_publish: boolean
          ends_at: string | null
          event_id: string | null
          first_published_at: string | null
          for_player_id: string | null
          id: string
          kind: string
          publish_at: string | null
          publish_at_set_by: string | null
          published_at: string | null
          published_version: number | null
          source_plan_id: string | null
          starts_at: string | null
          status: string
          step: string
          taken_down_at: string | null
          team_id: string
          title: string
          updated_at: string
          updated_by: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          active_variant?: string
          body: NonNullable<Json>
          chat_message_id?: string | null
          coach_why?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          created_by: string
          due_on?: string | null
          edited_after_publish?: boolean
          ends_at?: string | null
          event_id?: string | null
          first_published_at?: string | null
          for_player_id?: string | null
          id?: string
          kind?: string
          publish_at?: string | null
          publish_at_set_by?: string | null
          published_at?: string | null
          published_version?: number | null
          source_plan_id?: string | null
          starts_at?: string | null
          status?: string
          step?: string
          taken_down_at?: string | null
          team_id: string
          title: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Update: {
          active_variant?: string
          body?: NonNullable<Json>
          chat_message_id?: string | null
          coach_why?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          created_by?: string
          due_on?: string | null
          edited_after_publish?: boolean
          ends_at?: string | null
          event_id?: string | null
          first_published_at?: string | null
          for_player_id?: string | null
          id?: string
          kind?: string
          publish_at?: string | null
          publish_at_set_by?: string | null
          published_at?: string | null
          published_version?: number | null
          source_plan_id?: string | null
          starts_at?: string | null
          status?: string
          step?: string
          taken_down_at?: string | null
          team_id?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "golf_practice_plans_chat_message_id_fkey"
            columns: ["chat_message_id"]
            isOneToOne: false
            referencedRelation: "golf_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_practice_plans_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "golf_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_practice_plans_for_player_id_fkey"
            columns: ["for_player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_practice_plans_source_plan_id_fkey"
            columns: ["source_plan_id"]
            isOneToOne: false
            referencedRelation: "golf_practice_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_practice_plans_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_practice_sessions: {
        Row: {
          created_at: string
          id: string
          player_id: string
          session_date: string
          shots_data: NonNullable<Json>
          source: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          player_id: string
          session_date: string
          shots_data: NonNullable<Json>
          source: string
        }
        Update: {
          created_at?: string
          id?: string
          player_id?: string
          session_date?: string
          shots_data?: NonNullable<Json>
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_practice_sessions_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_practice_templates: {
        Row: {
          body: NonNullable<Json>
          created_at: string
          created_by: string
          id: string
          kind: string
          minutes: number | null
          name: string
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: NonNullable<Json>
          created_at?: string
          created_by: string
          id?: string
          kind: string
          minutes?: number | null
          name: string
          team_id: string
          updated_at?: string
        }
        Update: {
          body?: NonNullable<Json>
          created_at?: string
          created_by?: string
          id?: string
          kind?: string
          minutes?: number | null
          name?: string
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_practice_templates_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_prediction_model_performance: {
        Row: {
          accuracy_by_confidence: Json | null
          accuracy_rate: number | null
          calibration_score: number | null
          created_at: string | null
          error_distribution: Json | null
          id: string
          interval_coverage: number | null
          mean_absolute_error: number | null
          model_type: string
          model_version: string | null
          naive_mean_absolute_error: number | null
          naive_sample_count: number | null
          overconfidence_rate: number | null
          period_end: string
          period_start: string
          predictions_made: number | null
          predictions_validated: number | null
          root_mean_square_error: number | null
          systematic_bias: number | null
          team_id: string | null
          underconfidence_rate: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          accuracy_by_confidence?: Json | null
          accuracy_rate?: number | null
          calibration_score?: number | null
          created_at?: string | null
          error_distribution?: Json | null
          id?: string
          interval_coverage?: number | null
          mean_absolute_error?: number | null
          model_type: string
          model_version?: string | null
          naive_mean_absolute_error?: number | null
          naive_sample_count?: number | null
          overconfidence_rate?: number | null
          period_end: string
          period_start: string
          predictions_made?: number | null
          predictions_validated?: number | null
          root_mean_square_error?: number | null
          systematic_bias?: number | null
          team_id?: string | null
          underconfidence_rate?: number | null
          updated_at?: string | null
        }
        Update: {
          accuracy_by_confidence?: Json | null
          accuracy_rate?: number | null
          calibration_score?: number | null
          created_at?: string | null
          error_distribution?: Json | null
          id?: string
          interval_coverage?: number | null
          mean_absolute_error?: number | null
          model_type?: string
          model_version?: string | null
          naive_mean_absolute_error?: number | null
          naive_sample_count?: number | null
          overconfidence_rate?: number | null
          period_end?: string
          period_start?: string
          predictions_made?: number | null
          predictions_validated?: number | null
          root_mean_square_error?: number | null
          systematic_bias?: number | null
          team_id?: string | null
          underconfidence_rate?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_prediction_model_performance_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_prediction_validations: {
        Row: {
          actual_value: number | null
          direction: string | null
          error: number | null
          error_pct: number | null
          id: string
          player_id: string
          predicted_value: number | null
          prediction_id: string | null
          validated_at: string | null
          within_interval: boolean | null
        }
        ComputedFields: never
        Insert: {
          actual_value?: number | null
          direction?: string | null
          error?: number | null
          error_pct?: number | null
          id?: string
          player_id: string
          predicted_value?: number | null
          prediction_id?: string | null
          validated_at?: string | null
          within_interval?: boolean | null
        }
        Update: {
          actual_value?: number | null
          direction?: string | null
          error?: number | null
          error_pct?: number | null
          id?: string
          player_id?: string
          predicted_value?: number | null
          prediction_id?: string | null
          validated_at?: string | null
          within_interval?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_prediction_validations_prediction_id_fkey"
            columns: ["prediction_id"]
            isOneToOne: false
            referencedRelation: "golf_predictions"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_predictions: {
        Row: {
          actual_value: number | null
          confidence: number
          confidence_factors: Json | null
          confidence_interval_high: number | null
          confidence_interval_low: number | null
          created_at: string | null
          due_date: string | null
          error_analysis: Json | null
          error_category: string | null
          id: string
          input_features: Json | null
          key_drivers: Json | null
          metric: string
          model_version: string | null
          player_id: string
          predicted_high: number | null
          predicted_low: number | null
          predicted_value: number
          prediction_context: Json | null
          prediction_window_days: number | null
          related_event_id: string | null
          related_round_id: string | null
          trend: string | null
          updated_at: string | null
          validated_at: string | null
          was_accurate: boolean | null
        }
        ComputedFields: never
        Insert: {
          actual_value?: number | null
          confidence?: number
          confidence_factors?: Json | null
          confidence_interval_high?: number | null
          confidence_interval_low?: number | null
          created_at?: string | null
          due_date?: string | null
          error_analysis?: Json | null
          error_category?: string | null
          id?: string
          input_features?: Json | null
          key_drivers?: Json | null
          metric: string
          model_version?: string | null
          player_id: string
          predicted_high?: number | null
          predicted_low?: number | null
          predicted_value: number
          prediction_context?: Json | null
          prediction_window_days?: number | null
          related_event_id?: string | null
          related_round_id?: string | null
          trend?: string | null
          updated_at?: string | null
          validated_at?: string | null
          was_accurate?: boolean | null
        }
        Update: {
          actual_value?: number | null
          confidence?: number
          confidence_factors?: Json | null
          confidence_interval_high?: number | null
          confidence_interval_low?: number | null
          created_at?: string | null
          due_date?: string | null
          error_analysis?: Json | null
          error_category?: string | null
          id?: string
          input_features?: Json | null
          key_drivers?: Json | null
          metric?: string
          model_version?: string | null
          player_id?: string
          predicted_high?: number | null
          predicted_low?: number | null
          predicted_value?: number
          prediction_context?: Json | null
          prediction_window_days?: number | null
          related_event_id?: string | null
          related_round_id?: string | null
          trend?: string | null
          updated_at?: string | null
          validated_at?: string | null
          was_accurate?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_predictions_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_predictions_related_event_id_fkey"
            columns: ["related_event_id"]
            isOneToOne: false
            referencedRelation: "golf_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_predictions_related_round_id_fkey"
            columns: ["related_round_id"]
            isOneToOne: false
            referencedRelation: "golf_rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_push_hold_heartbeat: {
        Row: {
          beat_at: string
          id: boolean
          source: string | null
        }
        ComputedFields: never
        Insert: {
          beat_at?: string
          id?: boolean
          source?: string | null
        }
        Update: {
          beat_at?: string
          id?: boolean
          source?: string | null
        }
        Relationships: []
      }
      golf_push_holds: {
        Row: {
          attempts: number
          body: string
          claim_token: string | null
          claimed_at: string | null
          conversation_id: string | null
          data: NonNullable<Json>
          dedupe_key: string | null
          expires_at: string | null
          group_key: string
          held_at: string
          id: string
          message_id: string | null
          notification_type: string
          outcome: string | null
          reason: string
          release_at: string
          released_at: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          body: string
          claim_token?: string | null
          claimed_at?: string | null
          conversation_id?: string | null
          data?: NonNullable<Json>
          dedupe_key?: string | null
          expires_at?: string | null
          group_key: string
          held_at?: string
          id?: string
          message_id?: string | null
          notification_type: string
          outcome?: string | null
          reason: string
          release_at: string
          released_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          attempts?: number
          body?: string
          claim_token?: string | null
          claimed_at?: string | null
          conversation_id?: string | null
          data?: NonNullable<Json>
          dedupe_key?: string | null
          expires_at?: string | null
          group_key?: string
          held_at?: string
          id?: string
          message_id?: string | null
          notification_type?: string
          outcome?: string | null
          reason?: string
          release_at?: string
          released_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_push_holds_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "golf_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_push_holds_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "golf_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_qualifier_entries: {
        Row: {
          created_at: string | null
          id: string
          is_tied: boolean | null
          notes: string | null
          player_id: string
          position: number | null
          qualifier_id: string
          round_id: string | null
          rounds_completed: number | null
          score: number | null
          status: string | null
          total_score: number | null
          total_to_par: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          is_tied?: boolean | null
          notes?: string | null
          player_id: string
          position?: number | null
          qualifier_id: string
          round_id?: string | null
          rounds_completed?: number | null
          score?: number | null
          status?: string | null
          total_score?: number | null
          total_to_par?: number | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          is_tied?: boolean | null
          notes?: string | null
          player_id?: string
          position?: number | null
          qualifier_id?: string
          round_id?: string | null
          rounds_completed?: number | null
          score?: number | null
          status?: string | null
          total_score?: number | null
          total_to_par?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_qualifier_entries_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_qualifier_entries_qualifier_id_fkey"
            columns: ["qualifier_id"]
            isOneToOne: false
            referencedRelation: "golf_qualifiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_qualifier_entries_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "golf_rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_qualifier_entry_reasons: {
        Row: {
          player_id: string
          qualifier_id: string
          reason: string
          set_at: string
          set_by: string | null
          status: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          player_id: string
          qualifier_id: string
          reason: string
          set_at?: string
          set_by?: string | null
          status: string
          team_id: string
        }
        Update: {
          player_id?: string
          qualifier_id?: string
          reason?: string
          set_at?: string
          set_by?: string | null
          status?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_qualifier_entry_reasons_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_qualifier_entry_reasons_qualifier_id_fkey"
            columns: ["qualifier_id"]
            isOneToOne: false
            referencedRelation: "golf_qualifiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_qualifier_entry_reasons_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_qualifier_exemptions: {
        Row: {
          created_at: string
          created_by: string | null
          player_id: string
          qualifier_id: string
          reason: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          player_id: string
          qualifier_id: string
          reason: string
          team_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          player_id?: string
          qualifier_id?: string
          reason?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_qualifier_exemptions_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_qualifier_exemptions_qualifier_id_fkey"
            columns: ["qualifier_id"]
            isOneToOne: false
            referencedRelation: "golf_qualifiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_qualifier_exemptions_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_qualifier_round_courses: {
        Row: {
          course_id: string | null
          course_name: string | null
          created_at: string
          id: string
          qualifier_id: string
          round_number: number
          tee_id: string | null
        }
        ComputedFields: never
        Insert: {
          course_id?: string | null
          course_name?: string | null
          created_at?: string
          id?: string
          qualifier_id: string
          round_number: number
          tee_id?: string | null
        }
        Update: {
          course_id?: string | null
          course_name?: string | null
          created_at?: string
          id?: string
          qualifier_id?: string
          round_number?: number
          tee_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_qualifier_round_courses_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "golf_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_qualifier_round_courses_qualifier_id_fkey"
            columns: ["qualifier_id"]
            isOneToOne: false
            referencedRelation: "golf_qualifiers"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_qualifier_rules: {
        Row: {
          count_best: number | null
          qualifier_id: string
          team_id: string
          tie_rule: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          count_best?: number | null
          qualifier_id: string
          team_id: string
          tie_rule?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          count_best?: number | null
          qualifier_id?: string
          team_id?: string
          tie_rule?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_qualifier_rules_qualifier_id_fkey"
            columns: ["qualifier_id"]
            isOneToOne: true
            referencedRelation: "golf_qualifiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_qualifier_rules_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_qualifier_score_corrections: {
        Row: {
          corrected_at: string
          corrected_by: string
          id: string
          note: string
          player_id: string
          previous_total: number | null
          qualifier_id: string
          round_number: number
          score_to_par: number
          team_id: string
          total_score: number
        }
        ComputedFields: never
        Insert: {
          corrected_at?: string
          corrected_by?: string
          id?: string
          note: string
          player_id: string
          previous_total?: number | null
          qualifier_id: string
          round_number: number
          score_to_par: number
          team_id: string
          total_score: number
        }
        Update: {
          corrected_at?: string
          corrected_by?: string
          id?: string
          note?: string
          player_id?: string
          previous_total?: number | null
          qualifier_id?: string
          round_number?: number
          score_to_par?: number
          team_id?: string
          total_score?: number
        }
        Relationships: [
          {
            foreignKeyName: "golf_qualifier_score_corrections_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_qualifier_score_corrections_qualifier_id_fkey"
            columns: ["qualifier_id"]
            isOneToOne: false
            referencedRelation: "golf_qualifiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_qualifier_score_corrections_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_qualifier_selections: {
        Row: {
          coach_reasoning: string | null
          player_id: string
          qualifier_id: string
          selected_at: string
          selected_by_user_id: string | null
          selection_type: string
        }
        ComputedFields: never
        Insert: {
          coach_reasoning?: string | null
          player_id: string
          qualifier_id: string
          selected_at?: string
          selected_by_user_id?: string | null
          selection_type: string
        }
        Update: {
          coach_reasoning?: string | null
          player_id?: string
          qualifier_id?: string
          selected_at?: string
          selected_by_user_id?: string | null
          selection_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_qualifier_selections_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_qualifier_selections_qualifier_id_fkey"
            columns: ["qualifier_id"]
            isOneToOne: false
            referencedRelation: "golf_qualifiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_qualifier_selections_selected_by_user_id_fkey"
            columns: ["selected_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_qualifiers: {
        Row: {
          course_id: string | null
          course_name: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          end_date: string | null
          entry_deadline: string | null
          id: string
          is_test: boolean
          name: string
          num_rounds: number
          rules: string | null
          selection_slots_coach_pick: number
          selection_slots_total: number
          selection_state: string
          spots_available: number | null
          start_date: string
          status: string | null
          target_tournament_id: string | null
          team_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          course_id?: string | null
          course_name?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          end_date?: string | null
          entry_deadline?: string | null
          id?: string
          is_test?: boolean
          name: string
          num_rounds?: number
          rules?: string | null
          selection_slots_coach_pick?: number
          selection_slots_total?: number
          selection_state?: string
          spots_available?: number | null
          start_date: string
          status?: string | null
          target_tournament_id?: string | null
          team_id: string
          updated_at?: string | null
        }
        Update: {
          course_id?: string | null
          course_name?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          end_date?: string | null
          entry_deadline?: string | null
          id?: string
          is_test?: boolean
          name?: string
          num_rounds?: number
          rules?: string | null
          selection_slots_coach_pick?: number
          selection_slots_total?: number
          selection_state?: string
          spots_available?: number | null
          start_date?: string
          status?: string | null
          target_tournament_id?: string | null
          team_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_qualifiers_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "golf_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_qualifiers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_qualifiers_target_tournament_id_fkey"
            columns: ["target_tournament_id"]
            isOneToOne: false
            referencedRelation: "golf_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_qualifiers_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_recruit_documents: {
        Row: {
          category: string
          created_at: string
          file_name: string
          file_size: number | null
          file_type: string | null
          id: string
          recruit_id: string
          storage_path: string
          team_id: string
          title: string
          updated_at: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          file_name: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          recruit_id: string
          storage_path: string
          team_id: string
          title: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          file_name?: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          recruit_id?: string
          storage_path?: string
          team_id?: string
          title?: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_recruit_documents_recruit_id_fkey"
            columns: ["recruit_id"]
            isOneToOne: false
            referencedRelation: "golf_recruits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_recruit_documents_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_recruits: {
        Row: {
          created_at: string
          created_by: string | null
          email: string | null
          first_name: string
          hometown: string | null
          hs_class: number | null
          id: string
          last_name: string | null
          next_step_date: string | null
          next_step_label: string | null
          notes: string | null
          phone: string | null
          state: string | null
          status: string
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          email?: string | null
          first_name: string
          hometown?: string | null
          hs_class?: number | null
          id?: string
          last_name?: string | null
          next_step_date?: string | null
          next_step_label?: string | null
          notes?: string | null
          phone?: string | null
          state?: string | null
          status?: string
          team_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email?: string | null
          first_name?: string
          hometown?: string | null
          hs_class?: number | null
          id?: string
          last_name?: string | null
          next_step_date?: string | null
          next_step_label?: string | null
          notes?: string | null
          phone?: string | null
          state?: string | null
          status?: string
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_recruits_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_recruits_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_review_events: {
        Row: {
          actor_id: string | null
          created_at: string | null
          event_data: Json | null
          event_type: string
          id: string
          notes: string | null
          player_id: string
          review_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string | null
          event_data?: Json | null
          event_type: string
          id?: string
          notes?: string | null
          player_id: string
          review_id: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string | null
          event_data?: Json | null
          event_type?: string
          id?: string
          notes?: string | null
          player_id?: string
          review_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_review_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_review_events_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_review_events_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "golf_round_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_roster_exemptions: {
        Row: {
          created_by: string | null
          note: string | null
          player_id: string
          reason: string
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_by?: string | null
          note?: string | null
          player_id: string
          reason: string
          team_id: string
          updated_at?: string
        }
        Update: {
          created_by?: string | null
          note?: string | null
          player_id?: string
          reason?: string
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_roster_exemptions_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_roster_exemptions_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_round_discards: {
        Row: {
          discarded_at: string
          discarded_by: string | null
          holes_before: NonNullable<Json>
          player_id: string
          round_before: NonNullable<Json>
          round_id: string
          shots_before: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          discarded_at?: string
          discarded_by?: string | null
          holes_before?: NonNullable<Json>
          player_id: string
          round_before: NonNullable<Json>
          round_id: string
          shots_before?: NonNullable<Json>
        }
        Update: {
          discarded_at?: string
          discarded_by?: string | null
          holes_before?: NonNullable<Json>
          player_id?: string
          round_before?: NonNullable<Json>
          round_id?: string
          shots_before?: NonNullable<Json>
        }
        Relationships: []
      }
      golf_round_live: {
        Row: {
          course_id: string | null
          course_name: string | null
          current_hole: number | null
          emit_count: number
          emit_window_at: string
          ended_at: string | null
          heard_at: string
          holes: NonNullable<Json>
          holes_planned: number
          is_test: boolean
          last_hole_at: string | null
          phase: string
          player_id: string
          qualifier_id: string | null
          qualifier_round: number | null
          round_date: string
          round_id: string
          round_type: string
          seq: number
          share: string
          share_changes: number
          start_position: number
          started_at: string
          strokes: number | null
          team_id: string
          thru: number
          to_par: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          course_id?: string | null
          course_name?: string | null
          current_hole?: number | null
          emit_count?: number
          emit_window_at?: string
          ended_at?: string | null
          heard_at?: string
          holes?: NonNullable<Json>
          holes_planned?: number
          is_test?: boolean
          last_hole_at?: string | null
          phase?: string
          player_id: string
          qualifier_id?: string | null
          qualifier_round?: number | null
          round_date: string
          round_id: string
          round_type: string
          seq?: number
          share: string
          share_changes?: number
          start_position?: number
          started_at?: string
          strokes?: number | null
          team_id: string
          thru?: number
          to_par?: number | null
          updated_at?: string
        }
        Update: {
          course_id?: string | null
          course_name?: string | null
          current_hole?: number | null
          emit_count?: number
          emit_window_at?: string
          ended_at?: string | null
          heard_at?: string
          holes?: NonNullable<Json>
          holes_planned?: number
          is_test?: boolean
          last_hole_at?: string | null
          phase?: string
          player_id?: string
          qualifier_id?: string | null
          qualifier_round?: number | null
          round_date?: string
          round_id?: string
          round_type?: string
          seq?: number
          share?: string
          share_changes?: number
          start_position?: number
          started_at?: string
          strokes?: number | null
          team_id?: string
          thru?: number
          to_par?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_round_live_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_round_live_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: true
            referencedRelation: "golf_rounds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_round_live_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_round_live_prefs: {
        Row: {
          next_share: string | null
          next_share_at: string | null
          player_id: string
          practice_share: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          next_share?: string | null
          next_share_at?: string | null
          player_id: string
          practice_share?: string
          updated_at?: string
        }
        Update: {
          next_share?: string | null
          next_share_at?: string | null
          player_id?: string
          practice_share?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_round_live_prefs_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: true
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_round_recap_locks: {
        Row: {
          expires_at: string
          holder_token: string
          kind: string
          locked_at: string
          revision: number
          round_id: string
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          holder_token: string
          kind: string
          locked_at?: string
          revision?: number
          round_id: string
        }
        Update: {
          expires_at?: string
          holder_token?: string
          kind?: string
          locked_at?: string
          revision?: number
          round_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_round_recap_locks_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "golf_rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_round_recap_provenance: {
        Row: {
          call_log_id: string | null
          claim_packet_engaged: boolean
          generated_at: string
          player_id: string
          round_id: string
          source: string
          stats_rounds_played_at_generation: number | null
        }
        ComputedFields: never
        Insert: {
          call_log_id?: string | null
          claim_packet_engaged?: boolean
          generated_at?: string
          player_id: string
          round_id: string
          source: string
          stats_rounds_played_at_generation?: number | null
        }
        Update: {
          call_log_id?: string | null
          claim_packet_engaged?: boolean
          generated_at?: string
          player_id?: string
          round_id?: string
          source?: string
          stats_rounds_played_at_generation?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_round_recap_provenance_call_log_id_fkey"
            columns: ["call_log_id"]
            isOneToOne: false
            referencedRelation: "golf_coachhelm_llm_calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_round_recap_provenance_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_round_recap_provenance_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: true
            referencedRelation: "golf_rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_round_reviews: {
        Row: {
          action_items: Json | null
          ai_model_version: string | null
          ai_narrative: string | null
          areas_count: number | null
          areas_to_review: Json | null
          coach_feedback_text: string | null
          coach_notes: string | null
          coach_rating: number | null
          coach_viewed_at: string | null
          created_at: string | null
          engine_version: string | null
          generation_method: string | null
          highlights: Json | null
          highlights_count: number | null
          id: string
          insights_count: number | null
          last_regenerated_at: string | null
          next_practice_priority: string | null
          patterns_detected: Json | null
          player_acknowledged_at: string | null
          player_id: string
          player_viewed_at: string | null
          primary_takeaway: string | null
          published_at: string | null
          published_by: string | null
          regeneration_count: number | null
          round_id: string
          round_score: number | null
          round_score_to_par: number | null
          round_stats: Json | null
          scoring_avg_after: number | null
          scoring_avg_before: number | null
          sentiment_score: number | null
          shared_at: string | null
          shared_with_coach: boolean | null
          shared_with_player: boolean | null
          status: string | null
          summary: string | null
          updated_at: string | null
          version: number | null
        }
        ComputedFields: never
        Insert: {
          action_items?: Json | null
          ai_model_version?: string | null
          ai_narrative?: string | null
          areas_count?: number | null
          areas_to_review?: Json | null
          coach_feedback_text?: string | null
          coach_notes?: string | null
          coach_rating?: number | null
          coach_viewed_at?: string | null
          created_at?: string | null
          engine_version?: string | null
          generation_method?: string | null
          highlights?: Json | null
          highlights_count?: number | null
          id?: string
          insights_count?: number | null
          last_regenerated_at?: string | null
          next_practice_priority?: string | null
          patterns_detected?: Json | null
          player_acknowledged_at?: string | null
          player_id: string
          player_viewed_at?: string | null
          primary_takeaway?: string | null
          published_at?: string | null
          published_by?: string | null
          regeneration_count?: number | null
          round_id: string
          round_score?: number | null
          round_score_to_par?: number | null
          round_stats?: Json | null
          scoring_avg_after?: number | null
          scoring_avg_before?: number | null
          sentiment_score?: number | null
          shared_at?: string | null
          shared_with_coach?: boolean | null
          shared_with_player?: boolean | null
          status?: string | null
          summary?: string | null
          updated_at?: string | null
          version?: number | null
        }
        Update: {
          action_items?: Json | null
          ai_model_version?: string | null
          ai_narrative?: string | null
          areas_count?: number | null
          areas_to_review?: Json | null
          coach_feedback_text?: string | null
          coach_notes?: string | null
          coach_rating?: number | null
          coach_viewed_at?: string | null
          created_at?: string | null
          engine_version?: string | null
          generation_method?: string | null
          highlights?: Json | null
          highlights_count?: number | null
          id?: string
          insights_count?: number | null
          last_regenerated_at?: string | null
          next_practice_priority?: string | null
          patterns_detected?: Json | null
          player_acknowledged_at?: string | null
          player_id?: string
          player_viewed_at?: string | null
          primary_takeaway?: string | null
          published_at?: string | null
          published_by?: string | null
          regeneration_count?: number | null
          round_id?: string
          round_score?: number | null
          round_score_to_par?: number | null
          round_stats?: Json | null
          scoring_avg_after?: number | null
          scoring_avg_before?: number | null
          sentiment_score?: number | null
          shared_at?: string | null
          shared_with_coach?: boolean | null
          shared_with_player?: boolean | null
          status?: string | null
          summary?: string | null
          updated_at?: string | null
          version?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_round_reviews_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_round_reviews_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_round_reviews_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: true
            referencedRelation: "golf_rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_round_stats_cache: {
        Row: {
          back_nine: number | null
          birdies: number | null
          bogeys: number | null
          created_at: string | null
          detailed_stats: Json | null
          double_bogeys: number | null
          driving_distance_avg: number | null
          eagles: number | null
          fairways_hit: number | null
          fairways_total: number | null
          front_nine: number | null
          greens_hit: number | null
          greens_total: number | null
          id: string
          one_putts: number | null
          pars: number | null
          penalty_strokes: number | null
          player_id: string
          round_id: string
          sand_attempts: number | null
          sand_saves: number | null
          score_to_par: number | null
          scramble_attempts: number | null
          scrambles_converted: number | null
          strokes_gained_approach: number | null
          strokes_gained_around_green: number | null
          strokes_gained_putting: number | null
          strokes_gained_tee: number | null
          strokes_gained_total: number | null
          three_putts: number | null
          total_putts: number | null
          total_score: number | null
          triple_plus: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          back_nine?: number | null
          birdies?: number | null
          bogeys?: number | null
          created_at?: string | null
          detailed_stats?: Json | null
          double_bogeys?: number | null
          driving_distance_avg?: number | null
          eagles?: number | null
          fairways_hit?: number | null
          fairways_total?: number | null
          front_nine?: number | null
          greens_hit?: number | null
          greens_total?: number | null
          id?: string
          one_putts?: number | null
          pars?: number | null
          penalty_strokes?: number | null
          player_id: string
          round_id: string
          sand_attempts?: number | null
          sand_saves?: number | null
          score_to_par?: number | null
          scramble_attempts?: number | null
          scrambles_converted?: number | null
          strokes_gained_approach?: number | null
          strokes_gained_around_green?: number | null
          strokes_gained_putting?: number | null
          strokes_gained_tee?: number | null
          strokes_gained_total?: number | null
          three_putts?: number | null
          total_putts?: number | null
          total_score?: number | null
          triple_plus?: number | null
          updated_at?: string | null
        }
        Update: {
          back_nine?: number | null
          birdies?: number | null
          bogeys?: number | null
          created_at?: string | null
          detailed_stats?: Json | null
          double_bogeys?: number | null
          driving_distance_avg?: number | null
          eagles?: number | null
          fairways_hit?: number | null
          fairways_total?: number | null
          front_nine?: number | null
          greens_hit?: number | null
          greens_total?: number | null
          id?: string
          one_putts?: number | null
          pars?: number | null
          penalty_strokes?: number | null
          player_id?: string
          round_id?: string
          sand_attempts?: number | null
          sand_saves?: number | null
          score_to_par?: number | null
          scramble_attempts?: number | null
          scrambles_converted?: number | null
          strokes_gained_approach?: number | null
          strokes_gained_around_green?: number | null
          strokes_gained_putting?: number | null
          strokes_gained_tee?: number | null
          strokes_gained_total?: number | null
          three_putts?: number | null
          total_putts?: number | null
          total_score?: number | null
          triple_plus?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_round_stats_cache_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_round_stats_cache_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: true
            referencedRelation: "golf_rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_rounds: {
        Row: {
          ai_recap: string | null
          ai_recap_generated_at: string | null
          back_nine: number | null
          coachhelm_analyzed_at: string | null
          coachhelm_failed_at: string | null
          coachhelm_failure_reason: string | null
          course_city: string | null
          course_id: string | null
          course_name: string | null
          course_rating: number | null
          course_slope: number | null
          course_state: string | null
          created_at: string | null
          current_hole: number | null
          draft_data: Json | null
          front_nine: number | null
          holes_played: number | null
          id: string
          is_test: boolean
          notes: string | null
          player_id: string
          qualifier_id: string | null
          qualifier_round_number: number | null
          round_date: string
          round_type: string | null
          score_to_par: number | null
          status: string | null
          strokes_gained_approach: number | null
          strokes_gained_around_green: number | null
          strokes_gained_putting: number | null
          strokes_gained_tee: number | null
          strokes_gained_total: number | null
          team_id: string | null
          tee_id: string | null
          tees_played: string | null
          total_fairways: number | null
          total_fairways_hit: number | null
          total_gir: number | null
          total_gir_possible: number | null
          total_penalties: number | null
          total_putts: number | null
          total_score: number | null
          updated_at: string | null
          weather_conditions: string | null
        }
        ComputedFields: never
        Insert: {
          ai_recap?: string | null
          ai_recap_generated_at?: string | null
          back_nine?: number | null
          coachhelm_analyzed_at?: string | null
          coachhelm_failed_at?: string | null
          coachhelm_failure_reason?: string | null
          course_city?: string | null
          course_id?: string | null
          course_name?: string | null
          course_rating?: number | null
          course_slope?: number | null
          course_state?: string | null
          created_at?: string | null
          current_hole?: number | null
          draft_data?: Json | null
          front_nine?: number | null
          holes_played?: number | null
          id?: string
          is_test?: boolean
          notes?: string | null
          player_id: string
          qualifier_id?: string | null
          qualifier_round_number?: number | null
          round_date: string
          round_type?: string | null
          score_to_par?: number | null
          status?: string | null
          strokes_gained_approach?: number | null
          strokes_gained_around_green?: number | null
          strokes_gained_putting?: number | null
          strokes_gained_tee?: number | null
          strokes_gained_total?: number | null
          team_id?: string | null
          tee_id?: string | null
          tees_played?: string | null
          total_fairways?: number | null
          total_fairways_hit?: number | null
          total_gir?: number | null
          total_gir_possible?: number | null
          total_penalties?: number | null
          total_putts?: number | null
          total_score?: number | null
          updated_at?: string | null
          weather_conditions?: string | null
        }
        Update: {
          ai_recap?: string | null
          ai_recap_generated_at?: string | null
          back_nine?: number | null
          coachhelm_analyzed_at?: string | null
          coachhelm_failed_at?: string | null
          coachhelm_failure_reason?: string | null
          course_city?: string | null
          course_id?: string | null
          course_name?: string | null
          course_rating?: number | null
          course_slope?: number | null
          course_state?: string | null
          created_at?: string | null
          current_hole?: number | null
          draft_data?: Json | null
          front_nine?: number | null
          holes_played?: number | null
          id?: string
          is_test?: boolean
          notes?: string | null
          player_id?: string
          qualifier_id?: string | null
          qualifier_round_number?: number | null
          round_date?: string
          round_type?: string | null
          score_to_par?: number | null
          status?: string | null
          strokes_gained_approach?: number | null
          strokes_gained_around_green?: number | null
          strokes_gained_putting?: number | null
          strokes_gained_tee?: number | null
          strokes_gained_total?: number | null
          team_id?: string | null
          tee_id?: string | null
          tees_played?: string | null
          total_fairways?: number | null
          total_fairways_hit?: number | null
          total_gir?: number | null
          total_gir_possible?: number | null
          total_penalties?: number | null
          total_putts?: number | null
          total_score?: number | null
          updated_at?: string | null
          weather_conditions?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_rounds_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "golf_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_rounds_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_rounds_qualifier_id_fkey"
            columns: ["qualifier_id"]
            isOneToOne: false
            referencedRelation: "golf_qualifiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_rounds_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_rounds_tee_id_fkey"
            columns: ["tee_id"]
            isOneToOne: false
            referencedRelation: "golf_course_tees"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_saved_comparisons: {
        Row: {
          bench: string
          created_at: string
          id: string
          metric_group: string
          name: string
          owner_id: string
          scope_a: string
          scope_b: string
          shared: boolean
          team_id: string
        }
        ComputedFields: never
        Insert: {
          bench?: string
          created_at?: string
          id?: string
          metric_group?: string
          name: string
          owner_id: string
          scope_a: string
          scope_b: string
          shared?: boolean
          team_id: string
        }
        Update: {
          bench?: string
          created_at?: string
          id?: string
          metric_group?: string
          name?: string
          owner_id?: string
          scope_a?: string
          scope_b?: string
          shared?: boolean
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_saved_comparisons_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_shots: {
        Row: {
          club_type: string | null
          created_at: string | null
          distance_to_hole_after: number | null
          distance_to_hole_before: number | null
          distance_unit: string | null
          distance_unit_after: string | null
          distance_unit_before: string | null
          hole_id: string | null
          hole_number: number
          id: string
          is_penalty: boolean | null
          lie_after: string | null
          lie_after_recovery: boolean | null
          lie_before: string | null
          miss_direction: string | null
          notes: string | null
          penalty_type: string | null
          putt_break: string | null
          putt_distance_feet: number | null
          putt_made: boolean | null
          putt_slope: string | null
          result: string | null
          round_id: string
          shot_distance: number | null
          shot_number: number
          shot_type: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          club_type?: string | null
          created_at?: string | null
          distance_to_hole_after?: number | null
          distance_to_hole_before?: number | null
          distance_unit?: string | null
          distance_unit_after?: string | null
          distance_unit_before?: string | null
          hole_id?: string | null
          hole_number: number
          id?: string
          is_penalty?: boolean | null
          lie_after?: string | null
          lie_after_recovery?: boolean | null
          lie_before?: string | null
          miss_direction?: string | null
          notes?: string | null
          penalty_type?: string | null
          putt_break?: string | null
          putt_distance_feet?: number | null
          putt_made?: boolean | null
          putt_slope?: string | null
          result?: string | null
          round_id: string
          shot_distance?: number | null
          shot_number: number
          shot_type?: string | null
          updated_at?: string | null
        }
        Update: {
          club_type?: string | null
          created_at?: string | null
          distance_to_hole_after?: number | null
          distance_to_hole_before?: number | null
          distance_unit?: string | null
          distance_unit_after?: string | null
          distance_unit_before?: string | null
          hole_id?: string | null
          hole_number?: number
          id?: string
          is_penalty?: boolean | null
          lie_after?: string | null
          lie_after_recovery?: boolean | null
          lie_before?: string | null
          miss_direction?: string | null
          notes?: string | null
          penalty_type?: string | null
          putt_break?: string | null
          putt_distance_feet?: number | null
          putt_made?: boolean | null
          putt_slope?: string | null
          result?: string | null
          round_id?: string
          shot_distance?: number | null
          shot_number?: number
          shot_type?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_shots_hole_id_fkey"
            columns: ["hole_id"]
            isOneToOne: false
            referencedRelation: "golf_holes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_shots_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "golf_rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_staff_invite_codes: {
        Row: {
          code: string
          created_at: string
          created_by_coach_id: string | null
          expires_at: string
          organization_id: string
          role: string
          team_id: string
          token: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by_coach_id?: string | null
          expires_at: string
          organization_id: string
          role: string
          team_id: string
          token: string
        }
        Update: {
          code?: string
          created_at?: string
          created_by_coach_id?: string | null
          expires_at?: string
          organization_id?: string
          role?: string
          team_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_staff_invite_codes_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_staff_invite_codes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_staff_invite_codes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_staff_invite_codes_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_staff_invite_redemptions: {
        Row: {
          nonce: string
          organization_id: string
          redeemed_at: string
          redeemed_by: string | null
          role: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          nonce: string
          organization_id: string
          redeemed_at?: string
          redeemed_by?: string | null
          role: string
          team_id: string
        }
        Update: {
          nonce?: string
          organization_id?: string
          redeemed_at?: string
          redeemed_by?: string | null
          role?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_staff_invite_redemptions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_staff_invite_redemptions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_staff_invite_redemptions_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_standing_refresh_queue: {
        Row: {
          first_marked_at: string
          marked_at: string
          marks: number
          team_id: string
        }
        ComputedFields: never
        Insert: {
          first_marked_at?: string
          marked_at?: string
          marks?: number
          team_id: string
        }
        Update: {
          first_marked_at?: string
          marked_at?: string
          marks?: number
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_standing_refresh_queue_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: true
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_task_assignments: {
        Row: {
          assigned_at: string | null
          completed_at: string | null
          created_at: string | null
          id: string
          notes: string | null
          player_id: string
          status: string | null
          task_id: string
          updated_at: string | null
          upload_url: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string | null
          completed_at?: string | null
          created_at?: string | null
          id?: string
          notes?: string | null
          player_id: string
          status?: string | null
          task_id: string
          updated_at?: string | null
          upload_url?: string | null
        }
        Update: {
          assigned_at?: string | null
          completed_at?: string | null
          created_at?: string | null
          id?: string
          notes?: string | null
          player_id?: string
          status?: string | null
          task_id?: string
          updated_at?: string | null
          upload_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_task_assignments_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_task_assignments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "golf_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_task_reminders: {
        Row: {
          created_at: string
          error: string | null
          id: string
          reminder_type: Database["public"]["Enums"]["reminder_type"]
          scheduled_for: string
          sent: boolean
          sent_at: string | null
          task_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          id?: string
          reminder_type?: Database["public"]["Enums"]["reminder_type"]
          scheduled_for: string
          sent?: boolean
          sent_at?: string | null
          task_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          error?: string | null
          id?: string
          reminder_type?: Database["public"]["Enums"]["reminder_type"]
          scheduled_for?: string
          sent?: boolean
          sent_at?: string | null
          task_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_task_reminders_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "golf_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_task_templates: {
        Row: {
          category: string | null
          created_at: string | null
          created_by: string | null
          default_assignee_type: string | null
          default_due_days: number | null
          default_priority: string | null
          description: string | null
          id: string
          team_id: string
          title: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string | null
          created_by?: string | null
          default_assignee_type?: string | null
          default_due_days?: number | null
          default_priority?: string | null
          description?: string | null
          id?: string
          team_id: string
          title: string
          updated_at?: string | null
        }
        Update: {
          category?: string | null
          created_at?: string | null
          created_by?: string | null
          default_assignee_type?: string | null
          default_due_days?: number | null
          default_priority?: string | null
          description?: string | null
          id?: string
          team_id?: string
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_task_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_task_templates_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_tasks: {
        Row: {
          assigned_by: string | null
          assigned_to: string | null
          category: string | null
          completed_at: string | null
          created_at: string | null
          description: string | null
          due_date: string | null
          id: string
          is_test: boolean
          parent_task_id: string | null
          priority: string | null
          recurrence_rule: string | null
          reminder_at: string | null
          reminder_sent: boolean | null
          reminder_type: Database["public"]["Enums"]["reminder_type"] | null
          status: string | null
          task_type: string | null
          team_id: string
          title: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_by?: string | null
          assigned_to?: string | null
          category?: string | null
          completed_at?: string | null
          created_at?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          is_test?: boolean
          parent_task_id?: string | null
          priority?: string | null
          recurrence_rule?: string | null
          reminder_at?: string | null
          reminder_sent?: boolean | null
          reminder_type?: Database["public"]["Enums"]["reminder_type"] | null
          status?: string | null
          task_type?: string | null
          team_id: string
          title: string
          updated_at?: string | null
        }
        Update: {
          assigned_by?: string | null
          assigned_to?: string | null
          category?: string | null
          completed_at?: string | null
          created_at?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          is_test?: boolean
          parent_task_id?: string | null
          priority?: string | null
          recurrence_rule?: string | null
          reminder_at?: string | null
          reminder_sent?: boolean | null
          reminder_type?: Database["public"]["Enums"]["reminder_type"] | null
          status?: string | null
          task_type?: string | null
          team_id?: string
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_tasks_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_tasks_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_tasks_parent_task_id_fkey"
            columns: ["parent_task_id"]
            isOneToOne: false
            referencedRelation: "golf_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_tasks_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_team_coach_staff: {
        Row: {
          coach_id: string
          created_at: string | null
          id: string
          is_primary: boolean | null
          role: string | null
          team_id: string
        }
        ComputedFields: never
        Insert: {
          coach_id: string
          created_at?: string | null
          id?: string
          is_primary?: boolean | null
          role?: string | null
          team_id: string
        }
        Update: {
          coach_id?: string
          created_at?: string | null
          id?: string
          is_primary?: boolean | null
          role?: string | null
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_team_coach_staff_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_team_coach_staff_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_team_coachhelm_settings: {
        Row: {
          created_at: string
          disabled_at: string | null
          disabled_by: string | null
          disabled_reason: string | null
          enabled: boolean
          id: string
          preferences: NonNullable<Json>
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          disabled_at?: string | null
          disabled_by?: string | null
          disabled_reason?: string | null
          enabled?: boolean
          id?: string
          preferences?: NonNullable<Json>
          team_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          disabled_at?: string | null
          disabled_by?: string | null
          disabled_reason?: string | null
          enabled?: boolean
          id?: string
          preferences?: NonNullable<Json>
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_team_coachhelm_settings_disabled_by_fkey"
            columns: ["disabled_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_team_coachhelm_settings_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: true
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_team_drills: {
        Row: {
          archived_at: string | null
          area: string
          copied_from_drill_id: string | null
          created_at: string
          created_by: string
          diagram: string
          equipment: NonNullable<Json>
          goal: string
          id: string
          kind: string
          levels: NonNullable<Json>
          media_url: string | null
          minutes: number
          name: string
          players: string
          score_format: Json | null
          scoring: NonNullable<Json>
          setup: string
          tags: string[]
          team_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          area: string
          copied_from_drill_id?: string | null
          created_at?: string
          created_by: string
          diagram?: string
          equipment?: NonNullable<Json>
          goal?: string
          id?: string
          kind?: string
          levels?: NonNullable<Json>
          media_url?: string | null
          minutes: number
          name: string
          players?: string
          score_format?: Json | null
          scoring?: NonNullable<Json>
          setup?: string
          tags?: string[]
          team_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          area?: string
          copied_from_drill_id?: string | null
          created_at?: string
          created_by?: string
          diagram?: string
          equipment?: NonNullable<Json>
          goal?: string
          id?: string
          kind?: string
          levels?: NonNullable<Json>
          media_url?: string | null
          minutes?: number
          name?: string
          players?: string
          score_format?: Json | null
          scoring?: NonNullable<Json>
          setup?: string
          tags?: string[]
          team_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_team_drills_copied_from_drill_id_fkey"
            columns: ["copied_from_drill_id"]
            isOneToOne: false
            referencedRelation: "golf_drills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_team_drills_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_team_hours_settings: {
        Row: {
          autonomy: boolean
          custom_day_hours: number | null
          custom_days_off: number
          custom_week_hours: number | null
          division: string
          fall_from: string | null
          fall_to: string | null
          spring_from: string | null
          spring_to: string | null
          team_id: string
          untimed_hours: number | null
          updated_at: string
          updated_by: string | null
          week_starts_on: number
        }
        ComputedFields: never
        Insert: {
          autonomy?: boolean
          custom_day_hours?: number | null
          custom_days_off?: number
          custom_week_hours?: number | null
          division?: string
          fall_from?: string | null
          fall_to?: string | null
          spring_from?: string | null
          spring_to?: string | null
          team_id: string
          untimed_hours?: number | null
          updated_at?: string
          updated_by?: string | null
          week_starts_on?: number
        }
        Update: {
          autonomy?: boolean
          custom_day_hours?: number | null
          custom_days_off?: number
          custom_week_hours?: number | null
          division?: string
          fall_from?: string | null
          fall_to?: string | null
          spring_from?: string | null
          spring_to?: string | null
          team_id?: string
          untimed_hours?: number | null
          updated_at?: string
          updated_by?: string | null
          week_starts_on?: number
        }
        Relationships: [
          {
            foreignKeyName: "golf_team_hours_settings_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: true
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_team_join_requests: {
        Row: {
          created_at: string | null
          id: string
          message: string | null
          player_id: string
          rejection_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          team_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          message?: string | null
          player_id: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          team_id: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          message?: string | null
          player_id?: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          team_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_team_join_requests_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_team_join_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_team_join_requests_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_team_members: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          availability: string
          availability_note: string | null
          availability_updated_at: string | null
          created_at: string | null
          id: string
          jersey_number: number | null
          joined_at: string | null
          player_id: string
          status: Database["public"]["Enums"]["team_member_status"] | null
          team_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          availability?: string
          availability_note?: string | null
          availability_updated_at?: string | null
          created_at?: string | null
          id?: string
          jersey_number?: number | null
          joined_at?: string | null
          player_id: string
          status?: Database["public"]["Enums"]["team_member_status"] | null
          team_id: string
          updated_at?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          availability?: string
          availability_note?: string | null
          availability_updated_at?: string | null
          created_at?: string | null
          id?: string
          jersey_number?: number | null
          joined_at?: string | null
          player_id?: string
          status?: Database["public"]["Enums"]["team_member_status"] | null
          team_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_team_members_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_team_members_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_team_roster_limits: {
        Row: {
          enabled: boolean
          max_players: number
          team_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          max_players?: number
          team_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          max_players?: number
          team_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_team_roster_limits_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: true
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_team_saved_courses: {
        Row: {
          course_id: string
          created_at: string
          created_by_user_id: string | null
          default_tee_id: string | null
          id: string
          last_played_at: string | null
          pinned: boolean
          team_id: string
          times_played: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          created_by_user_id?: string | null
          default_tee_id?: string | null
          id?: string
          last_played_at?: string | null
          pinned?: boolean
          team_id: string
          times_played?: number
          updated_at?: string
        }
        Update: {
          course_id?: string
          created_at?: string
          created_by_user_id?: string | null
          default_tee_id?: string | null
          id?: string
          last_played_at?: string | null
          pinned?: boolean
          team_id?: string
          times_played?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_team_saved_courses_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "golf_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_team_saved_courses_default_tee_id_fkey"
            columns: ["default_tee_id"]
            isOneToOne: false
            referencedRelation: "golf_course_tees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_team_saved_courses_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_team_seasons: {
        Row: {
          conference: string | null
          division: string | null
          official_rank: number | null
          official_rank_at: string | null
          season: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          conference?: string | null
          division?: string | null
          official_rank?: number | null
          official_rank_at?: string | null
          season: string
          team_id: string
        }
        Update: {
          conference?: string | null
          division?: string | null
          official_rank?: number | null
          official_rank_at?: string | null
          season?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_team_seasons_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_team_settings: {
        Row: {
          course_label: string | null
          course_latitude: number | null
          course_longitude: number | null
          created_at: string | null
          default_tees: string | null
          event_reminder_early_hours: number
          event_reminder_late_minutes: number
          event_reminders_enabled: boolean
          handicap_system: string | null
          id: string
          scoring_format: string | null
          sg_baseline: string | null
          sg_benchmark_level: string
          team_id: string
          timezone: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          course_label?: string | null
          course_latitude?: number | null
          course_longitude?: number | null
          created_at?: string | null
          default_tees?: string | null
          event_reminder_early_hours?: number
          event_reminder_late_minutes?: number
          event_reminders_enabled?: boolean
          handicap_system?: string | null
          id?: string
          scoring_format?: string | null
          sg_baseline?: string | null
          sg_benchmark_level?: string
          team_id: string
          timezone?: string | null
          updated_at?: string | null
        }
        Update: {
          course_label?: string | null
          course_latitude?: number | null
          course_longitude?: number | null
          created_at?: string | null
          default_tees?: string | null
          event_reminder_early_hours?: number
          event_reminder_late_minutes?: number
          event_reminders_enabled?: boolean
          handicap_system?: string | null
          id?: string
          scoring_format?: string | null
          sg_baseline?: string | null
          sg_benchmark_level?: string
          team_id?: string
          timezone?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_team_settings_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: true
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_team_terms: {
        Row: {
          classes_end: string
          classes_start: string
          confirmed_at: string
          confirmed_by: string | null
          created_at: string
          exams_end: string
          id: string
          label: string
          team_id: string
          time_zone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          classes_end: string
          classes_start: string
          confirmed_at?: string
          confirmed_by?: string | null
          created_at?: string
          exams_end: string
          id?: string
          label: string
          team_id: string
          time_zone: string
          updated_at?: string
        }
        Update: {
          classes_end?: string
          classes_start?: string
          confirmed_at?: string
          confirmed_by?: string | null
          created_at?: string
          exams_end?: string
          id?: string
          label?: string
          team_id?: string
          time_zone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_team_terms_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_teams: {
        Row: {
          created_at: string | null
          created_by: string | null
          description: string | null
          gender: string
          id: string
          is_test: boolean
          join_code: string
          logo_url: string | null
          name: string
          organization_id: string | null
          primary_color: string | null
          season: string | null
          season_active: boolean
          secondary_color: string | null
          timezone: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          gender?: string
          id?: string
          is_test?: boolean
          join_code: string
          logo_url?: string | null
          name: string
          organization_id?: string | null
          primary_color?: string | null
          season?: string | null
          season_active?: boolean
          secondary_color?: string | null
          timezone?: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          gender?: string
          id?: string
          is_test?: boolean
          join_code?: string
          logo_url?: string | null
          name?: string
          organization_id?: string | null
          primary_color?: string | null
          season?: string | null
          season_active?: boolean
          secondary_color?: string | null
          timezone?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_teams_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_teams_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_teams_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_tournament_advice_givers: {
        Row: {
          team_id: string
          tournament_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          team_id: string
          tournament_id: string
          user_id: string
        }
        Update: {
          team_id?: string
          tournament_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_tournament_advice_givers_tournament_id_team_id_fkey"
            columns: ["tournament_id", "team_id"]
            isOneToOne: false
            referencedRelation: "golf_tournaments"
            referencedColumns: ["id", "team_id"]
          },
        ]
      }
      golf_tournament_coach_presence: {
        Row: {
          coach_user_id: string
          round_event_id: string
          team_id: string
          updated_at: string
          with_player_id: string | null
        }
        ComputedFields: never
        Insert: {
          coach_user_id: string
          round_event_id: string
          team_id: string
          updated_at?: string
          with_player_id?: string | null
        }
        Update: {
          coach_user_id?: string
          round_event_id?: string
          team_id?: string
          updated_at?: string
          with_player_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_tournament_coach_presence_round_event_id_team_id_fkey"
            columns: ["round_event_id", "team_id"]
            isOneToOne: false
            referencedRelation: "golf_tournament_rounds"
            referencedColumns: ["round_event_id", "team_id"]
          },
          {
            foreignKeyName: "golf_tournament_coach_presence_with_player_id_fkey"
            columns: ["with_player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_tournament_entries: {
        Row: {
          created_at: string
          player_id: string
          role: string
          slot: number | null
          squad: string
          team_id: string
          tournament_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          player_id: string
          role: string
          slot?: number | null
          squad?: string
          team_id: string
          tournament_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          player_id?: string
          role?: string
          slot?: number | null
          squad?: string
          team_id?: string
          tournament_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_tournament_entries_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_tournament_entries_tournament_id_team_id_fkey"
            columns: ["tournament_id", "team_id"]
            isOneToOne: false
            referencedRelation: "golf_tournaments"
            referencedColumns: ["id", "team_id"]
          },
        ]
      }
      golf_tournament_entry_notes: {
        Row: {
          player_id: string
          reasoning: string | null
          team_id: string
          tournament_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          player_id: string
          reasoning?: string | null
          team_id: string
          tournament_id: string
          updated_at?: string
        }
        Update: {
          player_id?: string
          reasoning?: string | null
          team_id?: string
          tournament_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_tournament_entry_notes_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_tournament_entry_notes_tournament_id_team_id_fkey"
            columns: ["tournament_id", "team_id"]
            isOneToOne: false
            referencedRelation: "golf_tournaments"
            referencedColumns: ["id", "team_id"]
          },
        ]
      }
      golf_tournament_field_scores: {
        Row: {
          entered_at: string
          field_team_id: string
          round_number: number
          team_id: string
          thru: number | null
          total: number | null
        }
        ComputedFields: never
        Insert: {
          entered_at?: string
          field_team_id: string
          round_number: number
          team_id: string
          thru?: number | null
          total?: number | null
        }
        Update: {
          entered_at?: string
          field_team_id?: string
          round_number?: number
          team_id?: string
          thru?: number | null
          total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_tournament_field_scores_field_team_id_team_id_fkey"
            columns: ["field_team_id", "team_id"]
            isOneToOne: false
            referencedRelation: "golf_tournament_field_teams"
            referencedColumns: ["id", "team_id"]
          },
        ]
      }
      golf_tournament_field_teams: {
        Row: {
          final_place: number | null
          final_place_tied: boolean
          final_total: number | null
          id: string
          is_b_team: boolean
          is_us: boolean
          name: string
          same_division: boolean
          seed: number | null
          team_id: string
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          final_place?: number | null
          final_place_tied?: boolean
          final_total?: number | null
          id?: string
          is_b_team?: boolean
          is_us?: boolean
          name: string
          same_division?: boolean
          seed?: number | null
          team_id: string
          tournament_id: string
        }
        Update: {
          final_place?: number | null
          final_place_tied?: boolean
          final_total?: number | null
          id?: string
          is_b_team?: boolean
          is_us?: boolean
          name?: string
          same_division?: boolean
          seed?: number | null
          team_id?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_tournament_field_teams_tournament_id_team_id_fkey"
            columns: ["tournament_id", "team_id"]
            isOneToOne: false
            referencedRelation: "golf_tournaments"
            referencedColumns: ["id", "team_id"]
          },
        ]
      }
      golf_tournament_link_dismissals: {
        Row: {
          dismissed_at: string
          dismissed_by: string | null
          round_id: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          dismissed_at?: string
          dismissed_by?: string | null
          round_id: string
          team_id: string
        }
        Update: {
          dismissed_at?: string
          dismissed_by?: string | null
          round_id?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_tournament_link_dismissals_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "golf_rounds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_tournament_link_dismissals_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_tournament_player_notes: {
        Row: {
          decision: string | null
          next_focus: string | null
          player_id: string
          shared_at: string | null
          shot_of_day: string | null
          team_id: string
          tournament_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          decision?: string | null
          next_focus?: string | null
          player_id: string
          shared_at?: string | null
          shot_of_day?: string | null
          team_id: string
          tournament_id: string
          updated_at?: string
        }
        Update: {
          decision?: string | null
          next_focus?: string | null
          player_id?: string
          shared_at?: string | null
          shot_of_day?: string | null
          team_id?: string
          tournament_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_tournament_player_notes_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_tournament_player_notes_tournament_id_team_id_fkey"
            columns: ["tournament_id", "team_id"]
            isOneToOne: false
            referencedRelation: "golf_tournaments"
            referencedColumns: ["id", "team_id"]
          },
        ]
      }
      golf_tournament_player_rounds: {
        Row: {
          entered_back: number | null
          entered_front: number | null
          entered_total: number | null
          link_source: string | null
          note: string | null
          player_id: string
          round_event_id: string
          round_id: string | null
          status: string
          team_id: string
          updated_at: string
          updated_by: string | null
          wd_after_hole: number | null
        }
        ComputedFields: never
        Insert: {
          entered_back?: number | null
          entered_front?: number | null
          entered_total?: number | null
          link_source?: string | null
          note?: string | null
          player_id: string
          round_event_id: string
          round_id?: string | null
          status?: string
          team_id: string
          updated_at?: string
          updated_by?: string | null
          wd_after_hole?: number | null
        }
        Update: {
          entered_back?: number | null
          entered_front?: number | null
          entered_total?: number | null
          link_source?: string | null
          note?: string | null
          player_id?: string
          round_event_id?: string
          round_id?: string | null
          status?: string
          team_id?: string
          updated_at?: string
          updated_by?: string | null
          wd_after_hole?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_tournament_player_rounds_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_tournament_player_rounds_round_event_id_team_id_fkey"
            columns: ["round_event_id", "team_id"]
            isOneToOne: false
            referencedRelation: "golf_tournament_rounds"
            referencedColumns: ["round_event_id", "team_id"]
          },
          {
            foreignKeyName: "golf_tournament_player_rounds_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: true
            referencedRelation: "golf_rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_tournament_reflections: {
        Row: {
          body: string
          player_id: string
          team_id: string
          tournament_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          player_id: string
          team_id: string
          tournament_id: string
          updated_at?: string
        }
        Update: {
          body?: string
          player_id?: string
          team_id?: string
          tournament_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_tournament_reflections_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_tournament_reflections_tournament_id_team_id_fkey"
            columns: ["tournament_id", "team_id"]
            isOneToOne: false
            referencedRelation: "golf_tournaments"
            referencedColumns: ["id", "team_id"]
          },
        ]
      }
      golf_tournament_result_marks: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          reason: string | null
          round_event_id: string | null
          snapshot: NonNullable<Json>
          state: string
          team_id: string
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          reason?: string | null
          round_event_id?: string | null
          snapshot?: NonNullable<Json>
          state: string
          team_id: string
          tournament_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          reason?: string | null
          round_event_id?: string | null
          snapshot?: NonNullable<Json>
          state?: string
          team_id?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_tournament_result_marks_tournament_id_team_id_fkey"
            columns: ["tournament_id", "team_id"]
            isOneToOne: false
            referencedRelation: "golf_tournaments"
            referencedColumns: ["id", "team_id"]
          },
          {
            foreignKeyName: "golf_trm_round_fkey"
            columns: ["round_event_id", "team_id"]
            isOneToOne: false
            referencedRelation: "golf_tournament_rounds"
            referencedColumns: ["round_event_id", "team_id"]
          },
        ]
      }
      golf_tournament_reviews: {
        Row: {
          evidence: NonNullable<Json>
          hypothesis: string | null
          observation: string | null
          team_id: string
          tournament_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          evidence?: NonNullable<Json>
          hypothesis?: string | null
          observation?: string | null
          team_id: string
          tournament_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          evidence?: NonNullable<Json>
          hypothesis?: string | null
          observation?: string | null
          team_id?: string
          tournament_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_tournament_reviews_tournament_id_team_id_fkey"
            columns: ["tournament_id", "team_id"]
            isOneToOne: false
            referencedRelation: "golf_tournaments"
            referencedColumns: ["id", "team_id"]
          },
        ]
      }
      golf_tournament_round_lineups: {
        Row: {
          player_id: string
          role: string
          round_event_id: string
          slot: number | null
          squad: string
          substituted_at: string | null
          substituted_for: string | null
          team_id: string
        }
        ComputedFields: never
        Insert: {
          player_id: string
          role: string
          round_event_id: string
          slot?: number | null
          squad?: string
          substituted_at?: string | null
          substituted_for?: string | null
          team_id: string
        }
        Update: {
          player_id?: string
          role?: string
          round_event_id?: string
          slot?: number | null
          squad?: string
          substituted_at?: string | null
          substituted_for?: string | null
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_tournament_round_lineups_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_tournament_round_lineups_round_event_id_team_id_fkey"
            columns: ["round_event_id", "team_id"]
            isOneToOne: false
            referencedRelation: "golf_tournament_rounds"
            referencedColumns: ["round_event_id", "team_id"]
          },
          {
            foreignKeyName: "golf_tournament_round_lineups_substituted_for_fkey"
            columns: ["substituted_for"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_tournament_rounds: {
        Row: {
          course_id: string | null
          course_label: string | null
          event_adopted: boolean
          first_tee_at: string | null
          round_event_id: string
          round_number: number
          start_type: string
          status: string
          status_changed_at: string
          team_id: string
          tee_id: string | null
          tournament_id: string
        }
        ComputedFields: never
        Insert: {
          course_id?: string | null
          course_label?: string | null
          event_adopted?: boolean
          first_tee_at?: string | null
          round_event_id: string
          round_number: number
          start_type?: string
          status?: string
          status_changed_at?: string
          team_id: string
          tee_id?: string | null
          tournament_id: string
        }
        Update: {
          course_id?: string | null
          course_label?: string | null
          event_adopted?: boolean
          first_tee_at?: string | null
          round_event_id?: string
          round_number?: number
          start_type?: string
          status?: string
          status_changed_at?: string
          team_id?: string
          tee_id?: string | null
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_tournament_rounds_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "golf_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_tournament_rounds_round_event_id_fkey"
            columns: ["round_event_id"]
            isOneToOne: true
            referencedRelation: "golf_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_tournament_rounds_tee_id_fkey"
            columns: ["tee_id"]
            isOneToOne: false
            referencedRelation: "golf_course_tees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_tournament_rounds_tournament_id_team_id_fkey"
            columns: ["tournament_id", "team_id"]
            isOneToOne: false
            referencedRelation: "golf_tournaments"
            referencedColumns: ["id", "team_id"]
          },
        ]
      }
      golf_tournament_score_notes: {
        Row: {
          note: string
          player_id: string
          round_event_id: string
          team_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          note: string
          player_id: string
          round_event_id: string
          team_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          note?: string
          player_id?: string
          round_event_id?: string
          team_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_tournament_score_notes_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_tournament_score_notes_round_event_id_team_id_fkey"
            columns: ["round_event_id", "team_id"]
            isOneToOne: false
            referencedRelation: "golf_tournament_rounds"
            referencedColumns: ["round_event_id", "team_id"]
          },
        ]
      }
      golf_tournaments: {
        Row: {
          counting: number
          course_id: string | null
          created_at: string
          created_by: string | null
          end_date: string
          event_kind: string
          field_size: number | null
          format: string
          holes_per_round: number
          host: string | null
          id: string
          line_kind: string | null
          line_value: number | null
          lineup_locked_at: string | null
          lineup_published_at: string | null
          lineup_published_entries: Json | null
          lock_minutes: number
          name: string
          official_at: string | null
          players_per_team: number
          request_id: string | null
          results_url: string | null
          rounds_count: number
          start_date: string
          substitutions: boolean
          team_id: string
          tiebreak: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          counting?: number
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          end_date: string
          event_kind?: string
          field_size?: number | null
          format?: string
          holes_per_round?: number
          host?: string | null
          id?: string
          line_kind?: string | null
          line_value?: number | null
          lineup_locked_at?: string | null
          lineup_published_at?: string | null
          lineup_published_entries?: Json | null
          lock_minutes?: number
          name: string
          official_at?: string | null
          players_per_team?: number
          request_id?: string | null
          results_url?: string | null
          rounds_count?: number
          start_date: string
          substitutions?: boolean
          team_id: string
          tiebreak?: string
          updated_at?: string
          version?: number
        }
        Update: {
          counting?: number
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          end_date?: string
          event_kind?: string
          field_size?: number | null
          format?: string
          holes_per_round?: number
          host?: string | null
          id?: string
          line_kind?: string | null
          line_value?: number | null
          lineup_locked_at?: string | null
          lineup_published_at?: string | null
          lineup_published_entries?: Json | null
          lock_minutes?: number
          name?: string
          official_at?: string | null
          players_per_team?: number
          request_id?: string | null
          results_url?: string | null
          rounds_count?: number
          start_date?: string
          substitutions?: boolean
          team_id?: string
          tiebreak?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "golf_tournaments_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "golf_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_tournaments_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_travel_budgets: {
        Row: {
          budgeted_amount: number
          category: Database["public"]["Enums"]["golf_expense_category"]
          created_at: string | null
          id: string
          itinerary_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          budgeted_amount: number
          category: Database["public"]["Enums"]["golf_expense_category"]
          created_at?: string | null
          id?: string
          itinerary_id: string
          updated_at?: string | null
        }
        Update: {
          budgeted_amount?: number
          category?: Database["public"]["Enums"]["golf_expense_category"]
          created_at?: string | null
          id?: string
          itinerary_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_travel_budgets_itinerary_id_fkey"
            columns: ["itinerary_id"]
            isOneToOne: false
            referencedRelation: "golf_travel_itineraries"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_travel_expenses: {
        Row: {
          amount: number
          category: Database["public"]["Enums"]["golf_expense_category"]
          created_at: string | null
          created_by: string | null
          description: string
          expense_date: string | null
          id: string
          itinerary_id: string | null
          notes: string | null
          paid_by: Database["public"]["Enums"]["golf_expense_paid_by"]
          receipt_url: string | null
          team_id: string
          updated_at: string | null
          vendor_name: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          category?: Database["public"]["Enums"]["golf_expense_category"]
          created_at?: string | null
          created_by?: string | null
          description: string
          expense_date?: string | null
          id?: string
          itinerary_id?: string | null
          notes?: string | null
          paid_by?: Database["public"]["Enums"]["golf_expense_paid_by"]
          receipt_url?: string | null
          team_id: string
          updated_at?: string | null
          vendor_name?: string | null
        }
        Update: {
          amount?: number
          category?: Database["public"]["Enums"]["golf_expense_category"]
          created_at?: string | null
          created_by?: string | null
          description?: string
          expense_date?: string | null
          id?: string
          itinerary_id?: string | null
          notes?: string | null
          paid_by?: Database["public"]["Enums"]["golf_expense_paid_by"]
          receipt_url?: string | null
          team_id?: string
          updated_at?: string | null
          vendor_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_travel_expenses_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_travel_expenses_itinerary_id_fkey"
            columns: ["itinerary_id"]
            isOneToOne: false
            referencedRelation: "golf_travel_itineraries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_travel_expenses_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_travel_itineraries: {
        Row: {
          created_at: string | null
          created_by: string | null
          departure_date: string | null
          departure_location: string | null
          departure_time: string | null
          destination: string | null
          event_id: string | null
          event_name: string | null
          flight_info: Json | null
          gear_list: string[] | null
          hotel_address: string | null
          hotel_confirmation: string | null
          hotel_name: string | null
          hotel_phone: string | null
          id: string
          is_test: boolean
          notes: string | null
          return_date: string | null
          return_time: string | null
          room_assignments: Json | null
          team_id: string
          transportation_type: string | null
          uniform_requirements: string | null
          updated_at: string | null
          whole_team: boolean | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          departure_date?: string | null
          departure_location?: string | null
          departure_time?: string | null
          destination?: string | null
          event_id?: string | null
          event_name?: string | null
          flight_info?: Json | null
          gear_list?: string[] | null
          hotel_address?: string | null
          hotel_confirmation?: string | null
          hotel_name?: string | null
          hotel_phone?: string | null
          id?: string
          is_test?: boolean
          notes?: string | null
          return_date?: string | null
          return_time?: string | null
          room_assignments?: Json | null
          team_id: string
          transportation_type?: string | null
          uniform_requirements?: string | null
          updated_at?: string | null
          whole_team?: boolean | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          departure_date?: string | null
          departure_location?: string | null
          departure_time?: string | null
          destination?: string | null
          event_id?: string | null
          event_name?: string | null
          flight_info?: Json | null
          gear_list?: string[] | null
          hotel_address?: string | null
          hotel_confirmation?: string | null
          hotel_name?: string | null
          hotel_phone?: string | null
          id?: string
          is_test?: boolean
          notes?: string | null
          return_date?: string | null
          return_time?: string | null
          room_assignments?: Json | null
          team_id?: string
          transportation_type?: string | null
          uniform_requirements?: string | null
          updated_at?: string | null
          whole_team?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "golf_travel_itineraries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "golf_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_travel_itineraries_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "golf_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_travel_itineraries_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_trip_travelers: {
        Row: {
          created_at: string
          player_id: string
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          player_id: string
          trip_id: string
        }
        Update: {
          created_at?: string
          player_id?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "golf_trip_travelers_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_trip_travelers_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "golf_travel_itineraries"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_user_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocker_id?: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: []
      }
      helm_lifting_athletes: {
        Row: {
          anonymized_at: string | null
          created_at: string
          first_name: string | null
          id: string
          is_active: boolean
          last_name: string | null
          onboarded_at: string | null
          organization_id: string
          position: string | null
          sport: string
          sport_player_id: string | null
          team_id: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          anonymized_at?: string | null
          created_at?: string
          first_name?: string | null
          id?: string
          is_active?: boolean
          last_name?: string | null
          onboarded_at?: string | null
          organization_id: string
          position?: string | null
          sport: string
          sport_player_id?: string | null
          team_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          anonymized_at?: string | null
          created_at?: string
          first_name?: string | null
          id?: string
          is_active?: boolean
          last_name?: string | null
          onboarded_at?: string | null
          organization_id?: string
          position?: string | null
          sport?: string
          sport_player_id?: string | null
          team_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_athletes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_athletes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_athletes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_availability_statuses: {
        Row: {
          athlete_id: string
          created_at: string
          created_by_coach_id: string | null
          ends_at: string | null
          id: string
          legacy_baseball_id: string | null
          note: string | null
          organization_id: string
          reason_category: string | null
          sport: string
          starts_at: string
          status: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          created_at?: string
          created_by_coach_id?: string | null
          ends_at?: string | null
          id?: string
          legacy_baseball_id?: string | null
          note?: string | null
          organization_id: string
          reason_category?: string | null
          sport: string
          starts_at?: string
          status?: string
          visibility?: string
        }
        Update: {
          athlete_id?: string
          created_at?: string
          created_by_coach_id?: string | null
          ends_at?: string | null
          id?: string
          legacy_baseball_id?: string | null
          note?: string | null
          organization_id?: string
          reason_category?: string | null
          sport?: string
          starts_at?: string
          status?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_availability_statuses_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_availability_statuses_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_availability_statuses_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_availability_statuses_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_bodyweight_entries: {
        Row: {
          athlete_id: string
          created_at: string
          entry_date: string
          id: string
          legacy_baseball_id: string | null
          organization_id: string
          source: string
          sport: string
          weight_lbs: number
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          created_at?: string
          entry_date: string
          id?: string
          legacy_baseball_id?: string | null
          organization_id: string
          source?: string
          sport: string
          weight_lbs: number
        }
        Update: {
          athlete_id?: string
          created_at?: string
          entry_date?: string
          id?: string
          legacy_baseball_id?: string | null
          organization_id?: string
          source?: string
          sport?: string
          weight_lbs?: number
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_bodyweight_entries_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_bodyweight_entries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_bodyweight_entries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_coach_assignments: {
        Row: {
          assigned_by_user_id: string | null
          coach_id: string
          created_at: string
          id: string
          is_active: boolean
          organization_id: string
          sport: string
          team_id: string | null
          team_name_snapshot: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_by_user_id?: string | null
          coach_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          organization_id: string
          sport: string
          team_id?: string | null
          team_name_snapshot?: string | null
          updated_at?: string
        }
        Update: {
          assigned_by_user_id?: string | null
          coach_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          organization_id?: string
          sport?: string
          team_id?: string | null
          team_name_snapshot?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_coach_assignments_assigned_by_user_id_fkey"
            columns: ["assigned_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_coach_assignments_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_coach_assignments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_coach_assignments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_coach_invites: {
        Row: {
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by_sport: string
          invited_by_user_id: string | null
          organization_id: string
          role_title: string | null
          source_team_id: string | null
          status: string
          token: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by_sport: string
          invited_by_user_id?: string | null
          organization_id: string
          role_title?: string | null
          source_team_id?: string | null
          status?: string
          token?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by_sport?: string
          invited_by_user_id?: string | null
          organization_id?: string
          role_title?: string | null
          source_team_id?: string | null
          status?: string
          token?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_coach_invites_invited_by_user_id_fkey"
            columns: ["invited_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_coach_invites_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_coach_invites_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_coaches: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          onboarding_completed: boolean
          organization_id: string
          phone: string | null
          status: string
          title: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          onboarding_completed?: boolean
          organization_id: string
          phone?: string | null
          status?: string
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          onboarding_completed?: boolean
          organization_id?: string
          phone?: string | null
          status?: string
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_coaches_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_coaches_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_coaches_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_days: {
        Row: {
          created_at: string
          day_number: number
          day_type: string
          estimated_minutes: number | null
          id: string
          legacy_baseball_id: string | null
          name: string | null
          sport_context: string | null
          week_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day_number: number
          day_type?: string
          estimated_minutes?: number | null
          id?: string
          legacy_baseball_id?: string | null
          name?: string | null
          sport_context?: string | null
          week_id: string
        }
        Update: {
          created_at?: string
          day_number?: number
          day_type?: string
          estimated_minutes?: number | null
          id?: string
          legacy_baseball_id?: string | null
          name?: string | null
          sport_context?: string | null
          week_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_days_week_id_fkey"
            columns: ["week_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_weeks"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_exercise_substitutions: {
        Row: {
          created_at: string
          created_by_coach_id: string | null
          exercise_id: string
          id: string
          legacy_baseball_id: string | null
          organization_id: string
          reason: string | null
          sport: string
          substitute_exercise_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_coach_id?: string | null
          exercise_id: string
          id?: string
          legacy_baseball_id?: string | null
          organization_id: string
          reason?: string | null
          sport: string
          substitute_exercise_id: string
        }
        Update: {
          created_at?: string
          created_by_coach_id?: string | null
          exercise_id?: string
          id?: string
          legacy_baseball_id?: string | null
          organization_id?: string
          reason?: string | null
          sport?: string
          substitute_exercise_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_exercise_substitutions_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_exercise_substitutions_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_exercise_substitutions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_exercise_substitutions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_exercise_substitutions_substitute_exercise_id_fkey"
            columns: ["substitute_exercise_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_exercises"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_exercises: {
        Row: {
          body_region: string | null
          category: string
          coaching_cues: string[]
          contraindication_notes: string | null
          created_at: string
          created_by_coach_id: string | null
          default_unit: string
          equipment: string | null
          grip_stress: string
          id: string
          instructions: string | null
          is_active: boolean
          is_global: boolean
          is_pitcher_sensitive: boolean
          legacy_baseball_id: string | null
          lower_body_loading: string
          name: string
          organization_id: string
          primary_body_regions: string[]
          primary_pattern: string | null
          rotational_stress: string
          secondary_body_regions: string[]
          spine_loading: string
          sport: string
          sport_constraints: NonNullable<Json>
          sport_tags: string[]
          stress_regions: string[]
          throwing_arm_stress: string
          track_distance: boolean
          track_load: boolean
          track_reps: boolean
          track_rpe: boolean
          track_sets: boolean
          track_time: boolean
          track_velocity: boolean
          unilateral: boolean
          updated_at: string
          video_url: string | null
        }
        ComputedFields: never
        Insert: {
          body_region?: string | null
          category?: string
          coaching_cues?: string[]
          contraindication_notes?: string | null
          created_at?: string
          created_by_coach_id?: string | null
          default_unit?: string
          equipment?: string | null
          grip_stress?: string
          id?: string
          instructions?: string | null
          is_active?: boolean
          is_global?: boolean
          is_pitcher_sensitive?: boolean
          legacy_baseball_id?: string | null
          lower_body_loading?: string
          name: string
          organization_id: string
          primary_body_regions?: string[]
          primary_pattern?: string | null
          rotational_stress?: string
          secondary_body_regions?: string[]
          spine_loading?: string
          sport: string
          sport_constraints?: NonNullable<Json>
          sport_tags?: string[]
          stress_regions?: string[]
          throwing_arm_stress?: string
          track_distance?: boolean
          track_load?: boolean
          track_reps?: boolean
          track_rpe?: boolean
          track_sets?: boolean
          track_time?: boolean
          track_velocity?: boolean
          unilateral?: boolean
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          body_region?: string | null
          category?: string
          coaching_cues?: string[]
          contraindication_notes?: string | null
          created_at?: string
          created_by_coach_id?: string | null
          default_unit?: string
          equipment?: string | null
          grip_stress?: string
          id?: string
          instructions?: string | null
          is_active?: boolean
          is_global?: boolean
          is_pitcher_sensitive?: boolean
          legacy_baseball_id?: string | null
          lower_body_loading?: string
          name?: string
          organization_id?: string
          primary_body_regions?: string[]
          primary_pattern?: string | null
          rotational_stress?: string
          secondary_body_regions?: string[]
          spine_loading?: string
          sport?: string
          sport_constraints?: NonNullable<Json>
          sport_tags?: string[]
          stress_regions?: string[]
          throwing_arm_stress?: string
          track_distance?: boolean
          track_load?: boolean
          track_reps?: boolean
          track_rpe?: boolean
          track_sets?: boolean
          track_time?: boolean
          track_velocity?: boolean
          unilateral?: boolean
          updated_at?: string
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_exercises_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_exercises_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_exercises_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_group_audit: {
        Row: {
          action: string
          actor_id: string | null
          after_state: Json | null
          before_state: Json | null
          created_at: string
          group_id: string | null
          id: string
          legacy_baseball_id: string | null
          note: string | null
          organization_id: string
          sport: string
          target_athlete_id: string | null
          team_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          after_state?: Json | null
          before_state?: Json | null
          created_at?: string
          group_id?: string | null
          id?: string
          legacy_baseball_id?: string | null
          note?: string | null
          organization_id: string
          sport?: string
          target_athlete_id?: string | null
          team_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          after_state?: Json | null
          before_state?: Json | null
          created_at?: string
          group_id?: string | null
          id?: string
          legacy_baseball_id?: string | null
          note?: string | null
          organization_id?: string
          sport?: string
          target_athlete_id?: string | null
          team_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_group_audit_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_group_audit_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_group_audit_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_group_audit_target_athlete_id_fkey"
            columns: ["target_athlete_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_athletes"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_group_members: {
        Row: {
          added_by_coach_id: string | null
          athlete_id: string
          created_at: string
          ends_at: string | null
          group_id: string
          id: string
          legacy_baseball_id: string | null
          source: string
          starts_at: string | null
        }
        ComputedFields: never
        Insert: {
          added_by_coach_id?: string | null
          athlete_id: string
          created_at?: string
          ends_at?: string | null
          group_id: string
          id?: string
          legacy_baseball_id?: string | null
          source?: string
          starts_at?: string | null
        }
        Update: {
          added_by_coach_id?: string | null
          athlete_id?: string
          created_at?: string
          ends_at?: string | null
          group_id?: string
          id?: string
          legacy_baseball_id?: string | null
          source?: string
          starts_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_group_members_added_by_coach_id_fkey"
            columns: ["added_by_coach_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_group_members_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_groups: {
        Row: {
          created_at: string
          created_by_coach_id: string | null
          description: string | null
          group_type: string
          id: string
          is_active: boolean
          legacy_baseball_id: string | null
          name: string
          organization_id: string
          rule_json: NonNullable<Json>
          sport: string
          team_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_coach_id?: string | null
          description?: string | null
          group_type?: string
          id?: string
          is_active?: boolean
          legacy_baseball_id?: string | null
          name: string
          organization_id: string
          rule_json?: NonNullable<Json>
          sport: string
          team_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by_coach_id?: string | null
          description?: string | null
          group_type?: string
          id?: string
          is_active?: boolean
          legacy_baseball_id?: string | null
          name?: string
          organization_id?: string
          rule_json?: NonNullable<Json>
          sport?: string
          team_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_groups_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_groups_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_groups_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_import_rows: {
        Row: {
          created_at: string
          id: string
          import_run_id: string
          legacy_baseball_id: string | null
          match_status: string
          matched_athlete_id: string | null
          organization_id: string
          raw_json: NonNullable<Json>
          row_number: number
          sport: string
          validation_error: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          import_run_id: string
          legacy_baseball_id?: string | null
          match_status?: string
          matched_athlete_id?: string | null
          organization_id: string
          raw_json?: NonNullable<Json>
          row_number: number
          sport: string
          validation_error?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          import_run_id?: string
          legacy_baseball_id?: string | null
          match_status?: string
          matched_athlete_id?: string | null
          organization_id?: string
          raw_json?: NonNullable<Json>
          row_number?: number
          sport?: string
          validation_error?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_import_rows_import_run_id_fkey"
            columns: ["import_run_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_import_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_import_rows_matched_athlete_id_fkey"
            columns: ["matched_athlete_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_import_rows_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_import_rows_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_import_runs: {
        Row: {
          committed_at: string | null
          created_at: string
          created_by_coach_id: string | null
          file_hash: string | null
          file_name: string | null
          id: string
          import_kind: string
          legacy_baseball_id: string | null
          mapping_json: NonNullable<Json>
          matched_rows: number
          organization_id: string
          rolled_back_at: string | null
          source: string
          source_confidence: string
          sport: string
          status: string
          total_rows: number
          units_json: NonNullable<Json>
          unmatched_rows: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          committed_at?: string | null
          created_at?: string
          created_by_coach_id?: string | null
          file_hash?: string | null
          file_name?: string | null
          id?: string
          import_kind?: string
          legacy_baseball_id?: string | null
          mapping_json?: NonNullable<Json>
          matched_rows?: number
          organization_id: string
          rolled_back_at?: string | null
          source?: string
          source_confidence?: string
          sport: string
          status?: string
          total_rows?: number
          units_json?: NonNullable<Json>
          unmatched_rows?: number
          updated_at?: string
        }
        Update: {
          committed_at?: string | null
          created_at?: string
          created_by_coach_id?: string | null
          file_hash?: string | null
          file_name?: string | null
          id?: string
          import_kind?: string
          legacy_baseball_id?: string | null
          mapping_json?: NonNullable<Json>
          matched_rows?: number
          organization_id?: string
          rolled_back_at?: string | null
          source?: string
          source_confidence?: string
          sport?: string
          status?: string
          total_rows?: number
          units_json?: NonNullable<Json>
          unmatched_rows?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_import_runs_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_import_runs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_import_runs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_maxes: {
        Row: {
          athlete_id: string
          confidence: number | null
          created_at: string
          exercise_id: string
          id: string
          legacy_baseball_id: string | null
          max_type: string
          organization_id: string
          source: string
          sport: string
          test_date: string | null
          unit: string
          updated_at: string
          value: number
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          confidence?: number | null
          created_at?: string
          exercise_id: string
          id?: string
          legacy_baseball_id?: string | null
          max_type?: string
          organization_id: string
          source?: string
          sport: string
          test_date?: string | null
          unit?: string
          updated_at?: string
          value: number
        }
        Update: {
          athlete_id?: string
          confidence?: number | null
          created_at?: string
          exercise_id?: string
          id?: string
          legacy_baseball_id?: string | null
          max_type?: string
          organization_id?: string
          source?: string
          sport?: string
          test_date?: string | null
          unit?: string
          updated_at?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_maxes_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_maxes_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_maxes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_maxes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_nutrition_plan_assignments: {
        Row: {
          acknowledged_at: string | null
          assigned_at: string
          assigned_by_coach_id: string | null
          assignment_type: string
          athlete_id: string | null
          created_at: string
          group_id: string | null
          id: string
          organization_id: string
          plan_id: string
          sport: string
          team_id: string | null
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          assigned_at?: string
          assigned_by_coach_id?: string | null
          assignment_type: string
          athlete_id?: string | null
          created_at?: string
          group_id?: string | null
          id?: string
          organization_id: string
          plan_id: string
          sport: string
          team_id?: string | null
        }
        Update: {
          acknowledged_at?: string | null
          assigned_at?: string
          assigned_by_coach_id?: string | null
          assignment_type?: string
          athlete_id?: string | null
          created_at?: string
          group_id?: string | null
          id?: string
          organization_id?: string
          plan_id?: string
          sport?: string
          team_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_nutrition_plan_assignmen_assigned_by_coach_id_fkey"
            columns: ["assigned_by_coach_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_nutrition_plan_assignments_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_nutrition_plan_assignments_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_nutrition_plan_assignments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_nutrition_plan_assignments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_nutrition_plan_assignments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_nutrition_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_nutrition_plans: {
        Row: {
          created_at: string
          created_by_coach_id: string | null
          description: string | null
          external_url: string | null
          file_name: string | null
          file_size: number | null
          file_type: string | null
          id: string
          organization_id: string
          plan_type: string
          published_at: string | null
          sport: string
          status: string
          storage_path: string | null
          team_id: string | null
          title: string
          updated_at: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_coach_id?: string | null
          description?: string | null
          external_url?: string | null
          file_name?: string | null
          file_size?: number | null
          file_type?: string | null
          id?: string
          organization_id: string
          plan_type?: string
          published_at?: string | null
          sport: string
          status?: string
          storage_path?: string | null
          team_id?: string | null
          title: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          created_at?: string
          created_by_coach_id?: string | null
          description?: string | null
          external_url?: string | null
          file_name?: string | null
          file_size?: number | null
          file_type?: string | null
          id?: string
          organization_id?: string
          plan_type?: string
          published_at?: string | null
          sport?: string
          status?: string
          storage_path?: string | null
          team_id?: string | null
          title?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_nutrition_plans_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_nutrition_plans_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_nutrition_plans_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_org_viewers: {
        Row: {
          can_edit: boolean
          created_at: string
          granted_by: string
          id: string
          organization_id: string
          source_team_id: string | null
          sport: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          can_edit?: boolean
          created_at?: string
          granted_by?: string
          id?: string
          organization_id: string
          source_team_id?: string | null
          sport: string
          user_id: string
        }
        Update: {
          can_edit?: boolean
          created_at?: string
          granted_by?: string
          id?: string
          organization_id?: string
          source_team_id?: string | null
          sport?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_org_viewers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_org_viewers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_org_viewers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_prescriptions: {
        Row: {
          coaching_note: string | null
          created_at: string
          exercise_id: string | null
          id: string
          legacy_baseball_id: string | null
          load_unit: string | null
          load_value: number | null
          order_index: number
          percent_1rm: number | null
          prescription_type: string
          reps: number | null
          rest_seconds: number | null
          section_id: string
          sets: number | null
          substitution_group_id: string | null
          target_rir: number | null
          target_rpe: number | null
          target_velocity_max: number | null
          target_velocity_min: number | null
          tempo: string | null
        }
        ComputedFields: never
        Insert: {
          coaching_note?: string | null
          created_at?: string
          exercise_id?: string | null
          id?: string
          legacy_baseball_id?: string | null
          load_unit?: string | null
          load_value?: number | null
          order_index?: number
          percent_1rm?: number | null
          prescription_type?: string
          reps?: number | null
          rest_seconds?: number | null
          section_id: string
          sets?: number | null
          substitution_group_id?: string | null
          target_rir?: number | null
          target_rpe?: number | null
          target_velocity_max?: number | null
          target_velocity_min?: number | null
          tempo?: string | null
        }
        Update: {
          coaching_note?: string | null
          created_at?: string
          exercise_id?: string | null
          id?: string
          legacy_baseball_id?: string | null
          load_unit?: string | null
          load_value?: number | null
          order_index?: number
          percent_1rm?: number | null
          prescription_type?: string
          reps?: number | null
          rest_seconds?: number | null
          section_id?: string
          sets?: number | null
          substitution_group_id?: string | null
          target_rir?: number | null
          target_rpe?: number | null
          target_velocity_max?: number | null
          target_velocity_min?: number | null
          tempo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_prescriptions_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_prescriptions_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_sections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_prescriptions_substitution_group_id_fkey"
            columns: ["substitution_group_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_exercise_substitutions"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_program_assignments: {
        Row: {
          assigned_by_coach_id: string | null
          assignment_type: string
          athlete_id: string | null
          created_at: string
          group_id: string | null
          id: string
          legacy_baseball_id: string | null
          lift_day_id: string
          organization_id: string
          player_visible_at: string | null
          program_id: string
          scheduled_date: string
          scheduled_end: string | null
          scheduled_start: string | null
          sport: string
          status: string
          team_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_by_coach_id?: string | null
          assignment_type?: string
          athlete_id?: string | null
          created_at?: string
          group_id?: string | null
          id?: string
          legacy_baseball_id?: string | null
          lift_day_id: string
          organization_id: string
          player_visible_at?: string | null
          program_id: string
          scheduled_date: string
          scheduled_end?: string | null
          scheduled_start?: string | null
          sport: string
          status?: string
          team_id?: string | null
          updated_at?: string
        }
        Update: {
          assigned_by_coach_id?: string | null
          assignment_type?: string
          athlete_id?: string | null
          created_at?: string
          group_id?: string | null
          id?: string
          legacy_baseball_id?: string | null
          lift_day_id?: string
          organization_id?: string
          player_visible_at?: string | null
          program_id?: string
          scheduled_date?: string
          scheduled_end?: string | null
          scheduled_start?: string | null
          sport?: string
          status?: string
          team_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_program_assignments_assigned_by_coach_id_fkey"
            columns: ["assigned_by_coach_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_program_assignments_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_program_assignments_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_program_assignments_lift_day_id_fkey"
            columns: ["lift_day_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_days"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_program_assignments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_program_assignments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_program_assignments_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_programs"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_programs: {
        Row: {
          created_at: string
          created_by_coach_id: string | null
          description: string | null
          end_date: string | null
          goal: string
          id: string
          is_template: boolean
          legacy_baseball_id: string | null
          name: string
          organization_id: string
          phase: string
          sport: string
          start_date: string | null
          status: string
          team_id: string | null
          updated_at: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_coach_id?: string | null
          description?: string | null
          end_date?: string | null
          goal?: string
          id?: string
          is_template?: boolean
          legacy_baseball_id?: string | null
          name: string
          organization_id: string
          phase?: string
          sport: string
          start_date?: string | null
          status?: string
          team_id?: string | null
          updated_at?: string
          visibility?: string
        }
        Update: {
          created_at?: string
          created_by_coach_id?: string | null
          description?: string | null
          end_date?: string | null
          goal?: string
          id?: string
          is_template?: boolean
          legacy_baseball_id?: string | null
          name?: string
          organization_id?: string
          phase?: string
          sport?: string
          start_date?: string | null
          status?: string
          team_id?: string | null
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_programs_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_programs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_programs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_prs: {
        Row: {
          achieved_at: string
          athlete_id: string
          created_at: string
          exercise_id: string
          id: string
          legacy_baseball_id: string | null
          lift_session_id: string | null
          organization_id: string
          pr_type: string
          sport: string
          unit: string
          value: number
          verified_by_coach_id: string | null
        }
        ComputedFields: never
        Insert: {
          achieved_at?: string
          athlete_id: string
          created_at?: string
          exercise_id: string
          id?: string
          legacy_baseball_id?: string | null
          lift_session_id?: string | null
          organization_id: string
          pr_type?: string
          sport: string
          unit?: string
          value: number
          verified_by_coach_id?: string | null
        }
        Update: {
          achieved_at?: string
          athlete_id?: string
          created_at?: string
          exercise_id?: string
          id?: string
          legacy_baseball_id?: string | null
          lift_session_id?: string | null
          organization_id?: string
          pr_type?: string
          sport?: string
          unit?: string
          value?: number
          verified_by_coach_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_prs_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_prs_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_prs_lift_session_id_fkey"
            columns: ["lift_session_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_prs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_prs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_prs_verified_by_coach_id_fkey"
            columns: ["verified_by_coach_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_coaches"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_readiness_checkins: {
        Row: {
          athlete_id: string
          checkin_date: string
          created_at: string
          energy_level: number | null
          id: string
          illness_flag: boolean
          legacy_baseball_id: string | null
          lift_session_id: string | null
          lower_body_status: number | null
          mood: number | null
          notes: string | null
          organization_id: string
          readiness_band: string | null
          readiness_score: number | null
          sleep_quality: number | null
          soreness_overall: number | null
          soreness_status: string | null
          sport: string
          stress_level: number | null
          submitted_from: string | null
          updated_at: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          checkin_date: string
          created_at?: string
          energy_level?: number | null
          id?: string
          illness_flag?: boolean
          legacy_baseball_id?: string | null
          lift_session_id?: string | null
          lower_body_status?: number | null
          mood?: number | null
          notes?: string | null
          organization_id: string
          readiness_band?: string | null
          readiness_score?: number | null
          sleep_quality?: number | null
          soreness_overall?: number | null
          soreness_status?: string | null
          sport: string
          stress_level?: number | null
          submitted_from?: string | null
          updated_at?: string
          visibility?: string
        }
        Update: {
          athlete_id?: string
          checkin_date?: string
          created_at?: string
          energy_level?: number | null
          id?: string
          illness_flag?: boolean
          legacy_baseball_id?: string | null
          lift_session_id?: string | null
          lower_body_status?: number | null
          mood?: number | null
          notes?: string | null
          organization_id?: string
          readiness_band?: string | null
          readiness_score?: number | null
          sleep_quality?: number | null
          soreness_overall?: number | null
          soreness_status?: string | null
          sport?: string
          stress_level?: number | null
          submitted_from?: string | null
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_readiness_checkins_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_readiness_checkins_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_readiness_checkins_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_sections: {
        Row: {
          created_at: string
          id: string
          instructions: string | null
          legacy_baseball_id: string | null
          lift_day_id: string
          name: string
          section_order: number
          section_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          instructions?: string | null
          legacy_baseball_id?: string | null
          lift_day_id: string
          name: string
          section_order?: number
          section_type?: string
        }
        Update: {
          created_at?: string
          id?: string
          instructions?: string | null
          legacy_baseball_id?: string | null
          lift_day_id?: string
          name?: string
          section_order?: number
          section_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_sections_lift_day_id_fkey"
            columns: ["lift_day_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_days"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_session_exercises: {
        Row: {
          created_at: string
          exercise_id: string | null
          exercise_name_snapshot: string
          id: string
          legacy_baseball_id: string | null
          modification_reason: string | null
          modified_by_coach_id: string | null
          order_index: number
          prescribed_load: number | null
          prescribed_load_unit: string | null
          prescribed_reps: number | null
          prescribed_rpe: number | null
          prescribed_sets: number | null
          prescription_id: string | null
          section_name_snapshot: string | null
          section_type_snapshot: string | null
          session_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exercise_id?: string | null
          exercise_name_snapshot: string
          id?: string
          legacy_baseball_id?: string | null
          modification_reason?: string | null
          modified_by_coach_id?: string | null
          order_index?: number
          prescribed_load?: number | null
          prescribed_load_unit?: string | null
          prescribed_reps?: number | null
          prescribed_rpe?: number | null
          prescribed_sets?: number | null
          prescription_id?: string | null
          section_name_snapshot?: string | null
          section_type_snapshot?: string | null
          session_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          exercise_id?: string | null
          exercise_name_snapshot?: string
          id?: string
          legacy_baseball_id?: string | null
          modification_reason?: string | null
          modified_by_coach_id?: string | null
          order_index?: number
          prescribed_load?: number | null
          prescribed_load_unit?: string | null
          prescribed_reps?: number | null
          prescribed_rpe?: number | null
          prescribed_sets?: number | null
          prescription_id?: string | null
          section_name_snapshot?: string | null
          section_type_snapshot?: string | null
          session_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_session_exercises_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_session_exercises_modified_by_coach_id_fkey"
            columns: ["modified_by_coach_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_session_exercises_prescription_id_fkey"
            columns: ["prescription_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_prescriptions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_session_exercises_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_sessions: {
        Row: {
          athlete_id: string
          coach_note: string | null
          coach_review_status: string
          completed_at: string | null
          created_at: string
          day_type: string | null
          estimated_minutes: number | null
          id: string
          legacy_baseball_id: string | null
          organization_id: string
          player_note: string | null
          program_assignment_id: string | null
          readiness_checkin_id: string | null
          scheduled_date: string
          sport: string
          sport_context: string | null
          started_at: string | null
          status: string
          team_id: string | null
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          coach_note?: string | null
          coach_review_status?: string
          completed_at?: string | null
          created_at?: string
          day_type?: string | null
          estimated_minutes?: number | null
          id?: string
          legacy_baseball_id?: string | null
          organization_id: string
          player_note?: string | null
          program_assignment_id?: string | null
          readiness_checkin_id?: string | null
          scheduled_date: string
          sport: string
          sport_context?: string | null
          started_at?: string | null
          status?: string
          team_id?: string | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          athlete_id?: string
          coach_note?: string | null
          coach_review_status?: string
          completed_at?: string | null
          created_at?: string
          day_type?: string | null
          estimated_minutes?: number | null
          id?: string
          legacy_baseball_id?: string | null
          organization_id?: string
          player_note?: string | null
          program_assignment_id?: string | null
          readiness_checkin_id?: string | null
          scheduled_date?: string
          sport?: string
          sport_context?: string | null
          started_at?: string | null
          status?: string
          team_id?: string | null
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_sessions_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_sessions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_sessions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_sessions_program_assignment_id_fkey"
            columns: ["program_assignment_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_program_assignments"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_set_results: {
        Row: {
          actual_load: number | null
          actual_reps: number | null
          athlete_id: string
          coach_observed: boolean
          completed_at: string | null
          created_at: string
          id: string
          legacy_baseball_id: string | null
          load_unit: string | null
          organization_id: string
          player_note: string | null
          prescribed_load: number | null
          prescribed_reps: number | null
          rir: number | null
          rpe: number | null
          session_exercise_id: string
          set_number: number
          sport: string
          velocity: number | null
        }
        ComputedFields: never
        Insert: {
          actual_load?: number | null
          actual_reps?: number | null
          athlete_id: string
          coach_observed?: boolean
          completed_at?: string | null
          created_at?: string
          id?: string
          legacy_baseball_id?: string | null
          load_unit?: string | null
          organization_id: string
          player_note?: string | null
          prescribed_load?: number | null
          prescribed_reps?: number | null
          rir?: number | null
          rpe?: number | null
          session_exercise_id: string
          set_number: number
          sport: string
          velocity?: number | null
        }
        Update: {
          actual_load?: number | null
          actual_reps?: number | null
          athlete_id?: string
          coach_observed?: boolean
          completed_at?: string | null
          created_at?: string
          id?: string
          legacy_baseball_id?: string | null
          load_unit?: string | null
          organization_id?: string
          player_note?: string | null
          prescribed_load?: number | null
          prescribed_reps?: number | null
          rir?: number | null
          rpe?: number | null
          session_exercise_id?: string
          set_number?: number
          sport?: string
          velocity?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_set_results_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_set_results_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_set_results_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_set_results_session_exercise_id_fkey"
            columns: ["session_exercise_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_session_exercises"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_soreness_check_requests: {
        Row: {
          athlete_id: string
          completed_at: string | null
          created_at: string
          due_at: string | null
          due_date: string
          id: string
          organization_id: string
          readiness_checkin_id: string | null
          reminder_sent_at: string | null
          schedule_id: string | null
          sport: string
          status: string
          team_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          completed_at?: string | null
          created_at?: string
          due_at?: string | null
          due_date: string
          id?: string
          organization_id: string
          readiness_checkin_id?: string | null
          reminder_sent_at?: string | null
          schedule_id?: string | null
          sport: string
          status?: string
          team_id?: string | null
          updated_at?: string
        }
        Update: {
          athlete_id?: string
          completed_at?: string | null
          created_at?: string
          due_at?: string | null
          due_date?: string
          id?: string
          organization_id?: string
          readiness_checkin_id?: string | null
          reminder_sent_at?: string | null
          schedule_id?: string | null
          sport?: string
          status?: string
          team_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_soreness_check_requests_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_soreness_check_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_soreness_check_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_soreness_check_requests_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_soreness_check_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_soreness_check_schedules: {
        Row: {
          assignment_type: string
          athlete_id: string | null
          body_focus: string
          created_at: string
          created_by_coach_id: string | null
          custom_regions: string[] | null
          days_of_week: number[] | null
          due_time: string | null
          due_window_end: string | null
          due_window_start: string | null
          end_date: string | null
          frequency_type: string
          group_id: string | null
          id: string
          instructions: string | null
          organization_id: string
          sport: string
          start_date: string
          status: string
          team_id: string | null
          title: string
          updated_at: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          assignment_type: string
          athlete_id?: string | null
          body_focus?: string
          created_at?: string
          created_by_coach_id?: string | null
          custom_regions?: string[] | null
          days_of_week?: number[] | null
          due_time?: string | null
          due_window_end?: string | null
          due_window_start?: string | null
          end_date?: string | null
          frequency_type: string
          group_id?: string | null
          id?: string
          instructions?: string | null
          organization_id: string
          sport: string
          start_date: string
          status?: string
          team_id?: string | null
          title: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          assignment_type?: string
          athlete_id?: string | null
          body_focus?: string
          created_at?: string
          created_by_coach_id?: string | null
          custom_regions?: string[] | null
          days_of_week?: number[] | null
          due_time?: string | null
          due_window_end?: string | null
          due_window_start?: string | null
          end_date?: string | null
          frequency_type?: string
          group_id?: string | null
          id?: string
          instructions?: string | null
          organization_id?: string
          sport?: string
          start_date?: string
          status?: string
          team_id?: string | null
          title?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_soreness_check_schedules_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_soreness_check_schedules_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_soreness_check_schedules_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_soreness_check_schedules_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_soreness_check_schedules_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_soreness_maps: {
        Row: {
          athlete_id: string
          body_region: string
          checkin_id: string
          created_at: string
          id: string
          legacy_baseball_id: string | null
          note: string | null
          organization_id: string
          severity: number
          side: string
          sport: string
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          body_region: string
          checkin_id: string
          created_at?: string
          id?: string
          legacy_baseball_id?: string | null
          note?: string | null
          organization_id: string
          severity?: number
          side?: string
          sport: string
        }
        Update: {
          athlete_id?: string
          body_region?: string
          checkin_id?: string
          created_at?: string
          id?: string
          legacy_baseball_id?: string | null
          note?: string | null
          organization_id?: string
          severity?: number
          side?: string
          sport?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_soreness_maps_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_soreness_maps_checkin_id_fkey"
            columns: ["checkin_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_readiness_checkins"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_soreness_maps_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_soreness_maps_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_weeks: {
        Row: {
          created_at: string
          deload: boolean
          id: string
          legacy_baseball_id: string | null
          name: string | null
          program_id: string
          theme: string | null
          week_number: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deload?: boolean
          id?: string
          legacy_baseball_id?: string | null
          name?: string | null
          program_id: string
          theme?: string | null
          week_number: number
        }
        Update: {
          created_at?: string
          deload?: boolean
          id?: string
          legacy_baseball_id?: string | null
          name?: string | null
          program_id?: string
          theme?: string | null
          week_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_weeks_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_programs"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_weight_checkin_requests: {
        Row: {
          athlete_id: string
          bodyweight_entry_id: string | null
          completed_at: string | null
          created_at: string
          due_at: string | null
          due_date: string
          id: string
          organization_id: string
          reminder_sent_at: string | null
          schedule_id: string | null
          sport: string
          status: string
          team_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          bodyweight_entry_id?: string | null
          completed_at?: string | null
          created_at?: string
          due_at?: string | null
          due_date: string
          id?: string
          organization_id: string
          reminder_sent_at?: string | null
          schedule_id?: string | null
          sport: string
          status?: string
          team_id?: string | null
          updated_at?: string
        }
        Update: {
          athlete_id?: string
          bodyweight_entry_id?: string | null
          completed_at?: string | null
          created_at?: string
          due_at?: string | null
          due_date?: string
          id?: string
          organization_id?: string
          reminder_sent_at?: string | null
          schedule_id?: string | null
          sport?: string
          status?: string
          team_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_weight_checkin_requests_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_weight_checkin_requests_bodyweight_entry_id_fkey"
            columns: ["bodyweight_entry_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_bodyweight_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_weight_checkin_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_weight_checkin_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_weight_checkin_requests_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_weight_checkin_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      helm_lifting_weight_checkin_schedules: {
        Row: {
          assignment_type: string
          athlete_id: string | null
          created_at: string
          created_by_coach_id: string | null
          days_of_week: number[] | null
          due_time: string | null
          due_window_end: string | null
          due_window_start: string | null
          end_date: string | null
          frequency_type: string
          group_id: string | null
          id: string
          instructions: string | null
          organization_id: string
          sport: string
          start_date: string
          status: string
          team_id: string | null
          title: string
          updated_at: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          assignment_type: string
          athlete_id?: string | null
          created_at?: string
          created_by_coach_id?: string | null
          days_of_week?: number[] | null
          due_time?: string | null
          due_window_end?: string | null
          due_window_start?: string | null
          end_date?: string | null
          frequency_type: string
          group_id?: string | null
          id?: string
          instructions?: string | null
          organization_id: string
          sport: string
          start_date: string
          status?: string
          team_id?: string | null
          title: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          assignment_type?: string
          athlete_id?: string | null
          created_at?: string
          created_by_coach_id?: string | null
          days_of_week?: number[] | null
          due_time?: string | null
          due_window_end?: string | null
          due_window_start?: string | null
          end_date?: string | null
          frequency_type?: string
          group_id?: string | null
          id?: string
          instructions?: string | null
          organization_id?: string
          sport?: string
          start_date?: string
          status?: string
          team_id?: string | null
          title?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "helm_lifting_weight_checkin_schedules_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_weight_checkin_schedules_created_by_coach_id_fkey"
            columns: ["created_by_coach_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_weight_checkin_schedules_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "helm_lifting_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_weight_checkin_schedules_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "helm_lifting_weight_checkin_schedules_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      login_attempts: {
        Row: {
          created_at: string | null
          email: string
          failed_attempts: number | null
          id: string
          last_attempt: string | null
          last_ip: string | null
          last_user_agent: string | null
          locked_until: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          email: string
          failed_attempts?: number | null
          id?: string
          last_attempt?: string | null
          last_ip?: string | null
          last_user_agent?: string | null
          locked_until?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          email?: string
          failed_attempts?: number | null
          id?: string
          last_attempt?: string | null
          last_ip?: string | null
          last_user_agent?: string | null
          locked_until?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          action_url: string | null
          body: string | null
          created_at: string | null
          data: Json | null
          id: string
          read: boolean | null
          read_at: string | null
          snoozed_until: string | null
          title: string
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action_url?: string | null
          body?: string | null
          created_at?: string | null
          data?: Json | null
          id?: string
          read?: boolean | null
          read_at?: string | null
          snoozed_until?: string | null
          title: string
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Update: {
          action_url?: string | null
          body?: string | null
          created_at?: string | null
          data?: Json | null
          id?: string
          read?: boolean | null
          read_at?: string | null
          snoozed_until?: string | null
          title?: string
          type?: Database["public"]["Enums"]["notification_type"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          banner_url: string | null
          conference: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          division: string | null
          id: string
          location_city: string | null
          location_state: string | null
          logo_url: string | null
          name: string
          primary_color: string | null
          secondary_color: string | null
          type: Database["public"]["Enums"]["organization_type"]
          updated_at: string | null
          website_url: string | null
        }
        ComputedFields: never
        Insert: {
          banner_url?: string | null
          conference?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          division?: string | null
          id?: string
          location_city?: string | null
          location_state?: string | null
          logo_url?: string | null
          name: string
          primary_color?: string | null
          secondary_color?: string | null
          type: Database["public"]["Enums"]["organization_type"]
          updated_at?: string | null
          website_url?: string | null
        }
        Update: {
          banner_url?: string | null
          conference?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          division?: string | null
          id?: string
          location_city?: string | null
          location_state?: string | null
          logo_url?: string | null
          name?: string
          primary_color?: string | null
          secondary_color?: string | null
          type?: Database["public"]["Enums"]["organization_type"]
          updated_at?: string | null
          website_url?: string | null
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          created_at: string
          device_name: string | null
          endpoint: string
          expiration_time: string | null
          failed_count: number
          id: string
          keys: NonNullable<Json>
          last_push_at: string | null
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_name?: string | null
          endpoint: string
          expiration_time?: string | null
          failed_count?: number
          id?: string
          keys: NonNullable<Json>
          last_push_at?: string | null
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          device_name?: string | null
          endpoint?: string
          expiration_time?: string | null
          failed_count?: number
          id?: string
          keys?: NonNullable<Json>
          last_push_at?: string | null
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      putt_details: {
        Row: {
          break_direction: string | null
          created_at: string | null
          distance_feet: number | null
          estimated_break_inches: number | null
          id: string
          made: boolean
          miss_tags: string[] | null
          shot_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          break_direction?: string | null
          created_at?: string | null
          distance_feet?: number | null
          estimated_break_inches?: number | null
          id?: string
          made?: boolean
          miss_tags?: string[] | null
          shot_id: string
          updated_at?: string | null
        }
        Update: {
          break_direction?: string | null
          created_at?: string | null
          distance_feet?: number | null
          estimated_break_inches?: number | null
          id?: string
          made?: boolean
          miss_tags?: string[] | null
          shot_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "putt_details_shot_id_fkey"
            columns: ["shot_id"]
            isOneToOne: true
            referencedRelation: "golf_shots"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          created_at: string | null
          email: string
          id: string
          last_seen: string | null
          notification_preferences: Json | null
          role: Database["public"]["Enums"]["user_role"]
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          email: string
          id: string
          last_seen?: string | null
          notification_preferences?: Json | null
          role: Database["public"]["Enums"]["user_role"]
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          email?: string
          id?: string
          last_seen?: string | null
          notification_preferences?: Json | null
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      baseball_coaches_public: {
        Row: {
          avatar_url: string | null
          coach_type: Database["public"]["Enums"]["baseball_coach_type"] | null
          full_name: string | null
          id: string | null
          organization_id: string | null
          title: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          coach_type?: Database["public"]["Enums"]["baseball_coach_type"] | null
          full_name?: string | null
          id?: string | null
          organization_id?: string | null
          title?: string | null
          user_id?: string | null
        }
        Update: {
          avatar_url?: string | null
          coach_type?: Database["public"]["Enums"]["baseball_coach_type"] | null
          full_name?: string | null
          id?: string | null
          organization_id?: string | null
          title?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_coaches_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_coaches_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_coaches_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_team_coach_staff_public: {
        Row: {
          avatar_url: string | null
          coach_id: string | null
          full_name: string | null
          is_primary: boolean | null
          role: string | null
          team_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "baseball_team_coach_staff_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_team_coach_staff_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "baseball_coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_team_coach_staff_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_team_coach_staff_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "baseball_teams_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      baseball_teams_public_profile: {
        Row: {
          description: string | null
          id: string | null
          logo_url: string | null
          name: string | null
          organization_id: string | null
          team_type: Database["public"]["Enums"]["baseball_coach_type"] | null
        }
        ComputedFields: never
        Insert: {
          description?: string | null
          id?: string | null
          logo_url?: string | null
          name?: string | null
          organization_id?: string | null
          team_type?: Database["public"]["Enums"]["baseball_coach_type"] | null
        }
        Update: {
          description?: string | null
          id?: string | null
          logo_url?: string | null
          name?: string | null
          organization_id?: string | null
          team_type?: Database["public"]["Enums"]["baseball_coach_type"] | null
        }
        Relationships: [
          {
            foreignKeyName: "baseball_teams_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baseball_teams_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations_public_profile"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_coach_engagement: {
        Row: {
          clicks_90d: number | null
          coach_id: string | null
          last_event_at: string | null
          opens_90d: number | null
          replied_90d: number | null
          score: number | null
          temperature: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      crm_email_events: {
        Row: {
          contact_log_id: string | null
          created_at: string | null
          event_type: string | null
          id: string | null
          occurred_at: string | null
          raw_payload: Json | null
          recipient_email: string | null
          resend_message_id: string | null
        }
        ComputedFields: never
        Insert: {
          contact_log_id?: string | null
          created_at?: string | null
          event_type?: string | null
          id?: string | null
          occurred_at?: string | null
          raw_payload?: Json | null
          recipient_email?: string | null
          resend_message_id?: string | null
        }
        Update: {
          contact_log_id?: string | null
          created_at?: string | null
          event_type?: string | null
          id?: string | null
          occurred_at?: string | null
          raw_payload?: Json | null
          recipient_email?: string | null
          resend_message_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_email_events_contact_log_id_fkey"
            columns: ["contact_log_id"]
            isOneToOne: false
            referencedRelation: "crm_contact_log"
            referencedColumns: ["id"]
          },
        ]
      }
      golf_coach_reads_current: {
        Row: {
          analyst_version: string | null
          certainty: string | null
          computed_at: string | null
          content_hash: string | null
          id: string | null
          n_rounds: number | null
          payload: Json | null
          player_id: string | null
          round_id: string | null
          signature: string | null
          team_id: string | null
          through_date: string | null
          trigger: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "golf_coach_reads_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "golf_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coach_reads_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "golf_rounds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "golf_coach_reads_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "golf_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations_public_profile: {
        Row: {
          conference: string | null
          description: string | null
          division: string | null
          id: string | null
          location_city: string | null
          location_state: string | null
          logo_url: string | null
          name: string | null
          type: Database["public"]["Enums"]["organization_type"] | null
          website_url: string | null
        }
        ComputedFields: never
        Insert: {
          conference?: string | null
          description?: string | null
          division?: string | null
          id?: string | null
          location_city?: string | null
          location_state?: string | null
          logo_url?: string | null
          name?: string | null
          type?: Database["public"]["Enums"]["organization_type"] | null
          website_url?: string | null
        }
        Update: {
          conference?: string | null
          description?: string | null
          division?: string | null
          id?: string | null
          location_city?: string | null
          location_state?: string | null
          logo_url?: string | null
          name?: string | null
          type?: Database["public"]["Enums"]["organization_type"] | null
          website_url?: string | null
        }
        Relationships: []
      }
      v_crm_answers: {
        Row: {
          answered_at: string | null
          coach_id: string | null
          id: string | null
          kind: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_crm_coach_activity: {
        Row: {
          coach_id: string | null
          context: string | null
          detail: string | null
          occurred_at: string | null
          signal: string | null
          weight: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_crm_coach_signal_summary: {
        Row: {
          bounces: number | null
          coach_id: string | null
          delivered: number | null
          demo_visits: number | null
          email: string | null
          email_status: string | null
          intent_score: number | null
          last_any_signal_at: string | null
          last_intent_at: string | null
          name: string | null
          opens: number | null
          replies: number | null
          school: string | null
          stage: string | null
          touches: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_crm_coaches_by_school: {
        Row: {
          coaches_at_school: number | null
          conference: string | null
          division: Database["public"]["Enums"]["ncaa_division"] | null
          email: string | null
          email_status: Database["public"]["Enums"]["email_status"] | null
          id: string | null
          is_primary_contact: boolean | null
          is_starred: boolean | null
          name: string | null
          phone: string | null
          priority: number | null
          program: Database["public"]["Enums"]["program_type"] | null
          role_level: string | null
          school: string | null
          status: Database["public"]["Enums"]["coach_status"] | null
          title: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_crm_people_events: {
        Row: {
          contact_log_id: string | null
          event_type: string | null
          id: string | null
          occurred_at: string | null
          recipient_email: string | null
          resend_message_id: string | null
        }
        ComputedFields: never
        Insert: {
          contact_log_id?: string | null
          event_type?: string | null
          id?: string | null
          occurred_at?: string | null
          recipient_email?: string | null
          resend_message_id?: string | null
        }
        Update: {
          contact_log_id?: string | null
          event_type?: string | null
          id?: string | null
          occurred_at?: string | null
          recipient_email?: string | null
          resend_message_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_email_events_contact_log_id_fkey"
            columns: ["contact_log_id"]
            isOneToOne: false
            referencedRelation: "crm_contact_log"
            referencedColumns: ["id"]
          },
        ]
      }
      v_crm_school_uses: {
        Row: {
          answer: string | null
          answer_program: string | null
          answered_at: string | null
          competitor_id: string | null
          found_word: string | null
          in_latest: boolean | null
          newest_exact: string | null
          newest_found_at: string | null
          newest_on: string | null
          programs: string[] | null
          proofs: number | null
          school: string | null
          school_key: string | null
          sure_programs: string[] | null
          word: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      __admin_rollup_b_gate: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      admin_auto_resolve_error_fingerprint: {
        Args: {
          p_fingerprint: string
          p_fixed_in_sha?: string
          p_last_seen_at: string
          p_note?: string
        }
        Returns: boolean
      }
      admin_auto_resolve_error_fingerprints: {
        Args: { p_items: Json }
        Returns: {
          error_message: string
          ord: number
          recorded: boolean
        }[]
      }
      admin_mark_error_regressed: {
        Args: { p_fingerprint: string }
        Returns: undefined
      }
      admin_resolve_error_fingerprint: {
        Args: {
          p_fingerprint: string
          p_fixed_in_sha?: string
          p_last_seen_at?: string
          p_note?: string
          p_pr_number?: number
          p_pr_url?: string
        }
        Returns: undefined
      }
      admin_unresolve_error_fingerprint: {
        Args: { p_fingerprint: string }
        Returns: undefined
      }
      baseball_accept_staff_invite: { Args: { p_token: string }; Returns: Json }
      baseball_announcement_has_recipients: {
        Args: { p_announcement_id: string }
        Returns: boolean
      }
      baseball_announcement_is_recipient: {
        Args: { p_announcement_id: string }
        Returns: boolean
      }
      baseball_can_invite_staff: {
        Args: { p_team_id: string }
        Returns: boolean
      }
      baseball_conversation_has_other_participant: {
        Args: { p_conversation_id: string }
        Returns: boolean
      }
      baseball_conversation_on_my_team: {
        Args: { p_conversation_id: string }
        Returns: boolean
      }
      baseball_is_announcement_coach: {
        Args: { p_announcement_id: string }
        Returns: boolean
      }
      baseball_register_for_camp: {
        Args: { p_camp_id: string }
        Returns: string
      }
      baseball_replace_lineup_positions: {
        Args: { p_lineup_id: string; p_name: string; p_positions: Json }
        Returns: Json
      }
      baseball_staff_has_note_capability: {
        Args: { p_capability: string; p_team_id: string }
        Returns: boolean
      }
      calculate_round_strokes_gained: {
        Args: { p_round_id: string }
        Returns: {
          sg_approach: number
          sg_around_green: number
          sg_putting: number
          sg_tee: number
          sg_total: number
        }[]
      }
      can_delete_organization: { Args: { p_org_id: string }; Returns: boolean }
      can_insert_baseball_team_member: {
        Args: {
          p_status: Database["public"]["Enums"]["team_member_status"]
          p_team_id: string
        }
        Returns: boolean
      }
      can_manage_baseball_lift_group: {
        Args: { p_group_id: string; p_team_id: string }
        Returns: boolean
      }
      can_notify_baseball_user: {
        Args: { p_target_user_id: string }
        Returns: boolean
      }
      can_read_golf_shot_detail: {
        Args: { p_shot_id: string }
        Returns: boolean
      }
      can_view_baseball_player:
        | { Args: { p_player_id: string }; Returns: boolean }
        | { Args: { p_player_id: string; p_team_id: string }; Returns: boolean }
      check_rate_limit_atomic: {
        Args: {
          p_block_ms?: number
          p_key: string
          p_max_attempts: number
          p_window_ms: number
        }
        Returns: {
          blocked_until: string
          count: number
          window_start: string
        }[]
      }
      claim_round_recap_lock: {
        Args: {
          p_kind: string
          p_revision: number
          p_round_id: string
          p_ttl_seconds: number
        }
        Returns: {
          expires_at: string
          holder_token: string
        }[]
      }
      clear_deleted_person_from_logs: {
        Args: { p_request: string }
        Returns: number
      }
      clear_dirty_standing_teams: {
        Args: { p_marked_ats: string[]; p_team_ids: string[] }
        Returns: number
      }
      clubhouse_bucket_quantile: {
        Args: { p_buckets: number[]; p_q: number }
        Returns: number
      }
      clubhouse_forget_user: { Args: { p_user: string }; Returns: number }
      clubhouse_ingest_signals: { Args: { p_batch: Json }; Returns: Json }
      clubhouse_ingest_signals_v2: { Args: { p_batch: Json }; Returns: Json }
      clubhouse_signals_prune: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      coach_id_for_team: {
        Args: { p_team_id: string; p_user_id: string }
        Returns: string
      }
      coach_organization_is_claimable: {
        Args: { p_org_id: string }
        Returns: boolean
      }
      college_level_of: { Args: { p_division: string }; Returns: string }
      crm_decide_coach_proposals: {
        Args: { p_approve: boolean; p_ids: string[] }
        Returns: {
          outcome: string
          proposal_id: string
        }[]
      }
      crm_save_school_read: { Args: { p_read: Json }; Returns: number }
      crm_school_key: { Args: { name: string }; Returns: string }
      current_coach_id: { Args: Record<PropertyKey, never>; Returns: string }
      current_player_id: { Args: Record<PropertyKey, never>; Returns: string }
      find_baseball_player_by_email_for_roster: {
        Args: { p_email: string; p_team_id: string }
        Returns: {
          first_name: string
          grad_year: number
          id: string
          last_name: string
          primary_position: string
        }[]
      }
      finish_account_deletion_request: {
        Args: { p_answer: string; p_id: string }
        Returns: undefined
      }
      get_active_sessions: { Args: { p_user_id?: string }; Returns: Json }
      get_admin_analytics_rollup: {
        Args: { p_ago12w: string; p_ago30d: string; p_ago7d: string }
        Returns: Json
      }
      get_admin_baseball_rollup: { Args: { p_ago30d?: string }; Returns: Json }
      get_admin_coachhelm_rollup: {
        Args: { p_ago12w: string; p_ago30d: string; p_ago7d: string }
        Returns: Json
      }
      get_admin_dashboard_rollup: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_admin_errors_rollup: {
        Args: { p_ago24h?: string; p_ago7d?: string }
        Returns: Json
      }
      get_admin_event_summary: { Args: { p_days_back?: number }; Returns: Json }
      get_admin_feature_adoption_rollup: {
        Args: { p_ago30d: string }
        Returns: Json
      }
      get_admin_platform_stat_averages: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_admin_rounds_rollup: {
        Args: {
          p_ago12w: string
          p_ago14d: string
          p_ago24h: string
          p_ago30d: string
          p_ago60d: string
          p_ago7d: string
          p_today: string
        }
        Returns: Json
      }
      get_admin_teams_scoring_rollup: {
        Args: { p_ago7d?: string }
        Returns: Json
      }
      get_admin_users_rollup: {
        Args: {
          p_ago12w: string
          p_ago14d: string
          p_ago30d: string
          p_ago7d: string
        }
        Returns: Json
      }
      get_api_performance_summary: {
        Args: { days_back?: number }
        Returns: {
          avg_ms: number
          error_rate: number
          p50_ms: number
          p95_ms: number
          p99_ms: number
          route: string
          total_errors: number
          total_requests: number
        }[]
      }
      get_audit_log_recent: { Args: { limit_count?: number }; Returns: Json }
      get_baseball_conversations_with_details: {
        Args: { p_user_id: string }
        Returns: {
          created_at: string
          creator_id: string
          id: string
          last_message_at: string
          last_message_content: string
          last_message_sender_id: string
          participant_ids: string[]
          participant_names: string[]
          unread_count: number
          updated_at: string
        }[]
      }
      get_baseball_public_player_stats: {
        Args: { p_player_id: string; p_season_year?: number }
        Returns: Json
      }
      get_baseball_team_join_context: {
        Args: { p_team_id: string }
        Returns: {
          id: string
          invite_policy: string
          name: string
          require_coach_approval: boolean
          team_type: Database["public"]["Enums"]["baseball_coach_type"]
        }[]
      }
      get_coach_effectiveness_metrics: {
        Args: Record<PropertyKey, never>
        Returns: {
          avg_review_time_hours: number
          coach_id: string
          coach_name: string
          effectiveness_score: number
          has_philosophy: boolean
          player_count: number
          reviews_published: number
          team_count: number
        }[]
      }
      get_coach_today_schedule: {
        Args: { p_team_id: string; p_today_end: string; p_today_start: string }
        Returns: Json
      }
      get_crm_click_destinations: {
        Args: { p_limit?: number; p_window?: string }
        Returns: {
          click_count: number
          clicked_url: string
          unique_recipients: number
        }[]
      }
      get_crm_coach_email_events: {
        Args: { p_coach_id: string }
        Returns: {
          event_type: string
          id: string
          occurred_at: string
          recipient_email: string
          subject: string
        }[]
      }
      get_crm_coach_signs: {
        Args: Record<PropertyKey, never>
        Returns: {
          asked_at: string
          booked_at: string
          coach_id: string
          demo_at: string
          meeting_at: string
          opened_at: string
          replied_at: string
          times_at: string
          toured_at: string
        }[]
      }
      get_crm_coach_stage_history: {
        Args: { p_coach_id: string }
        Returns: {
          changed_at: string
          from_status: string
          source: string
          to_status: string
        }[]
      }
      get_crm_email_results: {
        Args: { p_since?: string }
        Returns: {
          answered: number
          booked: number
          bounced: number
          clicked: number
          delivered: number
          last_sent_at: string
          opened: number
          opens_reported: boolean
          sent: number
          subject: string
          template_id: string
          template_name: string
          tracked: number
          visited: number
        }[]
      }
      get_crm_email_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      get_crm_email_stats_detailed: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_crm_events_in_range: {
        Args: { p_end: string; p_start: string }
        Returns: {
          all_day: boolean
          coach_id: string
          coach_name: string
          coach_school: string
          description: string
          end_time: string
          event_type: Database["public"]["Enums"]["crm_event_type"]
          google_event_id: string
          id: string
          location: string
          meeting_url: string
          source: string
          start_time: string
          status: string
          title: string
        }[]
      }
      get_crm_funnel: { Args: { p_window?: string }; Returns: Json }
      get_crm_meeting_path: {
        Args: { p_since?: string }
        Returns: {
          coach_ids: string[]
          step: string
        }[]
      }
      get_crm_stage_ages: {
        Args: Record<PropertyKey, never>
        Returns: {
          coach_id: string
          is_seed: boolean
          stage_since: string
        }[]
      }
      get_crm_template_performance: {
        Args: { p_window?: string }
        Returns: {
          bounced_count: number
          click_rate: number
          clicked_count: number
          delivered_count: number
          open_rate: number
          opened_count: number
          sent_count: number
          template_id: string
          template_name: string
        }[]
      }
      get_crm_time_to_open: {
        Args: { p_window?: string }
        Returns: {
          bucket_max: number
          bucket_min: number
          count: number
        }[]
      }
      get_crm_weekly_kpis: { Args: { p_weeks?: number }; Returns: Json }
      get_current_golf_player_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_current_player_team_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      get_db_telemetry: { Args: Record<PropertyKey, never>; Returns: Json }
      get_enhanced_system_health: {
        Args: Record<PropertyKey, never>
        Returns: {
          detail: string
          metric_name: string
          metric_value: string
          status: string
        }[]
      }
      get_error_summary: {
        Args: { days_back?: number }
        Returns: {
          by_severity: Json
          critical_count: number
          daily_rate: Json
          top_errors: Json
          total_count: number
        }[]
      }
      get_feature_health: { Args: { p_features: Json }; Returns: Json }
      get_golf_conversations_with_details: {
        Args: { p_user_id: string }
        Returns: {
          created_at: string
          creator_id: string
          id: string
          is_group: boolean
          is_team_channel: boolean
          last_message_at: string
          last_message_content: string
          last_message_sender_id: string
          participant_count: number
          participant_ids: string[]
          participant_names: string[]
          title: string
          unread_count: number
          updated_at: string
        }[]
      }
      get_golf_message_attachments: {
        Args: { p_message_id: string }
        Returns: {
          created_at: string
          duration_seconds: number
          file_name: string
          file_size: number
          file_type: string
          height: number
          id: string
          mime_type: string
          storage_path: string
          thumbnail_url: string
          width: number
        }[]
      }
      get_my_baseball_conversation_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      get_my_baseball_player_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_my_coach_id: { Args: Record<PropertyKey, never>; Returns: string }
      get_my_player_id: { Args: Record<PropertyKey, never>; Returns: string }
      get_onboarding_funnel_analysis: {
        Args: Record<PropertyKey, never>
        Returns: {
          completed_count: number
          completion_rate: number
          step_name: string
          step_order: number
          total_count: number
        }[]
      }
      get_pending_task_reminders: {
        Args: Record<PropertyKey, never>
        Returns: {
          assigned_to: string
          due_date: string
          reminder_at: string
          task_id: string
          team_id: string
          title: string
        }[]
      }
      get_platform_health_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          active_connections: number
          active_sessions: number
          active_users_1h: number
          active_users_24h: number
          active_users_30d: number
          active_users_7d: number
          db_size_bytes: number
          idle_connections: number
          largest_tables: Json
          total_auth_users: number
          total_sessions: number
          users_never_signed_in: number
          users_signed_in_today: number
        }[]
      }
      get_player_hub_announcements: {
        Args: { p_player_id: string; p_team_id: string }
        Returns: Json
      }
      get_player_hub_events: {
        Args: { p_player_id: string; p_since: string; p_team_id: string }
        Returns: Json
      }
      get_player_stats_summary: {
        Args: { p_player_id: string }
        Returns: {
          best_round: number
          fairway_percentage: number
          gir_percentage: number
          improvement_trend: number
          is_stale: boolean
          last_10_average: number
          last_5_average: number
          last_updated: string
          putts_per_round: number
          rounds_played: number
          scoring_average: number
          scrambling_percentage: number
          trend_direction: string
          worst_round: number
        }[]
      }
      get_qualifier_leaderboard: {
        Args: { qualifier_uuid: string }
        Returns: {
          avg_score: number
          best_score: number
          first_name: string
          last_name: string
          player_id: string
          rounds_played: number
          total_score: number
        }[]
      }
      get_resend_activity_stats: { Args: { p_window?: string }; Returns: Json }
      get_resend_domain_breakdown: {
        Args: { p_window?: string }
        Returns: Json
      }
      get_shot_data_quality: { Args: Record<PropertyKey, never>; Returns: Json }
      get_team_health_dashboard: {
        Args: Record<PropertyKey, never>
        Returns: {
          active_30d: number
          active_7d: number
          avg_rounds_per_player: number
          has_ai_philosophy: boolean
          health_score: number
          health_tier: string
          member_count: number
          org_name: string
          rounds_30d: number
          team_id: string
          team_name: string
        }[]
      }
      get_user_engagement_summary: {
        Args: { time_range_days?: number }
        Returns: {
          days_since_signup: number
          email: string
          engagement_score: number
          events_attended: number
          insights_acknowledged: number
          last_active_at: string
          lifecycle_stage: string
          messages_in_period: number
          reviews_in_period: number
          role: string
          rounds_in_period: number
          user_id: string
        }[]
      }
      get_user_golf_organization_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_user_golf_team_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      get_user_last_active: {
        Args: Record<PropertyKey, never>
        Returns: {
          last_active_at: string
          user_id: string
        }[]
      }
      get_users_with_auth: { Args: Record<PropertyKey, never>; Returns: Json }
      golf_ai_consent_of: {
        Args: { p_user_ids: string[] }
        Returns: {
          consent: Json
          user_id: string
        }[]
      }
      golf_announcement_addressed_to_me: {
        Args: { p_announcement_id: string }
        Returns: boolean
      }
      golf_block_user: { Args: { p_blocked: string }; Returns: boolean }
      golf_blocked_between: {
        Args: { p_a: string; p_b: string }
        Returns: boolean
      }
      golf_blocked_people: {
        Args: Record<PropertyKey, never>
        Returns: {
          blocked_id: string
          created_at: string
          shares_conversation: boolean
        }[]
      }
      golf_change_marks_capability: {
        Args: Record<PropertyKey, never>
        Returns: {
          marks: boolean
          pushes: boolean
        }[]
      }
      golf_class_blocks_internal: {
        Args: { p_on: string; p_player_id?: string; p_team_id: string }
        Returns: {
          class_id: string
          ends_at: string
          kind: string
          label: string
          player_id: string
          source: string
          starts_at: string
        }[]
      }
      golf_class_day_players_internal: {
        Args: {
          p_at?: string
          p_on: string
          p_player_id?: string
          p_team_id: string
        }
        Returns: Json
      }
      golf_class_hold_until: {
        Args: { p_at?: string; p_user_id: string }
        Returns: string
      }
      golf_class_holds_live: { Args: { p_at?: string }; Returns: boolean }
      golf_class_in_term: {
        Args: {
          p_created_at: string
          p_semester: string
          p_term: Omit<
            Database["public"]["Tables"]["golf_team_terms"]["Row"],
            Database["public"]["Tables"]["golf_team_terms"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      golf_class_player_team: { Args: { p_player_id: string }; Returns: string }
      golf_class_term_at: {
        Args: { p_at: string; p_team_id: string }
        Returns: {
          classes_end: string
          classes_start: string
          confirmed_at: string
          confirmed_by: string | null
          created_at: string
          exams_end: string
          id: string
          label: string
          team_id: string
          time_zone: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "golf_team_terms"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      golf_class_usable: {
        Args: {
          p_class: Omit<
            Database["public"]["Tables"]["golf_player_classes"]["Row"],
            Database["public"]["Tables"]["golf_player_classes"]["ComputedFields"]
          >
          p_term: Omit<
            Database["public"]["Tables"]["golf_team_terms"]["Row"],
            Database["public"]["Tables"]["golf_team_terms"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      golf_coachhelm_adjust_budget: {
        Args: {
          p_budget_if_new?: number
          p_coach_id: string
          p_date: string
          p_delta: number
          p_task: string
          p_task_usd: number
        }
        Returns: boolean
      }
      golf_coachhelm_reserve_budget: {
        Args: {
          p_budget_if_new?: number
          p_coach_id: string
          p_date: string
          p_estimate: number
        }
        Returns: {
          budget: number
          outcome: string
          spent: number
        }[]
      }
      golf_coachhelm_shown_reads: {
        Args: { p_since: string; p_team_id: string }
        Returns: {
          insight_id: string
          last_shown_at: string
          shown_ladder: string
        }[]
      }
      golf_conversation_can_leave: {
        Args: { p_conversation_id: string }
        Returns: boolean
      }
      golf_conversation_created_by_me: {
        Args: { p_conversation_id: string }
        Returns: boolean
      }
      golf_conversation_has_me: {
        Args: { p_conversation_id: string }
        Returns: boolean
      }
      golf_conversation_has_other_participant: {
        Args: { p_conversation_id: string }
        Returns: boolean
      }
      golf_conversation_on_my_team: {
        Args: { p_conversation_id: string }
        Returns: boolean
      }
      golf_conversation_team_link_ok: {
        Args: { p_conversation_id: string }
        Returns: boolean
      }
      golf_current_coach_team_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      golf_day_token_dow: { Args: { p_token: string }; Returns: number }
      golf_demo_apply: {
        Args: {
          p_items: Json
          p_table: string
          p_team: string
          p_version: number
        }
        Returns: Json
      }
      golf_demo_begin: {
        Args: { p_prune?: boolean; p_team: string }
        Returns: Json
      }
      golf_demo_finish_rounds: {
        Args: { p_rounds: Json; p_team: string; p_version: number }
        Returns: number
      }
      golf_demo_remove: {
        Args: { p_keys: Json; p_table: string; p_team: string }
        Returns: number
      }
      golf_event_attendance_counts: {
        Args: { p_event_ids: string[] }
        Returns: {
          accepted: number
          coach_invited: number
          declined: number
          event_id: string
          invited: number
          pending: number
        }[]
      }
      golf_group_admin_ready: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      golf_hand_over_group: {
        Args: { p_conversation_id: string; p_new_owner: string }
        Returns: undefined
      }
      golf_hole_gir: {
        Args: {
          p_par: number
          p_putts: number
          p_score: number
          p_shot_to_green: number
        }
        Returns: boolean
      }
      golf_hole_shot_to_green: {
        Args: { p_hole_number: number; p_round_id: string; p_score: number }
        Returns: number
      }
      golf_import_player_classes: {
        Args: {
          p_player_id: string
          p_rows: Json
          p_team_id: string
          p_term: string
        }
        Returns: Json
      }
      golf_is_suspended: { Args: Record<PropertyKey, never>; Returns: boolean }
      golf_join_team_with_code: {
        Args: { p_code: string }
        Returns: {
          team_id: string
          team_name: string
        }[]
      }
      golf_live_topic_allowed: { Args: { p_topic: string }; Returns: boolean }
      golf_live_viewer_on_course: { Args: { p_team: string }; Returns: boolean }
      golf_message_file_readable: {
        Args: { p_name: string; p_owner: string }
        Returns: boolean
      }
      golf_message_seen_times: {
        Args: { p_message_id: string }
        Returns: {
          exact: boolean
          seen_at: string
          user_id: string
        }[]
      }
      golf_moderate_delete_message: {
        Args: { p_message_id: string }
        Returns: boolean
      }
      golf_my_class_day: { Args: { p_on?: string }; Returns: Json }
      golf_my_join_requests: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          id: string
          message: string
          organization_name: string
          status: string
          team_id: string
          team_name: string
        }[]
      }
      golf_my_seat_starts: { Args: Record<PropertyKey, never>; Returns: Json }
      golf_normalize_name: { Args: { p: string }; Returns: string }
      golf_organization_is_current: {
        Args: { p_org_id: string }
        Returns: boolean
      }
      golf_pin_conversation: {
        Args: { p_conversation_id: string; p_pinned: boolean }
        Returns: Json
      }
      golf_player_invited_to_event: {
        Args: { p_event_id: string }
        Returns: boolean
      }
      golf_player_next_class: {
        Args: { p_from?: string; p_player_id: string; p_team_id: string }
        Returns: Json
      }
      golf_player_on_course: {
        Args: { p_at?: string; p_player_id: string }
        Returns: boolean
      }
      golf_player_owns_class_event: {
        Args: { p_description: string }
        Returns: boolean
      }
      golf_player_private_fields: {
        Args: { p_player_ids: string[] }
        Returns: {
          email: string
          gpa: number
          id: string
          phone: string
        }[]
      }
      golf_player_profiles: {
        Args: {
          p_player_ids?: string[]
          p_team_ids?: string[]
          p_user_ids?: string[]
        }
        Returns: {
          avatar_url: string
          first_name: string
          graduation_year: number
          handicap: number
          handicap_index: number
          id: string
          last_name: string
          user_id: string
        }[]
      }
      golf_player_shares_class_status: {
        Args: { p_player_id: string; p_team_id: string }
        Returns: boolean
      }
      golf_practice_drill_result_dates: {
        Args: { p_plans: string[] }
        Returns: {
          plan_id: string
          practice_at: string
        }[]
      }
      golf_practice_drill_result_record: {
        Args: {
          p_block: string
          p_drill: string
          p_plan: string
          p_player: string
          p_value: number
        }
        Returns: string
      }
      golf_practice_line_done_set: {
        Args: { p_block_id: string; p_done: boolean; p_plan_id: string }
        Returns: string
      }
      golf_practice_makeup_complete: {
        Args: { p_done: boolean; p_plan_id: string }
        Returns: string
      }
      golf_practice_makeup_create: {
        Args: {
          p_body: Json
          p_due_on: string
          p_player_id: string
          p_source_plan_id: string
          p_title: string
        }
        Returns: string
      }
      golf_practice_my_makeups: {
        Args: { p_team: string }
        Returns: {
          completed_at: string
          due_on: string
          live_version: number
          minutes: number
          plan_id: string
          title: string
        }[]
      }
      golf_practice_plan_cards: {
        Args: { p_plan_ids: string[] }
        Returns: {
          event_end: string
          event_location: string
          event_start: string
          live_version: number
          plan_id: string
          published_at: string
          state: string
          title: string
        }[]
      }
      golf_practice_plan_check_body: {
        Args: { p_body: Json; p_solo: boolean; p_team: string }
        Returns: undefined
      }
      golf_practice_plan_clear_publish_at: {
        Args: { p_plan_id: string; p_publish_at: string }
        Returns: string
      }
      golf_practice_plan_file_draft: {
        Args: {
          p_folder: string
          p_plan_id: string
          p_version: number
          p_why: Json
        }
        Returns: {
          document_id: string
          folder: string
        }[]
      }
      golf_practice_plan_player_body: {
        Args: { p_body: Json; p_player: string }
        Returns: Json
      }
      golf_practice_plan_player_live: {
        Args: { p_from?: string; p_team_id?: string; p_to?: string }
        Returns: {
          body: Json
          event_id: string
          kind: string
          plan_id: string
          published_at: string
          team_id: string
          title: string
          version: number
        }[]
      }
      golf_practice_plan_player_rows: {
        Args: { p_from: string; p_plan: string; p_team: string; p_to: string }
        Returns: {
          body: Json
          event_id: string
          kind: string
          plan_id: string
          published_at: string
          team_id: string
          title: string
          version: number
        }[]
      }
      golf_practice_plan_player_view: {
        Args: { p_plan_id: string }
        Returns: {
          body: Json
          event_id: string
          kind: string
          plan_id: string
          published_at: string
          team_id: string
          title: string
          version: number
        }[]
      }
      golf_practice_plan_public_body: {
        Args: { p_body: Json; p_variant: string }
        Returns: Json
      }
      golf_practice_plan_publish: {
        Args: {
          p_changes: Json
          p_expected_version: number
          p_notified: boolean
          p_plan_id: string
        }
        Returns: {
          document_id: string
          first_publish: boolean
          published_at: string
          published_version: number
          recipients: Json
        }[]
      }
      golf_practice_plan_publish_scheduled: {
        Args: {
          p_changes: Json
          p_expected_version: number
          p_notified: boolean
          p_plan_id: string
        }
        Returns: {
          document_id: string
          first_publish: boolean
          published_at: string
          published_version: number
          recipients: Json
        }[]
      }
      golf_practice_plan_recipients: {
        Args: { p_exclude: string; p_flat: Json; p_team: string }
        Returns: Json
      }
      golf_practice_plan_record_open: {
        Args: { p_plan_id: string }
        Returns: undefined
      }
      golf_practice_plan_save: {
        Args: {
          p_body: Json
          p_event_id: string
          p_expected_version: number
          p_plan_id: string
          p_step: string
          p_title: string
        }
        Returns: {
          plan_id: string
          plan_updated_at: string
          plan_version: number
        }[]
      }
      golf_practice_plan_scored_drills: {
        Args: { p_plan: string }
        Returns: {
          block_id: string
          drill_id: string
          name: string
          score_format: Json
          scoring: Json
          team_id: string
        }[]
      }
      golf_practice_plan_set_chat_message: {
        Args: { p_message_id: string; p_plan_id: string }
        Returns: undefined
      }
      golf_practice_plan_set_publish_at: {
        Args: { p_plan_id: string; p_publish_at: string }
        Returns: string
      }
      golf_practice_plan_set_time: {
        Args: { p_ends_at: string; p_plan_id: string; p_starts_at: string }
        Returns: undefined
      }
      golf_practice_plan_set_variant: {
        Args: {
          p_expected_version: number
          p_plan_id: string
          p_variant: string
        }
        Returns: number
      }
      golf_practice_plan_take_down: {
        Args: { p_expected_version: number; p_plan_id: string }
        Returns: {
          plan_version: number
          recipients: Json
        }[]
      }
      golf_practice_plan_version_is_live: {
        Args: { p_plan_id: string; p_version: number }
        Returns: boolean
      }
      golf_practice_plan_windows: {
        Args: { p_event_ids: string[] }
        Returns: {
          ends_at: string
          event_id: string
          starts_at: string
        }[]
      }
      golf_practice_players_on_team: {
        Args: { p_players: string[]; p_team: string }
        Returns: boolean
      }
      golf_push_hold_put: {
        Args: {
          p_body: string
          p_conversation_id: string
          p_data: Json
          p_dedupe_key: string
          p_expires_at: string
          p_group_key: string
          p_hold_id: string
          p_message_id: string
          p_notification_type: string
          p_reason?: string
          p_title: string
          p_user_id: string
        }
        Returns: Json
      }
      golf_push_holds_beat: { Args: { p_source?: string }; Returns: string }
      golf_push_holds_cancel: {
        Args: { p_hold_id: string; p_user_id: string }
        Returns: boolean
      }
      golf_push_holds_claim: {
        Args: {
          p_max_users?: number
          p_now?: string
          p_reason?: string
          p_token: string
        }
        Returns: {
          attempts: number
          body: string
          claim_token: string | null
          claimed_at: string | null
          conversation_id: string | null
          data: NonNullable<Json>
          dedupe_key: string | null
          expires_at: string | null
          group_key: string
          held_at: string
          id: string
          message_id: string | null
          notification_type: string
          outcome: string | null
          reason: string
          release_at: string
          released_at: string | null
          title: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "golf_push_holds"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      golf_push_holds_claim_failed: {
        Args: { p_limit?: number; p_now?: string; p_token: string }
        Returns: {
          attempts: number
          body: string
          claim_token: string | null
          claimed_at: string | null
          conversation_id: string | null
          data: NonNullable<Json>
          dedupe_key: string | null
          expires_at: string | null
          group_key: string
          held_at: string
          id: string
          message_id: string | null
          notification_type: string
          outcome: string | null
          reason: string
          release_at: string
          released_at: string | null
          title: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "golf_push_holds"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      golf_push_holds_claim_user: {
        Args: {
          p_due_only?: boolean
          p_reason?: string
          p_token: string
          p_user_id: string
        }
        Returns: {
          attempts: number
          body: string
          claim_token: string | null
          claimed_at: string | null
          conversation_id: string | null
          data: NonNullable<Json>
          dedupe_key: string | null
          expires_at: string | null
          group_key: string
          held_at: string
          id: string
          message_id: string | null
          notification_type: string
          outcome: string | null
          reason: string
          release_at: string
          released_at: string | null
          title: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "golf_push_holds"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      golf_push_holds_cleanup: { Args: { p_keep?: string }; Returns: number }
      golf_push_holds_mark: {
        Args: { p_ids: string[]; p_outcome: string; p_token: string }
        Returns: number
      }
      golf_push_holds_reconcile: {
        Args: { p_full?: boolean; p_now?: string }
        Returns: Json
      }
      golf_push_holds_release_mine: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      golf_push_holds_unclaim: {
        Args: { p_ids: string[]; p_token: string }
        Returns: number
      }
      golf_qualifier_board_rounds: {
        Args: { p_qualifier_ids: string[] }
        Returns: {
          course_name: string
          created_at: string
          holes_played: number
          id: string
          player_id: string
          qualifier_id: string
          qualifier_round_number: number
          round_date: string
          score_to_par: number
          status: string
          total_score: number
        }[]
      }
      golf_qualifier_corrected_scores: {
        Args: { p_qualifier_ids: string[] }
        Returns: {
          corrected_at: string
          player_id: string
          qualifier_id: string
          round_number: number
          score_to_par: number
          total_score: number
        }[]
      }
      golf_qualifier_entrant_names: {
        Args: { p_qualifier_ids: string[] }
        Returns: {
          first_name: string
          last_name: string
          member_status: string
          on_team: boolean
          player_id: string
          qualifier_id: string
        }[]
      }
      golf_qualifier_selection_reasons: {
        Args: { p_qualifier_id: string }
        Returns: {
          coach_reasoning: string
          player_id: string
        }[]
      }
      golf_read_marks_visible: {
        Args: { p_conversation_id: string; p_user_id: string }
        Returns: boolean
      }
      golf_readable_round_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      golf_rename_group: {
        Args: { p_conversation_id: string; p_title: string }
        Returns: undefined
      }
      golf_reorder_conversation_pins: {
        Args: { p_order: string[]; p_team_id: string }
        Returns: Json
      }
      golf_report_message: {
        Args: { p_message_id: string; p_note?: string; p_reason: string }
        Returns: string
      }
      golf_round_canonical_total: {
        Args: {
          p_back_nine: number
          p_front_nine: number
          p_total_score: number
        }
        Returns: number
      }
      golf_round_is_countable: {
        Args: {
          p_back_nine: number
          p_front_nine: number
          p_holes_played: number
          p_status: string
          p_strokes_gained_total: number
          p_total_putts: number
          p_total_score: number
        }
        Returns: boolean
      }
      golf_round_is_score_countable: {
        Args: {
          p_back_nine: number
          p_front_nine: number
          p_holes_played: number
          p_status: string
          p_strokes_gained_total: number
          p_total_putts: number
          p_total_score: number
        }
        Returns: boolean
      }
      golf_round_live_set_next_share: {
        Args: { p_remember?: boolean; p_share: string }
        Returns: Json
      }
      golf_round_live_set_share: {
        Args: { p_remember?: boolean; p_round_id: string; p_share: string }
        Returns: Json
      }
      golf_round_putts: { Args: { p_round_ids: string[] }; Returns: Json }
      golf_round_tracked_holes: {
        Args: { p_round_ids: string[] }
        Returns: Json
      }
      golf_safe_time_zone: { Args: { p_zone: string }; Returns: string }
      golf_search_messages: {
        Args: { p_conversation_id?: string; p_limit?: number; p_query: string }
        Returns: {
          content: string
          conversation_id: string
          created_at: string
          message_id: string
          sender_id: string
        }[]
      }
      golf_season_start: {
        Args: { p_at?: string; p_tz: string }
        Returns: string
      }
      golf_set_course_image: {
        Args: { p_course_id: string; p_image_url: string }
        Returns: undefined
      }
      golf_set_qualifier_entry_status: {
        Args: {
          p_player_id: string
          p_qualifier_id: string
          p_reason: string
          p_status: string
        }
        Returns: undefined
      }
      golf_shot_detail_round_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      golf_task_assigned_to_me: {
        Args: { p_task_id: string }
        Returns: boolean
      }
      golf_team_by_join_code: {
        Args: { p_code: string }
        Returns: {
          id: string
          name: string
          organization_city: string
          organization_id: string
          organization_logo_url: string
          organization_name: string
          organization_state: string
          season: string
        }[]
      }
      golf_team_class_day: {
        Args: { p_on?: string; p_team_id: string }
        Returns: Json
      }
      golf_team_timezone: { Args: { p_team_id: string }; Returns: string }
      golf_team_trips_in_brief: {
        Args: { p_team_id: string }
        Returns: {
          departure_date: string
          destination: string
          event_id: string
          event_name: string
          id: string
          return_date: string
        }[]
      }
      golf_teammate_round_totals: {
        Args: { p_round_ids: string[] }
        Returns: {
          id: string
          player_id: string
          status: string
          total_score: number
        }[]
      }
      golf_tournament_create: { Args: { p_payload: Json }; Returns: string }
      golf_tournament_create_from_calendar: { Args: { p: Json }; Returns: Json }
      golf_tournament_delete: {
        Args: { p_id: string; p_unlink?: boolean }
        Returns: undefined
      }
      golf_tournament_link_candidates: {
        Args: { p_team_id: string }
        Returns: {
          course_id: string
          course_name: string
          holes_played: number
          player_id: string
          round_date: string
          round_id: string
          round_type: string
          score_to_par: number
          total_score: number
        }[]
      }
      golf_tournament_lock_lineup: { Args: { p_id: string }; Returns: string }
      golf_tournament_mark: {
        Args: { p_id: string; p_reason?: string; p_state: string }
        Returns: undefined
      }
      golf_tournament_my_lineup: {
        Args: { p_tournament_id: string }
        Returns: Json
      }
      golf_tournament_publish: {
        Args: { p_at?: string; p_id: string }
        Returns: string
      }
      golf_tournament_round_is_final: {
        Args: { p_round_event_id: string }
        Returns: boolean
      }
      golf_tournament_set_cancelled: {
        Args: {
          p_cancelled: boolean
          p_expected_version: number
          p_reason: string
          p_round_event_id: string
          p_tournament_id: string
        }
        Returns: Json
      }
      golf_tournament_set_entries: {
        Args: { p_entries: Json; p_id: string; p_version?: number }
        Returns: number
      }
      golf_tournament_set_round_status: {
        Args: { p_reason?: string; p_round_event_id: string; p_status: string }
        Returns: undefined
      }
      golf_tournament_substitute: {
        Args: { p_in: string; p_out: string; p_round_event_id: string }
        Returns: undefined
      }
      golf_tournament_untrack: {
        Args: { p_expected_version: number; p_tournament_id: string }
        Returns: undefined
      }
      golf_tournament_update: {
        Args: { p_id: string; p_payload: Json; p_version: number }
        Returns: number
      }
      golf_tournament_update_round: {
        Args: { p: Json; p_expected_version: number; p_round_event_id: string }
        Returns: Json
      }
      golf_trip_has_me: { Args: { p_trip_id: string }; Returns: boolean }
      golf_typing_topic_allowed: { Args: { p_topic: string }; Returns: boolean }
      golf_user_in_conversation_team_audience: {
        Args: { p_conversation_id: string; p_user_id: string }
        Returns: boolean
      }
      golf_user_on_conversation_team: {
        Args: { p_conversation_id: string; p_user_id: string }
        Returns: boolean
      }
      has_any_baseball_team_membership: {
        Args: { p_team_id: string }
        Returns: boolean
      }
      has_baseball_staff_capability: {
        Args: { p_capability: string; p_team_id: string }
        Returns: boolean
      }
      heartbeat: { Args: Record<PropertyKey, never>; Returns: undefined }
      helm_debug_db_analysis_snapshot: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      helm_debug_db_health_snapshot: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      helm_debug_db_lock_snapshot: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      helm_debug_db_table_snapshot: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      helm_debug_finalize_trace: {
        Args: { p_metadata?: Json; p_status: string; p_trace_id: string }
        Returns: undefined
      }
      helm_debug_get_trace: { Args: { p_trace_id: string }; Returns: Json }
      helm_debug_list_traces: {
        Args: { p_limit?: number; p_round_id?: string; p_workflow?: string }
        Returns: Json
      }
      helm_debug_prune: { Args: { p_retention_days?: number }; Returns: Json }
      helm_debug_prune_observability: {
        Args: {
          p_error_events_retention_days?: number
          p_health_samples_retention_days?: number
          p_prior_state_retention_days?: number
          p_stat_deltas_retention_days?: number
        }
        Returns: Json
      }
      helm_debug_read_db_analysis_samples: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      helm_debug_read_db_error_events: {
        Args: { p_limit?: number; p_min_severity?: string; p_since?: string }
        Returns: Json
      }
      helm_debug_read_db_health_history: {
        Args: { p_limit?: number }
        Returns: Json
      }
      helm_debug_read_db_lock_incidents: {
        Args: { p_limit?: number }
        Returns: Json
      }
      helm_debug_read_db_platform_history: {
        Args: { p_limit?: number }
        Returns: Json
      }
      helm_debug_read_db_stat_deltas: {
        Args: { p_regression_lookback_hours?: number }
        Returns: Json
      }
      helm_debug_read_db_statement_samples: {
        Args: { p_sparkline_days?: number; p_top_n?: number }
        Returns: Json
      }
      helm_debug_read_db_table_health: {
        Args: { p_limit?: number }
        Returns: Json
      }
      helm_debug_read_jobs_health: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      helm_debug_read_observability_sizes: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      helm_debug_read_statement_alert_state: {
        Args: { p_queryids: string[] }
        Returns: Json
      }
      helm_debug_record_trace_step: {
        Args: {
          p_layer: string
          p_metadata?: Json
          p_requiredness: string
          p_status: string
          p_step_key: string
          p_trace_id: string
        }
        Returns: undefined
      }
      helm_debug_record_trace_steps: {
        Args: { p_steps: Json; p_trace_id: string }
        Returns: number
      }
      helm_debug_start_trace: {
        Args: {
          p_environment: string
          p_metadata?: Json
          p_trace_id: string
          p_workflow: string
        }
        Returns: string
      }
      helm_debug_stat_statements_snapshot: {
        Args: { p_limit?: number }
        Returns: Json
      }
      helm_jobs_ack: {
        Args: { p_msg_id: number; p_queue: string }
        Returns: boolean
      }
      helm_jobs_depth: {
        Args: Record<PropertyKey, never>
        Returns: {
          dead_letter_count: number
          oldest_msg_age_seconds: number
          queue: string
          queue_length: number
        }[]
      }
      helm_jobs_enqueue: {
        Args: { p_dedupe_key?: string; p_payload: Json; p_queue: string }
        Returns: number
      }
      helm_jobs_fail: {
        Args: { p_error: string; p_msg_id: number; p_queue: string }
        Returns: Json
      }
      helm_jobs_list_dead_letters: {
        Args: { p_limit?: number; p_queue?: string }
        Returns: {
          attempts: number
          error: string
          failed_at: string
          first_enqueued_at: string
          id: string
          msg_id: number
          payload: Json
          queue: string
        }[]
      }
      helm_jobs_pg_cron_consume_tick: {
        Args: { p_target_url: string }
        Returns: number
      }
      helm_jobs_read_batch: {
        Args: { p_n?: number; p_queue: string; p_visibility_seconds?: number }
        Returns: {
          enqueued_at: string
          message: Json
          msg_id: number
          read_ct: number
          vt: string
        }[]
      }
      helm_jobs_requeue_dead_letter: {
        Args: { p_dead_letter_id: string }
        Returns: number
      }
      helm_lifting_accept_invite: { Args: { p_token: string }; Returns: Json }
      helm_lifting_assign_team: {
        Args: {
          p_org: string
          p_sport: string
          p_team_id: string
          p_team_name?: string
        }
        Returns: string
      }
      helm_lifting_can_edit_org: { Args: { p_org: string }; Returns: boolean }
      helm_lifting_can_invite_coach: {
        Args: { p_org: string }
        Returns: boolean
      }
      helm_lifting_can_view_org: {
        Args: { p_org: string; p_sport: string }
        Returns: boolean
      }
      helm_lifting_coach_for_org: { Args: { p_org: string }; Returns: boolean }
      helm_lifting_is_head_coach_viewer: {
        Args: { p_org: string }
        Returns: boolean
      }
      helm_lifting_is_my_athlete: {
        Args: { p_athlete: string }
        Returns: boolean
      }
      helm_lifting_mark_athlete_onboarded: {
        Args: { p_athlete_id: string }
        Returns: string
      }
      helm_lifting_sync_org_athletes: {
        Args: { p_org: string; p_sport: string; p_team_id: string }
        Returns: number
      }
      hidden_from_me: {
        Args: {
          p_message: Omit<
            Database["public"]["Tables"]["golf_messages"]["Row"],
            Database["public"]["Tables"]["golf_messages"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      hypopg_reset: { Args: Record<PropertyKey, never>; Returns: undefined }
      import_crm_competitor_research: {
        Args: { p_apply: boolean; p_products: Json; p_proofs: Json }
        Returns: Json
      }
      ingest_external_round_atomic: {
        Args: { p_holes: Json; p_round: Json; p_shots: Json }
        Returns: Json
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_baseball_player_recruiting_discoverable: {
        Args: {
          p_activated: boolean
          p_player_id: string
          p_player_type: Database["public"]["Enums"]["baseball_player_type"]
        }
        Returns: boolean
      }
      is_baseball_primary_coach: {
        Args: { p_team_id: string }
        Returns: boolean
      }
      is_baseball_team_coach: { Args: { team_uuid: string }; Returns: boolean }
      is_baseball_team_coach_v2: {
        Args: { p_team_id: string }
        Returns: boolean
      }
      is_baseball_team_member: { Args: { team_uuid: string }; Returns: boolean }
      is_baseball_team_member_v2: {
        Args: { p_team_id: string }
        Returns: boolean
      }
      is_baseball_team_player: { Args: { team_uuid: string }; Returns: boolean }
      is_baseball_team_staff: { Args: { p_team_id: string }; Returns: boolean }
      is_golf_coach: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_golf_team_coach: { Args: { team_uuid: string }; Returns: boolean }
      is_golf_team_head_coach: { Args: { team_uuid: string }; Returns: boolean }
      is_golf_team_player: { Args: { team_uuid: string }; Returns: boolean }
      is_golf_team_primary_coach: {
        Args: { team_uuid: string }
        Returns: boolean
      }
      is_in_team: { Args: { team_uuid: string }; Returns: boolean }
      is_super_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_team_coach: { Args: { team_uuid: string }; Returns: boolean }
      is_team_player: { Args: { team_uuid: string }; Returns: boolean }
      is_user_on_team: {
        Args: { p_team_id: string; p_user_id: string }
        Returns: boolean
      }
      mark_golf_messages_read: {
        Args: { p_conversation_id: string }
        Returns: undefined
      }
      mark_player_stats_stale: {
        Args: { p_player_id: string }
        Returns: undefined
      }
      mark_task_reminder_sent: { Args: { p_task_id: string }; Returns: boolean }
      mark_team_standing_dirty: {
        Args: { p_player_id: string }
        Returns: number
      }
      owns_golf_shot: { Args: { p_shot_id: string }; Returns: boolean }
      prune_stale_player_standing: {
        Args: { p_cutoff: string; p_team_ids: string[] }
        Returns: number
      }
      recalculate_baseball_season_stats: {
        Args: { p_player_id: string; p_season_year?: number; p_team_id: string }
        Returns: undefined
      }
      recalculate_round_strokes_gained: {
        Args: { p_round_id: string }
        Returns: undefined
      }
      recalculate_team_baseball_season_stats: {
        Args: { p_season_year?: number; p_team_id: string }
        Returns: undefined
      }
      reclassify_golf_round: {
        Args: {
          p_qualifier_id: string
          p_qualifier_round_number: number
          p_round_id: string
          p_round_type: string
        }
        Returns: string
      }
      recompute_golf_round_totals: {
        Args: { p_round_id: string }
        Returns: undefined
      }
      recompute_team_sg: { Args: { p_team_id: string }; Returns: undefined }
      record_db_analysis_sample: {
        Args: { p_rows: Json; p_sampled_at: string }
        Returns: number
      }
      record_db_error_event: {
        Args: {
          p_action: string
          p_attempt?: number
          p_auth_code?: string
          p_bucket_class?: string
          p_duration_ms?: number
          p_environment: string
          p_error_code?: string
          p_expectedness: string
          p_feature: string
          p_fingerprint: string
          p_force_individual_row?: boolean
          p_function_name?: string
          p_helm_trace_id?: string
          p_http_status?: number
          p_journey?: string
          p_normalized_message: string
          p_operation: string
          p_postgrest_code?: string
          p_relation_name?: string
          p_release_sha?: string
          p_retryability: string
          p_rpc_name?: string
          p_runtime: string
          p_safe_details?: string
          p_safe_hint?: string
          p_safe_metadata?: Json
          p_sentry_span_id?: string
          p_sentry_trace_id?: string
          p_service: string
          p_severity: string
          p_sport?: string
          p_sqlstate?: string
          p_storage_code?: string
          p_terminal?: boolean
        }
        Returns: string
      }
      record_db_health_sample: {
        Args: {
          p_blks_hit: number
          p_blks_hit_delta: number
          p_blks_read: number
          p_blks_read_delta: number
          p_cache_hit_ratio: number
          p_collector_status?: string
          p_conflicts: number
          p_conflicts_delta: number
          p_connections_active: number
          p_connections_idle_in_tx: number
          p_connections_pct_max: number
          p_connections_total: number
          p_connections_waiting_lock: number
          p_db_size_bytes: number
          p_deadlocks: number
          p_deadlocks_delta: number
          p_longest_active_ms: number
          p_longest_idle_in_tx_ms: number
          p_longest_lock_wait_ms: number
          p_stats_reset_at: string
          p_temp_bytes: number
          p_temp_bytes_delta: number
          p_temp_files: number
          p_temp_files_delta: number
          p_tup_deleted: number
          p_tup_deleted_delta: number
          p_tup_fetched: number
          p_tup_fetched_delta: number
          p_tup_inserted: number
          p_tup_inserted_delta: number
          p_tup_returned: number
          p_tup_returned_delta: number
          p_tup_updated: number
          p_tup_updated_delta: number
          p_xact_commit: number
          p_xact_commit_delta: number
          p_xact_rollback: number
          p_xact_rollback_delta: number
        }
        Returns: number
      }
      record_db_lock_incident: {
        Args: {
          p_action?: string
          p_blocked_pid_count?: number
          p_blocked_query_class?: string
          p_blocking_query_class?: string
          p_feature?: string
          p_helm_trace_id?: string
          p_kind: string
          p_relation_name?: string
          p_release_sha?: string
          p_role_class: string
          p_safe_metadata?: Json
          p_severity: string
          p_wait_ms: number
        }
        Returns: number
      }
      record_db_platform_sample: {
        Args: {
          p_auth_pool_max: number
          p_auth_pool_saturation_pct: number
          p_auth_pool_used: number
          p_autovacuum_or_bloat_signal: number
          p_connections_max: number
          p_connections_used: number
          p_cpu_pct: number
          p_db_size_bytes: number
          p_db_up: number
          p_io_pressure: number
          p_memory_pct: number
          p_pool_saturation_pct: number
          p_postgrest_pool_max: number
          p_postgrest_pool_saturation_pct: number
          p_postgrest_pool_used: number
          p_realtime_subscriptions: number
          p_source_status: string
          p_wal_or_replication_lag_seconds: number
        }
        Returns: number
      }
      record_db_stat_snapshot: {
        Args: {
          p_delta_rows: Json
          p_prior_state_rows: Json
          p_sampled_at: string
          p_stats_reset_at: string
        }
        Returns: number
      }
      record_db_statement_samples: {
        Args: {
          p_mean_rows: Json
          p_paged_queryids?: Json
          p_sampled_at: string
          p_total_rows: Json
        }
        Returns: number
      }
      record_db_table_samples: { Args: { p_rows: Json }; Returns: number }
      record_round_coachhelm_terminal_state: {
        Args: {
          p_analyzed_at: string
          p_failed_at: string
          p_failure_reason: string
          p_round_id: string
        }
        Returns: string
      }
      refresh_crm_coach_engagement: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      refresh_division_cohort: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      refresh_player_standing: {
        Args: { p_team_ids: string[] }
        Returns: {
          metric_id: string
          rows_upserted: number
        }[]
      }
      refresh_player_standing_round_metrics: {
        Args: { p_team_ids: string[] }
        Returns: {
          out_metric_id: string
          out_rows_upserted: number
        }[]
      }
      refresh_player_standing_season: {
        Args: { p_team_ids: string[] }
        Returns: {
          out_metric_id: string
          out_rows_upserted: number
        }[]
      }
      refresh_player_standing_shot_metrics: {
        Args: { p_team_ids: string[] }
        Returns: {
          out_metric_id: string
          out_rows_upserted: number
        }[]
      }
      refresh_player_stats_cache: {
        Args: { p_player_id: string }
        Returns: undefined
      }
      release_baseball_team_invitation_redemption: {
        Args: { p_invitation_id: string }
        Returns: undefined
      }
      release_round_recap_lock: {
        Args: {
          p_holder_token: string
          p_kind: string
          p_revision: number
          p_round_id: string
        }
        Returns: undefined
      }
      resolve_admin_event: { Args: { p_event_ids: string[] }; Returns: number }
      resolve_baseball_team_by_join_code: {
        Args: { p_join_code: string }
        Returns: {
          id: string
          name: string
          organization_id: string
          team_type: Database["public"]["Enums"]["baseball_coach_type"]
        }[]
      }
      resolve_baseball_team_invitation_by_code: {
        Args: { p_code: string }
        Returns: {
          expires_at: string
          invitation_id: string
          is_active: boolean
          max_uses: number
          organization_city: string
          organization_logo_url: string
          organization_name: string
          organization_state: string
          team_id: string
          team_name: string
          team_type: Database["public"]["Enums"]["baseball_coach_type"]
          used_count: number
        }[]
      }
      revoke_user_sessions: { Args: { p_user_id: string }; Returns: number }
      run_integrity_checks: { Args: Record<PropertyKey, never>; Returns: Json }
      save_baseball_full_box_score: {
        Args: {
          p_batting: Json
          p_game_id: string
          p_opponent_score: number
          p_our_score: number
          p_pitching: Json
        }
        Returns: Json
      }
      save_partial_round_atomic: {
        Args: {
          p_approach_details?: Json
          p_expected_updated_at?: string
          p_holes: Json
          p_putt_details?: Json
          p_round_data: Json
          p_round_id: string
          p_shots: Json
        }
        Returns: Json
      }
      save_round_ai_recap: {
        Args: { p_recap: string; p_round_id: string }
        Returns: Json
      }
      select_dirty_standing_teams: {
        Args: {
          p_limit: number
          p_max_wait_seconds?: number
          p_quiet_seconds?: number
        }
        Returns: {
          marked_at: string
          team_id: string
        }[]
      }
      select_stalest_teams: {
        Args: { p_limit: number }
        Returns: {
          team_id: string
        }[]
      }
      set_golf_trip_travelers: {
        Args: {
          p_player_ids: string[]
          p_trip_id: string
          p_whole_team: boolean
        }
        Returns: undefined
      }
      sg_baseline_scale: { Args: { p_key: string }; Returns: number }
      sg_estimate_from_holes: {
        Args: { p_round_id: string }
        Returns: {
          sg_approach: number
          sg_around_green: number
          sg_off_tee: number
          sg_putting: number
        }[]
      }
      sg_expected_strokes:
        | { Args: { p_distance_yards: number; p_lie: string }; Returns: number }
        | {
            Args: { p_distance_yards: number; p_lie: string; p_scale?: number }
            Returns: number
          }
      sg_normalize_lie: { Args: { p_lie: string }; Returns: string }
      sg_scale_for_player: { Args: { p_player_id: string }; Returns: number }
      shares_my_baseball_organization: {
        Args: { p_org_id: string }
        Returns: boolean
      }
      shares_my_golf_organization: {
        Args: { p_org_id: string }
        Returns: boolean
      }
      submit_round_atomic: {
        Args: {
          p_approach_details?: Json
          p_holes: Json
          p_putt_details?: Json
          p_round_data: Json
          p_round_id: string
          p_shots: Json
        }
        Returns: Json
      }
      try_redeem_baseball_team_invitation: {
        Args: { p_invitation_id: string }
        Returns: boolean
      }
      unresolve_admin_event: {
        Args: { p_event_ids: string[] }
        Returns: number
      }
      update_player_distance_proximity: {
        Args: { p_player_id: string }
        Returns: undefined
      }
      update_player_putt_make_pct: {
        Args: { p_player_id: string }
        Returns: undefined
      }
      update_player_stats_strokes_gained: {
        Args: { p_player_id: string }
        Returns: undefined
      }
      update_qualifier_leaderboard: {
        Args: { p_qualifier_id: string }
        Returns: undefined
      }
      update_user_last_seen: {
        Args: { target_user_id: string }
        Returns: undefined
      }
      user_coaches_inactive_golf_member: {
        Args: { check_player_id: string }
        Returns: boolean
      }
      user_conversation_ids: { Args: { p_user_id: string }; Returns: string[] }
      user_has_pending_join_request_to_coach_team: {
        Args: { check_player_id: string }
        Returns: boolean
      }
      user_is_coach_of_golf_player: {
        Args: { check_player_id: string }
        Returns: boolean
      }
      user_is_golf_team_member: {
        Args: { check_team_id: string }
        Returns: boolean
      }
      user_is_teammate_of_golf_player: {
        Args: { check_player_id: string }
        Returns: boolean
      }
      verify_coach_owns_player: {
        Args: { p_player_id: string; p_user_id: string }
        Returns: boolean
      }
      verify_coach_owns_team: {
        Args: { p_team_id: string; p_user_id: string }
        Returns: boolean
      }
    }
    Enums: {
      admin_event_severity: "info" | "warning" | "error" | "critical"
      baseball_coach_type: "college" | "juco" | "high_school" | "showcase"
      baseball_note_scope:
        | "staff_public"
        | "coach_group"
        | "strength"
        | "academic"
        | "player_visible"
        | "hidden_from_player"
      baseball_pipeline_stage:
        | "watchlist"
        | "high_priority"
        | "offer_extended"
        | "committed"
        | "uninterested"
      baseball_player_type: "college" | "juco" | "high_school" | "showcase"
      coach_status:
        | "new_lead"
        | "contacted"
        | "engaged"
        | "proposal"
        | "won"
        | "lost"
        | "nurture"
      contact_type: "email" | "call" | "demo" | "meeting" | "note"
      crm_event_type:
        | "demo"
        | "follow_up"
        | "call"
        | "meeting"
        | "email_reminder"
        | "other"
      email_status:
        | "valid"
        | "bounced"
        | "complained"
        | "unknown"
        | "unsubscribed"
      golf_expense_category:
        | "lodging"
        | "transportation"
        | "meals"
        | "entry_fees"
        | "equipment"
        | "other"
      golf_expense_paid_by:
        | "team"
        | "player"
        | "pending_reimbursement"
        | "split"
      ncaa_division:
        | "D2"
        | "D3"
        | "D1"
        | "NAIA"
        | "JUCO"
        | "JUCO_D1"
        | "JUCO_D2"
        | "JUCO_D3"
        | "CCCAA"
      notification_type:
        | "profile_view"
        | "watchlist_add"
        | "video_view"
        | "message"
        | "team_invite"
        | "team_join_request"
        | "team_join_approved"
        | "event_reminder"
        | "dev_plan_assigned"
        | "team_join"
        | "team_join_rejected"
        | "coachhelm_round_review_ready"
        | "coachhelm_coach_assigned_goal"
        | "coachhelm_goal_achieved"
        | "coachhelm_goal_missed"
        | "coachhelm_new_insight"
        | "coachhelm_composite_insight"
        | "coachhelm_weekly_digest"
        | "coachhelm_coach_commented"
        | "coachhelm_engine_suggested_goal"
        | "coachhelm_standing_percentile_changed"
      organization_type: "college" | "juco" | "high_school" | "showcase"
      program_type: "mens" | "womens" | "both"
      reminder_type: "in_app" | "email" | "push" | "all"
      team_member_status: "pending" | "active" | "inactive" | "removed"
      user_role: "coach" | "player" | "admin"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      admin_event_severity: ["info", "warning", "error", "critical"],
      baseball_coach_type: ["college", "juco", "high_school", "showcase"],
      baseball_note_scope: [
        "staff_public",
        "coach_group",
        "strength",
        "academic",
        "player_visible",
        "hidden_from_player",
      ],
      baseball_pipeline_stage: [
        "watchlist",
        "high_priority",
        "offer_extended",
        "committed",
        "uninterested",
      ],
      baseball_player_type: ["college", "juco", "high_school", "showcase"],
      coach_status: [
        "new_lead",
        "contacted",
        "engaged",
        "proposal",
        "won",
        "lost",
        "nurture",
      ],
      contact_type: ["email", "call", "demo", "meeting", "note"],
      crm_event_type: [
        "demo",
        "follow_up",
        "call",
        "meeting",
        "email_reminder",
        "other",
      ],
      email_status: [
        "valid",
        "bounced",
        "complained",
        "unknown",
        "unsubscribed",
      ],
      golf_expense_category: [
        "lodging",
        "transportation",
        "meals",
        "entry_fees",
        "equipment",
        "other",
      ],
      golf_expense_paid_by: [
        "team",
        "player",
        "pending_reimbursement",
        "split",
      ],
      ncaa_division: [
        "D2",
        "D3",
        "D1",
        "NAIA",
        "JUCO",
        "JUCO_D1",
        "JUCO_D2",
        "JUCO_D3",
        "CCCAA",
      ],
      notification_type: [
        "profile_view",
        "watchlist_add",
        "video_view",
        "message",
        "team_invite",
        "team_join_request",
        "team_join_approved",
        "event_reminder",
        "dev_plan_assigned",
        "team_join",
        "team_join_rejected",
        "coachhelm_round_review_ready",
        "coachhelm_coach_assigned_goal",
        "coachhelm_goal_achieved",
        "coachhelm_goal_missed",
        "coachhelm_new_insight",
        "coachhelm_composite_insight",
        "coachhelm_weekly_digest",
        "coachhelm_coach_commented",
        "coachhelm_engine_suggested_goal",
        "coachhelm_standing_percentile_changed",
      ],
      organization_type: ["college", "juco", "high_school", "showcase"],
      program_type: ["mens", "womens", "both"],
      reminder_type: ["in_app", "email", "push", "all"],
      team_member_status: ["pending", "active", "inactive", "removed"],
      user_role: ["coach", "player", "admin"],
    },
  },
} as const
