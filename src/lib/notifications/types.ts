/**
 * Notification Types and Preferences
 */

export type NotificationType =
  // Baseball notifications
  | 'new_message'
  | 'watchlist_add'
  | 'pipeline_stage_change'
  | 'camp_registration'
  | 'profile_view'
  // Golf notifications
  | 'practice_plan'
  // P016: a published or changed tournament lineup (the caller's own words and link, like practice_plan).
  | 'tournament_lineup'
  // A trip planned, changed or removed (the caller's own words and link, like practice_plan).
  | 'trip_changed'
  | 'team_announcement'
  | 'qualifier_created'
  | 'qualifier_updated'
  | 'event_rsvp_reminder'
  | 'round_submitted'
  | 'coachhelm_insight'
  // Task notifications
  | 'task_reminder'
  | 'task_assigned'
  | 'task_completed'
  | 'dev_plan_assigned'
  // A head coach let someone in: a player's join request, or an assistant coach's.
  | 'team_join_approved'
  // P-10: the one summary push a class-hold release sends ("While you were in class"). No delivery-preference key: its rows were
  // already checked against the player's preferences when they were released.
  | 'class_summary';

export interface NotificationPreferences {
  // Email preferences
  email_messages: boolean;
  email_pipeline_updates: boolean;
  email_event_reminders: boolean;
  email_profile_views: boolean;
  email_announcements: boolean;
  email_task_reminders: boolean;
  /** CoachHelm AI insights — opt-in by default. Routed separately from
   *  team announcements so players can mute one without losing the other. */
  email_coachhelm: boolean;
  // Push preferences
  push_messages: boolean;
  push_events: boolean;
  /** Team announcements via push — its own key so muting calendar pushes
   *  does not silently mute announcements too. */
  push_announcements: boolean;
  push_task_reminders: boolean;
  /** CoachHelm AI insights via push. */
  push_coachhelm: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  email_messages: true,
  email_pipeline_updates: true,
  email_event_reminders: true,
  email_profile_views: false, // Off by default to avoid spam
  email_announcements: true,
  email_task_reminders: true,
  email_coachhelm: true,
  push_messages: true,
  push_events: true,
  push_announcements: true,
  push_task_reminders: true,
  push_coachhelm: true,
};

export interface EmailTemplate {
  subject: string;
  html: string;
  text: string;
}
