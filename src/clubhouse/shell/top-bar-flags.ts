import type { ChTopBarFlags } from '../data/shell';

/**
 * The preview's local override for the top bar package's flags (docs/clubhouse/top-bar IMPLEMENTATION-BRIEF, "Preview
 * checks use a local override, not the registry"): `?topbar=team` turns part A on in /clubhouse-preview only. The live
 * dashboard reads the registry (isFlagEnabled) and never this.
 */
export function previewTopBarFlags(param: string | undefined): ChTopBarFlags | undefined {
  if (!param) return undefined;
  const on = new Set(param.split(',').map((p) => p.trim()));
  const all = on.has('all');
  return { teamSwitcher: all || on.has('team'), phoneGroups: all || on.has('phone'), glassSearch: all || on.has('search'), glassBell: all || on.has('bell') };
}
