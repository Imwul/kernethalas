import { expect, test, type Page } from '@playwright/test';
import { openDrawer, openPane } from './helpers/play-desk';
import { choose } from './helpers/choice';

const dock = (page: Page) => page.getByRole('region', { name: '다음 행동 바로가기' });
const target = (page: Page) => dock(page).locator('#play-jump-roll-target');
const nextStep = (page: Page) => dock(page).getByRole('button', { name: '다음 단계 진행' });

async function type(page: Page, value: string) {
  const entry = dock(page).getByRole('textbox', { name: '다음 굴림 결과 입력' });
  await entry.fill(value);
  await entry.press('Enter');
}

/** A tracked survivor in Plate with a Dodge of 50. */
async function start(page: Page, creature?: string) {
  await page.addInitScript(() => {
    if (localStorage.getItem('kn-play-room-v1')) return;
    localStorage.setItem('kn-play-room-v1', JSON.stringify({ slots: {
      pcCharacter: { name: 'Dusk', level: 1, weapon: 'Bladed Weapons', defense: 'Dodge', exhaustion: 0, sanity: 10, sanityMax: 12,
        vitals: { health: 10, healthMax: 10, toughness: 20, toughnessMax: 20, aether: 8, aetherMax: 8 } },
      skillPresets: { 'Bladed Weapons': 60, Dodge: 50, Resolve: 40, Perception: 60, Endurance: 40 },
    } }));
    localStorage.setItem('kn-play-gear-v1', JSON.stringify({ entries: [], items: [
      { id: 'sword', name: 'Longsword', count: 1, location: 'equipped', weight: 'normal' },
      { id: 'plate', name: 'Plate', count: 1, location: 'equipped', weight: 'normal', integrity: 'D12' },
    ] }));
  });
  await page.goto('/play');
  if (!creature) return;
  await page.getByRole('navigation', { name: '플레이 단계' }).getByRole('button', { name: '조우·전투', exact: true }).click();
  const combat = page.getByRole('region', { name: '조우와 전투 도구' });
  await choose(combat, '조우 방식', 'search');
  await combat.getByRole('searchbox', { name: '생물 이름', exact: true }).fill(creature);
  await combat.getByRole('button', { name: creature, exact: true }).click();
}

test('the tray rolls the die it names and leaves the results around it alone', async ({ page }) => {
  await start(page);
  const explore = page.getByRole('region', { name: '장소 탐험', exact: true });
  await type(page, '29');
  await type(page, '8');
  await expect(target(page)).toContainText('긴장 주사위');
  await dock(page).getByRole('button', { name: '다음 굴림 자동 굴리기' }).click();
  await expect(target(page)).not.toContainText('긴장 주사위');
  await expect(explore.getByRole('img', { name: /29번 방 모양/ })).toBeVisible();
});

test('an exchange runs from the enemy action to the next attack in the tray, with worn Armor and fresh dice', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page, 'Bone Golem');
  const card = page.getByRole('region', { name: '전투 카드' });
  await type(page, '90');
  await type(page, '10');
  // The enemy's side goes first, so its action is the next roll.
  await expect(target(page)).toContainText('행동');
  await type(page, '5');
  await expect(target(page)).toContainText('공격자');
  // The rolled action stays: the tray's roll is the attack D100, not the action again.
  await dock(page).getByRole('button', { name: '다음 굴림 자동 굴리기' }).click();
  await expect(target(page)).toContainText('방어자');
  await expect(card).toContainText('Rending Strike');
  await expect(card.getByLabel('방어자 계산 수치')).toHaveText('기본 50 · Plate −20 = 30');
  await card.getByRole('textbox', { name: '공격자 D100', exact: true }).fill('12');
  await type(page, '80');
  await type(page, '11');
  await expect(card).toContainText('가슴 명중 적용 · Plate Armor 3');
  await type(page, '6');
  // D6 6 against Armor 3, of which Penetrating ignores 1; Slashing adds 1 to a small remainder only.
  await expect(target(page)).toContainText('캐릭터에 피해 반영');
  await nextStep(page).click();
  await expect(target(page)).toContainText('새 공격 판정');
  await nextStep(page).click();

  await expect(target(page)).toContainText('공격자');
  await type(page, '13');
  await type(page, '95');
  await type(page, '11');
  await type(page, '4');
  // The desk keeps the enemy's Health when asked: taking the damage off is the next step, then the enemy's turn.
  await expect(target(page)).toContainText('적 Health에서 2 빼기');
  await nextStep(page).click();
  await expect(page.getByRole('region', { name: '적 정보' }).getByRole('status').first()).toContainText('남은 Health');
  await expect(target(page)).toContainText('적의 새 행동');
  await card.getByRole('button', { name: '새 공격 판정' }).click();
  // The second attack asks for both dice again, and the same dice do not bring back the first one's hit.
  await expect(card.getByRole('textbox', { name: '공격자 D100', exact: true })).toHaveValue('');
  await expect(card.getByRole('textbox', { name: '방어자 D100', exact: true })).toHaveValue('');
  await expect(card.getByRole('textbox', { name: '공격자 수치', exact: true })).toHaveValue('60');
  await type(page, '13');
  await type(page, '95');
  await expect(target(page)).toContainText('명중 부위');
  await dock(page).getByRole('button', { name: '직전 굴림 되돌리기' }).isEnabled();
  await page.reload();
  await expect(target(page)).toContainText('명중 부위');
});

