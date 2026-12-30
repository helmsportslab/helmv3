# Clubhouse changes

## 2026-12-23 — A photo glide's timer is safe once its page is gone

`lib/share-morph.ts`: the timer that forgets an unused photo glide checks that
there is still a page before it touches one. Nothing on any screen changes. In
the unit tests the page can be closed before the timer fires, and that failed a
whole run by chance.
