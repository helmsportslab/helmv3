/**
 * APP-C02: the script that takes the App Store pictures waited for parts of a screen that no longer exists. Each picture now names
 * the part it waits for and the file that draws it; this holds the two together, and the set to the submission page.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_STORE_SHOTS, REVIEW_ACCOUNTS } from '../../../e2e/appstore/shots';
import { COACHHELM_HREF } from '@/clubhouse/screens/coachhelm/chat/SubTabs';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const page = () => read('ios/appstore/SUBMISSION.md');
const pictures = () => /\n## 10\. Screenshots[\s\S]*?(?=\n## 11\. )/.exec(page())?.[0] ?? '';

describe('the App Store pictures', () => {
  it.each(APP_STORE_SHOTS.map((s) => [s.file, s] as const))('%s waits for parts the app draws today', (_file, shot) => {
    expect(shot.markers.length).toBeGreaterThan(0);
    for (const { source } of shot.markers) {
      expect(existsSync(join(process.cwd(), source.file)), source.file).toBe(true);
      expect(read(source.file), `${source.file} no longer draws: ${source.text}`).toContain(source.text);
    }
  });

  it('are the set on the submission page, in its order', () => {
    const listed = [...pictures().matchAll(/^(\d)\. \*\*([^*]+)\*\*/gm)].map((m) => [Number(m[1]), m[2]]);
    expect(APP_STORE_SHOTS.map((s) => [Number(s.file.slice(0, 2)), s.title])).toEqual(listed);
  });

  it('come only from the review accounts on that page', () => {
    for (const email of Object.values(REVIEW_ACCOUNTS)) expect(page()).toContain(`\`${email}\``);
  });

  it('press, fill in and send nothing', () => {
    const spec = read('e2e/appstore-screenshots.spec.ts');
    expect(spec).not.toMatch(/\.(click|dblclick|tap|fill|type|press|pressSequentially|check|selectOption|setInputFiles|dispatchEvent|evaluate)\(/);
    expect(spec).not.toMatch(/request\.(post|put|patch|delete)/);
  });

  it('the chat address is the one Ask writes in the address bar', () => {
    const chat = APP_STORE_SHOTS.find((s) => s.pathFromEnv?.name === 'APPSTORE_CHAT_PATH');
    expect(chat?.pathFromEnv?.startsWith).toBe(`${COACHHELM_HREF.ask}&c=`);
  });

  it('the addresses are pages the app has', () => {
    const app = 'src/app/golf/(dashboard)/dashboard';
    for (const shot of APP_STORE_SHOTS) {
      const address = shot.path ?? shot.list?.path ?? shot.pathFromEnv!.startsWith;
      const folder = address.replace('/golf/dashboard', app).replace(/\?.*$/, '').replace(/\/$/, '');
      expect(existsSync(join(process.cwd(), folder)), address).toBe(true);
    }
  });
});
