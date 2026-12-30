import { describe, expect, it } from 'vitest';
import { announcementVersion } from '../announcement-version';

const post = { title: 'Bus time', body: 'The bus leaves at 6:15.' };

describe('announcementVersion', () => {
  it('is the same for the same words, so the screen and the server agree', () => {
    expect(announcementVersion(post)).toBe(announcementVersion({ ...post }));
  });

  it('changes when the title or the message changes, by as little as one character', () => {
    const was = announcementVersion(post);
    expect(announcementVersion({ ...post, title: 'Bus times' })).not.toBe(was);
    expect(announcementVersion({ ...post, body: 'The bus leaves at 6:45.' })).not.toBe(was);
  });

  it('tells words that moved from the title to the message apart', () => {
    expect(announcementVersion({ title: 'Bus', body: 'time' })).not.toBe(announcementVersion({ title: 'Bus time', body: '' }));
    expect(announcementVersion({ title: 'ab', body: 'c' })).not.toBe(announcementVersion({ title: 'a', body: 'bc' }));
  });

  it('reads a missing message as an empty one', () => {
    expect(announcementVersion({ title: 'Bus', body: null })).toBe(announcementVersion({ title: 'Bus', body: '' }));
  });
});
