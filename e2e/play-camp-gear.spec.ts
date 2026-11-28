import { expect, test, type Locator, type Page } from '@playwright/test';
import { closeDrawer, openDrawer, openPane } from './helpers/play-desk';
import { choose } from './helpers/choice';
import { skillRoll } from './helpers/skill-roll';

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

test('tracked Health and Toughness take recorded damage and add worn maximums', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/play');
  const gear = await openDrawer(page, '장비');
  await gear.getByRole('button', { name: '장비 추가', exact: true }).click();
  const form = gear.getByRole('form', { name: '장비 등록' });
  await textbox(form, '품목 이름').fill('Vitalbane Cinch');
  await form.getByRole('combobox', { name: '보관 위치' }).selectOption('equipped');
  await form.getByRole('button', { name: '장부에 저장' }).click();
  await closeDrawer(page);

  const drawer = await openDrawer(page, '캐릭터');
  await drawer.getByRole('group', { name: '캐릭터 항목' }).getByRole('button', { name: /^상태/ }).click();
  const vitals = drawer.getByRole('region', { name: 'Health · Toughness · Aether' });
  await textbox(vitals, '최대 Health').fill('17');
  await textbox(vitals, '현재 Health').fill('12');
  await textbox(vitals, '최대 Toughness').fill('25');
  await textbox(vitals, '현재 Toughness').fill('2');
  await expect(vitals).toContainText('최대치에 장비 +5 포함');
  await closeDrawer(page);
  const bar = page.getByRole('group', { name: '캐릭터 상태와 경고' });
  await expect(bar).toContainText('HP 12/17');

  await go(page, '조우·전투');
  const combat = page.getByRole('region', { name: '조우와 전투 도구' });
  await choose(combat, '조우 방식', 'search');
  await combat.getByRole('searchbox', { name: '생물 이름', exact: true }).fill('Fangvine');
  await combat.getByRole('button', { name: 'Fangvine', exact: true }).click();
  await combat.getByRole('region', { name: '전투 바로가기', exact: true }).getByRole('button', { name: '적 행동 D6', exact: true }).click();
  const card = combat.getByRole('region', { name: '전투 카드' });
  await textbox(card, '직접 굴린 값').fill('3');
  await card.getByRole('button', { name: '확인', exact: true }).click();
  const attack = card.getByRole('region', { name: '적 공격' });
  await textbox(attack, '방어자 수치').fill('50');
  await textbox(attack, '공격자 D100').fill('31');
  await textbox(attack, '방어자 D100').fill('79');
  const location = card.getByRole('region', { name: 'PC 명중 부위' });
  await textbox(location, '직접 굴린 값').fill('10');
  await location.getByRole('button', { name: '확인', exact: true }).click();
  const damage = card.getByRole('region', { name: 'PC 받는 피해 계산기' });
  const pool = damage.getByRole('group', { name: /Thorned Assault 피해/ });
  await textbox(pool, '직접 굴린 값').fill('4');
  await pool.getByRole('button', { name: '확인', exact: true }).click();
  await textbox(damage, '대상 부위 Armor').fill('0');
  // The tracked Toughness fills the field.
  await expect(textbox(damage, '현재 Toughness')).toHaveValue('2');
  const apply = damage.getByRole('region', { name: 'PC 피해 적용' });
  await expect(apply.locator('dd')).toHaveText(['−2', '−2']);
  await apply.getByRole('button', { name: '캐릭터에 피해 반영' }).click();
  await expect(bar).toContainText('HP 10/17');
  await expect(apply.getByRole('button', { name: '캐릭터에 반영됨' })).toBeDisabled();
  await expect(apply.locator('dd')).toHaveText(['−2', '−2']);
});

test('a pending camp growth mark can be cleared as already resolved at the table', async ({ page }) => {
  await page.goto('/play');
  const explore = page.getByRole('region', { name: '장소 탐험', exact: true });
  await explore.getByRole('button', { name: '방', exact: true }).click();
  const tension = explore.getByRole('region', { name: '긴장 주사위', exact: true }).getByLabel('긴장 주사위 굴린 값');
  await tension.fill('3');
  await tension.press('Enter');
  for (const [label, value] of [['조우 판정', '9'], ['이벤트', '39']]) {
    const input = explore.getByRole('region', { name: label, exact: true }).getByLabel('직접 굴린 값');
    await input.fill(value);
    await input.press('Enter');
  }
  await skillRoll(explore, 'Reason 판정', 'Reason', 45, 33);
  await go(page, '휴식·정리');
  const wrap = page.getByRole('region', { name: '휴식과 전리품 정리' });
  await wrap.getByRole('button', { name: '야영', exact: true }).click();
  const reminder = wrap.getByRole('group', { name: '야영 성장 대기' });
  await expect(reminder).toContainText('Reason');
  await reminder.getByRole('button', { name: 'Reason 성장 처리함 · 표시 지우기' }).click();
  await expect(reminder).toHaveCount(0);
});

