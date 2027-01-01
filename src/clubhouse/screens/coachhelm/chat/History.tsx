'use client';

import type { ReactNode } from 'react';
import { Ellipsis, Pencil, Trash2 } from 'lucide-react';
import { AskChats, AskCompose, AskSide } from './ask-icons';
import Link from 'next/link';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CHAT_TITLE_MAX } from '../../../data/coachhelm-chat-manage';
import { filterConversations, groupConversations, type ChAskConversation } from '../../../data/coachhelm-chat-shape';
import { useDialogLifetime } from '../../../lib/dialog-lifetime';
import { useSheetDrag } from '../../../lib/sheet-drag';
import { useSheetBack } from '../../../lib/sheet-back';
import { Icon } from '../../../ui/Icon';
import { Menu } from '../../../ui/Menu';
import { RefreshNotice } from '../../../ui/RefreshNotice';
import { SearchField } from '../../../ui/SearchField';
import { Tooltip } from '../../../ui/Tooltip';
import { useAskKept } from './drafts';
import { COACHHELM_HREF } from './SubTabs';
import { Input } from '../../../ui/Input';
import { MarkedTitle, SwipeRow, whenLabel } from './HistoryA';
import { useChClock } from '../../../lib/use-clock';

export interface AskHistoryProps {
  conversations: { list: ChAskConversation[]; error: boolean };
  /** The open conversation, marked `aria-current`. */
  openId: string | null;
  nowIso: string;
  timezone: string;
  /** New chat: a fresh thread, no server trip. */
  onNew: () => void;
  /** A reply is on its way: New chat waits for it (GAP-H-08), and its keys are inert. */
  newWaits?: boolean;
  /** A conversation was chosen (closes the phone drawer). */
  onNavigate?: () => void;
  /**
   * Open a conversation in place: the page's own switch (`useViewSwitch`), so the row takes the selected look on the tap and the chat
   * dims until the next one lands. A plain tap goes through it; a modified one (a new tab) is still the link.
   */
  onOpen?: (id: string) => void;
  /** Ask v2's tone and "CoachHelm knows", under the list. */
  footer?: ReactNode;
  /** Rename a chat (C2): the row becomes its name, in place, until Enter or a tap away saves it and Esc leaves it. */
  onRename?: (id: string, title: string) => void;
  /** Delete a chat (C2): it leaves the list at once, behind an Undo. */
  onDelete?: (id: string) => void;
  /** The chat that is answering right now: its Delete waits, dimmed, and says why (review of #2723, item 3). */
  deleteWaits?: string | null;
}

/** Where focus goes once the list has changed under it: a renamed row's Options, the row after a deleted one, or the search (New chat, when the list is empty and has no search). */
type FocusAfter = { to: 'options' | 'row'; id: string } | { to: 'search' } | null;

/** A chat's name, edited in its own row: Enter or leaving the field saves it, Esc puts the old name back. */
function RenameField({ title, onDone }: { title: string; onDone: (next: string | null) => void }) {
  const done = useRef(false);
  const finish = (next: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(next);
  };
  return (
    <Input
      kind="text"
      className="ch-ask-hist__rename"
      aria-label="Chat name"
      defaultValue={title}
      maxLength={CHAT_TITLE_MAX}
      enterKeyHint="done"
      // Focus follows the coach's own Rename pick, so the field is where they are already looking.
      // eslint-disable-next-line jsx-a11y/no-autofocus
      autoFocus
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          finish(e.currentTarget.value);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          finish(null);
        }
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  );
}

/** The address of a saved conversation. */
export function conversationHref(id: string): string {
  return `${COACHHELM_HREF.ask}&c=${id}`;
}

/**
 * The chats: a search, then Today, This week and Earlier, each row a real link (so it opens in a new tab and the
 * open one is `aria-current`). A failed read is its own notice with Try again, never "No chats yet".
 */
