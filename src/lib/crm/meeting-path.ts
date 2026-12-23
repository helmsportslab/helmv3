/** The steps of get_crm_meeting_path, in the order a coach goes through them. */
export const MEETING_STEPS = [
  { id: 'contacted', label: 'Contacted' },
  { id: 'looked', label: 'Opened the demo link' },
  { id: 'toured', label: 'Toured the demo' },
  { id: 'answered', label: 'Asked or wrote back' },
  { id: 'times', label: 'Saw your times' },
  { id: 'booked', label: 'Booked' },
  { id: 'met', label: 'Met' },
  { id: 'no_show', label: 'Didn’t come' },
] as const;
export type MeetingStep = (typeof MEETING_STEPS)[number]['id'];

export interface MeetingPath {
  /** Coach ids. A step nobody got to is left out. */
  steps: Partial<Record<MeetingStep, string[]>>;
  /** Without a calendar, a time booked on Google never gets here. */
  calendarConnected: boolean;
}
