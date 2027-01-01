import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { retiredPreviewHref } from '@/clubhouse/preview/retired';
import { longNames, rewriteDeep } from '@/clubhouse/preview/stress';
import { ClubhouseFrame } from '@/clubhouse/shell/ClubhouseFrame';
import { CAST_TEAM } from '@/clubhouse/preview/cast';
import { HeroToneProvider } from '@/clubhouse/ui/PageHero';
import { heroToneFrom } from '@/clubhouse/ui/hero-tone';
import { previewLightTime } from '@/clubhouse/lib/light';
import { CoachHome, CoachHomeNoTeam } from '@/clubhouse/screens/home/CoachHome';
import { LiveView } from '@/clubhouse/screens/live/LiveView';
import { PREVIEW_LIVE_NOW, PREVIEW_LIVE_QUALIFIERS, PREVIEW_LIVE_QUIET, previewLive, previewOwn } from '@/clubhouse/preview/fixtures-live';
import { PlayerHome, PlayerHomeNoTeam } from '@/clubhouse/screens/home/PlayerHome';
import { HOME_PLAN_NOW, previewHomePractice, previewPlayerHomePractice } from '@/clubhouse/preview/fixtures-home-practice';
import { PreviewHomeParts } from '@/clubhouse/preview/PreviewHomeParts';
import { PreviewHub } from '@/clubhouse/preview/PreviewHub';
import { PreviewRounds, PreviewTeamRounds } from '@/clubhouse/preview/PreviewRounds';
import { PreviewTracking } from '@/clubhouse/preview/PreviewTracking';
import { PreviewSetup } from '@/clubhouse/preview/PreviewSetup';
import { RoundReview } from '@/clubhouse/screens/rounds/RoundReview';
import { CourseHistorySkeleton, RoundRecoverSkeleton, RoundReviewSkeleton, RoundsSkeleton } from '@/clubhouse/screens/rounds/RoundsSkeleton';
import { CoursePage } from '@/clubhouse/screens/rounds/CoursePage';
import { CourseLoadFailed } from '@/clubhouse/screens/rounds/CourseLoadFailed';
import { PreviewRoundRecover } from '@/clubhouse/preview/PreviewRoundRecover';
import { PREVIEW_COURSE_HISTORY, PREVIEW_COURSE_HISTORY_COACH, PREVIEW_COURSE_HISTORY_FEW_HOLES, PREVIEW_COURSE_HISTORY_HOLES_FAILED, PREVIEW_COURSE_HISTORY_LONG, PREVIEW_COURSE_HISTORY_ONE } from '@/clubhouse/preview/fixtures-course-history';
import { previewViewer } from '@/clubhouse/preview/viewer';
import { PREVIEW_REVIEW, PREVIEW_REVIEW_COACH, PREVIEW_REVIEW_COACH_NOTED, PREVIEW_REVIEW_NOTE_FAILED, PREVIEW_REVIEW_PLAYER_NOTED, PREVIEW_REVIEW_HOLE_BY_HOLE, PREVIEW_REVIEW_NO_HOLES, PREVIEW_REVIEW_NO_SG, PREVIEW_REVIEW_NO_SHOTS, PREVIEW_REVIEW_TOTAL_ONLY, PREVIEW_REVIEW_DEBRIEF, PREVIEW_REVIEW_DEBRIEF_THIN, PREVIEW_REVIEW_CORRECTIONS, PREVIEW_REVIEW_DETAILS_MISSING, PREVIEW_REVIEW_FORMER, PREVIEW_REVIEW_HISTORY, PREVIEW_REVIEW_HISTORY_FAILED, PREVIEW_REVIEW_NINE, PREVIEW_REVIEW_NO_RECAP, PREVIEW_REVIEW_ONE_HOLE, PREVIEW_REVIEW_STRESS, PREVIEW_REVIEW_TOUR_FAILED, PREVIEW_REVIEW_TYPE_EDIT, PREVIEW_REVIEW_UNLINKED } from '@/clubhouse/preview/fixtures-round-review';
import { PREVIEW_ROUNDS, PREVIEW_ROUNDS_EMPTY, PREVIEW_ROUNDS_FAILED, PREVIEW_ROUNDS_HOLES_FAILED, PREVIEW_ROUNDS_IDLE, PREVIEW_ROUNDS_MANY, PREVIEW_ROUNDS_MANY_FAILED, PREVIEW_ROUNDS_NO_SEASON, PREVIEW_ROUNDS_REFRESH_FAILED, PREVIEW_ROUNDS_UNCHECKED, PREVIEW_ROUNDS_UNFINISHED_FAILED, PREVIEW_ROUNDS_UNSCORED } from '@/clubhouse/preview/fixtures-rounds';
import '@/clubhouse/styles/rounds.css';
import '@/clubhouse/styles/rounds-recover.css';
import { TeamRoundsSkeleton } from '@/clubhouse/screens/rounds/TeamRoundsSkeleton';
import { WhatsNew } from '@/clubhouse/screens/whats-new/WhatsNew';
import { WhatsNewSkeleton } from '@/clubhouse/screens/whats-new/WhatsNewSkeleton';
import { PREVIEW_WHATS_NEW, PREVIEW_WHATS_NEW_EMPTY, PREVIEW_WHATS_NEW_FAILED, PREVIEW_WHATS_NEW_NO_TEAM, PREVIEW_WHATS_NEW_PARTIAL, PREVIEW_WHATS_NEW_TRUNCATED } from '@/clubhouse/preview/fixtures-whats-new';
import { PreviewTournaments, TOUR_PREVIEW_PATHS } from '@/clubhouse/preview/PreviewTournaments';
import { PREVIEW_TEAM_LIVE_NOW, PREVIEW_TEAM_ROUNDS_LIVE, previewTeamPlayer, previewTeamRounds } from '@/clubhouse/preview/fixtures-team-rounds';
import { PreviewClasses } from '@/clubhouse/preview/PreviewClasses';
import { ClassesNoTeam } from '@/clubhouse/screens/classes/ClassesNoTeam';
import { ClassesSkeleton } from '@/clubhouse/screens/classes/ClassesSkeleton';
import { PREVIEW_CLASSES, PREVIEW_CLASSES_CLEAR, PREVIEW_CLASSES_EMPTY, PREVIEW_CLASSES_FAILED, PREVIEW_CLASSES_MIXED, PREVIEW_CLASSES_PARTIAL, PREVIEW_CLASSES_LONG } from '@/clubhouse/preview/fixtures-classes';
import '@/clubhouse/styles/classes.css';
import {
  PREVIEW_HUB_COACH,
  PREVIEW_HUB_COACH_EMPTY,
  PREVIEW_HUB_COACH_FAILED,
  PREVIEW_HUB_COACH_LONG,
  PREVIEW_HUB_COACH_ONE,
  PREVIEW_HUB_COACH_PARTIAL,
  PREVIEW_HUB_COACH_ROUNDSFAIL,
  PREVIEW_HUB_PLAYER,
  PREVIEW_HUB_PLAYER_EMPTY,
  PREVIEW_HUB_PLAYER_FAILED,
  PREVIEW_HUB_PLAYER_LONG,
  PREVIEW_HUB_PLAYER_ONE,
  PREVIEW_HUB_PLAYER_PARTIAL,
  PREVIEW_HUB_PLAYER_ROUNDSFAIL,
} from '@/clubhouse/preview/fixtures-hub';
import { PREVIEW_PLAYER_HOME, PREVIEW_PLAYER_HOME_EMPTY, PREVIEW_PLAYER_HOME_FAILED, PREVIEW_PLAYER_HOME_NO_EVENTS, PREVIEW_PLAYER_HOME_NO_ROUNDS } from '@/clubhouse/preview/fixtures-player-home';
import { HomeSkeleton } from '@/clubhouse/screens/home/HomeSkeleton';
import { PreviewError } from '@/clubhouse/preview/PreviewError';
import { Roster } from '@/clubhouse/screens/roster/Roster';
import { RosterNoTeam } from '@/clubhouse/screens/roster/RosterNoTeam';
import { TeamRoster } from '@/clubhouse/screens/roster/TeamRoster';
import { RosterSkeleton } from '@/clubhouse/screens/roster/RosterSkeleton';
import { PREVIEW_PLAYER_ROSTER, PREVIEW_PLAYER_ROSTER_EMPTY, PREVIEW_PLAYER_ROSTER_FAILED, PREVIEW_ROSTER, PREVIEW_ROSTER_AVAILABILITY, PREVIEW_ROSTER_BIG, PREVIEW_ROSTER_CRH, PREVIEW_ROSTER_EARLY, PREVIEW_ROSTER_EMPTY, PREVIEW_ROSTER_FAILED, PREVIEW_ROSTER_EMAIL_INVITES, PREVIEW_ROSTER_HELM_FAILED, PREVIEW_ROSTER_HELM_OFF, PREVIEW_ROSTER_LONG, PREVIEW_ROSTER_NO_REQUESTS, PREVIEW_ROSTER_ONE_REQUEST, PREVIEW_ROSTER_PARTIAL } from '@/clubhouse/preview/fixtures-roster';
import { StatsTeam } from '@/clubhouse/screens/stats/StatsTeam';
import { StatsPlayer } from '@/clubhouse/screens/stats/StatsPlayer';
import { NotOnTeam, StatsNoTeam } from '@/clubhouse/routes/stats';
// The routes' own failed, not-found, no-team and off pages (GAP-S-29): the same markup the address draws, never a copy.
import { HubNoTeam } from '@/clubhouse/routes/hub';
import { RoundNotFound } from '@/clubhouse/routes/round-review';
import { QualifierCoachOnly, QualifierNotFound, QualifierSelectionFailed } from '@/clubhouse/routes/qualifiers';
import { PRACTICE_NO_TEAM, PRACTICE_OFF, practiceFailed } from '@/clubhouse/routes/practice';
import { ReviewLoadFailed } from '@/clubhouse/screens/rounds/ReviewLoadFailed';
import { CalendarNoTeam } from '@/clubhouse/screens/calendar/CalendarNoTeam';
import { MessagesNoTeam } from '@/clubhouse/screens/messages/MessagesNoTeam';
import { parseHubTab } from '@/clubhouse/lib/hub-tabs';
import { PREVIEW_PLAYER_SHS, PREVIEW_PLAYER_SHS_SELF, previewShsHome, previewShsPlayer } from '@/clubhouse/preview/fixtures-stats-redesign';
import { StatsSkeletonFor } from '@/clubhouse/screens/stats/StatsRouteSkeleton';
import {
  PREVIEW_PLAYER,
  PREVIEW_PLAYER_LOOPS,
  PREVIEW_PLAYER_LOOPS_SELF,
  PREVIEW_PLAYER_EARLY,
  PREVIEW_PLAYER_TOTALS,
  PREVIEW_TEAM_TOTALS,
  PREVIEW_PLAYER_FILTERED,
  PREVIEW_PLAYER_NINES,
  PREVIEW_PLAYER_READS,
  PREVIEW_READS_FAILED,
  PREVIEW_SELF_READS,
  PREVIEW_PLAYER_NOMATCH,
  PREVIEW_TEAM_EARLY_FILTER,
  PREVIEW_TEAM_FILTERED,
  PREVIEW_TEAM_DEMO,
  PREVIEW_TEAM_LAST20,
  PREVIEW_TEAM_NINES,
  PREVIEW_TEAM_NOMATCH,
  PREVIEW_TEAM_STATS,
  PREVIEW_TEAM_LEDGER,
  PREVIEW_TEAM_LEDGER_NO_SHOTS,
} from '@/clubhouse/preview/fixtures-stats';
import '@/clubhouse/styles/stats.css';
import '@/clubhouse/styles/stats-redesign.css';
import '@/clubhouse/styles/stats-ledger.css';
import '@/clubhouse/styles/calendar.css';
import '@/clubhouse/styles/tournament-fields.css';
import '@/clubhouse/styles/messages.css';
import '@/clubhouse/styles/messages-thread.css';
import '@/clubhouse/styles/messages-inbox.css';
import { PreviewMessages } from '@/clubhouse/preview/PreviewMessages';
import { PreviewBell } from '@/clubhouse/preview/PreviewBell';
import { PreviewSettings } from '@/clubhouse/preview/PreviewSettings';
import { PreviewPushAsk } from '@/clubhouse/preview/PreviewPushAsk';
import { QualifiersList } from '@/clubhouse/screens/qualifiers/QualifiersList';
import { HubSkeleton } from '@/clubhouse/screens/hub/HubSkeleton';
import { QualifierDetailSkeleton, QualifierFormSkeleton, QualifierSelectionSkeleton, QualifiersSkeleton } from '@/clubhouse/screens/qualifiers/QualifiersSkeleton';
import { PreviewQualifierDetail, PreviewQualifierForm, PreviewQualifierSelection } from '@/clubhouse/preview/PreviewQualifiers';
import { seenCookie } from '@/clubhouse/screens/qualifiers/board-v2/seen-hint';
import { DETAIL_INDEX, previewCreateForm, previewDetail, previewEditForm, previewList, previewSelection } from '@/clubhouse/preview/fixtures-qualifiers';
import { SettingsSkeleton } from '@/clubhouse/screens/settings/SettingsSkeleton';
import { MessagesSkeleton } from '@/clubhouse/screens/messages/MessagesSkeleton';
import { Calendar } from '@/clubhouse/screens/calendar/Calendar';
import { CalendarSkeleton } from '@/clubhouse/screens/calendar/CalendarSkeleton';
import {
  PREVIEW_CALENDAR,
  PREVIEW_CALENDAR_DENSE,
  PREVIEW_CALENDAR_EMPTY,
  PREVIEW_CALENDAR_FIRST,
  PREVIEW_CALENDAR_FAILED,
  PREVIEW_CALENDAR_PARTIAL,
  PREVIEW_CALENDAR_PLAN_FAILED,
  PREVIEW_CALENDAR_PLAYER,
} from '@/clubhouse/preview/fixtures-calendar';
import {
  PREVIEW_COACH,
  PREVIEW_HOME,
  PREVIEW_HOME_EARLY,
  PREVIEW_HOME_TOTALS_ONLY,
  PREVIEW_HOME_ONE_DAY,
  PREVIEW_HOME_REAL_SHAPE,
  PREVIEW_HOME_EMPTY,
  PREVIEW_HOME_FAILED,
  PREVIEW_HOME_LEGS_CACHE_FAILED,
  PREVIEW_HOME_LEGS_NO_HOLES,
  PREVIEW_HOME_LEGS_TOUR_FAILED,
  PREVIEW_HOME_LEGS_UNRANKED,
  PREVIEW_HOME_QUEUE_FAILED,
  PREVIEW_HOME_NO_EVENTS,
  PREVIEW_HOME_EVENTS_ONLY,
  PREVIEW_HOME_NO_ROUNDS,
  PREVIEW_HOME_NOW,
  PREVIEW_PLAYER as PREVIEW_PLAYER_USER,
  PREVIEW_SHELL,
  previewMenuExtra,
  PREVIEW_ROUND_IN_PROGRESS,
} from '@/clubhouse/preview/fixtures';
import { PreviewRecruiting } from '@/clubhouse/preview/PreviewRecruiting';
import { RecruitingNoTeam } from '@/clubhouse/screens/recruiting/RecruitingNoTeam';
import { RecruitingSkeleton } from '@/clubhouse/screens/recruiting/RecruitingSkeleton';
import { PREVIEW_RECRUITING, PREVIEW_RECRUITING_EMPTY, PREVIEW_RECRUITING_FAILED } from '@/clubhouse/preview/fixtures-recruiting';
import '@/clubhouse/styles/recruiting.css';
import { PreviewAsk } from '@/clubhouse/preview/PreviewAsk';
import { askChartMessages } from '@/clubhouse/preview/fixtures-ask-charts';
import { PreviewChatCapabilities } from '@/clubhouse/preview/PreviewChatCapabilities';
import { PreviewCoachHelmViews } from '@/clubhouse/preview/PreviewCoachHelmViews';
import { PreviewCoachHelmCoachPlayer } from '@/clubhouse/preview/PreviewCoachHelmCoachPlayer';
import { PREVIEW_TRACK_RECORD, PREVIEW_TRACK_RECORD_EARLY, PREVIEW_TRACK_RECORD_EMPTY, PREVIEW_TRACK_RECORD_UNAVAILABLE, trackLoad } from '@/clubhouse/preview/fixtures-coachhelm-track';
import { TrackRecord, TrackRecordSkeleton } from '@/clubhouse/screens/coachhelm/views/TrackRecord';
import { PREVIEW_MONDAY_BRIEF, PREVIEW_MONDAY_BRIEF_EMPTY } from '@/clubhouse/preview/fixtures-coachhelm-brief';
import { MondayBrief, MondayBriefSkeleton } from '@/clubhouse/screens/coachhelm/views/MondayBrief';
import '@/clubhouse/styles/coachhelm.css';
import '@/clubhouse/styles/coachhelm-ask.css';
import '@/clubhouse/styles/coachhelm-views.css';
import '@/clubhouse/styles/coachhelm-profile.css';
import '@/clubhouse/styles/coachhelm-standing.css';
import '@/clubhouse/styles/coachhelm-dive.css';
import '@/clubhouse/styles/coachhelm-track.css';
import '@/clubhouse/styles/coachhelm-brief.css';
import '@/clubhouse/styles/coachhelm-team.css';
import '@/clubhouse/styles/coachhelm-read.css';
import '@/clubhouse/styles/coachhelm-file.css';
import '@/clubhouse/styles/coachhelm-ask-v2.css';
import '@/clubhouse/styles/coachhelm-ask-cards.css';
import '@/clubhouse/styles/coachhelm-plan.css';
import '@/clubhouse/styles/practice.css';
import '@/clubhouse/styles/practice-widgets.css';
import { PreviewPracticeBuilder, PreviewPracticeHome, PreviewPracticeLibrary } from '@/clubhouse/preview/PreviewPracticeHome';
import { PreviewPracticePlan } from '@/clubhouse/preview/PreviewPracticePlan';
import { PreviewPracticeThread } from '@/clubhouse/preview/PreviewPracticeThread';
import { PreviewAskV2 } from '@/clubhouse/preview/PreviewAskV2';
import { PreviewPracticeFormat, PreviewPracticePlayer, PreviewPracticePrint, PreviewPracticeRun } from '@/clubhouse/preview/PreviewPracticeOther';
import { PreviewPracticeInsights } from '@/clubhouse/preview/PreviewPracticeInsights';
import { PreviewPracticeFollowUp } from '@/clubhouse/preview/PreviewPracticeFollowUp';
import { PreviewCoachHelmRead } from '@/clubhouse/preview/PreviewCoachHelmRead';
import { PreviewCoachHelmPlayerFile } from '@/clubhouse/preview/PreviewCoachHelmPlayerFile';
import { PreviewCoachHelmTeam } from '@/clubhouse/preview/PreviewCoachHelmTeam';
import { ChPhoneHintProvider } from '@/clubhouse/lib/use-phone';
import { clockHint, phoneHint } from '@/clubhouse/lib/phone-hint';
import { ChClockProvider } from '@/clubhouse/lib/use-clock';

