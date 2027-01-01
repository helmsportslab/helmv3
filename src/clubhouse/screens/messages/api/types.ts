import type { ChConvFilter, ChConv, ChMsg, ChReaction, ChReactionKey, ChAttachment, ChMember, ChFile, ChPerson, ChSearchHit, ChSearchPage, ChMute, ChAnnouncement, ChAnnouncementDetail, ChReceipts } from '../model';
import type { OlderMessages } from '@/hooks/golf/use-older-messages';
import type { ChPins } from '../pinned';
import type { ChClock } from '../../../lib/clock-cookie';
import type { ChThreadClassDay } from '../class-thread';
import type { ChPollsApi } from '../polls';
import type { ChReportReason, ChVisibility } from '../safety';
import type { ChNextEvent, ChNextFor, ChPlayerForm } from '../../../data/thread-context';

export interface ChPendingAttachmentSend {
  id: string;
  text: string;
  replyToId: string | null;
  filenames: string[];
}

export interface ChAttachmentRecovery {
  text: string;
  files: File[];
  replyToId?: string | null;
  queuedText: string;
  queuedFiles: File[];
  resumed?: ChPendingAttachmentSend | null;
}

/** Who can be added to the open group, and whether the coach may share the last 25 messages with them. */
export interface ChAddCandidates {
  people: ChMember[];
  mayShareLast: boolean;
}

export interface ChMessagesApi {
  /** Set once by a handoff from Ask: the phone's back key returns there, the one time (W-MSG-16). */
  leaveToAsk?: () => void;
  /** The design fixture's starting filter (`view=unread`). */
  designFilter?: ChConvFilter;
  /** Redesign only: who is typing in the open thread, one bubble each. */
  typingUserIds?: string[];
  /** Redesign only: this device's pins (pinned.ts; account-wide with 11h). */
  pins?: ChPins;
  /** Redesign only: who is typing in each conversation on screen (use-typing-by-conversation.ts). */
  typingByConv?: ReadonlyMap<string, string[]>;
  viewer: { userId: string; role: "coach" | "player"; name: string };
  /** Coaches by golf_coaches.id, for an announcement's signature (P007-A1). */
  signers?: Record<string, { name: string; title: string }>;
  timeZone: string;
  /** The device's clock for message times; a test's partial api leaves it out and times read in 12 hours. */
  clock?: ChClock;
  now: string;
  teamName: string | null;
  /** The team the page is on: a kept announcement draft belongs to it. A test's partial api leaves it out and keeps none. */
  teamId?: string | null;

  convs: ChConv[];
  convsLoading: boolean;
  convsError: boolean;
  refetchConvs: () => void;

  /**
   * Unsent drafts by conversation id, kept by the container so switching
   * threads never loses what was written (P007 71202). Cleared when a send lands.
   */
  drafts: Map<string, string>;
  /** Unknown attachment attempts survive leaving/reopening a conversation in this mounted session. */
  attachmentRecovery?: Map<string, ChAttachmentRecovery>;
  loadPendingAttachmentSend?: () => Promise<ChPendingAttachmentSend | null>;
  retryPendingAttachmentSend?: () => Promise<boolean | "partial" | "unknown">;

  selectedId: string | null;
  select: (id: string | null) => void;

  msgs: ChMsg[];
  msgsLoading: boolean;
  msgsError: boolean;
  /** The thread's refresh failed while an earlier copy is shown (CH-7216). */
  msgsStale?: boolean;
  refetchMsgs: () => void;
  /** What a message said before each edit (item 38), newest first; null when it couldn't be read. */
  editHistory?: (messageId: string) => Promise<Array<{ text: string; at: string }> | null>;
  /** What is above the messages loaded (messages-01): pages of older ones as the reader scrolls up. */
  older?: OlderMessages;
  /** Go to a message of the open conversation, reading back to it when it isn't loaded. */
  goToMessage?: (id: string) => void;
  typing: boolean;
  onTyping: (on: boolean) => void;
  /**
   * `notifyAnyway` is the coach's choice to interrupt (P-10); the composer offers it only in a later step, with class holds.
   * `"queued"`: offline, the text waits in the outbox and sends itself when the signal returns (MSG-1).
   */
  send: (text: string, replyToId?: string | null, sendOptions?: { notifyAnyway?: boolean }) => Promise<boolean | "queued">;
  sendFiles: (text: string, files: File[], replyToId?: string | null, sendOptions?: { notifyAnyway?: boolean }) => Promise<boolean | "partial" | "unknown">;
  retry: (id: string) => void;
  discard: (id: string) => void;
  /** MSG-1: Send now on a message waiting for signal (offline it is refused, CH-1903). */
  sendWaiting?: () => void;
  edit: (id: string, text: string) => Promise<boolean>;
  remove: (id: string) => Promise<boolean>;

