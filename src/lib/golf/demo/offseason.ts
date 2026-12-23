/**
 * What the coach says and asks for between the terms: team-channel messages,
 * announcements and tasks for each break of one academic year. Pure and dated
 * from the season plan, so the same day always reads the same. Everything is
 * invented and optional in tone: nothing here reads as required practice during
 * a break.
 */
import { addDays, dayLabel, onOrAfter, type SeasonBreak, type SeasonPlan } from './calendar';
import { Rng } from './rng';

export interface BreakPost {
  key: string;
  date: string;
  content: string;
}

export interface BreakAnnouncement {
  key: string;
  date: string;
  title: string;
  body: string;
}

export interface BreakTask {
  key: string;
  created: string;
  due: string;
  title: string;
  description: string;
  taskType: string;
  category: string;
}

/** Posted the evening before a team video call. */
const CALL_NOTES = [
  'Video call tomorrow evening. Bring one thing you have been working on.',
  'Team call tomorrow. Tell us where you have been playing and how it went.',
  'The call is on for tomorrow. It is a short one, so join if you can.',
  'Team call tomorrow. Send me any questions ahead of time.',
] as const;

const breakOf = (plan: SeasonPlan, key: SeasonBreak['key']) => plan.offSeason.breaks.find((b) => b.key === key)!;

/** Every team-channel message of the year's breaks, oldest first. */
export function breakMessages(plan: SeasonPlan, seed: string): BreakPost[] {
  const y = plan.year.startYear;
  const late = breakOf(plan, 'late-summer');
  const winter = breakOf(plan, 'winter');
  const summer = breakOf(plan, 'summer');
  const posts: Array<[string, string, string]> = [
    ['report-soon', addDays(late.from, 3), `Report back is coming up on ${dayLabel(late.reportDay)}. The week before has optional range and lift time for anyone in town.`],
    ['fall-wrap', addDays(winter.from, 2), 'Good fall, everyone. Rest up over the break, and log your rounds when you play.'],
    ['thanksgiving', addDays(winter.from, 4), 'Safe travels home. Enjoy the holiday with your people.'],
    ['exams-done', `${y}-12-18`, 'Nice work getting through exams. Enjoy the time at home, and log any round you get in.'],
    ['holidays', `${y}-12-23`, 'Happy holidays, everyone. Enjoy your family, and we will catch up on the next call.'],
    ['new-year', `${y + 1}-01-02`, 'Happy new year. Report back is close, so get a few swings in this week if you can.'],
    ['spring-wrap', addDays(summer.from, 2), 'Proud of how you finished the spring. Take a few days, then get after your summer schedule.'],
    ['summer-events', `${y + 1}-06-01`, 'Send me your summer events when you know them, and log every round you can.'],
    ['midsummer', `${y + 1}-06-29`, 'Midsummer check: keep the short game sharp. It is what travels.'],
  ];
  const out: BreakPost[] = posts.map(([key, date, content]) => ({ key: `${key}:${date}`, date, content }));
  for (const call of plan.offSeason.callDays) {
    const date = addDays(call, -1);
    out.push({ key: `call:${date}`, date, content: new Rng(seed, `call-note:${date}`).pick(CALL_NOTES) });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export function breakAnnouncements(plan: SeasonPlan): BreakAnnouncement[] {
  const y = plan.year.startYear;
  const late = breakOf(plan, 'late-summer');
  const winter = breakOf(plan, 'winter');
  const summer = breakOf(plan, 'summer');
  const opener = plan.tournaments.find((t) => t.springOpener)!;
  return [
    {
      key: 'report-back',
      date: addDays(late.from, 2),
      title: 'Report back',
      body: `Players report back ${dayLabel(late.reportDay)}. Optional range and lift sessions run the week before for anyone in town.`,
    },
    {
      key: 'winter-plan',
      date: addDays(winter.from, 2),
      title: 'Winter break plan',
      body: `Play when you can at home and log your rounds in GolfHelm. We have a team video call each week. Players report back ${dayLabel(winter.reportDay)}.`,
    },
    {
      key: 'spring-ahead',
      date: onOrAfter(`${y}-12-14`, 1),
      title: 'Looking ahead to spring',
      body: `The spring opens with the ${opener.name} on ${dayLabel(opener.days[0]!)}. Use the break to work on the one part of your game that cost you the most this fall.`,
    },
    {
      key: 'summer-plan',
      date: addDays(summer.from, 2),
      title: 'Summer plan',
      body: `Play your summer events and log your rounds. We have a team video call each week. Players report back ${dayLabel(summer.reportDay)}.`,
    },
  ];
}

export function breakTasks(plan: SeasonPlan): BreakTask[] {
  const y = plan.year.startYear;
  const winter = breakOf(plan, 'winter');
  const summer = breakOf(plan, 'summer');
  return [
    {
      key: 'spring-goal',
      created: addDays(winter.from, 3),
      due: onOrAfter(`${y}-12-14`, 1),
      title: 'Set one goal for the spring',
      description: 'Write down the one part of your game you want better by the spring opener.',
      taskType: 'task',
      category: 'other',
    },
    {
      key: 'spring-classes',
      created: onOrAfter(`${y}-12-07`, 1),
      due: addDays(winter.reportDay, -5),
      title: 'Send your spring class schedule',
      description: 'So practice times can be set around classes.',
      taskType: 'form',
      category: 'academic',
    },
    {
      key: 'summer-schedule',
      created: addDays(summer.from, 2),
      due: onOrAfter(`${y + 1}-05-24`, 1),
      title: 'Send your summer playing schedule',
      description: 'The events you plan to play, so we can follow along.',
      taskType: 'form',
      category: 'other',
    },
    {
      key: 'fall-forms',
      created: onOrAfter(`${y + 1}-07-06`, 1),
      due: addDays(summer.reportDay, -5),
      title: 'Fall class schedule and physical form',
      description: 'Both are needed before the first fall practice.',
      taskType: 'form',
      category: 'academic',
    },
  ];
}
