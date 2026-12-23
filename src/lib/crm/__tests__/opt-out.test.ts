// Our emails say "reply STOP", so an answer that does has to stop them, and one that only quotes us must not.
import { describe, expect, it } from 'vitest';
import { asksToStop, ownWords } from '../opt-out';

const QUOTED = '\n\nOn Mon, Jun 1, 2026 at 9:00 AM GolfHelm <a@x.test> wrote:\n> If you’d rather not hear from me, reply STOP.\n> Unsubscribe';
const asks = (text: string | null, subject = 'Re: Golf stats') => asksToStop({ subject, text });

describe('asking us to stop', () => {
  it.each(['STOP', 'stop.', 'Hi,\nPlease remove me', 'Unsubscribe', 'Please take me off your mailing list.', 'Stop emailing me.', 'Do not contact me again.', 'No more emails please', 'I’d like to opt out'])('hears %j', (text) => {
    expect(asks(text + QUOTED)).toBe(true);
  });
  it.each(['Thanks, this looks great.', 'We can’t stop talking about it!', 'Can you stop by on Tuesday?', 'Don’t email me the invoice, email our AD instead.', 'Remove the second player from the list, please.', 'What does it cost?', 'Please don’t stop emailing me.'])('does not hear it in %j', (text) => {
    expect(asks(text + QUOTED)).toBe(false);
  });
  it('hears a mail app’s unsubscribe button, which only has a subject', () => {
    expect(asksToStop({ subject: 'unsubscribe', text: null })).toBe(true);
    expect(asksToStop({ subject: 'Unsubscribe from our newsletter today and save', text: null })).toBe(false);
  });
});

describe('ownWords', () => {
  it('leaves out the email being answered', () => {
    expect(ownWords(`Sounds good.${QUOTED}`).own).toBe('Sounds good.');
    expect(ownWords('Yes\n\nFrom: Me <a@x.test>\nSent: Monday\nTo: You\n\nHello').own).toBe('Yes');
  });
  it('reads a message made to be slow at once', () => {
    const started = performance.now();
    asksToStop({ subject: 'Hi', text: `Hi\n_____${' '.repeat(300_000)}x\n> q` });
    ownWords(`Hi\n_____${' '.repeat(300_000)}x\n> q`);
    expect(performance.now() - started).toBeLessThan(500);
  });
  it('leaves out the line Outlook draws above the email being answered', () => {
    expect(ownWords('Sounds good.\n________________________________  \nFrom: Me <a@x.test>\nSent: Monday\n\nHello').own).toBe('Sounds good.');
  });
  it('finds an answer written underneath', () => {
    expect(ownWords('On Mon, Jun 1 A <a@x.test> wrote:\n> Hello\n\nSounds good.').own).toBe('Sounds good.');
  });
});