  reactions: Map<string, ChReaction[]>;
  react: (messageId: string, key: ChReactionKey, active: boolean) => void;
  attachments: (messageId: string) => Promise<ChAttachment[] | null>;

  members: ChMember[] | null;
  membersError: boolean;
  retryMembers: () => void;
  leave: () => Promise<boolean>;
  /**
   * Hides a conversation from the viewer's own inbox (CH-7025 when it fails): the open one's details, or any row's
   * menu and the phone's trailing swipe (owner decision 14). Null until the database supports it.
   */
  deleteConversation: ((conversationId: string) => Promise<boolean>) | null;
  /** The open group's creator only: who on the team isn't in it yet, and adding one (D-47). */
  addCandidates: () => Promise<ChAddCandidates | null>;
  /** `shareLast`: they can read the last 25 messages too. Without it they start from now. */
  addMember: (userId: string, name: string, shareLast: boolean) => Promise<boolean>;
  /**
   * The open group's creator only, never on their own row (removeGolfGroupMember, as Fairway's group details allow):
   * after a confirm (CH-7504) the row leaves at once and comes back if the server refuses (CH-7024). Absent in the
   * preview.
   */
  removeMember?: (userId: string, name: string) => Promise<boolean>;
  /** The open group (item 37): any coach in it renames it; its maker hands it to another coach. Absent until the database can. */
  renameGroup?: (title: string) => Promise<boolean>;
  handOverGroup?: (userId: string, name: string) => Promise<boolean>;
  /** The open group's maker only (item 39): who left it by leaving the team. Absent in the preview. */
  departed?: (conversationId: string) => Promise<string[]>;
  /** The open conversation's shared files, newest first (D-48). */
  files: (conversationId: string) => Promise<ChFile[] | null>;
  /** The viewer's own golf_players.id, for a player's next events. */
  viewerPlayerId?: string | null;
  /** A player's finished rounds for a coach's Details (data/thread-context.ts); null when they didn't load. */
  playerForm?: (playerId: string) => Promise<ChPlayerForm | null>;
  /** What is next on a player's or the team's calendar; null when it didn't load. */
  nextEvents?: (who: ChNextFor) => Promise<ChNextEvent[] | null>;

  /**
   * P-10 class awareness, a coach only: the team's class day for the thread's class line. Absent (or null) when the
   * flag is off, the viewer is a player, or the migrations are not applied: the header is then exactly as before.
   */
  classDay?: ChThreadClassDay | null;

  directory: ChPerson[];
  directoryError: boolean;
  retryDirectory: () => void;
  startDirect: (userId: string) => Promise<boolean>;
  createGroup: (userIds: string[], title: string) => Promise<boolean>;
  /** A prefilled message (prefill.ts) waiting for New message: who it's to (user ids), the draft and the group's name. */
  prefill?: { to: string[]; draft: string; title: string } | null;
  clearPrefill?: () => void;

  /** A page of messages that hold the words, newest first; one conversation's only when it is named. Null when it didn't load. */
  searchMessages: (q: string, page?: { conversationId?: string; offset?: number }) => Promise<ChSearchPage | null>;
  openHit: (hit: ChSearchHit) => void;
  /** A search hit the open thread should go to (useFocusMessage); the end-anchor is paused while it is set. */
  focusMessageId?: string | null;
  /** The hit the thread came to, marked for a moment (FOUND_FOR_MS). */
  foundMessageId?: string | null;
  /** The thread came to the hit (its id), or gave up on one outside the loaded history (null). */
  messageFocused?: (id: string | null) => void;