test('the PC’s attack opens when the PC’s side wins Initiative', async ({ page }) => {
  await start(page, 'Bone Golem');
  await type(page, '10');
  await type(page, '90');
  const sides = page.getByRole('group', { name: '공격하는 쪽' });
  await expect(sides.getByRole('button', { name: 'PC 공격', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(target(page)).toContainText('공격자');
  // Turning back to the enemy stays the player's choice.
  await sides.getByRole('button', { name: /^적 행동/ }).click();
  await page.reload();
  await expect(sides.getByRole('button', { name: /^적 행동/ })).toHaveAttribute('aria-pressed', 'true');
});

test('a failed fear check costs Sanity on the sheet, and a corrected roll takes it back', async ({ page }) => {
  await start(page, 'Wraithskull');
  const fear = page.getByRole('group', { name: /^Resolve · 조우당 1회/ });
  const sanity = page.getByText(/Sanity \d+\/12/).first();
  await type(page, '95');
  await fear.getByRole('button', { name: 'Sanity −2 기록' }).click();
  await expect(fear).toContainText('Sanity −2 (Frightening · Resolve 실패) · 기록함');
  await expect(sanity).toContainText('Sanity 8/12');
  await fear.getByRole('textbox', { name: 'Resolve D100' }).fill('99');
  await expect(sanity).toContainText('Sanity 10/12');
  const extra = fear.getByRole('group', { name: /Resolve 대실패 · Sanity 2 추가 손실/ }).getByRole('textbox', { name: '직접 굴린 값' });
  await extra.fill('3');
  await extra.press('Enter');
  await expect(sanity).toContainText('Sanity 5/12');
});

test('a fumbled check leaves its die to roll, and undo brings the check back', async ({ page }) => {
  await start(page);
  const drawer = await openDrawer(page, '캐릭터');
  await drawer.getByRole('group', { name: '캐릭터 항목' }).getByRole('button', { name: /^상태/ }).click();
  await drawer.getByRole('button', { name: /날 재료 먹기/ }).click();
  const check = drawer.getByRole('group', { name: '날 재료 Endurance 판정' });
  await check.getByRole('textbox', { name: '직접 굴린 D100' }).fill('99');
  await check.getByRole('textbox', { name: '직접 굴린 D100' }).press('Enter');
  const effects = page.getByRole('region', { name: '대성공·대실패 효과' });
  await expect(effects).toContainText('Endurance 대실패 · Exhaustion 증가');
  await expect(target(page)).toContainText('Endurance 대실패');
  await type(page, '4');
  await expect(effects).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: '현재 Exhaustion' })).toHaveValue('4');
  await dock(page).getByRole('button', { name: '직전 굴림 되돌리기' }).click();
  await expect(effects).toContainText('Endurance 대실패');
});

test('a magical enemy action deals its damage to the tracked survivor', async ({ page }) => {
  await start(page, 'Wraithskull');
  // Fear holds, the enemy's side goes first and uses Soul Drain.
  for (const value of ['12', '90', '10', '1']) await type(page, value);
  await expect(target(page)).toContainText('Spellward');
  const card = page.getByRole('region', { name: '전투 카드' });
  await card.getByRole('textbox', { name: 'Spellward 수치' }).fill('40');
  await type(page, '95');
  await type(page, '6');
  await expect(target(page)).toContainText('캐릭터에 피해 반영');
  await nextStep(page).click();
  await expect(page.getByText(/Tgh \d+\/20/).first()).toContainText('Tgh 14/20');
  await expect(target(page)).toContainText('새 공격 판정');
});

test('a trap’s difficulty die comes before its D100, and entering it is no error', async ({ page }) => {
  await start(page);
  const explore = page.getByRole('region', { name: '장소 탐험', exact: true });
  await explore.getByRole('button', { name: '방', exact: true }).click();
  const tension = explore.getByRole('region', { name: '긴장 주사위', exact: true });
  await choose(tension, '긴장 주사위 크기', '6');
  await tension.getByRole('textbox', { name: '긴장 주사위 굴린 값' }).fill('2');
  await tension.getByRole('textbox', { name: '긴장 주사위 굴린 값' }).press('Enter');
  const actions = explore.getByRole('region', { name: '선택 탐험 행동' });
  await openPane(actions, '문·함정 조사');
  await choose(actions, '조사할 대상', 'present');
  const check = actions.getByRole('group', { name: '탐지 판정', exact: true });
  // The tray follows the first pending die: the D8, then the D100.
  const pending = check.locator('[data-play-roll-pending]').first();
  await expect(pending).toHaveAttribute('data-play-roll-label', '탐지 판정 난이도');
  await check.getByLabel('난이도 D8', { exact: true }).fill('4');
  await check.getByLabel('난이도 D8', { exact: true }).press('Enter');
  await expect(check.getByRole('alert')).toHaveCount(0);
  await expect(pending).toHaveAttribute('data-play-roll-label', '탐지 판정');
  await check.getByLabel('직접 굴린 D100').fill('40');
  await check.getByLabel('직접 굴린 D100').press('Enter');
  await expect(check.getByRole('status')).toContainText('보정 후 Perception');
});
