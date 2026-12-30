/**
 * The one list of personal data Helm keeps: what, why, who sees it and for how long.
 *
 * Three things say the same facts to three readers, and each is checked against this list by
 * `__tests__/kept-data.test.ts`:
 *   - the privacy page (`src/app/(legal)/privacy/page.tsx`) draws it;
 *   - Apple's label in the app (`ios/App/App/PrivacyInfo.xcprivacy`) declares its `apple` kinds;
 *   - the store guide (`ios/appstore/SUBMISSION.md`, section 7) lists the same kinds for App Store Connect.
 *
 * A new table or column that holds something about a person starts here. The Android data safety form is filled in by
 * hand in the Play Console: give it the same change.
 *
 * Every line is read by users and by a lawyer. Say only what the app does.
 */

/** Apple's names for the kinds of data, as the label file spells them after `NSPrivacyCollectedDataType`. */
export type AppleDataKind =
  | 'Name'
  | 'EmailAddress'
  | 'PhoneNumber'
  | 'UserID'
  | 'DeviceID'
  | 'EmailsOrTextMessages'
  | 'PhotosorVideos'
  | 'AudioData'
  | 'OtherUserContent'
  | 'CustomerSupport'
  | 'Contacts'
  | 'CoarseLocation'
  | 'CrashData'
  | 'PerformanceData'
  | 'OtherDiagnosticData'
  | 'ProductInteraction'
  | 'OtherDataTypes';

export interface KeptData {
  id: string;
  title: string;
  holds: string;
  why: string;
  seenBy: string;
  keptFor: string;
  /** Database tables that hold it. Empty when a named provider holds it for us. */
  tables: readonly string[];
  /** What Apple's label has to declare for it. Empty for data the iPhone app never collects. */
  apple: readonly AppleDataKind[];
}

const WITH_ACCOUNT = 'Until you delete your account.';

