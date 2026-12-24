/**
 * Known failures, one per `screen|width|theme|check`, each marked with the bug that owns it. A marked test must fail: when a
 * lane fixes the bug the test passes, Playwright reports that as red, and that lane's PR removes the line. Never add a line to
 * go green; a new failure is a bug to fix.
 */
export const KNOWN: Record<string, string> = {
  'file-long|1440|dark|card-escape': 'CVP-9',
  'file-long|1440|light|card-escape': 'CVP-9',
  'file-long|390|dark|card-escape': 'CVP-9',
  'file-long|390|light|card-escape': 'CVP-9',
  'file-player|1440|dark|card-escape': 'CVP-9',
  'file-player|1440|light|card-escape': 'CVP-9',
  'file-player|390|dark|card-escape': 'CVP-9',
  'file-player|390|light|card-escape': 'CVP-9',
  'file|1440|dark|card-escape': 'CVP-9',
  'file|1440|light|card-escape': 'CVP-9',
  'file|390|dark|card-escape': 'CVP-9',
  'file|390|light|card-escape': 'CVP-9',
  'messages-stress|390|dark|card-escape': 'MSG-2',
  'messages-stress|390|dark|page-edge': 'MOB-MSG-13',
  'messages-stress|390|dark|row-inset': 'MOB-MSG-13',
  'messages-stress|390|dark|tap-target': 'MSG-13',
  'messages-stress|390|light|card-escape': 'MSG-2',
  'messages-stress|390|light|page-edge': 'MOB-MSG-13',
  'messages-stress|390|light|row-inset': 'MOB-MSG-13',
  'messages-stress|390|light|tap-target': 'MSG-13',
  'messages|390|dark|row-inset': 'MOB-MSG-13',
  'messages|390|dark|tap-target': 'MSG-13',
  'messages|390|light|row-inset': 'MOB-MSG-13',
  'messages|390|light|tap-target': 'MSG-13',
  'practice-card-stress|390|dark|page-edge': 'PP-25',
  'practice-card-stress|390|light|page-edge': 'PP-25',
  'team-long|1440|dark|row-inset': 'TEAM-17',
  'team-long|1440|light|row-inset': 'TEAM-17',
  'team-stress|1440|dark|row-inset': 'TEAM-17',
  'team-stress|1440|light|row-inset': 'TEAM-17',
  'team|1440|dark|row-inset': 'TEAM-17',
  'team|1440|light|row-inset': 'TEAM-17',
};
