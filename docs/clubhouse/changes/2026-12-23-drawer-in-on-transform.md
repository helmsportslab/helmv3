# Shared: the leading-edge drawer opens on transform

## 2026-12-23 — Closing a half-open drawer starts from half open

- `ch-drawer-in` (`src/clubhouse/styles/motion.css`) now moves `transform`, as
  its exit does. It moved `translate`, so closing Ask's chat history while it
  was still opening jumped to fully open first (CH-C13).
