# Home: events carry their last day

- `data/home.ts`: each phone Home event now carries `lastDate`, its team-local
  last day (the same as `date` for a one-day event), so the section menu can
  show a multi-day all-day event or a trip across its real days. Nothing on
  Home itself changes.