/**
 * Dev-only Clubhouse preview: every screen and state rendered from the
 * handoff's sample data, with no auth and no database, for comparison with
 * design/handoff/screenshots. 404 in production.
 *
 *   /clubhouse-preview/home   ?state=early | empty | eventsonly | norounds | noevents | failed | loading | noteam | error | error-offline | cachefailed | tourfailed | queuefailed | noholes | unranked | totalsonly | oneday | realshape | stress | offline   (empty: every card in its own empty state; eventsonly: events with no rounds; offline: the banner over loaded cards; error-offline is the route error's offline page, CH-1290; &plan=none | open | draft | published | updated | done | failed | unavailable sets Today's plan, RD-002)
 *   any screen &at=HH:MM holds the global light; &round=1 adds a round in progress (the Resume accessory)
 *   /clubhouse-preview/home &live=busy | one | many | finished | event | failed   (the Live now card; P-6)
 *   /clubhouse-preview/live ?state=busy | one | many | finished | starts | event | longnames | empty | failed | denied   (the coach's live view; P-6)
 *   /clubhouse-preview/home-player ?state=empty | eventsonly | norounds | noevents | failed | loading | noteam | stress | offline   (Theo; empty is every card in its empty state, with the first-run greeting; &plan= as for home)
 *   /clubhouse-preview/home-player &live=practice | qualifier | stale | none   (the player's own live card; P-6)
 *   /clubhouse-preview/home-parts ?state=plan | loading | quiet | tiles | strip | strip-empty &plan=none | open | draft | published | updated | done | failed | unavailable &viewer=player   (RD-002: the new Home parts alone; Today's plan, the tile shell, the 18-hole strip)
 *   /clubhouse-preview/hub, hub-player ?state=empty | failed | partial | one | roundsfail | long | noteam | loading | failwrites, &tab=ann | travel | docs | tasks | rounds | week   (a workspace open over the board; loading draws the board's six tiles; partial: Announcements and Tasks didn't load)
 *   /clubhouse-preview/rounds ?state=idle | many | empty | noseason | failed | unfinished-failed | failwrites | stale | unscored | holes-failed | unchecked | many-failed | export-failed | loading   (Jonah; stale: a refresh failed over the loaded page; holes-failed: CH-11214, unchecked: CH-11215, many-failed: both among three; export-failed: press Export)
 *   /clubhouse-preview/team-rounds ?state=loaded (default) | player | pnone | live | wd | one | practice | nomatch | stale | long | loading | error | empty | earlier | unscored | eventserror | rosterfailed | noroster | former | nines | nines-many | nines-all | waiting | waiting-failed | noevents | nopractice, &player=<fixture id>, &view=practice | all   (the coach's Team rounds over the demo season; player opens Theo and pnone Sam, both overridable with &player=; earlier: rounds from before this season; failed is error's old name; former: Tyler left the team; nines: 9-hole rounds on the last board; waiting: the three cards above the tools)
 *   /clubhouse-preview/round ?state=coach | noshots | noholes | total | holebyhole | nosg | failed | notfound | loading | details-missing | tour-failed | history-failed | history | onehole | nine | norecap | unlinked | former | corrections | stress, &from=rounds   (a round's review; details-missing and former are a coach's; from=rounds: opened from Team rounds, so a coach's; failed: CH-11206, notfound: CH-11307)
 *   /clubhouse-preview/course-history ?state=coach | one | long | failed | loading | holes-failed | few-holes   (one player's rounds at one course; one: a single round, so every average is under its floor)
 *   /clubhouse-preview/round-recover ?state=one | empty | long | unreadable | partial | failwrites | loading   (the rounds a phone still holds)
 *   /clubhouse-preview/classes ?state=clear | empty | failed | partial | mixed | noteam | loading | failwrites | failsync | read-notschedule | read-fault | read-none | read-warn   (Jonah)
 *   /clubhouse-preview/setup ?state=failcourses | failtees | failholes | failstart | noqualifiers | qualifiersfailed | loading   (new round; loading: CH-11407)
 *   /clubhouse-preview/track ?state=approach | chip | putt | holed | checkpointfail | last | meters | exit | card | summary | submitting | posted | submitfail | saved | phone | saving | retrying   (the shot screen; the last four fake the round's save line, CH-11901)
 *   /clubhouse-preview/roster ?state=early | long | big | norequests | onerequest (the lane's flag on, the default here; &crh=0 for main) | empty | failed | partial | availability | helm-failed | helm-off | invite-email | loading   (helm-: the panel's CoachHelm counts didn't load, or CoachHelm is off; invite-email: email invites are on, open the sheet with &invite=1)
 *   /clubhouse-preview/roster-player ?state=empty | failed | noteam | loading   (the player's read-only roster; Theo)
 *   /clubhouse-preview/stats  ?state=empty | failed | partial | noteam | crash | loading | filtered | nomatch | earlyfilter | nines | last20 | demo | totalsonly   (the round filter: a filter on, none matching, two rounds, nine-hole rounds in; Last 20; totalsonly: every round posted as a total, no shots)
 *   /clubhouse-preview/player ?state=failed | early | self | filtered | nomatch | nines | totalsonly | loading | readsfailed | readsoff | denied | denied-self   (reads: Game detail's CoachHelm count lines; denied: a coach's link to a player not on the team, denied-self: a player off the roster)
 *   /clubhouse-preview/calendar ?state=empty | firstrun | failed | partial | planfailed | dense | noteam | loading, &view=, &date=, &event=   (planfailed: the practices' plans didn't read, CH-6290; open &event=e3; dense: a full roster's classes under the week's events, P1-13)
 *   /clubhouse-preview/calendar-player ?state=noteam   (Jonah's calendar; &view=, &date=, &event= as the coach's)
 *   /clubhouse-preview/messages ?state=empty | rail | failed | noteam | thread-failed | loading | loading-route | files-failed | add-failed | ann-failed | empty-ann-failed   (empty-ann-failed: no conversations and the announcements read failed; the inbox stays with its notice, GAP-S-01)
 *   /clubhouse-preview/settings ?state=player | noteam | failed | partial | assistant | failwrites | loading, &section=
 *   /clubhouse-preview/qualifiers ?state=empty | failed | partial | loading | notfound  (notfound: CH-09310; and qualifiers-player; my-qualifiers is retired and opens qualifiers-player)
 *   /clubhouse-preview/qualifier ?q=live | upcoming | selected | completed | spring, &state=failed | scores | partial | failwrites | loading | v2 | v2-empty | v2-first | v2-loading | v2-scores | v2-field | v2-reorder | v2-seen   (v2-seen: the board after three more rounds, over a last-seen mark of the board before them; v2: the coach's Zones + Race board; offline is the browser's own, so set the browser offline)
 *   /clubhouse-preview/qualifier-player ?q=…
 *   /clubhouse-preview/qualifier-new, qualifier-edit ?state=failed | noroster | courses | failwrites | loading | coachonly   (coachonly: a player's link to New, CH-09311; qualifier-new only)
 *   /clubhouse-preview/qualifier-selection ?q=standings | picking | picked | selected, &state=failwrites | failed | coachonly | loading   (failed: CH-09218; coachonly: a player's link, CH-09311)
 *   /clubhouse-preview/coachhelm   retired (the signal-list board): opens coachhelm-team, the coach's CoachHelm Team page
 *   /clubhouse-preview/coachhelm-player ?state=accepted | noplan | proposed | seen | declined | early | empty | failed | loading | failwrites   (a player's CoachHelm, Your week; the older player board is retired), &view=standing | deep-dive | profile for their views (states as coachhelm-views)
 *   /clubhouse-preview/coachhelm-practice-print ?state=norotation | nodrills | draft | unread | long | cards   (unread: the drills read failed; long: a 14-drill appendix switched on)
 *   /clubhouse-preview/coachhelm-practice-run ?state=draft | edited
 *   /clubhouse-preview/coachhelm-practice-followup ?state=own | own-done | coach | coach-own | coach-none   (RULES F3 own work done; synthetic, nothing reaches a server)
 *   /clubhouse-preview/coachhelm-practice-library ?tab=drills | drill | groups | templates &state=empty | library | archived | failed | off   (archived: drills the team archived, listed apart with Restore; failed: the tab's own didn't-load page; off: Practice isn't on yet)
 *   /clubhouse-preview/coachhelm-practice-home ?state=empty | empty-new | firstrun | new | capped | player | player-empty | failed | off | noteam   (capped: more plans than Home reads, said on the page; Practice, the tab; failed, off and noteam are the route's own pages; synthetic plans, nothing reaches a server)
 *   /clubhouse-preview/coachhelm-practice-insights ?state=default | empty | error | hours | hours-empty | weeks2 | weeks6 | sgfailed | loading   (Insights and Hours over six weeks of synthetic plans; error: Insights didn't load)
 *   /clubhouse-preview/coachhelm-practice-builder ?state=loaded | empty | loading | failed | offline | long | many | bigtype | sent | republish | stale | errors | add | team | stations | course | time | more | rain | ghosts | kept | notloaded   (the RD-001 call sheet, one state per package picture; failed: a save failed three times; notloaded: This plan didn't load; groups, drills and review open as loaded; dark: html data-fw-theme="dark"; nothing reaches a server)
 *   /clubhouse-preview/coachhelm-ask ?state=… &q=…   (the Ask sub-tab as the live page draws it; states in src/clubhouse/preview/PreviewAsk.tsx)
 *   /clubhouse-preview/coachhelm-ask-charts ?chart=… (the chart grammar: seven questions, src/clubhouse/preview/fixtures-ask-charts.ts)
 *   /clubhouse-preview/coachhelm-capabilities ?task=<tool> &state=proposed | confirming | held | saved | undone | cancelled | superseded | failed | expired &density=full | compact &variant=… &play=1 | undo   (every chat capability's card)
 *   /clubhouse-preview/coachhelm-views ?view=standing ?state=early | empty | womens | nobaseline | thin | readsfailed | gamepartial | gameempty | gameedge | gamefailed | failed | off | loading   (the player's Standing, with How you play; Jonah)
 *   /clubhouse-preview/coachhelm-views ?view=profile   (Game profile's old address: Standing, opened at How you play)
 *   /clubhouse-preview/coachhelm-views ?view=deep-dive ?state=engine | corrections | corrections-good | cleared | manycleared | holes | young | partsfailed | teampool | empty | norounds | failed | off | loading, &q=in-slope | in-pen | in-brk | in-dbl   (the player's Deep dive; q is the read it opens on)
 *   /clubhouse-preview/coachhelm-coach-player ?view=deep-dive | standing | profile ?state=notonteam | scopefailed | empty | failed | gamefailed | off | loading | failwrites | duplicate, &q=in-pen | in-slope | in-brk | in-dbl   (a coach's views of Jonah, spec A; profile is Standing at How Jonah plays)
 *   /clubhouse-preview/coachhelm-track ?state=early | empty | unavailable | failed | off | loading   (the coach's Track record; synthetic counts)
 *   /clubhouse-preview/coachhelm-player-file ?state=accepted | noplan | proposed | seen | declined | early | empty | failed | loading | nofield | fieldfew | nointent | readsfailed | sgfailed | failwrites | duplicate | long | manyreads | oneread &view=coach | player (viewer) &section=lens &q=<card>   (the file on fake writes)
 *   /clubhouse-preview/coachhelm-read ?view=coach | player &state=loading | failed | off | gone | stale | rounds-failed | no-rounds &q=penalties | putts &section=board   (one read, coachhelm_read_v1)
 *   /clubhouse-preview/coachhelm-team ?state=early | empty | failed | failed-all | partial | noplayers | long | crowded | loading &open=read | player | story | course &read=assigned | course &all=1 &station=tee | app | sg | putt | course   (the coach's team board, coachhelm_team_board_v1)
 *   /clubhouse-preview/coachhelm-brief ?state=empty | failed | off | loading   (the coach's Monday brief; synthetic reads through computeMondayBrief)
 *   /clubhouse-preview/recruiting ?state=empty | nomatch | failed | loading | sparse | noteam | detail | add | edit | delete | docsfailed | failwrites | failstage | slow   (the coach; eight prospects, Mason Reilly first)
 *   /clubhouse-preview/tournaments, tournament-desk, -review, -history, -links, -compare, -lineup, -form, -live, -player ?state=loading | empty | failed | partial | thin | provisional | live, &event=, &tab=, &view=edit   (P016; preview/PreviewTournaments.tsx; tournament-player is Jonah)
 *   any screen &bell=empty | failed | slow   (the top-bar notifications feed)
 *   any coach screen &teams=2   (a head coach on two teams: the team switcher; picking one fails here, there is no session)
 */
