<!-- markdownlint-disable MD013 -->

# Parts the mix missed (RD-011, G2-C2-V2-A2)

His words, Dec 23, 3:15 PM: "Any components you missed in the design need to be noted and thought out by the packager"

How this list was made: I compared the class names in every screen and shared part file with the mix's styles. 244 of 655 files are not named directly. Many still pick up the look from the shared color settings, and some draw nothing. Each one needs a decision (picks it up, small edit, or needs its own drawing). Don't leave one in the old style by default. Anything else found while building joins this list.

## Start with these

1. **Shared parts used everywhere:** Badge, Checkbox, ChoiceGroup, Switch, Menu, ContextMenu, FormSheet, ConfirmAction, Toast, Tooltip, NoData, Retry, Spinner, SwipeRow, ScoreMark, Avatar, GroupList.
2. **Tables:** `ui/DataTable` (`ch-dt__*`) and `ui/Nine` (`ch-nine`) take the same quiet heads and figures as the chart cards. First rules are at the end of charts.css, not checked on a screen.
3. **Parts that set their own colors locally**, so a shared color change won't reach them: `.ch-ask` (coachhelm-ask.css:1108), `.ch-qf` (qualifiers.css:3688), `.ch-hl` (coachhelm.css:1235), `.ch-rs` (roster.css:1471). Remove the local values.
4. **Known hand edits:** calendar event rows and day panel, qualifier leaderboard sheet and lifted tiles, team rounds number block, practice day tiles, player drill card, the phone setup row "Open qualifier" (slightly wider than the cards beside it).
5. **Whole screens never tried with the mix:** sign in, join and welcome; onboarding; qualifier edit, selection and player view; player calendar; CoachHelm player file, reading, capabilities, practice format, print, run, follow-up, thread, plan and answer views; every pop-up and sheet.
6. **States not drawn in the mix:** loading, empty, error, offline and permission states of each part above.

CoachHelm Ask home has its own pick and is not on this list. Its answer tables and charts are.

## Every file, by area

### ui (38)

Abbr, Avatar, Badge, ChartTable, ChartText, Checkbox, ChoiceGroup, ClassStatusLine, ConfirmAction, ContextMenu, CrhLine, CrhSkelCard, EmptyShape, ExportButton, FormLine, FormSheet, GroupList, HelmGlyph, HelmMark, IconSwap, LargeTitle, Menu, NativeGlass, NoData, Peek, Retry, ScoreMark, ScrollPager, SerifText, Spinner, StatTerm, Swap, SwipeRow, Switch, Toast, Tooltip, Truncate, WasValue

### screens/coachhelm (33)

Allowance, AnswerCard, AskBack, BallMark, CoachHelmHead, CoachMark, Composer, DigestCard, EarlierMessages, FactsPanelA, FollowUps, HistoryA, HoleMotion, Huddle, PlanFormat, PlanIntake, PlanSheetSkeleton, PlayerHelmTabs, PrintPlan, Proposals, Prose, Rating, States, StationControl, SubTabs, SwitchFrame, SwitchStrip, TeamHole, Thread, TurnNotice, actions, registry, table

### screens/messages (30)

AckCard, Attachments, BubbleBody, BubbleHoverBar, BubbleReceipt, Composer, ComposerPlusV2, ConvPreview, ConvRow, GlassMenu, GroupClassLine, MessageText, MessagesNoTeam, MessagesPhone, MessagesScreen, MessagesSkeleton, MessagesView, MsSheet, NewMessagePane, NotifyAnyway, PhoneThread, PinTile, SendState, ThreadClassSection, ThreadClassSub, TypingMini, TypingRows, conv-ui, hold-lift, sheet-rows

### shell (29)

AccountSheet, BellSheet, BellViewSwitch, BootPaintCue, BootSkeleton, BrandWord, ClubhouseRouteError, CoachHelmConsent, CoachHelmGlyph, CommandLayer, DeepLinks, DemoTour, GlassSearch, Keys, LinkPending, NavPlate, NotFound, NotRebuilt, OfflineBanner, PhoneScreen, QuickChatProvider, QuickChatThread, RailTip, RouteFrame, ShortcutsSheet, SplashHide, TeamSwitch, TypeScaleScript, light

### screens/auth (19)

AuthFrame, AuthKey, AuthNotice, CoachPending, CodeField, DemoEntry, GateFrame, GateLoading, GolfScene, JoinCode, JoinTeam, ResetPassword, SceneLayers, SceneMount, SignIn, SkyScript, StaffInvite, Welcome, WelcomeStage

### screens/rounds (18)

CourseLink, CourseLoadFailed, CourseNudge, CourseView, HoleReview, LiveShareField, LiveShareSheet, QualifierRoundSheet, RecordChips, RecoveryDialog, ReloadBanner, ReviewLoadFailed, RoundRuntime, RoundTypeSheet, SaveAsPracticeSheet, TeamRoundsSkeleton, parts, sheets

### screens/stats (11)

BestCard, DeskPane, LedgerDesk, LedgerPhone, LedgerSkeleton, LedgerTrend, ProposalAnswer, RoundsExtra, TeamTrendChart, WindowSwitch, shs-motion

### screens/settings (9)

AccountPhone, BlockedPeople, Golf, GolfPhone, LiveRounds, Notifications, NotificationsPhone, Preferences, sheets

### screens/practice (7)

AddBlock, CoachPlanPage, PracticeLoading, PracticeSheet, PrintDiagram, TimePopover, TimeSheet

### screens/qualifiers (7)

CoursePicker, LiveOnCourse, RankSlot, RulesText, SkeletonCoachActions, SkeletonListParts, streamed

### screens/calendar (6)

CalendarFirstRun, CalendarNoTeam, WeekFigure, drag-popovers, editor-tournament, live-events

### screens/home (6)

Brief, ClassHomeLine, HomeSpanSwitch, UpNextAccept, UpNextSlot, UpNextUnaccepted

### screens/hub (6)

HubNext, HubSkeletonTop, TeamHub, TravelerClasses, cards, trip-travelers

### screens/tournaments (6)

Review, ScopeControls, Timeline, TourNotice, TourWash, TournamentsLoading

### screens/onboard (5)

CoachSteps, MemberCard, Onboard, Rail, Steps

### live (4)

FreshnessChip, HoleBeads, LiveAnnouncer, MomentumLine

### screens/classes (4)

ClassStatusPanel, ClassesNoTeam, ClassesSkeleton, InClassSheet

### screens/roster (3)

InviteByEmail, RosterRequests, RosterStatus

### screens/recruiting (2)

RecruitingNoTeam, RecruitingView

### screens/live (1)

LiveViewPhone
