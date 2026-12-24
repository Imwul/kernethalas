import { expect, test } from '@playwright/test';
import { inspectLayout } from '../scripts/layout-check.mjs';
import { FIXTURES } from '../scripts/shot-fixtures.mjs';

/**
 * The screens this site is made for: a 3440px monitor and an iPad Air 13" held either way. Each named play state must fit
 * them without cut text, overlapping or stray controls, and without growing back into a page to scroll through.
 */
const SCREENS = [
  { name: '3440 monitor', width: 3440, height: 1440, touch: false, tallest: 1.4 },
  { name: 'iPad landscape', width: 1366, height: 1024, touch: true, tallest: 2 },
  { name: 'iPad portrait', width: 1024, height: 1366, touch: true, tallest: 1.6 },
];
const STATES = ['explore', 'explore-mid', 'combat-pick', 'combat-start', 'combat-mid', 'combat-pack', 'camp', 'wrapup', 'journal'] as const;
/** Everything the checker lists except matters of taste, which `npm run shots` shows for a person to judge. */
const BROKEN = ['가로 넘침', '글자 잘림', '칸 밖 글자', '화면 밖', '겹친 버튼', '칸 밖 버튼', '주사위 입력 중복', '작은 터치 대상'] as const;

for (const { name, width, height, touch, tallest } of SCREENS) {
  test.describe(name, () => {
    test.use({ viewport: { width, height }, hasTouch: touch });
    for (const state of STATES) {
      test(`${state} fits`, async ({ page }) => {
        const fixture = FIXTURES[state];
        await page.addInitScript((seed) => {
          if (!seed || localStorage.getItem('kn-play-room-v1')) return;
          localStorage.setItem('kn-play-room-v1', JSON.stringify({ slots: seed.slots }));
          localStorage.setItem('kn-play-gear-v1', JSON.stringify({ entries: [], items: seed.gear }));
        }, fixture.seed);
        await page.goto('/play');
        await expect(page.getByRole('region', { name: '다음 행동 바로가기' })).toBeVisible();
        await fixture.run?.(page);
        await page.evaluate(() => document.fonts.ready.then(() => true));
        const report = await page.evaluate(inspectLayout, { touch });
        const broken = Object.fromEntries(BROKEN.map((kind) => [kind, report.problems[kind]]).filter(([, list]) => list.length));
        expect(broken).toEqual({});
        expect(report.height / height, 'screens of scrolling').toBeLessThanOrEqual(tallest);
      });
    }
  });
}

test('on both main screens the enemy stands left of the exchange, and the place left of its entry rolls', async ({ page }) => {
  for (const { width, height } of SCREENS.slice(0, 2)) {
    await page.setViewportSize({ width, height });
    await page.goto('/play');
    await page.evaluate((seed) => {
      localStorage.setItem('kn-play-room-v1', JSON.stringify({ slots: seed!.slots }));
      localStorage.setItem('kn-play-gear-v1', JSON.stringify({ entries: [], items: seed!.gear }));
    }, FIXTURES['combat-mid'].seed);
    await page.reload();
    await FIXTURES['explore-mid'].run!(page);
    const [place, entry] = await Promise.all(['.play-explore-place', '.play-explore-entry'].map((part) => page.locator(part).boundingBox()));
    expect(place!.x + place!.width).toBeLessThanOrEqual(entry!.x);
    expect(Math.abs(place!.y - entry!.y)).toBeLessThanOrEqual(60);
    await FIXTURES['combat-start'].run!(page);
    const [enemy, turn] = await Promise.all(['.creature-enemy-panel', '.play-fight-turn'].map((part) => page.locator(part).boundingBox()));
    expect(enemy!.x + enemy!.width).toBeLessThanOrEqual(turn!.x);
    expect(Math.abs(enemy!.y - turn!.y)).toBeLessThanOrEqual(60);
  }
});
