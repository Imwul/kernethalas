import { expect, test, type Page } from '@playwright/test';
import { choose, chosen } from './helpers/choice';

async function seed(page: Page) {
  await page.addInitScript(() => {
    if (!localStorage.getItem('kn-play-room-v1')) localStorage.setItem('kn-play-room-v1', JSON.stringify({ slots: {
      pcCharacter: { name: 'Dusk', level: 8, weapon: 'Bludgeoning Weapons', defense: 'Dodge', dedication: 'Mace',
        masteries: [{ id: 'm-weapon-master', tier: 1 }, { id: 'm-brawler', tier: 5 }] },
      skillPresets: { 'Bludgeoning Weapons': 50, Dodge: 50 },
    } }));
    if (!localStorage.getItem('kn-play-gear-v1')) localStorage.setItem('kn-play-gear-v1', JSON.stringify({ entries: [], items: [
      { id: 'w2', name: 'Mace', count: 1, location: 'belt', weight: 'normal' },
      { id: 'w3', name: 'Dagger', count: 1, location: 'belt', weight: 'light' },
    ] }));
  });
}

test('Mastery rules reach the PC attack, its Damage Pool and the PC defense', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await seed(page);
  await page.goto('/play');
  await page.getByRole('navigation', { name: '플레이 단계' }).getByRole('button', { name: '조우·전투', exact: true }).click();
  const combat = page.getByRole('region', { name: '조우와 전투 도구' });
  await choose(combat, '조우 방식', 'search');
  await combat.getByRole('searchbox', { name: '생물 이름', exact: true }).fill('Necropede');
  await combat.getByRole('button', { name: 'Necropede', exact: true }).click();
  const card = combat.getByRole('region', { name: '전투 카드' });

  // Perfect Blocking Stance: a later Reaction in the round costs −10 each.
  const enemy = card.getByRole('region', { name: '적 공격' });
  if (await enemy.count() === 0) {
    await card.getByRole('textbox', { name: '직접 굴린 값' }).first().fill('1');
    await card.getByRole('textbox', { name: '직접 굴린 값' }).first().press('Enter');
  }
  const defense = card.getByRole('region', { name: '공격 판정 해석기' }).first();
  await choose(defense, '이번 라운드 PC 반응 순서', '3');
  await expect(defense.getByLabel('방어자 계산 수치')).toContainText('3번째 반응 (Perfect Blocking Stance) −20');

  await card.getByRole('button', { name: 'PC 공격', exact: true }).click();
  await choose(card, '무기', 'Mace');
  const pane = card.locator('#' + await card.getByRole('button', { name: 'PC 공격', exact: true }).getAttribute('aria-controls'));
  const line = pane.locator('.creature-attack-line');
  // Dedication: +D4 to the pool and +10 to the attack.
  await expect(line).toContainText('피해 풀 D6+D4 · 주사위 하나를 고름');
  await expect(line).toContainText('Dedication +D4 Bludgeoning');
  const attack = pane.getByRole('region', { name: '공격 판정 해석기' });
  await expect(attack.getByLabel('공격자 계산 수치')).toContainText('Dedication +10');
  // Dual wielding two one-handed weapons: −40 and +1 damage.
  await pane.getByRole('checkbox', { name: /쌍수/ }).check();
  await expect(attack.getByLabel('공격자 계산 수치')).toContainText('쌍수 −40');
  await expect(line).toContainText('쌍수 피해 +1');
  await pane.getByRole('checkbox', { name: /쌍수/ }).uncheck();
  // Aiming at a Hit Location takes Disadvantage.
  await choose(pane, '명중 부위', 'Head');
  await expect(pane).toContainText('부위 조준 · 공격 Disadvantage');

  await choose(attack, '방어 방식', 'automatic');
  await expect(pane.getByRole('region', { name: '적 명중 부위' })).toContainText('조준 · ');
  const damage = pane.getByRole('region', { name: '피해 계산기', exact: true });
  const roll = damage.getByRole('group', { name: /Mace 피해/ });
  await roll.getByRole('textbox', { name: '직접 굴린 값' }).fill('2 4');
  await roll.getByRole('button', { name: '확인', exact: true }).click();
  // The PC picks the die: highest first, any other on request.
  await expect(damage.getByRole('textbox', { name: '선택 주사위' })).toHaveValue('4');
  await roll.getByRole('radio').first().check();
  await expect(damage.getByRole('textbox', { name: '선택 주사위' })).toHaveValue('2');
  await expect(chosen(damage, '공격 판정')).toHaveAttribute('data-value', '1');
  const face = roll.locator('.damage-pool-face .readout').first();
  await expect(face).toHaveCSS('font-family', /IM Fell English/);
  await expect(face).toHaveCSS('color', await roll.locator('.loot-roll-result .readout').evaluate((node) => getComputedStyle(node).color));
  await choose(pane, '무기', '맨손');
  await expect(line).toContainText('Stonefists · D6');
  await expect(damage.getByRole('textbox', { name: '선택 주사위' })).toHaveValue('');
  await expect(damage.getByRole('combobox', { name: '피해 유형' })).toHaveValue('Bludgeoning');
});