export const KEPT_DATA: readonly KeptData[] = [
  {
    id: 'account',
    title: 'Account details',
    holds: 'Your name, email address, phone number if you give one, role, team and profile photo. Your password is kept only as a scrambled code that nobody can read back.',
    why: 'To sign you in, show your team who you are and send the emails and alerts you asked for.',
    seenBy: 'You, your coaches and your teammates.',
    keptFor: WITH_ACCOUNT,
    tables: ['users', 'golf_players', 'golf_coaches', 'baseball_players', 'baseball_coaches', 'baseball_team_coach_staff', 'helm_lifting_coaches'],
    apple: ['Name', 'EmailAddress', 'PhoneNumber', 'UserID', 'PhotosorVideos'],
  },
  {
    id: 'school',
    title: 'School details',
    holds: 'Grades, high school, graduation year, hometown, and the classes and class times a player adds.',
    why: 'To plan practice and travel around class, and to show a player’s profile to their team.',
    seenBy: 'The player and their coaches. Teammates can see the profile details, not the class list.',
    keptFor: 'Until you delete your account. Classes can stay on the team’s side without your name.',
    tables: ['golf_players', 'golf_player_classes', 'baseball_players', 'baseball_academic_eligibility'],
    apple: ['OtherDataTypes'],
  },
  {
    id: 'golf',
    title: 'Golf records',
    holds: 'Rounds, scores, shots, stats, handicap, goals, practice scores, qualifiers and tournaments.',
    why: 'To show stats, run qualifiers and lineups, and answer questions in CoachHelm.',
    seenBy: 'The player and their coaches. Teammates see leaderboards, results and what the player shares.',
    keptFor: 'Rounds, scores and shots stay with the team after a player deletes their account, without the player’s name.',
    tables: ['golf_rounds', 'golf_shots', 'golf_goals', 'golf_qualifiers'],
    apple: ['OtherDataTypes'],
  },
  {
    id: 'messages',
    title: 'Messages',
    holds: 'Team, group and direct messages, with their photos, videos and files.',
    why: 'To deliver them and keep the conversation.',
    seenBy: 'The people in the conversation. Helm’s staff see a message when someone reports it.',
    keptFor: 'A message you delete leaves the conversation at once. Our copy goes when the sender’s account is deleted.',
    tables: ['golf_messages', 'golf_conversations'],
    apple: ['EmailsOrTextMessages', 'PhotosorVideos', 'AudioData'],
  },
  {
    id: 'team-content',
    title: 'Team content',
    holds: 'Announcements, tasks, documents, calendar events, attendance, notes and travel plans.',
    why: 'To run the team’s schedule, trips and day to day work.',
    seenBy: 'Your team. Coaches’ notes stay with coaches unless they share them.',
    keptFor: 'As long as the team uses Helm. It belongs to the team, so it can outlast one person’s account.',
    tables: ['golf_announcements', 'golf_documents', 'golf_events', 'golf_travel_itineraries'],
    apple: ['OtherUserContent', 'PhotosorVideos'],
  },
  {
    id: 'prospects',
    title: 'Prospects',
    holds: 'Details a coach types in about a player they are recruiting: name, email address, phone number, school, scores and notes. A prospect does not need a Helm account.',
    why: 'To keep the coach’s recruiting list.',
    seenBy: 'The coaches of that team.',
    keptFor: 'Until the coach removes the prospect, or the prospect asks us to at the address below.',
    tables: ['golf_recruits'],
    apple: ['Contacts', 'OtherUserContent'],
  },
  {
    id: 'reports',
    title: 'Reports and blocks',
    holds: 'Who reported a message, the reason, a copy of the reported message, and who has blocked whom.',
    why: 'To review reports and keep people apart who asked to be.',
    seenBy: 'Helm’s staff for reports. Only you see who you have blocked.',
    keptFor: 'A report and its copy of the message are kept after the review. If an account is deleted, the report stays without the link to it.',
    tables: ['golf_content_reports', 'golf_user_blocks'],
    apple: ['OtherUserContent'],
  },
  {
    id: 'course-location',
    title: 'Team course location',
    holds: 'One place, rounded to about a kilometer, when a coach sets the team’s course from their device. We do not follow where you are.',
    why: 'To match the screen’s light to the sun at your course.',
    seenBy: 'The team.',
    keptFor: 'Until the coach changes or clears it.',
    tables: ['golf_team_settings'],
    apple: ['CoarseLocation'],
  },
  {
    id: 'coachhelm',
    title: 'CoachHelm questions',
    holds: 'What you ask CoachHelm, its answers, and the notes it keeps about your team.',
    why: 'To answer you and keep the conversation.',
    seenBy: 'You. Coaches of a team share its team notes.',
    keptFor: WITH_ACCOUNT,
    tables: ['golf_coachhelm_chat_conversations', 'golf_coachhelm_chat_messages', 'golf_coachhelm_coach_facts'],
    apple: ['OtherUserContent'],
  },
  {
    id: 'device',
    title: 'Device and sign-in details',
    holds: 'The address your phone or browser uses for alerts, and for sign-ins and errors, the network address and the type of device or browser.',
    why: 'To deliver alerts, stop people guessing passwords and fix faults.',
    seenBy: 'Helm’s staff.',
    keptFor: 'Signing out switches an alert address off, and deleting your account removes it. Sign-in and error records are kept longer, to look into misuse and faults. Deleting your account clears your sign-in records and takes you out of the error records.',
    tables: ['device_tokens', 'push_subscriptions', 'login_attempts', 'error_logs', 'audit_log', 'admin_events'],
    apple: ['DeviceID', 'OtherDiagnosticData'],
  },
  {
    id: 'usage',
    title: 'Usage and diagnostics',
    holds: 'Pages opened and controls used, error reports and speed measurements. On the website only, session replays with text and form fields masked.',
    why: 'To find faults and make Helm better.',
    seenBy: 'Helm’s staff, through the providers named below.',
    keptFor: 'For the time each provider keeps it.',
    tables: [],
    apple: ['ProductInteraction', 'CrashData', 'PerformanceData'],
  },
  {
    id: 'deletion',
    title: 'Deletion requests',
    holds: 'When you delete your account, your email address and account number, with the outside companies we still have to ask to delete your data.',
    why: 'To make sure each of those companies deletes it too.',
    seenBy: 'Helm’s staff.',
    keptFor: 'Until each company has answered. Then your email address and account number go.',
    tables: ['account_deletion_requests'],
    apple: ['EmailAddress', 'UserID'],
  },
  {
    id: 'support',
    title: 'Support requests',
    holds: 'What you write to us, and the address you write from.',
    why: 'To answer you.',
    seenBy: 'Helm’s staff.',
    keptFor: 'As long as we need it to help you.',
    tables: [],
    apple: ['CustomerSupport'],
  },
  {
    id: 'visitors',
    title: 'Demo visitors and people we contact',
    holds: 'The name, email address, phone number and school someone gives when they ask for or open a demo, public contact details of coaches we write to, and whether an email we sent was opened or its link used, with the network address and type of browser.',
    why: 'To show the demo, reply, and tell coaches about Helm.',
    seenBy: 'Helm’s staff.',
    keptFor: 'Until you ask us to remove it.',
    tables: ['demo_requests', 'golf_demo_sessions', 'baseball_demo_sessions', 'crm_coaches', 'crm_email_suppressions', 'email_events', 'email_clicks'],
    apple: [],
  },
  {
    id: 'billing',
    title: 'Invites and invoices',
    holds: 'The email address an invite or a program’s invoice goes to. We do not store card numbers.',
    why: 'To add people to a team and to bill programs.',
    seenBy: 'The coach who sent the invite, the program that is billed, and Helm’s staff.',
    keptFor: 'Invites while the team needs them. Invoices as long as we need them for our accounts.',
    tables: ['baseball_staff_invitations', 'helm_lifting_coach_invites', 'billing_invoices'],
    apple: [],
  },
];

/** Every kind Apple's label has to declare, once each. */
export const APPLE_KINDS: readonly AppleDataKind[] = [...new Set(KEPT_DATA.flatMap((d) => d.apple))];
