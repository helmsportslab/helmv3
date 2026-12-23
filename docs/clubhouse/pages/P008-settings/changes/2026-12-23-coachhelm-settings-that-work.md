# CoachHelm settings: only the ones that do something (settings-29)

- Before, the page saved eighteen settings that nothing read: the priority
  order, five alert kinds and their three thresholds, how alerts arrive, and
  three dashboard switches. A coach could set them all and see no change.
- Now the page has on or off (team and your dashboards), how sure CoachHelm must
  be (sensitivity, minimum confidence, minimum rounds), how far back it looks,
  and brief or detailed notes. Phone and desktop show the same settings.
- The columns and what coaches saved in them stay as they are; nothing is
  deleted.
- CH-8606 (moving a priority) is retired with the list.
- `coachhelm-settings-read.test.ts` fails when the page offers a setting nothing
  reads.