export default async function ClubhousePreview({
  params,
  searchParams,
}: {
  params: Promise<{ screen: string }>;
  searchParams: Promise<{ viewer?: string; screen?: string; open?: string; read?: string; all?: string; station?: string; flag?: string; play?: string; state?: string; view?: string; date?: string; event?: string; bell?: string; new?: string; section?: string; q?: string; tab?: string; teams?: string; tone?: string; at?: string; round?: string; ask?: string; live?: string; plan?: string }>;
}) {
  if (process.env.NODE_ENV === 'production') notFound();
  const { screen } = await params;
  // A retired screen's address opens the page that replaced it (preview/retired.ts), never a 404 and never the old design.
  const moved = retiredPreviewHref(screen, await searchParams);
  if (moved) redirect(moved);
  const qc = (await searchParams as { qc?: string }).qc;
  const ledgerParam = (await searchParams as { ledger?: string }).ledger;
  const { viewer: viewerParam, open: openParam, read: readParam, all: allParam, play, station, state, view, date, event, bell, new: isNew, section, q, tab, teams, tone, at, round, ask, live, plan } = await searchParams;
  // The header lab (/clubhouse-preview/header-lab) renders a page with one of the hero tones.
  const heroTone = heroToneFrom(tone);
  const qDetail = (role: 'coach' | 'player') => {
    const d = previewDetail(DETAIL_INDEX[q ?? 'live'] ?? 0, role, 'jonah', state === 'v2-seen', state === 'v2-empty' ? 'empty' : state === 'v2-first' ? 'first' : undefined);
    if (state === 'failed' || state === 'v2-field') return { ...d, entriesError: true, board: null, entrants: 0 };
    if (state === 'scores' || state === 'v2-scores') return { ...d, roundsError: true, board: null };
    if (state === 'partial') return { ...d, holesError: true, coursesError: true, par: null, selectionsError: true, selections: null };
    return d;
  };
  // The device's last-seen hint (board-v2/last-seen.ts), read as the real route reads it, so a reload shows what the server draws.
  const qSeenHint = screen === 'qualifier' ? ((await cookies()).get(seenCookie(qDetail('coach').id))?.value ?? null) : null;
  const qList = (role: 'coach' | 'player') => {
    const l = previewList(role);
    if (state === 'empty') return { ...l, items: [] };
    if (state === 'failed') return { ...l, items: [], listError: true };
    if (state === 'partial') return { ...l, standingsError: true, items: l.items.map((i) => ({ ...i, leaders: [] })) };
    return l;
  };
  const qForm = (edit: boolean) => {
    const f = edit ? previewEditForm() : previewCreateForm();
    if (state === 'failed') return { ...f, playersError: true };
    if (state === 'noroster') return { ...f, players: [], initial: { ...f.initial, playerIds: [] } };
    if (state === 'courses') return { ...f, coursesError: true, roundCourses: [] };
    return f;
  };
  const calView = view === 'day' || view === 'month' || view === 'agenda' ? view : 'week';
  const screens: Record<string, { path: string; node: React.ReactNode }> = {
    home: {
      path: '/golf/dashboard',
      node:
        state === 'loading' ? (
          <HomeSkeleton />
        ) : state === 'noteam' ? (
          <CoachHomeNoTeam />
        ) : state === 'error' || state === 'error-offline' ? (
          <PreviewError kind={state === 'error-offline' ? 'offline' : 'unknown'} />
        ) : (
          <CoachHome
            data={state === 'stress' ? rewriteDeep(PREVIEW_HOME, longNames) : state === 'empty' ? PREVIEW_HOME_EMPTY : state === 'failed' ? PREVIEW_HOME_FAILED : state === 'noevents' ? PREVIEW_HOME_NO_EVENTS : state === 'eventsonly' ? PREVIEW_HOME_EVENTS_ONLY : state === 'norounds' ? PREVIEW_HOME_NO_ROUNDS : state === 'cachefailed' ? PREVIEW_HOME_LEGS_CACHE_FAILED : state === 'tourfailed' ? PREVIEW_HOME_LEGS_TOUR_FAILED : state === 'queuefailed' ? PREVIEW_HOME_QUEUE_FAILED : state === 'noholes' ? PREVIEW_HOME_LEGS_NO_HOLES : state === 'unranked' ? PREVIEW_HOME_LEGS_UNRANKED : state === 'totalsonly' ? PREVIEW_HOME_TOTALS_ONLY : state === 'oneday' ? PREVIEW_HOME_ONE_DAY : state === 'realshape' ? PREVIEW_HOME_REAL_SHAPE : state === 'early' ? PREVIEW_HOME_EARLY : PREVIEW_HOME}
            now={PREVIEW_HOME_NOW}
            // &plan=none | open | draft | published | updated | done | failed | unavailable: Today's plan (RD-002). A new team has no
            // practice today and a failed page fails the plan too, unless &plan= says otherwise.
            practice={previewHomePractice(plan ?? (state === 'empty' || state === 'noevents' ? 'none' : state === 'failed' ? 'failed' : undefined))}
            practiceAt={HOME_PLAN_NOW}
            offline={state === 'offline'}
            // &live=busy | one | many | finished | event | failed: the Live now card (P-6), off unless asked for.
            live={live ? previewLive(live) : undefined}
          />
        ),
    },
    'home-player': {
      path: '/golf/dashboard',
      node:
        state === 'loading' ? (
          <HomeSkeleton />
        ) : state === 'noteam' ? (
          <PlayerHomeNoTeam />
        ) : (
          <PlayerHome
            data={(previewShsHome(state)) ?? (state === 'stress' ? rewriteDeep(PREVIEW_PLAYER_HOME, longNames) : state === 'empty' ? PREVIEW_PLAYER_HOME_EMPTY : state === 'failed' ? PREVIEW_PLAYER_HOME_FAILED : state === 'noevents' ? PREVIEW_PLAYER_HOME_NO_EVENTS : state === 'norounds' || state === 'eventsonly' ? PREVIEW_PLAYER_HOME_NO_ROUNDS : PREVIEW_PLAYER_HOME)}
            now={PREVIEW_HOME_NOW}
            practice={previewPlayerHomePractice(plan ?? (state === 'empty' || state === 'noevents' ? 'none' : state === 'failed' ? 'failed' : undefined))}
            practiceAt={HOME_PLAN_NOW}
            offline={state === 'offline'}
            // &live=practice | qualifier | stale | none: the player's own live card (P-6), off unless asked for.
            live={previewOwn(live)?.live}
            playerId={previewOwn(live)?.playerId}
          />
        ),
    },
    'home-parts': {
      path: '/golf/dashboard',
      node: <PreviewHomeParts state={state} plan={plan} viewer={viewerParam ?? view} />,
    },
    hub: {
      path: '/golf/dashboard/team-hub',
      node: state === 'loading' ? <HubSkeleton tab={parseHubTab(tab, 'coach')} /> : state === 'noteam' ? <HubNoTeam coach /> : <PreviewHub data={state === 'empty' ? PREVIEW_HUB_COACH_EMPTY : state === 'failed' ? PREVIEW_HUB_COACH_FAILED : state === 'partial' ? PREVIEW_HUB_COACH_PARTIAL : state === 'one' ? PREVIEW_HUB_COACH_ONE : state === 'roundsfail' ? PREVIEW_HUB_COACH_ROUNDSFAIL : state === 'long' ? PREVIEW_HUB_COACH_LONG : PREVIEW_HUB_COACH} state={state} tab={tab} />,
    },
    'hub-player': {
      path: '/golf/dashboard/team-hub',
      node: state === 'loading' ? <HubSkeleton tab={parseHubTab(tab, 'player')} /> : state === 'noteam' ? <HubNoTeam coach={false} /> : <PreviewHub data={state === 'empty' ? PREVIEW_HUB_PLAYER_EMPTY : state === 'failed' ? PREVIEW_HUB_PLAYER_FAILED : state === 'partial' ? PREVIEW_HUB_PLAYER_PARTIAL : state === 'one' ? PREVIEW_HUB_PLAYER_ONE : state === 'roundsfail' ? PREVIEW_HUB_PLAYER_ROUNDSFAIL : state === 'long' ? PREVIEW_HUB_PLAYER_LONG : PREVIEW_HUB_PLAYER} state={state} tab={tab} />,
    },
    rounds: {
      path: '/golf/dashboard/rounds',
      node: state === 'loading' ? (
        <RoundsSkeleton />
      ) : (
        <PreviewRounds
          state={state}
          data={
            {
              idle: PREVIEW_ROUNDS_IDLE,
              many: PREVIEW_ROUNDS_MANY,
              empty: PREVIEW_ROUNDS_EMPTY,
              noseason: PREVIEW_ROUNDS_NO_SEASON,
              failed: PREVIEW_ROUNDS_FAILED,
              'unfinished-failed': PREVIEW_ROUNDS_UNFINISHED_FAILED,
              unscored: PREVIEW_ROUNDS_UNSCORED,
              'holes-failed': PREVIEW_ROUNDS_HOLES_FAILED,
              unchecked: PREVIEW_ROUNDS_UNCHECKED,
              'many-failed': PREVIEW_ROUNDS_MANY_FAILED,
            }[state ?? ''] ?? PREVIEW_ROUNDS
          }
          refreshed={state === 'stale' ? PREVIEW_ROUNDS_REFRESH_FAILED : undefined}
        />
      ),
    },
    setup: {
      path: '/golf/dashboard/rounds/new',
      node: <PreviewSetup key={state ?? ''} state={state} />,
    },
    track: {
      path: '/golf/dashboard/rounds/new',
      node: <PreviewTracking key={state ?? ''} state={state} />,
    },
    classes: {
      path: '/golf/dashboard/classes',
      node:
        state === 'loading' ? (
          <ClassesSkeleton />
        ) : state === 'noteam' ? (
          <ClassesNoTeam />
        ) : (
          <PreviewClasses
            state={state}
            data={{ long: PREVIEW_CLASSES_LONG, clear: PREVIEW_CLASSES_CLEAR, empty: PREVIEW_CLASSES_EMPTY, failed: PREVIEW_CLASSES_FAILED, partial: PREVIEW_CLASSES_PARTIAL, mixed: PREVIEW_CLASSES_MIXED }[state ?? ''] ?? PREVIEW_CLASSES}
          />
        ),
    },
    'course-history': {
      path: '/golf/dashboard/rounds/course/n-pine%20hollow%20golf%20club',
      node:
        state === 'loading' ? (
          <CourseHistorySkeleton />
        ) : state === 'failed' ? (
          <CourseLoadFailed />
        ) : state === 'coach' ? (
          <CoursePage history={PREVIEW_COURSE_HISTORY_COACH} playerName="Jonah Okafor" playerId="jonah" initialHole={null} />
        ) : (
          <CoursePage history={state === 'one' ? PREVIEW_COURSE_HISTORY_ONE : state === 'long' ? PREVIEW_COURSE_HISTORY_LONG : state === 'holes-failed' ? PREVIEW_COURSE_HISTORY_HOLES_FAILED : state === 'few-holes' ? PREVIEW_COURSE_HISTORY_FEW_HOLES : PREVIEW_COURSE_HISTORY} playerName={null} playerId={null} initialHole={null} />
        ),
    },
    'round-recover': {
      path: '/golf/dashboard/rounds/recover',
      node: state === 'loading' ? <RoundRecoverSkeleton /> : <PreviewRoundRecover key={state ?? 'many'} state={state} />,
    },
    round: {
      path: `/golf/dashboard/rounds/${PREVIEW_REVIEW.id}`,
      node: state === 'loading' ? (
        <RoundReviewSkeleton />
      ) : state === 'failed' ? (
        <ReviewLoadFailed />
      ) : state === 'notfound' ? (
        <RoundNotFound coach={(await searchParams as { from?: string }).from === 'rounds'} />
      ) : (
        <RoundReview
          fromRounds={(await searchParams as { from?: string }).from === 'rounds'}
          review={
            { coach: PREVIEW_REVIEW_COACH, coachnoted: PREVIEW_REVIEW_COACH_NOTED, playernoted: PREVIEW_REVIEW_PLAYER_NOTED, notefailed: PREVIEW_REVIEW_NOTE_FAILED, noshots: PREVIEW_REVIEW_NO_SHOTS, noholes: PREVIEW_REVIEW_NO_HOLES, total: PREVIEW_REVIEW_TOTAL_ONLY, holebyhole: PREVIEW_REVIEW_HOLE_BY_HOLE, nosg: PREVIEW_REVIEW_NO_SG, debrief: PREVIEW_REVIEW_DEBRIEF, 'debrief-thin': PREVIEW_REVIEW_DEBRIEF_THIN, 'details-missing': PREVIEW_REVIEW_DETAILS_MISSING, 'tour-failed': PREVIEW_REVIEW_TOUR_FAILED, 'history-failed': PREVIEW_REVIEW_HISTORY_FAILED, history: PREVIEW_REVIEW_HISTORY, onehole: PREVIEW_REVIEW_ONE_HOLE, nine: PREVIEW_REVIEW_NINE, norecap: PREVIEW_REVIEW_NO_RECAP, unlinked: PREVIEW_REVIEW_UNLINKED, former: PREVIEW_REVIEW_FORMER, corrections: PREVIEW_REVIEW_CORRECTIONS, stress: PREVIEW_REVIEW_STRESS }[state ?? ''] ?? PREVIEW_REVIEW
          }
          typeEdit={state === 'corrections' ? PREVIEW_REVIEW_TYPE_EDIT : undefined}
        />
      ),
    },
    'team-rounds': {
      path: '/golf/dashboard/rounds',
      node:
        state === 'loading' ? (
          <TeamRoundsSkeleton />
        ) : (
          <PreviewTeamRounds
            data={previewTeamRounds(state)}
            live={state === 'live' ? PREVIEW_TEAM_ROUNDS_LIVE : undefined}
            liveNow={state === 'live' ? PREVIEW_TEAM_LIVE_NOW : undefined}
            stale={state === 'stale'}
            player={previewTeamPlayer(state, (await searchParams as { player?: string }).player)}
            state={state}
            view={view}
          />
        ),
    },
    live: {
      path: '/golf/dashboard/live',
      node: <LiveView initial={previewLive(state)} denied={state === 'denied'} frozen now={PREVIEW_LIVE_NOW} qualifierNames={PREVIEW_LIVE_QUALIFIERS} quiet={PREVIEW_LIVE_QUIET} />,
    },
    'whats-new': {
      path: '/golf/dashboard/whats-new',
      node: state === 'loading' ? <WhatsNewSkeleton /> : <WhatsNew data={{ empty: PREVIEW_WHATS_NEW_EMPTY, failed: PREVIEW_WHATS_NEW_FAILED, truncated: PREVIEW_WHATS_NEW_TRUNCATED, partial: PREVIEW_WHATS_NEW_PARTIAL, noteam: PREVIEW_WHATS_NEW_NO_TEAM }[state ?? ''] ?? PREVIEW_WHATS_NEW} />,
    },
    roster: {
      path: '/golf/dashboard/roster',
      node:
        state === 'loading' ? (
          <RosterSkeleton />
        ) : (
          <Roster
            data={
              state === 'early'
                ? PREVIEW_ROSTER_EARLY
                : state === 'long'
                  ? PREVIEW_ROSTER_LONG
                  : state === 'big'
                    ? PREVIEW_ROSTER_BIG
                    : state === 'norequests'
                      ? PREVIEW_ROSTER_NO_REQUESTS
                      : state === 'onerequest'
                        ? PREVIEW_ROSTER_ONE_REQUEST
                        : state === undefined
                          ? PREVIEW_ROSTER_CRH
                          : state === 'empty'
                ? PREVIEW_ROSTER_EMPTY
                : state === 'failed'
                  ? PREVIEW_ROSTER_FAILED
                  : state === 'partial'
                    ? PREVIEW_ROSTER_PARTIAL
                    : state === 'availability'
                      ? PREVIEW_ROSTER_AVAILABILITY
                      : state === 'helm-failed'
                        ? PREVIEW_ROSTER_HELM_FAILED
                        : state === 'helm-off'
                          ? PREVIEW_ROSTER_HELM_OFF
                          : state === 'invite-email'
                            ? PREVIEW_ROSTER_EMAIL_INVITES
                            : PREVIEW_ROSTER
            }
          />
        ),
    },
    'roster-player': {
      path: '/golf/dashboard/roster',
      node:
        state === 'loading' ? (
          <RosterSkeleton />
        ) : state === 'noteam' ? (
          <RosterNoTeam viewer="player" reason="waiting" />
        ) : (
          <TeamRoster data={state === 'empty' ? PREVIEW_PLAYER_ROSTER_EMPTY : state === 'failed' ? PREVIEW_PLAYER_ROSTER_FAILED : PREVIEW_PLAYER_ROSTER} />
        ),
    },
    stats: {
      path: '/golf/dashboard/stats',
      node:
        state === 'loading' ? (
          <StatsSkeletonFor profile={false} ledger={ledgerParam === '1'} />
        ) : state === 'noteam' ? (
          <StatsNoTeam coach />
        ) : state === 'empty' ? (
          <StatsTeam data={{ ...PREVIEW_TEAM_STATS, roundCount: 0, grid: [], players: [], putting: null, bests: [], filterOptions: { ...PREVIEW_TEAM_STATS.filterOptions, rounds: [], total: 0, courses: [] } }} />
        ) : state === 'failed' ? (
          <StatsTeam data={{ ...PREVIEW_TEAM_STATS, roundsError: true }} />
        ) : state === 'partial' ? (
          <StatsTeam data={{ ...PREVIEW_TEAM_STATS, cacheError: true, puttsError: true, figures: PREVIEW_TEAM_STATS.figures.map((f) => (f.label === 'Scoring average' ? f : { ...f, value: null, delta: null })) }} />
        ) : state === 'filtered' ? (
          <StatsTeam data={PREVIEW_TEAM_FILTERED} />
        ) : state === 'nomatch' ? (
          <StatsTeam data={PREVIEW_TEAM_NOMATCH} />
        ) : state === 'earlyfilter' ? (
          <StatsTeam data={PREVIEW_TEAM_EARLY_FILTER} />
        ) : state === 'nines' ? (
          <StatsTeam data={PREVIEW_TEAM_NINES} />
        ) : state === 'last20' ? (
          <StatsTeam data={PREVIEW_TEAM_LAST20} />
        ) : state === 'totalsonly' ? (
          <StatsTeam data={PREVIEW_TEAM_TOTALS} />
        ) : state === 'demo' ? (
          <StatsTeam data={PREVIEW_TEAM_DEMO} />
        ) : state === 'crash' ? (
          // Malformed sections, so every SectionBoundary (CH-4204 to CH-4208) catches and reports once.
          <StatsTeam data={{ ...PREVIEW_TEAM_STATS, figures: null as never, players: null as never, legWeeks: null as never, putting: { putts: 1, bands: null as never }, bests: null as never }} />
        ) : ledgerParam === '1' ? (
          // Preview only: the Strokes ledger as clubhouse_team_stats_ledger would show it (the flag stays off in every environment).
          <StatsTeam data={state === 'noevents' ? { ...PREVIEW_TEAM_LEDGER, events: [], nextEvent: null, eventsError: true } : state === 'noshots' ? PREVIEW_TEAM_LEDGER_NO_SHOTS : PREVIEW_TEAM_LEDGER} ledger />
        ) : (
          <StatsTeam data={PREVIEW_TEAM_STATS} />
        ),
    },
    player: {
      path: '/golf/dashboard/stats',
      node:
        state === 'failed' ? (
          <StatsPlayer data={{ ...PREVIEW_PLAYER, roundsError: true, statsError: true, devError: true }} coachId="preview-coach" />
        ) : state === 'loading' ? (
          <StatsSkeletonFor profile />
        ) : state === 'denied' ? (
          // The coach's shell frames this screen, so the coach's words; the player's own are `denied-self`.
          <NotOnTeam coach />
        ) : state === 'denied-self' ? (
          <NotOnTeam coach={false} />
        ) : previewShsPlayer(state) ? (
          <StatsPlayer data={previewShsPlayer(state)!} coachId={null} initialTab={tab} />
        ) : state === 'totalsonly' ? (
          <StatsPlayer data={PREVIEW_PLAYER_TOTALS} coachId="preview-coach" />
        ) : state === 'filtered' ? (
          <StatsPlayer data={PREVIEW_PLAYER_FILTERED} coachId="preview-coach" />
        ) : state === 'nomatch' ? (
          <StatsPlayer data={PREVIEW_PLAYER_NOMATCH} coachId="preview-coach" />
        ) : state === 'nines' ? (
          <StatsPlayer data={PREVIEW_PLAYER_NINES} coachId="preview-coach" />
        ) : state === 'loops' ? (
          <StatsPlayer data={PREVIEW_PLAYER_LOOPS} coachId="preview-coach" />
        ) : state === 'loops-self' ? (
          <StatsPlayer data={PREVIEW_PLAYER_LOOPS_SELF} coachId={null} />
        ) : (
          <StatsPlayer
            data={state === 'early' || state === 'one' ? PREVIEW_PLAYER_EARLY : state === 'self' ? PREVIEW_PLAYER_SHS_SELF : PREVIEW_PLAYER_SHS}
            coachId={state === 'self' ? null : 'preview-coach'}
            initialTab={tab}
            reads={state === 'readsoff' ? { status: 'off' } : state === 'readsfailed' ? PREVIEW_READS_FAILED : state === 'self' ? PREVIEW_SELF_READS : PREVIEW_PLAYER_READS}
          />
        ),
    },
    calendar: {
      path: '/golf/dashboard/calendar',
      node:
        state === 'loading' ? (
          <CalendarSkeleton view={calView} />
        ) : state === 'noteam' ? (
          <CalendarNoTeam coach />
        ) : (
          <Calendar
            frozen
            initialEvent={event}
            initialNew={isNew === '1'}
            data={{
              ...(state === 'empty' ? PREVIEW_CALENDAR_EMPTY : state === 'firstrun' ? PREVIEW_CALENDAR_FIRST : state === 'failed' ? PREVIEW_CALENDAR_FAILED : state === 'partial' ? PREVIEW_CALENDAR_PARTIAL : state === 'planfailed' ? PREVIEW_CALENDAR_PLAN_FAILED : state === 'dense' ? PREVIEW_CALENDAR_DENSE : PREVIEW_CALENDAR), range: { from: '2026-08-01', to: '2027-02-28' },
              view: calView,
              anchor: date ?? (state === 'dense' ? PREVIEW_CALENDAR_DENSE.anchor : PREVIEW_CALENDAR.anchor),
            }}
          />
        ),
    },
    'calendar-player': {
      path: '/golf/dashboard/calendar',
      node: state === 'loading' ? <CalendarSkeleton view={calView} /> : state === 'noteam' ? <CalendarNoTeam coach={false} /> : <Calendar frozen initialEvent={event} data={{ ...PREVIEW_CALENDAR_PLAYER, range: { from: '2026-08-01', to: '2027-02-28' }, ...(state === 'empty' ? { events: [] } : state === 'failed' ? { events: [], eventsError: true } : state === 'partial' ? { rsvpError: true, classesError: true } : {}), view: calView, anchor: date ?? PREVIEW_CALENDAR.anchor }} />,
    },
    messages: {
      path: '/golf/dashboard/messages',
      node: state === 'loading-route' ? <MessagesSkeleton /> : state === 'noteam' ? <MessagesNoTeam coach /> : <PreviewMessages state={state} view={view} play={play} />,
    },
    settings: {
      path: '/golf/dashboard/settings',
      node: state === 'loading' ? <SettingsSkeleton /> : <PreviewSettings state={state} section={section} />,
    },
    qualifiers: {
      path: '/golf/dashboard/qualifiers',
      node: state === 'loading' ? <QualifiersSkeleton /> : state === 'notfound' ? <QualifierNotFound /> : <QualifiersList data={qList('coach')} />,
    },
    'qualifiers-player': {
      path: '/golf/dashboard/qualifiers',
      node: state === 'loading' ? <QualifiersSkeleton /> : <QualifiersList data={qList('player')} />,
    },
    qualifier: {
      path: '/golf/dashboard/qualifiers/00000000-0000-4000-8000-0000000000a1',
      node: state === 'loading' || state === 'v2-loading' ? <QualifierDetailSkeleton boardV2 /> : <PreviewQualifierDetail data={qDetail('coach')} state={state} seenHint={qSeenHint} />,
    },
    'qualifier-player': {
      path: '/golf/dashboard/qualifiers/00000000-0000-4000-8000-0000000000a1',
      node: <PreviewQualifierDetail data={qDetail('player')} state={state} />,
    },
    'qualifier-new': {
      path: '/golf/dashboard/qualifiers/new',
      node: state === 'loading' ? <QualifierFormSkeleton /> : state === 'coachonly' ? <QualifierCoachOnly view="new" /> : <PreviewQualifierForm data={qForm(false)} state={state} />,
    },
    'qualifier-edit': {
      path: '/golf/dashboard/qualifiers/00000000-0000-4000-8000-0000000000a1/edit',
      node: state === 'loading' ? <QualifierFormSkeleton /> : <PreviewQualifierForm data={qForm(true)} state={state} />,
    },
    'qualifier-selection': {
      path: '/golf/dashboard/qualifiers/00000000-0000-4000-8000-0000000000a1/selection',
      node: state === 'loading' ? <QualifierSelectionSkeleton /> : state === 'failed' ? <QualifierSelectionFailed /> : state === 'coachonly' ? <QualifierCoachOnly view="selection" id="00000000-0000-4000-8000-0000000000a1" /> : <PreviewQualifierSelection data={previewSelection(q === 'picking' || q === 'picked' || q === 'selected' ? q : 'standings')} state={state} />,
    },
    'messages-player': {
      path: '/golf/dashboard/messages',
      // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
      node: <PreviewMessages state={state} role="player" />,
    },
    'coachhelm-player-file': {
      path: '/golf/dashboard/coachhelm',
      node: <PreviewCoachHelmPlayerFile state={state} viewer={viewerParam ?? view} lens={(await searchParams as { lens?: string }).lens ?? section} at={q} />,
    },
    'coachhelm-read': {
      path: '/golf/dashboard/coachhelm',
      node: <PreviewCoachHelmRead state={state} viewer={viewerParam ?? view} q={q} />,
    },
    'coachhelm-team': {
      path: '/golf/dashboard/coachhelm',
      node: <PreviewCoachHelmTeam state={state} station={station} open={openParam} read={readParam} all={allParam === '1'} />,
    },
    recruiting: {
      path: '/golf/dashboard/recruiting',
      node:
        state === 'loading' ? (
          <RecruitingSkeleton />
        ) : state === 'noteam' ? (
          <RecruitingNoTeam />
        ) : (
          <PreviewRecruiting
            state={state}
            data={state === 'empty' ? PREVIEW_RECRUITING_EMPTY : state === 'failed' ? PREVIEW_RECRUITING_FAILED : PREVIEW_RECRUITING}
            initial={
              {
                nomatch: { query: 'Tampa', stage: 'offered' as const, openId: 'p-owen' },
                sparse: { openId: 'p-owen', detail: true },
                detail: { openId: 'p-mason', detail: true },
                add: { form: 'add' as const },
                edit: { openId: 'p-mason', detail: true, form: 'edit' as const },
                delete: { openId: 'p-mason', detail: true, asking: true },
              }[state ?? ''] ?? {}
            }
          />
        ),
    },
    // What a player really gets (owner, 2026-11-11): Your week, and Standing or the Deep dive for ?view=. The older player board is retired.
    'coachhelm-player': {
      path: '/golf/dashboard/coachhelm',
      node:
        view === 'standing' || view === 'deep-dive' || view === 'profile' ? (
          <PreviewCoachHelmViews view={view} state={state} insight={q} />
        ) : (
          <PreviewCoachHelmPlayerFile state={state} viewer="player" />
        ),
    },
    'coachhelm-ask': {
      path: '/golf/dashboard/coachhelm',
      node: <PreviewAsk state={state} kind={q} />,
    },
    // Every capability of the chat as its card, in every state (docs/clubhouse/coachhelm-chat-v3/CAPABILITIES.md): ?task=create_trip&state=held&density=compact&variant=…&play=1|undo
    'coachhelm-capabilities': {
      path: '/golf/dashboard/coachhelm',
      node: <PreviewChatCapabilities task={(await searchParams as { task?: string }).task} density={(await searchParams as { density?: string }).density} variant={(await searchParams as { variant?: string }).variant} state={state} play={play} />,
    },
    'coachhelm-practice-home': {
      path: '/golf/dashboard/practice',
      node: state === 'failed' ? practiceFailed('Practice') : state === 'off' ? PRACTICE_OFF : state === 'noteam' ? PRACTICE_NO_TEAM : <PreviewPracticeHome state={state} />,
    },
    'coachhelm-practice-library': {
      path: '/golf/dashboard/practice/drills',
      node: state === 'failed' ? practiceFailed(({ drill: 'This drill', groups: 'Groups', templates: 'Templates' } as Record<string, string>)[tab ?? ''] ?? 'Drills') : state === 'off' ? PRACTICE_OFF : <PreviewPracticeLibrary tab={tab} state={state} />,
    },
    'coachhelm-practice-builder': {
      path: '/golf/dashboard/practice/plan/preview/edit',
      // The route's didn't-load page is `notloaded`; state === 'failed' is the package's failed save, which the builder draws itself.
      node: state === 'notloaded' ? practiceFailed('This plan') : <PreviewPracticeBuilder state={state} />,
    },
    'coachhelm-practice-insights': {
      path: '/golf/dashboard/practice/insights',
      node: state === 'error' ? practiceFailed('Insights') : <PreviewPracticeInsights state={state} />,
    },
    'coachhelm-practice-format': {
      path: '/golf/dashboard/practice/format',
      node: <PreviewPracticeFormat state={state} />,
    },
    // A player opens their plan at the same address a coach does (routes/practice.tsx); `/player/practice/…` is no
    // route, so the shell fell back to Home's bar and breadcrumb over the Practice page.
    'coachhelm-practice-player': {
      path: '/golf/dashboard/practice/plan/preview',
      node: <PreviewPracticePlayer state={state} />,
    },
    'coachhelm-practice-print': {
      path: '/golf/dashboard/practice/print/preview',
      node: <PreviewPracticePrint state={state} />,
    },
    'coachhelm-practice-run': {
      path: '/golf/dashboard/practice/plan/preview',
      node: <PreviewPracticeRun state={state} serverNow={Date.now()} />,
    },
    'coachhelm-practice-followup': {
      path: state === 'home' || state === 'home-done' ? '/golf/dashboard/practice' : '/golf/dashboard/practice/plan/preview',
      node: <PreviewPracticeFollowUp state={state} />,
    },
    'coachhelm-practice-thread': {
      path: '/golf/dashboard/coachhelm',
      node: <PreviewPracticeThread state={state} />,
    },
    'coachhelm-practice-plan': {
      // The plan page is Practice's (routes/practice.tsx); only its card is drawn in Ask.
      path: state === 'card' || state === 'stress' ? '/golf/dashboard/coachhelm' : '/golf/dashboard/practice/plan/preview',
      node: <PreviewPracticePlan state={state} copy={(await searchParams as { copy?: string }).copy === 'player' ? 'player' : 'coach'} />,
    },
    // The chart grammar (fixtures-ask-charts.ts): ?chart=scorers|jonah_sg|eli_trend|putting_bands|top_four|starters_sg|jonah_sofia
    'coachhelm-ask-charts': {
      path: '/golf/dashboard/coachhelm',
      node: <div data-ch-ak-ready="1" style={{ display: 'contents' }}><PreviewAsk messages={askChartMessages((await searchParams as { chart?: string }).chart) ?? undefined} /></div>,
    },
    'coachhelm-ask-v2': {
      path: '/golf/dashboard/coachhelm',
      node: <PreviewAskV2 id={(await searchParams as { id?: string }).id} state={state} kind={q} scene={(await searchParams as { scene?: string }).scene} stage={(await searchParams as { stage?: string }).stage} viewer={(await searchParams as { viewer?: string }).viewer} />,
    },
    'coachhelm-views': {
      path: '/golf/dashboard/coachhelm',
      node: <PreviewCoachHelmViews view={view} state={state} insight={q} />,
    },
    'coachhelm-coach-player': {
      path: '/golf/dashboard/coachhelm',
      node: <PreviewCoachHelmCoachPlayer view={view} state={state} insight={q} />,
    },
    'coachhelm-track': {
      path: '/golf/dashboard/coachhelm',
      node:
        state === 'loading' ? (
          <TrackRecordSkeleton />
        ) : state === 'failed' ? (
          <TrackRecord load={{ status: 'failed' }} />
        ) : state === 'off' ? (
          <TrackRecord load={{ status: 'off', reason: 'We are pausing AI insights until after the spring qualifier' }} />
        ) : (
          <TrackRecord load={trackLoad({ early: PREVIEW_TRACK_RECORD_EARLY, empty: PREVIEW_TRACK_RECORD_EMPTY, unavailable: PREVIEW_TRACK_RECORD_UNAVAILABLE }[state ?? ''] ?? PREVIEW_TRACK_RECORD)} />
        ),
    },
    'coachhelm-brief': {
      path: '/golf/dashboard/coachhelm',
      node:
        state === 'loading' ? (
          <MondayBriefSkeleton />
        ) : state === 'failed' ? (
          <MondayBrief load={{ status: 'failed' }} />
        ) : state === 'off' ? (
          <MondayBrief load={{ status: 'off', reason: 'We are pausing AI insights until after the spring qualifier' }} />
        ) : (
          <MondayBrief load={{ status: 'ready', data: state === 'empty' ? PREVIEW_MONDAY_BRIEF_EMPTY : PREVIEW_MONDAY_BRIEF }} />
        ),
    },
  };
  // P016 Tournaments: every view from one fixture per ?state= (preview/PreviewTournaments.tsx).
  for (const [id, path] of Object.entries(TOUR_PREVIEW_PATHS)) screens[id] = { path, node: <PreviewTournaments screen={id} state={state} event={event} tab={tab} view={view} /> };
  const entry = screens[screen];
  if (!entry) notFound();
  const who = previewViewer(screen, state, { viewer: viewerParam ?? view, copy: (await searchParams as { copy?: string }).copy });
  const viewer = who === 'theo' ? { ...PREVIEW_PLAYER_USER, name: 'Theo Marchetti' } : who === 'jonah' ? { ...PREVIEW_PLAYER_USER, name: 'Jonah Okafor' } : PREVIEW_COACH;
  const user = teams === '2' && viewer.role === 'coach' ? { ...viewer, coachTeams: [{ id: 'preview-team', name: 'Varsity', gender: 'mens' }, { id: 'preview-team-w', name: 'Varsity Women', gender: 'womens' }], canSwitchTeams: true } : viewer;

  return (
    <PreviewBell state={bell} rich role={viewer.role === 'player' ? 'player' : 'coach'}>
      {/* The phone hint from the request, as the dashboard layout passes it, so a phone's first paint is the phone layout. */}
      <ChPhoneHintProvider phone={await phoneHint()}>
      {/* The device's clock from the request's cookie, as the live shell mounts it, so Settings › Time format works here. */}
      <ChClockProvider clock={await clockHint()}>
      <ClubhouseFrame
        userData={screen === 'coachhelm-player' || screen === 'coachhelm-views' ? { ...PREVIEW_PLAYER_USER, name: 'Jonah Okafor' } : user}
        // &round=1: the player has a round in progress (P001-C1: the dock's Resume accessory, the sidebar's card).
        shell={{ ...PREVIEW_SHELL, ...(round ? { roundInProgress: PREVIEW_ROUND_IN_PROGRESS } : {}), ...(qc ? { askAvailable: true } : {}), sectionMenu: { extra: previewMenuExtra(viewer.role === 'player' ? 'player' : 'coach') }, teamSchool: CAST_TEAM.name }}
        pathname={entry.path}
        // The preview's own query, as the live shell hands the frame the address's: `&section=` and a coach's `&player=` decide the phone bar (CH-1402).
        search={new URLSearchParams(Object.entries(await searchParams).filter((kv): kv is [string, string] => typeof kv[1] === 'string')).toString()}
        forceRebuilt
        // ?at=18:30 holds the global light at that time in the fixture team's zone (P001-A1).
        lightAt={previewLightTime(at, PREVIEW_SHELL.timezone)}
      >
        <HeroToneProvider tone={heroTone}>{entry.node}</HeroToneProvider>
        {/* &ask=push: the iPhone app's push ask, open (CH-1911). */}
        {ask === 'push' && <PreviewPushAsk role={user.role} />}
      </ClubhouseFrame>
      </ChClockProvider>
      </ChPhoneHintProvider>
    </PreviewBell>
  );
}
