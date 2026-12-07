import { expect, test, type Locator, type Page } from '@playwright/test';
import { choose } from './helpers/choice';

async function seed(page: Page, belt: boolean) {
  await page.addInitScript((belt) => {
    if (localStorage.getItem('kn-play-room-v1')) return;
    localStorage.setItem('kn-play-room-v1', JSON.stringify({ slots: {
      pcCharacter: { name: 'Strap', level: 2, weapon: 'Bladed Weapons', vitals: { health: 10, healthMax: 10, toughness: 4, toughnessMax: 4 } },
      skillPresets: { 'Bladed Weapons': 40, Dodge: 40 },
    } }));
    localStorage.setItem('kn-play-gear-v1', JSON.stringify({ entries: [], items: belt ? [
      { id: 'b0', name: 'Belt', count: 1, location: 'equipped', weight: 'normal' },
      { id: 'p0', name: 'Healing Potion', count: 2, location: 'pack', weight: 'light' },
      { id: 'p1', name: 'Healing Potion', count: 2, location: 'belt', weight: 'light' },
      { id: 'a1', name: 'Antidote', count: 1, location: 'belt', weight: 'light' },
    ] : [{ id: 't0', name: 'Torch', count: 1, location: 'pack', weight: 'light' }] }));
  }, belt);
}

async function typed(container: Locator, value: string, name = '직접 굴린 값') {
  const input = container.getByRole('textbox', { name, exact: true }).first();
  await input.fill(value);
  await input.press('Enter');
}

async function fumbleFour(page: Page) {
  await page.getByRole('button', { name: '조우·전투', exact: true }).click();
  const combat = page.getByRole('region', { name: '조우와 전투 도구' });
  await choose(combat, '조우 방식', 'search');
  await combat.getByRole('searchbox', { name: '생물 이름', exact: true }).fill('Necropede');
  await combat.getByRole('button', { name: 'Necropede', exact: true }).click();
  const card = combat.getByRole('region', { name: '전투 카드' });
  const attack = card.getByRole('button', { name: 'PC 공격', exact: true });
  await attack.click();
  const check = card.locator('#' + await attack.getAttribute('aria-controls')).getByRole('region', { name: '공격 판정 해석기' });
  await check.getByRole('textbox', { name: '공격자 D100' }).fill('77');
  await check.getByRole('textbox', { name: '방어자 D100' }).fill('12');
  await typed(check.getByRole('group', { name: 'PC 공격자 펌블 D10', exact: true }), '4');
  return check.getByRole('region', { name: '벨트 판정', exact: true });
}

test('a PC fumble 4 rolls the Belt from the gear ledger and takes the item from that slot', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await seed(page, true);
  await page.goto('/play');
  const belt = await fumbleFour(page);
  const slots = belt.getByRole('list', { name: '장부의 벨트 칸' });
  await expect(slots.getByRole('listitem')).toHaveText(['1Healing Potion', '2Healing Potion', '3Antidote', '4비어 있음']);
  await typed(belt, '2');
  await expect(belt.getByRole('status').last()).toContainText('Healing Potion 파괴 · 2번 칸');
  const apply = belt.getByRole('region', { name: '벨트 판정을 장비 장부에 반영' });
  // The Belt's potion is named, so there is no choice between it and the pack's.
  await expect(apply.getByRole('combobox')).toHaveCount(0);
  await apply.getByRole('button', { name: '장부에 반영 Healing Potion −1 (벨트 판정 D4 2 · 2번 칸 파괴)' }).click();
  await expect(apply).toContainText('반영됨');
  // The result stays as rolled once the ledger has changed.
  await expect(slots.getByRole('listitem')).toHaveText(['1Healing Potion', '2Healing Potion', '3Antidote', '4비어 있음']);
  const gear = await page.evaluate(() => JSON.parse(localStorage.getItem('kn-play-gear-v1') ?? '{}').items);
  expect(gear.find(({ id }: { id: string }) => id === 'p1').count).toBe(1);
  expect(gear.find(({ id }: { id: string }) => id === 'p0').count).toBe(2);
});

test('without a Belt the fumble costs 1 Piercing, taken from Toughness first', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seed(page, false);
  await page.goto('/play');
  const belt = await fumbleFour(page);
  await expect(belt).toContainText('장부에 Belt가 없습니다');
  await expect(belt).toContainText('Piercing 피해 1 · Toughness −1 · Health −0');
  await belt.getByRole('button', { name: '캐릭터에 피해 반영' }).click();
  await expect(belt.getByRole('button', { name: '캐릭터에 반영됨' })).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('Growing Darkness 25 rolls the Belt and sends the broken item to the place record', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await seed(page, true);
  await page.goto('/play');
  const explore = page.getByRole('region', { name: '장소 탐험', exact: true });
  await explore.getByRole('button', { name: '방', exact: true }).click();
  await explore.getByRole('combobox', { name: '긴장 주사위 크기' }).selectOption('4');
  await typed(explore, '2', '긴장 주사위 굴린 값');
  await typed(explore.getByRole('region', { name: '짙어지는 어둠', exact: true }), '25');
  const darkness = explore.getByRole('region', { name: '짙어지는 어둠 후속 판정' });
  const belt = darkness.getByRole('region', { name: '벨트 판정', exact: true });
  await typed(belt, '3');
  await expect(darkness.getByRole('list', { name: '종이 시트에 반영할 결과' })).toContainText('Antidote −1 (벨트 판정 D4 3 · 3번 칸 파괴)');
  await page.getByRole('button', { name: '저널', exact: true }).click();
  const journal = page.getByRole('region', { name: '이번 장소 기록' });
  await expect(journal.getByRole('checkbox', { name: 'Antidote −1 (벨트 판정 D4 3 · 3번 칸 파괴)' })).toBeVisible();
});
