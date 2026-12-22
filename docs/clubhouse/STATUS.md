# Clubhouse status

Clubhouse is GolfHelm's only coach and player UI, for every team, since November 15, 2026. It has no feature flag and no
older version behind it. This page holds no figures that go stale: each question below is a command or a list that is
always current.

| Question | Where |
| --- | --- |
| What is live, and what is merged but not deployed? | `npm run release:status` |
| What is broken or missing? | GitHub issues labelled `clubhouse`, grouped in the tracking issue #2870 |
| What is being worked on? | open pull requests: `gh pr list` |
| How should a screen look and behave? | the page's folder in [`pages/`](pages/), then [`DESIGN_RULES.md`](DESIGN_RULES.md) |
| What changed on a page, and when? | the `changes/` folder beside that page's docs; changes to shared pieces are in [`changes/`](changes/) |
| Every state, error and message (CH- codes) | [`catalog/`](catalog/) and `config/clubhouse/bridge-contracts.json` |
| Every button and action | `config/clubhouse/pages/` |
| Which build gates did a screen pass? | [`PROGRESS.md`](PROGRESS.md), checked by `npm run clubhouse:check` |
| Which database change waits, and why? | `npm run db:status` |
| Features built but held back | [`held/features/`](held/features/) |
| Old Fairway addresses that still work | `src/clubhouse/routes/alias.ts` |
| Audits and plans | [`AUDITS.md`](AUDITS.md) |
| How to build a page | [`README.md`](README.md); phone: [`MOBILE.md`](MOBILE.md) |

- **Undo a release:** promote the previous production deployment (`docs/setup/DEPLOY.md`), or revert the change.
- **A deleted Fairway file:** the tag `archive/fairway-2026-11-15` has them all.
- **Code map and history in one page:** [`ORIENTATION.md`](ORIENTATION.md).
- **The build logs that used to be here** (releases, the work queue, decision numbers):
  [`docs/archive/clubhouse-2026-12/`](../archive/clubhouse-2026-12/README.md).
