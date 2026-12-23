/**
 * What the phone, the store and the review page say about the app, checked against the files that decide it.
 * APP-C10 one name · APP-C09 one submission page · APP-C08 the age form · APP-C25 no permission the app doesn't use ·
 * CH-C7 the reviewer is told how to reach and undo the AI question.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import config from '../../../capacitor.config';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const plistString = (key: string) => new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`).exec(read('ios/App/App/Info.plist'))?.[1];
const androidString = (name: string) => new RegExp(`<string name="${name}">([^<]*)</string>`).exec(read('android/app/src/main/res/values/strings.xml'))?.[1];
const page = () => read('ios/appstore/SUBMISSION.md');
const section = (n: number) => new RegExp(`\\n## ${n}\\. [\\s\\S]*?(?=\\n## \\d+\\. |$)`).exec(page())?.[0] ?? '';

describe('the app has one name', () => {
  it('under the icon on iPhone and Android, in the web app and on the store page', () => {
    expect({
      config: config.appName,
      iosConfig: JSON.parse(read('ios/App/App/capacitor.config.json')).appName,
      iosIcon: plistString('CFBundleDisplayName'),
      androidIcon: androidString('app_name'),
      androidTitle: androidString('title_activity_main'),
      webApp: JSON.parse(read('public/manifest.json')).name,
      store: /\*\*Name\*\* \(max 30\) \| `([^`]+)`/.exec(page())?.[1],
    }).toEqual({ config: 'GolfHelm', iosConfig: 'GolfHelm', iosIcon: 'GolfHelm', androidIcon: 'GolfHelm', androidTitle: 'GolfHelm', webApp: 'GolfHelm', store: 'GolfHelm' });
  });

  it('in every permission question iPhone asks', () => {
    const asked = [...read('ios/App/App/Info.plist').matchAll(/<key>(NS\w+UsageDescription)<\/key>\s*<string>([^<]*)<\/string>/g)];
    expect(asked.length).toBeGreaterThanOrEqual(5);
    for (const [, key, words] of asked) expect(words, key).toMatch(/^GolfHelm /);
  });
});

describe('the submission page', () => {
  it('names the build the project is on', () => {
    const builds = new Set([...read('ios/App/App.xcodeproj/project.pbxproj').matchAll(/CURRENT_PROJECT_VERSION = (\d+);/g)].map((m) => m[1]));
    expect([...builds]).toHaveLength(1);
    expect(page()).toContain(`Build in the project: **${[...builds][0]}**`);
    expect(page()).not.toMatch(/build (8|9)\b|`2\.0 \((8|9)\)`/i);
  });

  it('is the only place that answers the forms', () => {
    const others = ['ios/appstore/RELEASE_CANDIDATE_2.0-11.md', 'ios/appstore/REVIEW_NOTES_2.0-9.md'].filter((p) => existsSync(join(process.cwd(), p)));
    for (const path of others) {
      expect(read(path), path).toContain('SUBMISSION.md');
      expect(read(path), path).not.toMatch(/App Store Connect type|Chance-Based Activities|Native behaviour to try|What's New \(release notes\)/);
    }
  });

  it('promises only stages the app has, in four lines of news', () => {
    expect(page()).not.toMatch(/letter of intent/i);
    expect(section(4)).toContain('from first look to commitment');
    expect((section(6).match(/^• /gm) ?? []).length).toBe(4);
  });

  it('never points Apple at the shared demo sign-in, and keeps phone numbers out of the repository', () => {
    expect(page()).not.toMatch(/the exact account App\s+Review signs in with/);
    expect(section(8)).toMatch(/only into App Store Connect/);
    expect(section(8)).not.toMatch(/\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}/);
  });

  it('answers the three newer age questions, and says Yes to health or wellness', () => {
    const form = section(9);
    for (const q of ['Social media', 'Shared location', 'Dating']) expect(form, q).toMatch(new RegExp(`\\| ${q}[^|]*\\| No \\| [^|]{12,}\\|`));
    expect(form).toMatch(/\| Health or wellness topics \| \*\*Yes\*\* \|/);
  });

  it('tells the reviewer how to reach the AI question and how to undo it', () => {
    const notes = /```text\n([\s\S]*?)```/.exec(section(8))?.[1] ?? '';
    expect(notes).toContain('Allow CoachHelm to use Anthropic?');
    expect(notes).toMatch(/1\. [\s\S]*2\. [\s\S]*3\. /);
    expect(notes).toMatch(/Settings > Account > Privacy/);
    expect(notes).toMatch(/Withdraw/);
  });
});

describe('what the iPhone app declares', () => {
  it('has a handler for every background mode', () => {
    const modes = /<key>UIBackgroundModes<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(read('ios/App/App/Info.plist'))?.[1] ?? '';
    const swift = read('ios/App/App/AppDelegate.swift');
    const handler: Record<string, RegExp> = { 'remote-notification': /didReceiveRemoteNotification[\s\S]*fetchCompletionHandler/ };
    for (const [, mode] of modes.matchAll(/<string>([^<]*)<\/string>/g)) {
      expect(handler[mode!], `${mode} is declared: add what handles it here`).toBeDefined();
      expect(swift, mode).toMatch(handler[mode!]!);
    }
  });
});
