# Quick sheet composer growth reads its motion tokens from the Clubhouse root

Follow-up to RD-006, PR 4.

- `shell/quick-chat/composer-grow.ts`: the field's height ease read
  `--ch-dur-keyboard-ios` and `--ch-ease-keyboard` from `<html>`, but they are
  defined on `[data-ui='clubhouse']`, so in the app the duration was empty and
  the ease never ran. It now reads them from the field's Clubhouse root.
