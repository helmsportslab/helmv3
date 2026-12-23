/**
 * Notification System
 *
 * Exports all notification-related functionality.
 */

export * from './types';
export * from './email';
export * from './push';

// Convenience functions for common notifications

import { sendEmailNotification } from './email';
import { recordInAppNotification } from './in-app';

/**
 * Notify player when a coach adds them to watchlist
 */
export async function notifyWatchlistAdd(
  playerId: string,
  playerEmail: string,
  coachName: string,
  schoolName: string
) {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://helmsportslabs.com';

  return sendEmailNotification('watchlist_add', playerId, playerEmail, {
    coachName,
    schoolName,
    profileUrl: `${baseUrl}/baseball/dashboard/profile`,
    // "Manage preferences" opens BaseballHelm's settings, not golf's (GAP-R-02).
    product: 'baseball',
  });
}

/**
 * Notify player of a new message
 */
export async function notifyNewMessage(
  recipientId: string,
  recipientEmail: string,
  senderName: string,
  preview: string,
  conversationId: string,
  sport: 'baseball' | 'golf' = 'baseball'
) {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://helmsportslabs.com';

  // Golf has no /messages/[id] route — deep-link via the ?conversation= query
  // param instead, matching the in-app notification (messages.ts) and push
  // payload (push.ts) forms. Baseball keeps the path-segment route.
  const messageUrl = sport === 'golf'
    ? `${baseUrl}/golf/dashboard/messages?conversation=${conversationId}`
    : `${baseUrl}/baseball/dashboard/messages/${conversationId}`;

  return sendEmailNotification('new_message', recipientId, recipientEmail, {
    senderName,
    preview,
    messageUrl,
    product: sport,
  });
}

/**
 * Notify player when their pipeline stage changes
 */
export async function notifyPipelineStageChange(
  playerId: string,
  playerEmail: string,
  schoolName: string,
  newStage: string
) {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://helmsportslabs.com';

  return sendEmailNotification('pipeline_stage_change', playerId, playerEmail, {
    schoolName,
    newStage,
    journeyUrl: `${baseUrl}/baseball/dashboard/journey`,
    product: 'baseball',
  });
}

/**
 * Notify player of a profile view
 */
export async function notifyProfileView(
  playerId: string,
  playerEmail: string,
  viewerInfo: string // "A coach from Texas" or "Coach Mike from Texas A&M"
) {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://helmsportslabs.com';

  return sendEmailNotification('profile_view', playerId, playerEmail, {
    viewerInfo,
    profileUrl: `${baseUrl}/baseball/dashboard/profile`,
    product: 'baseball',
  });
}

/**
 * Notify golf team members of a new announcement
 */
export async function notifyTeamAnnouncement(
  recipientId: string,
  recipientEmail: string,
  title: string,
  content: string,
  coachName: string,
  // The link opens this post on Team Hub.
  announcementId: string
) {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://helmsportslabs.com';

  return sendEmailNotification('team_announcement', recipientId, recipientEmail, {
    title,
    content,
    coachName,
    announcementUrl: `${baseUrl}/golf/dashboard/team-hub?tab=ann&post=${encodeURIComponent(announcementId)}`,
  });
}

/**
 * Notify golf players of a new qualifier
 */
export async function notifyQualifierCreated(
  recipientId: string,
  recipientEmail: string,
  qualifierName: string,
  startDate: string,
  numRounds: number,
  qualifierId: string
) {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://helmsportslabs.com';

  // Bell row first, and unconditionally. The email below is behind the
  // customer-email kill switch; the in-app signal must not be.
  await recordInAppNotification({
    userIds: [recipientId],
    type: 'event_reminder',
    title: 'New qualifier',
    body: `${qualifierName} starts ${startDate}`,
    actionUrl: `/golf/dashboard/qualifiers/${qualifierId}`,
    data: { qualifier_id: qualifierId },
    context: 'notifications.notifyQualifierCreated',
  });

  return sendEmailNotification('qualifier_created', recipientId, recipientEmail, {
    qualifierName,
    startDate,
    numRounds,
    qualifierUrl: `${baseUrl}/golf/dashboard/qualifiers/${qualifierId}`,
  });
}

/**
 * Notify golf player when a task is assigned to them
 */
export async function notifyTaskAssigned(
  recipientId: string,
  recipientEmail: string,
  taskTitle: string,
  taskDescription: string | null,
  dueDate: string | null,
  coachName: string,
  taskId: string
) {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://helmsportslabs.com';

  await recordInAppNotification({
    userIds: [recipientId],
    type: 'event_reminder',
    title: 'New task',
    body: dueDate ? `${taskTitle}, due ${dueDate}` : taskTitle,
    actionUrl: `/golf/dashboard/tasks?task=${taskId}`,
    // Same discriminator task-reminders.ts uses, so the row files under
    // Tasks rather than Events.
    data: { task_type: 'task_reminder', task_id: taskId },
    context: 'notifications.notifyTaskAssigned',
  });

  return sendEmailNotification('task_assigned', recipientId, recipientEmail, {
    taskTitle,
    taskDescription: taskDescription || '',
    dueDate: dueDate || '',
    coachName,
    taskUrl: `${baseUrl}/golf/dashboard/tasks?task=${taskId}`,
  });
}

/**
 * Where a player's focus areas are: Stats, Development tab (GAP-R-14). The Fairway address it replaces
 * (/golf/dashboard/my-development) only redirects, twice, before landing here.
 */
export const DEV_PLAN_PATH = '/golf/dashboard/stats?tab=dev';

/**
 * Notify golf player when a development plan / focus area is assigned.
 * `planPath`: where the bell row and the email send them; Stats' Development tab unless the caller names another.
 */
export async function notifyDevPlanAssigned(
  recipientId: string,
  recipientEmail: string,
  planTitle: string,
  areaType: string,
  coachName: string,
  planPath: string = DEV_PLAN_PATH
) {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://helmsportslabs.com';

  await recordInAppNotification({
    userIds: [recipientId],
    type: 'dev_plan_assigned',
    title: 'New focus area',
    body: `${coachName} assigned "${planTitle}"`,
    actionUrl: planPath,
    context: 'notifications.notifyDevPlanAssigned',
  });

  return sendEmailNotification('dev_plan_assigned', recipientId, recipientEmail, {
    planTitle,
    areaType,
    coachName,
    planUrl: `${baseUrl}${planPath}`,
  });
}

