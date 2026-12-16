# Gestures, part two: hole swipe, swipe to reply, native share

- `lib/tab-swipe.ts`: `onTurn` may return `false` to say the turn did
  not happen yet, for example when a question about unsaved input comes
  first. The panel springs home with no tick. A swipe's closing click is
  swallowed only in the task it arrives in, so a swipe that ends without
  a click never eats the next tap. Round tracking's hole swipe uses it.
- `lib/gesture-rules.ts`: the swipe-to-reply numbers. A bubble dragged
  right past the reply mark arms the reply, with a `threshold` tick;
  beyond the mark it gives like a rubber band. Dragged left, it shows the
  thread's times, as it did before.
- `lib/native-share.ts`: `chShareOrCopy` opens the iPhone share sheet
  where there is one and copies the link where there is not.
  `useCanShare` tells a screen which it will get. Settings' invite links,
  the roster's copy and coach onboarding use it.
