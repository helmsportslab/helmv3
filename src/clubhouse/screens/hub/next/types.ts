/**
 * What TeamHub hands its "Next up" tab bodies. TeamHub keeps every piece of state, write
 * and sheet; the bodies only draw and call back, so the flag changes the look and nothing the page does.
 */
import type { ChHubAnnouncement, ChHubFile, ChHubRsvp, ChHubTask, ChHubTrip, ChHubUpdate, ChRsvp, ChTeamHub } from '../../../data/hub';
import type { ChHubTab } from '../../../lib/hub-tabs';
import type { ServerResult } from '../../../lib/use-action';
import type { QueueItem, TaskFigures } from '../hub-summary';
import type { ChHubAttachments } from '../parts';

export interface HubNextProps {
  data: ChTeamHub;
  tab: ChHubTab;
  phone: boolean;
  /** Two or more reads failed: the page notice carries the one Try again. */
  covered: boolean;
  go: (t: ChHubTab) => void;
  /** False for the tab the page opened on (drawn in place, no first-paint stagger); true once another tab was shown. */
  rise: boolean;
  /** Nothing in any card the page draws (SPEC 3.5). */
  nothing: boolean;

  anns: ChHubAnnouncement[];
  featured: ChHubAnnouncement | null;
  isAcked: (a: ChHubAnnouncement) => boolean;
  ackPending: (a: ChHubAnnouncement) => boolean;
  onAck: (a: ChHubAnnouncement) => Promise<ServerResult>;
  onCompose?: () => void;
  onEditPost?: (a: ChHubAnnouncement) => void;
  onDeletePost?: (a: ChHubAnnouncement) => void;
  attachments?: ChHubAttachments;

  tasks: ChTeamHub['tasks'];
  figures: TaskFigures | null;
  taskDone: (t: ChHubTask) => boolean;
  taskPending: (t: ChHubTask) => boolean;
  onToggle: (t: ChHubTask, nextDone: boolean) => Promise<ServerResult>;
  onAssign?: () => void;
  onDeleteTask?: (t: ChHubTask) => void;
  taskToFocus: string | null;
  /** The post Home's card opened: Announcements opens on it. */
  postToFocus: string | null;
  onTaskFocused: () => void;
  taskGone: boolean;

  tripRows: ChHubTrip[];
  upcoming: ChHubTrip[];
  tripToFocus: string | null;
  onTripFocused: () => void;
  /** Opens Travel on this trip (Home's Itinerary: the trip its card shows, not Travel's default). */
  openTrip: (id: string) => void;
  /** Opens Announcements on this post, in full. */
  openPost: (id: string) => void;
  /** Opens Tasks on this task (a queue row's title). */
  openTask: (id: string) => void;
  tripGone: boolean;
  /** The post a link named isn't among those listed (CH-10392). */
  postGone: boolean;
  onPlanTrip?: () => void;
  onEditTrip?: (t: ChHubTrip) => void;
  /** Opens the trip's own list of players. */
  onEditTravelers?: (t: ChHubTrip) => void;
  onDeleteTrip?: (t: ChHubTrip) => void;

  replies: ReadonlyMap<string, ChRsvp>;
  replyPending: (r: ChHubRsvp) => boolean;
  onReply: (r: ChHubRsvp, answer: 'accepted') => Promise<ServerResult>;
  /** A player's queue: what loaded as owed (hub-summary queueOf). Null for a coach. */
  queue: { items: QueueItem[]; left: number; /** The post card above still waits for this player's Got it. */ postAbove: boolean } | null;

  docs: ChTeamHub['documents'];
  opening: string | null;
  uploading: boolean;
  onOpen: (f: ChHubFile) => void;
  onUpload: (files: File[]) => void;
  onDeleteFile?: (f: ChHubFile) => void;
  /** A coach's changes to a file: its name, its folder (`folder` is the one it is listed under), who can open it, the file itself. */
  onRenameFile?: (f: ChHubFile) => void;
  onMoveFile?: (f: ChHubFile, folder: string) => void;
  onFileReaders?: (f: ChHubFile, playersCanOpen: boolean) => void;
  onReplaceFile?: (f: ChHubFile, next: File) => void;
  docsPicker: { current: (() => void) | null };

  readUpdates: ReadonlySet<string>;
  onOpenUpdate: (n: ChHubUpdate) => void;
}
