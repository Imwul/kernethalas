import { expect, test, type Locator, type Page } from '@playwright/test';
import { closeDrawer, openDrawer, openPane } from './helpers/play-desk';
import { detectTrap, skillRoll } from './helpers/skill-roll';
import { choose } from './helpers/choice';

const textbox = (scope: Locator, name: string) => scope.getByRole('textbox', { name, exact: true });

async function physical(locator: Locator, name: string, value: string) {
  const input = textbox(locator, name);
  await input.fill(value);
  await input.press('Enter');
}

async function trackVitals(page: Page, health: string, toughness: string) {
  const drawer = await openDrawer(page, '캐릭터');
  await drawer.getByRole('group', { name: '캐릭터 항목' }).getByRole('button', { name: /^상태/ }).click();
  const vitals = drawer.getByRole('region', { name: 'Health · Toughness · Aether' });
  await textbox(vitals, '최대 Health').fill('20');
  await textbox(vitals, '현재 Health').fill(health);
  await textbox(vitals, '최대 Toughness').fill('20');
  await textbox(vitals, '현재 Toughness').fill(toughness);
  await closeDrawer(page);
}

async function readVitals(page: Page) {
  const drawer = await openDrawer(page, '캐릭터');
  await drawer.getByRole('group', { name: '캐릭터 항목' }).getByRole('button', { name: /^상태/ }).click();
  const vitals = drawer.getByRole('region', { name: 'Health · Toughness · Aether' });
  const values = { health: await textbox(vitals, '현재 Health').inputValue(), toughness: await textbox(vitals, '현재 Toughness').inputValue() };
  await closeDrawer(page);
  return values;
}

test('event damage dice are added together and come off Toughness, then Health', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/play');
  await trackVitals(page, '12', '5');
  const explore = page.getByRole('region', { name: '장소 탐험', exact: true });
  await explore.getByRole('button', { name: '방', exact: true }).click();
  await explore.getByRole('combobox', { name: '긴장 주사위 크기' }).selectOption('4');
  await physical(explore, '긴장 주사위 굴린 값', '4');
  await physical(explore.getByRole('region', { name: '조우 판정', exact: true }), '직접 굴린 값', '1');
  await physical(explore.getByRole('region', { name: '이벤트', exact: true }), '직접 굴린 값', '85');
  const event = explore.getByRole('region', { name: '이벤트 후속 판정' });
  await event.getByRole('combobox', { name: '분수에서 마시기' }).selectOption('yes');
  const damage = event.getByRole('group', { name: '받는 피해 2D6' });
  await physical(damage, '직접 굴린 값', '3 5');
  await expect(damage.getByRole('status')).toContainText('Infernal 피해 8');
  await expect(event).toContainText('Infernal 피해 8 · Toughness −5 · Health −3');
  expect(await readVitals(page)).toEqual({ health: '9', toughness: '0' });

  // Entering the roll again replaces the line instead of stacking on the Toughness it already took.
  await physical(damage, '직접 굴린 값', '1 1');
  await expect(event).toContainText('Infernal 피해 2 · Toughness −2 · Health −0');
  expect(await readVitals(page)).toEqual({ health: '12', toughness: '3' });
  await page.reload();
  expect(await readVitals(page)).toEqual({ health: '12', toughness: '3' });
});

test('a failed trap avoidance rolls the trap damage and applies it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/play');
  await trackVitals(page, '10', '3');
  const explore = page.getByRole('region', { name: '장소 탐험', exact: true });
  await explore.getByRole('button', { name: '방', exact: true }).click();
  const entry = explore.getByRole('region', { name: '긴장 주사위', exact: true });
  await entry.getByRole('combobox', { name: '긴장 주사위 크기' }).selectOption('6');
  await physical(entry, '긴장 주사위 굴린 값', '2');
  const actions = explore.getByRole('region', { name: '선택 탐험 행동' });
  await openPane(actions, '문·함정 조사');
  await choose(actions, '조사할 대상', 'present');
  const door = actions.getByRole('region', { name: '문 조사' });
  await detectTrap(door);
  await physical(door, '함정 여부 D10', '8');
  await physical(door, '잠김 여부 D20', '15');
  const trap = door.getByRole('region', { name: '함정 처리' });
  await physical(trap, '함정 종류 D10', '1');
  await choose(trap, '함정 처리 방법', 'trigger');
  await skillRoll(trap, '회피 판정', 'Dodge', 30, 90);
  const damage = trap.getByRole('group', { name: '받는 피해 2D6' });
  await physical(damage, '직접 굴린 값', '4 6');
  await expect(damage.getByRole('status')).toContainText('Piercing 피해 10');
  expect(await readVitals(page)).toEqual({ health: '3', toughness: '0' });
  await page.getByRole('button', { name: '저널', exact: true }).click();
  await expect(page.getByRole('region', { name: '이번 장소 기록' }))
    .toContainText('함정 · 숨은 화살 · Piercing 피해 10 · Toughness −3 · Health −7');
});
