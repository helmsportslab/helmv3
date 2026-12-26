// scripts/checks/check-image-size.mjs keeps screenshots out of the repo.
import { describe, expect, it } from 'vitest';
import { judge, LIMIT_BYTES } from '../check-image-size.mjs';

const big = LIMIT_BYTES + 1;

describe('judge', () => {
  it('fails a new picture over 100 KB in docs, design or anywhere else', () => {
    const files = [
      { path: 'docs/clubhouse/shot.png', bytes: big },
      { path: 'design/new.JPG', bytes: big },
      { path: 'src/x.webp', bytes: big },
    ];
    expect(judge(files, []).added.map((f) => f.path)).toEqual(['design/new.JPG', 'docs/clubhouse/shot.png', 'src/x.webp']);
  });

  it('leaves small pictures, the apps own folders and other files alone', () => {
    const files = [
      { path: 'docs/a.png', bytes: LIMIT_BYTES },
      { path: 'public/hero.jpg', bytes: big },
      { path: 'ios/App/splash.png', bytes: big },
      { path: 'android/icon.png', bytes: big },
      { path: 'docs/notes.md', bytes: big },
    ];
    expect(judge(files, [])).toEqual({ added: [], gone: [] });
  });

  it('accepts a listed one, and says when a listed one is no longer there', () => {
    expect(judge([{ path: 'docs/a.png', bytes: big }], ['docs/a.png', 'docs/b.png'])).toEqual({ added: [], gone: ['docs/b.png'] });
  });

  it('does not take public/ inside another folder for the apps folder', () => {
    expect(judge([{ path: 'docs/public/a.png', bytes: big }], []).added).toHaveLength(1);
  });
});
