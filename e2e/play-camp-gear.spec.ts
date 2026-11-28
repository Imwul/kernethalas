import { expect, test, type Locator, type Page } from '@playwright/test';
import { closeDrawer, openDrawer, openPane } from './helpers/play-desk';
import { choose } from './helpers/choice';

const textbox = (scope: Locator, name: string) => scope.getByRole('textbox', { name, exact: true });
const go = (page: Page, name: string) => page.getByRole('navigation', { name: '플레이 단계' }).getByRole('button', { name, exact: true }).click();

async function enterRoll(scope: Locator, group: string, value: string) {
  const input = scope.getByRole('group', { name: group, exact: true }).getByRole('textbox', { name: '직접 굴린 값', exact: true });
  await input.fill(value);
  await input.press('Enter');
}

async function register(gear: Locator, name: string, count = '1', reason?: string) {
  await gear.getByRole('button', { name: '장비 추가', exact: true }).click();
  const form = gear.getByRole('form', { name: '장비 등록' });
  await textbox(form, '품목 이름').fill(name);
  await textbox(form, '현재 수량').fill(count);
  if (reason !== undefined) await textbox(form, '변경 이유 (선택)').fill(reason);
  await form.getByRole('button', { name: '장부에 저장' }).click();
  await expect(form).toHaveCount(0);
}

test('the Initiative step stays open while rolls are typed and folds once focus leaves it', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/play');
  await go(page, '조우·전투');
  const combat = page.getByRole('region', { name: '조우와 전투 도구' });
  await choose(combat, '조우 방식', 'search');
  await combat.getByRole('searchbox', { name: '생물 이름', exact: true }).fill('Necropede');
  await combat.getByRole('button', { name: 'Necropede', exact: true }).click();
  const start = combat.getByRole('region', { name: '조우 시작 계산기' });
  await textbox(start, 'PC 최고 Perception').fill('70');
  await textbox(start, 'PC Initiative D100').pressSequentially('23');
  await textbox(start, '적 Initiative D100').pressSequentially('8');
  // "8" already settles the order, but the second digit is still coming.
  await expect(textbox(start, '적 Initiative D100')).toBeVisible();
  await textbox(start, '적 Initiative D100').pressSequentially('0');
  await expect(textbox(start, '적 Initiative D100')).toHaveValue('80');
  await combat.getByRole('heading').first().click();
  await expect(start).toBeHidden();
  await expect(combat.getByRole('button', { name: /^조우 시작/ })).toContainText('PC 측 선공');
  await openPane(combat, '조우 시작');
  await expect(textbox(start, '적 Initiative D100')).toHaveValue('80');
});

test('camp attunes and repairs ledger gear, rolls the attuned properties and reads the Bedroll from the ledger', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/play');
  const gear = await openDrawer(page, '장비');
  await register(gear, 'Ring · 미조율');
  await register(gear, 'Attunement Crystal');
  await register(gear, 'Bedroll', '1', '');
  await gear.getByRole('button', { name: '장비 추가', exact: true }).click();
  const form = gear.getByRole('form', { name: '장비 등록' });
  await textbox(form, '품목 이름').fill('Mail');
  // Armor takes its table Integrity without picking it.
  await expect(form.getByRole('combobox', { name: '방어구 내구도' })).toHaveValue('D8');
  await form.getByRole('combobox', { name: '방어구 내구도' }).selectOption('D4');
  await form.getByRole('button', { name: '장부에 저장' }).click();
  await closeDrawer(page);

  await go(page, '휴식·정리');
  const wrap = page.getByRole('region', { name: '휴식과 전리품 정리' });
  await wrap.getByRole('button', { name: '야영', exact: true }).click();
  await expect(wrap.getByRole('checkbox', { name: /침낭 \(Bedroll\)/ })).toBeChecked();
  await wrap.getByRole('button', { name: /^요리 · 제작 · 그 밖의 야영 활동/ }).click();
  await wrap.getByRole('group', { name: 'Attune · 마법 아이템 조율' }).getByRole('checkbox', { name: 'Ring · 미조율' }).check();
  const repair = wrap.getByRole('group', { name: 'Repair · 장비 수리' });
  await repair.getByRole('checkbox', { name: 'Mail · 내구도 D4' }).check();
  await expect(repair.getByRole('button', { name: 'D8 · 원래 값' })).toHaveAttribute('aria-pressed', 'true');
  const ledger = wrap.getByRole('list', { name: '야영 활동 합계' }).or(wrap.locator('.camp-ledger').first());
  await expect(ledger.first()).toContainText('Attunement Crystal 1');
  await expect(ledger.first()).toContainText('Crafting Supplies 2');

  const die = textbox(wrap, '직접 굴린 D20');
  await die.fill('12');
  await die.press('Enter');
  const attune = wrap.getByRole('region', { name: '야영 조율 굴림' });
  await enterRoll(attune, '아이템 희귀도 D10', '1');
  await enterRoll(attune, '속성 1 D20', '1');
  await enterRoll(attune, '피해 유형 D20', '1');
  await expect(attune).toContainText('장부 이름 → Ring · Uncommon');

  await go(page, '저널');
  const journal = page.getByRole('group', { name: '종이 시트에 반영' });
  await expect(journal.getByRole('checkbox', { name: /^Ring · Uncommon .*\(야영 조율\)$/ })).toBeVisible();
  await expect(journal.getByRole('checkbox', { name: 'Mail 수리 · 내구도 D4 → D8 (야영)' })).toBeVisible();
});

test('worn magic properties raise the matching check and show on the character tab', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/play');
  const gear = await openDrawer(page, '장비');
  await gear.getByRole('button', { name: '장비 추가', exact: true }).click();
  const form = gear.getByRole('form', { name: '장비 등록' });
  await textbox(form, '품목 이름').fill('Ring · Uncommon · Perception +10 · 최대 Sanity +5');
  await form.getByRole('combobox', { name: '보관 위치' }).selectOption('equipped');
  await form.getByRole('button', { name: '장부에 저장' }).click();
  await closeDrawer(page);

  await go(page, '조우·전투');
  const combat = page.getByRole('region', { name: '조우와 전투 도구' });
  await choose(combat, '조우 방식', 'search');
  await combat.getByRole('searchbox', { name: '생물 이름', exact: true }).fill('Necropede');
  await combat.getByRole('button', { name: 'Necropede', exact: true }).click();
  const start = combat.getByRole('region', { name: '조우 시작 계산기' });
  await textbox(start, 'PC 최고 Perception').fill('70');
  await expect(start).toContainText('보정된 Perception 80');
  await expect(start).toContainText('Ring · Initiative +10');

  const drawer = await openDrawer(page, '캐릭터');
  await drawer.getByRole('group', { name: '캐릭터 항목' }).getByRole('button', { name: /^상태/ }).click();
  const effects = drawer.getByRole('region', { name: '장비 효과' });
  await expect(effects).toContainText('Ring · Perception +10 (판정에 자동 반영)');
  await expect(effects).toContainText('최대 Sanity +5');
});
