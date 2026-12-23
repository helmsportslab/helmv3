<!-- markdownlint-disable MD013 -->
# Storybook: every screen by route

Status: living. A workshop that shows each screen of the app under its real route, drawn by the app's own components,
styles and fonts over sample data. It is not deployed and is not part of the Next build.

## Use it

```bash
npm run storybook         # http://127.0.0.1:6006
npm run storybook:build   # static copy in storybook-static/ (gitignored)
npm run storybook:check   # fails when a screen has no story
```

The sidebar is grouped by section, then route. Each story carries a "Sample data" label with its route and source file.
These are not production screenshots. Never present one as such.

## Where things live

| Path | What it holds |
| --- | --- |
| `scripts/storybook/routes.mjs` | Reads the routes from `src/app` |
| `scripts/storybook/stories.mjs` | Turns routes into stories, and is the check |
| `scripts/storybook/sample-data.mjs` | Builds the sample rows from the repository's own seeds |
| `.storybook/screens/clubhouse.mjs` | Clubhouse: which preview screens and states belong to which route |
| `.storybook/screens/others.mjs` | Everything else: who opens the page, what fills a `[param]` |
| `.storybook/lib/`, `.storybook/stubs/` | The sample database, the signed-in person, and browser stand-ins for server modules |
| `.storybook/.generated/` | Story files written at build time. Gitignored, never edit |

## Add a screen

Add the page under `src/app` as usual. If `npm run storybook:check` names it, add a line to
`.storybook/screens/clubhouse.mjs` (Clubhouse) or `.storybook/screens/others.mjs` (the rest). The same check runs as a unit
test, `scripts/storybook/__tests__/every-screen-has-a-story.test.mjs`.

After changing `sample-data.mjs`, build once with `STORYBOOK_FRESH_DATA=1`.

## Limits

- Pages that only redirect have no story.
- Database functions answer from `.storybook/lib/rpc.ts`. One that is missing there answers nothing, so the page shows its
  own unavailable or empty state. `/admin/golf` is the main case, and its story name says so.
- Recruiting is switched off in `src/lib/baseball/product-modules.ts`. Its stories switch it on, and their names say so.
