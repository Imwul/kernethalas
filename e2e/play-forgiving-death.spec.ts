import { expect, test, type Locator, type Page } from '@playwright/test';
import { openDrawer } from './helpers/play-desk';

async function seed(page: Page, exhaustion = 0) {
  await page.addInitScript((exhaustion) => {
    if (localStorage.getItem('kn-play-room-v1')) return;
    localStorage.setItem('kn-play-room-v1', JSON.stringify({ slots: {
      pcCharacter: { name: 'Ilse', level: 5, sanity: 3, sanityMax: 12, exhaustion,
        vitals: { health: 10, healthMax: 10, toughness: 5, toughnessMax: 5 },
        masteries: [{ id: 'm-gravecaller', tier: 4 }, { id: 'm-brawler', tier: 2 }] },
      // A blow this place recorded took more than the survivor had.
      'character/sheet-log': [{ id: 'blow', text: 'Toughness −5 · Health −15 (Necropede · Piercing 20)' }],
    } }));
  }, exhaustion);
}

async function typed(group: Locator, value: string) {
  const input = group.getByRole('textbox', { name: '직접 굴린 값', exact: true });
  await input.fill(value);
  await input.press('Enter');
}

async function stateTab(page: Page) {
  const drawer = await openDrawer(page, '캐릭터');
  await drawer.getByRole('group', { name: '캐릭터 항목' }).getByRole('button', { name: /^상태/ }).click();
  return drawer;
}

test('Forgiving Death heals the survivor and takes two Mastery abilities instead of starting over', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await seed(page);
  await page.goto('/play');
  const drawer = await stateTab(page);
  const death = drawer.getByRole('alert').filter({ hasText: '사망 · Health 0' });
  await death.getByRole('button', { name: '관대한 죽음 (선택 규칙)' }).click();
  const form = death.getByRole('region', { name: '관대한 죽음', exact: true });
  const apply = form.getByRole('button', { name: '관대한 죽음 적용' });
  await expect(apply).toBeDisabled();
  await expect(form).toContainText('남은 것: Sanity 2D6, Health 2D6, 잃을 능력 2개');

  await typed(form.getByRole('group', { name: '관대한 죽음 Sanity 2D6' }), '3 4');
  await expect(form).toContainText('Sanity 3 → 10');
  await typed(form.getByRole('group', { name: '관대한 죽음 Health 2D6' }), '2 5');
  await expect(form).toContainText('Health 0 → 7');
  await expect(form).toContainText('Toughness 0 → 5');

  const grave = form.getByRole('group', { name: 'Gravecaller · 잃을 능력' });
  const brawler = form.getByRole('group', { name: 'Brawler · 잃을 능력' });
  // Giving up Bloodskin (Tier 3) gives up Raise Wight (Tier 4) above it; that is both abilities.
  await grave.getByRole('button', { name: /Bloodskin/ }).click();
  await expect(grave.getByRole('button', { name: /Raise Wight/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(brawler.getByRole('button', { name: /Uppercut/ })).toBeDisabled();
  // Keeping Bloodskin frees one choice for the Brawler.
  await grave.getByRole('button', { name: /Bloodskin/ }).click();
  await brawler.getByRole('button', { name: /Uppercut/ }).click();
  await expect(grave.getByRole('button', { name: /Corpse Explosion/ })).toBeDisabled();
  await apply.click();

  const done = drawer.getByRole('status').filter({ hasText: '관대한 죽음 적용 · Ilse' });
  await expect(done).toContainText('잃은 Mastery 능력 Raise Wight, Uppercut');
  await expect(drawer.getByRole('alert').filter({ hasText: '사망 · Health 0' })).toHaveCount(0);
  await expect(drawer.getByRole('textbox', { name: '현재 Health', exact: true })).toHaveValue('7');
  await expect(drawer.getByRole('textbox', { name: '현재 Toughness', exact: true })).toHaveValue('5');
  await expect(drawer.getByRole('textbox', { name: '현재 Sanity', exact: true })).toHaveValue('10');
  const tabs = drawer.getByRole('group', { name: '캐릭터 항목' });
  // The abilities' points are gone, not waiting to be spent again.
  await expect(tabs.getByRole('button', { name: /^Mastery/ })).toContainText('AP 4/4');

  await done.getByRole('button', { name: '되돌리기' }).click();
  await expect(drawer.getByRole('alert').filter({ hasText: '사망 · Health 0' })).toBeVisible();
  await expect(tabs.getByRole('button', { name: /^Mastery/ })).toContainText('AP 6/6');
  const log = await page.evaluate(() => JSON.parse(localStorage.getItem('kn-play-room-v1') ?? '{}').slots['character/sheet-log']);
  expect(log.map(({ id }: { id: string }) => id)).toEqual(['blow']);
});

test('Forgiving Death is not offered when Exhaustion would still kill, and fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seed(page, 21);
  await page.goto('/play');
  const drawer = await stateTab(page);
  // Health 0 is the cause shown, but Exhaustion 21 would kill the healed survivor again.
  const health = drawer.getByRole('alert').filter({ hasText: '사망 · Health 0' });
  await expect(health).toContainText('관대한 죽음(선택 규칙)으로 회복해도 Exhaustion 21 이상 상태는 남으므로');
  await expect(health.getByRole('button', { name: '관대한 죽음 (선택 규칙)' })).toHaveCount(0);
  await drawer.getByRole('textbox', { name: '현재 Exhaustion' }).fill('3');
  await health.getByRole('button', { name: '관대한 죽음 (선택 규칙)' }).click();
  await expect(health.getByRole('region', { name: '관대한 죽음', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
