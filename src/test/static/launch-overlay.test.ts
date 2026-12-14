/**
 * The app's launch overlay (owner, 2026-12-13: "Turn and hand-off"), checked from the repo:
 *   - LaunchWheel and LaunchBoat are LaunchMark split about the wheel's centre, and recombined they are LaunchMark
 *     pixel for pixel at 1x, 2x and 3x (scripts/ios/launch-layers.mjs --check);
 *   - the overlay's maths (the turn, the tick crossings, the glide, the rect conversion) pass their Swift tests
 *     (scripts/ios/launch-math-test.mjs; needs Xcode's swiftc, so it runs on a Mac and is skipped elsewhere);
 *   - the overlay is laid out as LaunchScreen.storyboard lays out the launch picture.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const hasSwiftc = process.platform === 'darwin' && spawnSync('xcrun', ['--find', 'swiftc'], { stdio: 'ignore' }).status === 0;

describe('launch overlay', () => {
  it('the wheel and boat layers recombine to LaunchMark exactly', () => {
    const out = execFileSync(process.execPath, [join(root, 'scripts/ios/launch-layers.mjs'), '--check'], { encoding: 'utf8' });
    expect(out).toContain('launch layers: current');
    expect(out).toContain('"worstChannelDelta":0');
    for (const set of ['LaunchWheel', 'LaunchBoat']) {
      const json = JSON.parse(read(`ios/App/App/Assets.xcassets/${set}.imageset/Contents.json`));
      expect(json.images.map((i: { scale: string }) => i.scale)).toEqual(['1x', '2x', '3x']);
    }
  });

  it('the crossfade target is the page\'s own mark, rendered from HelmMark.tsx at the lockup\'s 28pt', () => {
    const out = execFileSync(process.execPath, [join(root, 'scripts/ios/launch-web-mark.mjs'), '--check'], { encoding: 'utf8' });
    expect(out).toContain('launch web mark: current');
    expect(read('src/clubhouse/styles/auth.css')).toMatch(/\.ch-au-lockup__mark \.ch-helm-mark \{\s*width: 28px;/);
    expect(read('ios/App/App/CapacitorView.swift')).toContain('UIImage(named: "LaunchWebMark")');
  });

  it.skipIf(!hasSwiftc)('the overlay maths pass their Swift tests', () => {
    const run = spawnSync(process.execPath, [join(root, 'scripts/ios/launch-math-test.mjs')], { encoding: 'utf8', timeout: 240_000 });
    expect(run.stdout).toMatch(/launch math: \d+ passed, 0 failed/);
    expect(run.status).toBe(0);
  }, 240_000);

  it('is laid out as the launch screen: ivory, the hills on the bottom edge at 390:300, the mark centred at 0.855', () => {
    const swift = read('ios/App/App/CapacitorView.swift');
    const sb = read('ios/App/App/Base.lproj/LaunchScreen.storyboard');
    expect(swift).toContain('UIColor(named: "LaunchIvory")');
    // HelmLaunchCanvas.layoutSubviews: the storyboard's constraints, computed by hand.
    expect(swift).toContain('let hillsHeight = size.width * 300.0 / 390.0');
    expect(swift).toContain('hills?.center = CGPoint(x: size.width / 2, y: size.height - hillsHeight / 2)');
    expect(sb).toContain('multiplier="390:300"');
    expect(swift).toContain('mark?.center = CGPoint(x: size.width / 2, y: 0.855 * size.height / 2)');
    expect(sb).toContain('multiplier="0.855"');
    expect(swift).toContain('static let markSize = CGSize(width: 120, height: 122)');
    expect(sb).toContain('<constraint firstAttribute="width" constant="120"');
    expect(swift).toContain('view.accessibilityElementsHidden = true');
  });
});