test('using ledger items applies their effects to the tracked character and the ledger', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/play');
  const gear = await openDrawer(page, '장비');
  await register(gear, 'Heal 물약 · 기본 효과 D6+2 Wounds 즉시 회복');
  await register(gear, 'Draught of Vitality');
  await register(gear, '자수정 반지');
  await closeDrawer(page);

  const drawer = await openDrawer(page, '캐릭터');
  await drawer.getByRole('group', { name: '캐릭터 항목' }).getByRole('button', { name: /^상태/ }).click();
  const vitals = drawer.getByRole('region', { name: 'Health · Toughness · Aether' });
  await textbox(vitals, '최대 Health').fill('14');
  await textbox(vitals, '현재 Health').fill('6');
  await textbox(vitals, '최대 Toughness').fill('25');
  await textbox(vitals, '현재 Toughness').fill('20');
  const use = drawer.getByRole('region', { name: '아이템 사용' });

  await use.getByRole('listitem').filter({ hasText: 'Heal 물약 마시기' }).getByRole('button', { name: '사용' }).click();
  const heal = use.getByRole('group', { name: /Heal 물약 마시기 · 굴림 D6\+2/ });
  await textbox(heal, '직접 굴린 값').fill('4');
  await heal.getByRole('button', { name: '확인', exact: true }).click();
  await expect(use.getByRole('list', { name: '사용 결과' })).toContainText('Health +6 (Heal 물약)');
  await use.getByRole('button', { name: '사용하고 장부에서 1개 빼기' }).click();
  await expect(textbox(vitals, '현재 Health')).toHaveValue('12');

  await use.getByRole('listitem').filter({ hasText: 'Draught of Vitality 마시기' }).getByRole('button', { name: '사용' }).click();
  const draught = use.getByRole('group', { name: /Draught of Vitality 마시기 · D4/ });
  await textbox(draught, '직접 굴린 값').fill('3');
  await draught.getByRole('button', { name: '확인', exact: true }).click();
  await use.getByRole('button', { name: '사용하고 장부에서 1개 빼기' }).click();
  await expect(textbox(vitals, '최대 Health')).toHaveValue('17');
  await expect(textbox(vitals, '현재 Health')).toHaveValue('15');

  await use.getByRole('listitem').filter({ hasText: '자수정 반지 끼기' }).getByRole('button', { name: '사용' }).click();
  const ring = use.getByRole('group', { name: /자수정 반지 끼기 · 임시 Toughness 2D10/ });
  await textbox(ring, '직접 굴린 값').fill('5 6');
  await ring.getByRole('button', { name: '확인', exact: true }).click();
  await use.getByRole('button', { name: '사용하고 장부에서 1개 빼기' }).click();
  await expect(vitals).toContainText('임시 Toughness 11');
  // Used items are gone from the list.
  await expect(use.getByRole('listitem')).toHaveCount(0);
});

test('the domain Overseer Influence changes the creatures fought there but not the Overseer', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/play');
  const drawer = await openDrawer(page, '도메인');
  const domain = drawer.getByRole('region', { name: '도메인 효과', exact: true });
  const roll = async (group: string, value: string) => {
    const input = domain.getByRole('group', { name: group, exact: true }).getByRole('textbox', { name: '직접 굴린 값', exact: true });
    await input.fill(value);
    await input.press('Enter');
  };
  await roll('Overseer D10', '2');
  await roll('Overseer 영향력 D10', '4');
  await closeDrawer(page);

  await go(page, '조우·전투');
  const combat = page.getByRole('region', { name: '조우와 전투 도구' });
  await choose(combat, '조우 방식', 'search');
  await combat.getByRole('searchbox', { name: '생물 이름', exact: true }).fill('Necropede');
  await combat.getByRole('button', { name: 'Necropede', exact: true }).click();
  const card = combat.getByRole('region', { name: '전투 카드' });
  await expect(card.getByRole('region', { name: '이 도메인의 영향' })).toContainText('Combat Skill +10 (Skilled)');

  await combat.getByRole('button', { name: '다른 생물 추가' }).click();
  await combat.getByRole('searchbox', { name: '추가할 생물 이름' }).fill('Dreadlord');
  await combat.getByRole('button', { name: 'Dreadlord', exact: true }).click();
  await combat.getByRole('button', { name: /^Dreadlord/ }).first().click();
  await expect(card.getByRole('region', { name: '이 도메인의 영향' })).toHaveCount(0);
});

test('camp posts its gear changes to the ledger from the camp result in one step', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/play');
  const gear = await openDrawer(page, '장비');
  await register(gear, 'Crafting Supplies', '5');
  await register(gear, 'Ration', '2');
  await closeDrawer(page);
  await go(page, '휴식·정리');
  const wrap = page.getByRole('region', { name: '휴식과 전리품 정리' });
  await wrap.getByRole('button', { name: '야영', exact: true }).click();
  await wrap.getByLabel('방어벽 재료 수').fill('2');
  await wrap.getByRole('button', { name: /^요리 · 제작 · 그 밖의 야영 활동/ }).click();
  await wrap.getByLabel('제작할 Bandage 수').fill('1');
  const die = textbox(wrap, '직접 굴린 D20');
  await die.fill('15');
  await die.press('Enter');
  const apply = wrap.getByRole('region', { name: '야영 결과를 장비 장부에 반영' });
  await expect(apply).toContainText('Crafting Supplies −3 (야영)');
  await apply.getByRole('button', { name: /^모두 반영/ }).click();
  await expect(apply).toContainText('모두 반영됨');
  const ledger = await openDrawer(page, '장비');
  const amount = (name: string) => ledger.locator('.play-gear-groups li').filter({ has: page.getByText(name, { exact: true }) }).locator('.play-gear-amount');
  await expect(amount('Crafting Supplies')).toHaveText('2');
  await expect(amount('Ration')).toHaveText('1');
  await expect(amount('Bandage')).toHaveText('1');
});