function HistoryList({ conversations, openId, nowIso, timezone, onNavigate, onOpen, onRename, onDelete, deleteWaits }: AskHistoryProps) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const clock = useChClock();
  // Focus is never dropped on the page (review of #2723, item 2): a rename hands it back to that row's Options, and a delete moves
  // it to the next row (the one before it at the end), or to the search when no chat is left. It lands once the list has redrawn.
  const scroll = useRef<HTMLDivElement>(null);
  const focusAfter = useRef<FocusAfter>(null);
  useLayoutEffect(() => {
    const want = focusAfter.current;
    const box = scroll.current;
    if (!want || !box) return;
    const el =
      want.to === 'search'
        ? (box.parentElement?.querySelector<HTMLElement>('.ch-ask-hist__search input') ?? box.parentElement?.querySelector<HTMLElement>('[data-ch-newchat]'))
        : box.querySelector<HTMLElement>(`[data-chat="${CSS.escape(want.id)}"] ${want.to === 'options' ? '.ch-ask-hist__more' : '.ch-ask-hist__row'}`);
    if (!el) return;
    focusAfter.current = null;
    el.focus();
  });
  // The search comes back when the coach returns to the page (owner rule 8), restored after mount (`drafts.ts`).
  const [q, setQ] = useAskKept<string>('askHistorySearch', '');
  const groups = useMemo(() => groupConversations(filterConversations(conversations.list, q), nowIso, timezone), [conversations.list, q, nowIso, timezone]);

  if (conversations.error) {
    return <RefreshNotice code="CH-13222" title="Your chats didn’t load" body="Nothing is lost. Your past chats are still saved; try again in a moment." />;
  }
  if (conversations.list.length === 0) {
    // New chat is said once, by the key above (owner's review, 21 Dec 2026). When the last chat goes the search goes with it, so
    // focus takes that key.
    return (
      <div ref={scroll} className="ch-ask-hist__empty" data-ch-code="CH-13323">
        <span className="ch-ask-hist__emptyic" aria-hidden="true">
          <Icon icon={AskChats} size={22} />
        </span>
        <b>No chats yet</b>
        <span>Ask your first question and it will be kept here.</span>
      </div>
    );
  }
  return (
    <>
      <SearchField label="Search chats" placeholder="Search chats" value={q} onChange={setQ} className="ch-ask-hist__search" />
      <div ref={scroll} className="ch-ask-hist__scroll">
        {groups.length === 0 ? (
          <p className="ch-ask-hist__nomatch" data-ch-code="CH-13324">
            No chats match “{q.trim()}”.
          </p>
        ) : (
          groups.map((g) => (
            <section key={g.key} aria-label={g.label}>
              <h3 className="ch-ask-hist__group">{g.label}</h3>
              <ul>
                {g.items.map((c) => {
                  const on = c.id === openId;
                  if (renaming === c.id && onRename) {
                    return (
                      <li key={c.id} className="ch-ask-hist__item is-renaming">
                        <RenameField
                          title={c.title}
                          onDone={(next) => {
                            focusAfter.current = { to: 'options', id: c.id };
                            setRenaming(null);
                            if (next !== null) onRename(c.id, next);
                          }}
                        />
                      </li>
                    );
                  }
                  const askDelete = () => {
                    const ids = groups.flatMap((gr) => gr.items.map((it) => it.id));
                    const at = ids.indexOf(c.id);
                    const next = ids[at + 1] ?? ids[at - 1];
                    focusAfter.current = next ? { to: 'row', id: next } : { to: 'search' };
                    onDelete?.(c.id);
                  };
                  const inner = (
                    <>
                      <Link data-ctl="CTL-P013-026"
                        href={conversationHref(c.id)}
                        className={'ch-ask-hist__row' + (on ? ' is-on' : '')}
                        aria-current={on ? 'page' : undefined}
                        data-ch-code={on ? 'CH-13823' : undefined}
                        onClick={(e) => {
                          onNavigate?.();
                          if (!onOpen || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                          e.preventDefault();
                          onOpen(c.id);
                        }}
                      >
                        <>
                            {on && <span className="ch-aka-hist__open" aria-hidden="true" />}
                            <span className="ch-aka-hist__t">
                              <MarkedTitle title={c.title} query={q} />
                            </span>
                            <time className="ch-aka-hist__when ch-num" dateTime={c.updatedAt}>
                              {whenLabel(c.updatedAt, nowIso, timezone, clock)}
                            </time>
                          </>
                      </Link>
                      {(onRename || onDelete) && (
                        <Menu
                          label={`${c.title}: options`}
                          className="ch-ask-menu"
                          width={200}
                          items={[
                            ...(onRename ? [{ label: 'Rename', icon: Pencil, onSelect: () => setRenaming(c.id) }] : []),
                            ...(onDelete
                              ? [
                                  deleteWaits === c.id
                                    ? { label: 'Delete', icon: Trash2, disabled: true, caption: 'Stop the answer first.' }
                                    : { label: 'Delete', icon: Trash2, danger: true, feel: 'warning' as const, onSelect: askDelete },
                                ]
                              : []),
                          ]}
                          trigger={(t) => (
                            <button data-ctl="CTL-P013-303" type="button" className="ch-ask-hist__more" aria-label={`Options for ${c.title}`} {...t}>
                              <Icon icon={Ellipsis} size={18} />
                            </button>
                          )}
                        />
                      )}
                    </>
                  );
                  return (
                    <li key={c.id} className="ch-ask-hist__item is-a" data-chat={c.id}>
                      <SwipeRow label={c.title} onRename={onRename ? () => setRenaming(c.id) : undefined} onDelete={onDelete ? askDelete : undefined} deleteWaits={deleteWaits === c.id}>
                          {inner}
                        </SwipeRow>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
    </>
  );
}

/**
 * The standing History panel (desktop, 280px): the team's name, Hide chats, New chat, then the list. It stays mounted
 * while collapsed, and a collapsed panel is inert. Its column switches at once (layout never animates); shown again, the
 * panel fades in with its content sliding from the edge, and hidden it goes at once (CH-13620, coachhelm-ask.css).
 */
export function HistoryPanel(props: AskHistoryProps & { open: boolean; onHide: () => void; heading: string }) {
  const { open, onHide, heading, onNew, newWaits } = props;
  return (
    <aside className={'ch-ask-hist' + (open ? '' : ' is-closed')} aria-label="Chats" inert={!open || undefined} data-ch-code="CH-13820">
      <div className="ch-ask-hist__head">
        <b>{heading}</b>
        <Tooltip>
          <button data-ctl="CTL-P013-027" type="button" className="ch-ask-hist__iconbtn" aria-label="Hide chats" onClick={onHide}>
            <Icon icon={AskSide} size={18} />
          </button>
        </Tooltip>
      </div>
      <button data-ctl="CTL-P013-028" type="button" className="ch-ask-hist__new" data-ch-newchat aria-disabled={newWaits || undefined} onClick={onNew}>
        <Icon icon={AskCompose} size={17} />
        New chat
      </button>
      <HistoryList {...props} />
      {props.footer}
    </aside>
  );
}

/**
 * The phone's History: a tall bottom sheet on the native dialog (focus trap, Esc, and the backdrop for free; RD-010). It
 * closes on the scrim, on Esc or Back, on a drag or flick down (back to rest when let go sooner), and on choosing a chat (CH-13621, CH-13822).
 * Reduced motion draws it without the slide and without the drag.
 */
export function HistoryDrawer(props: AskHistoryProps & { open: boolean; onClose: () => void }) {
  const { open, onClose, onNew, newWaits } = props;
  // The title takes focus as it opens, as a Modal's does: on the first focusable (New chat) WebKit drew a focus ring and its
  // tooltip on a tap-opened drawer, the tip pinned over the search field mid-slide (iPhone WebKit, 12 Nov).
  const { ref, reduced, retainContent } = useDialogLifetime(open, { direction: 'bottom', surfaceSelector: '.ch-ask-hist', focusSelector: '.ch-ask-hist__title' });
  const aside = useRef<HTMLElement>(null);
  const drag = useSheetDrag(aside, onClose, { reduced });
  useSheetBack(open, onClose);

  return (
    // The click is the scrim's dismiss; the keyboard path is Esc, which <dialog> reports through onCancel.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog data-ctl="CTL-P013-029"
      ref={ref}
      className="ch-ask-drawer"
      // Opened with showModal (dialog-lifetime.ts): focus is held inside and Esc closes it. Modal and named by its title,
      // outright (audit 2026-12-02, finding 7).
      aria-modal="true"
      aria-labelledby="ch-ask-drawer-title"
      data-ch-code="CH-13822"
      onCancel={(e) => {
        // Escape in a pop-up opened from this one comes up React's tree and is not for this one (ui/Modal.tsx).
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {retainContent(open && (
        // The dialog is named by its title; a second "Chats" on the panel inside it was said twice (review of #2723, item 5).
        <aside ref={aside} className="ch-ask-hist is-drawer">
          {/* Dragged by its grabber and head; the list under them scrolls. */}
          <div data-ctl="CTL-P013-030" className="ch-ask-hist__drag" onPointerDown={drag.onPointerDown}>
          <div className="ch-grab" aria-hidden="true" />
          <div className="ch-ask-hist__head">
            <h2 id="ch-ask-drawer-title" className="ch-ask-hist__title" tabIndex={-1}>
              Chats
            </h2>
            <Tooltip>
              <button data-ctl="CTL-P013-031"
                type="button"
                className="ch-ask-hist__iconbtn is-accent"
                data-ch-newchat
                aria-label="New chat"
                aria-disabled={newWaits || undefined}
                onClick={() => {
                  if (newWaits) return;
                  onNew();
                  onClose();
                }}
              >
                <Icon icon={AskCompose} size={21} />
              </button>
            </Tooltip>
          </div>
          </div>
          <HistoryList {...props} onNavigate={onClose} />
        </aside>
      ))}
    </dialog>
  );
}
