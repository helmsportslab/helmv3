# Thread: swipe a message to reply

- On a phone, drag a message right, as in iOS Messages. It follows the
  finger to 60 px, then gives like a rubber band; a reply icon fades in
  beside it, and a `threshold` tick plays as the reply arms. Let go armed,
  the reply starts quoting that message, as the menu's Reply does.
- Dragged left past the same mark it still shows the thread's times.
- A drag that drifts more than 24 px up or down is the thread's scroll, and
  the left 20 px edge stays Back's. Once the drag is sideways it claims the
  finger: the long press gives up (`SWIPE_CLAIM_EVENT`), pull to refresh
  stays off, and the tap it ends on does not count toward double-tap Like.
- A cancelled touch springs home and replies to nothing.
- Reply stays in the message's menu, the way by VoiceOver and keyboard.
- Reduce Motion and Animations off: the bubble does not travel; the icon
  still shows when the reply is armed, and the swipe still replies.

Code: `thread/bubble-swipe.ts`, `overlays/bubble-actions.tsx`
(useLongPress), `thread/Bubble.tsx` (the icon), the reply rules in
`lib/gesture-rules.ts`, `messages.css`.
Verification: `thread/__tests__/bubble-swipe.test.tsx`,
`lib/__tests__/reply-swipe-rules.test.ts`, `__tests__/messages.test.tsx`,
Playwright WebKit at 402x874.

Review fixes: a hold that has opened the message's actions owns the finger,
so dragging on and letting go never also replies or shows the times. A
swipe whose closing click never came no longer eats the next tap.