  mute: ChMute | null;
  muteError: boolean;
  retryMute: () => void;
  setMute: (muted: boolean, hours: number | null) => Promise<boolean>;
  /** Any conversation's mute, read when a row's Mute sheet opens (owner decision 14); null when it didn't load. */
  muteOf: (conversationId: string) => Promise<ChMute | null>;
  /** Mutes or unmutes any conversation by id, from a row's menu; the open one's `mute` follows. */
  muteConversation: (conversationId: string, muted: boolean, hours: number | null) => Promise<boolean>;
  /**
   * A row's Mark as read / Mark as unread (owner decision 14). Read clears the server's count (markGolfMessagesAsRead);
   * unread is saved on the account (use-marked-unread.ts), cleared when the conversation is read.
   */
  setRead: (conversationId: string, read: boolean) => Promise<boolean>;

  announcements: ChAnnouncement[];
  /**
   * The inbox waits on the first announcements read: only while it has no conversations to draw, so "no conversations"
   * never shows as the first run before the announcements answer. With conversations, they draw at once and the
   * announcements, folded under them, wait in their own section (`annPending`, GAP-S-11).
   */
  annLoading?: boolean;
  /** The first announcements read hasn't answered: their section draws its own wait. */
  annPending?: boolean;
  /** …and it has been out for 4 seconds: the section says "Still loading…" (CH-7490) until it answers or gives up. */
  annSlow?: boolean;
  annError: boolean;
  refetchAnns: () => void;
  selectedAnnId: string | null;
  selectAnn: (id: string | null) => void;
  announcementDetail: (id: string) => Promise<ChAnnouncementDetail | null>;
  /**
   * A signed link to an announcement's attached document (getPreviewUrl), asked for at the tap; `url: null` when it
   * can't be had (`noContent`: the document has no stored file). Absent in the preview, which opens its fixture's `url`.
   */
  openAnnouncementDocument?: (documentId: string) => Promise<{ url: string | null; noContent?: boolean }>;
  acknowledge: (id: string) => Promise<boolean>;
  completeTask: (announcementId: string, taskId: string) => Promise<boolean>;
  createAnnouncement: (a: {
    title: string;
    body: string;
    urgent: boolean;
    ack: boolean;
  }) => Promise<boolean>;
  /** Polls in group threads (P-2): the votes, voting, sending and closing. Absent where polls aren't offered. */
  polls?: ChPollsApi;
  /** Seen by (P-1): the open conversation's read map. Absent in a fixture or where receipts aren't drawn. */
  receipts?: ChReceipts;
  /**
   * App Store 1.2: report, block and (a coach) remove someone else's message. Absent in a fixture; `available` is false
   * until the database has the tables, and the menus then offer none of it.
   */
  safety?: ChSafetyApi;
}

export interface ChSafetyApi {
  available: boolean;
  /** Whether the viewer's own list is known: until it is `ready`, nobody else's words show outside the thread either. */
  status: 'loading' | 'ready' | 'failed';
  /** The viewer is a coach: they may remove a message in their team's conversations (the database checks again). */
  canRemove: boolean;
  isBlocked: (userId: string) => boolean;
  /** What the viewer sees of a message (safety.ts): a blocked coach's post in the Team Channel is covered, not hidden. */
  visibility: (m: { id: string; senderId: string; mine: boolean }, conv: { channel?: boolean }) => ChVisibility;
  /** Shows one covered message, for this visit. */
  showCovered: (messageId: string) => void;
  /** Sends the report and hides the message for the viewer at once. */
  report: (messageId: string, reason: ChReportReason, note: string) => Promise<boolean>;
  block: (userId: string, name: string) => Promise<boolean>;
  unblock: (userId: string, name: string) => Promise<boolean>;
  removeAsCoach: (messageId: string) => Promise<boolean>;
}
