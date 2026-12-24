import { expect, test } from '@playwright/test';
import { closeDrawer, openPane } from './helpers/play-desk';
import { choose } from './helpers/choice';
import { addSame, takeSide, turnBar } from './helpers/combat';
import { diceTray } from './helpers/dice';

test('the turn row opens both attack flows and target-specific abilities, and the enemy panel keeps the goals', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const key = 'kn-play-room-v1';
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ slots: { pcCharacter: {
      name: 'Dusk', level: 1, masteries: [{ id: 'm-flamecaster', tier: 1 }, { id: 'm-arcanist', tier: 2 }],
      goals: [{ name: 'Botanical Exterminator', progress: 6 }],
    } } }));
    const gear = 'kn-play-gear-v1';
    if (!localStorage.getItem(gear)) localStorage.setItem(gear, JSON.stringify({ entries: [], items: [{
      id: 'test-bandage', name: 'Bandage', count: 2, location: 'belt', weight: 'light',
    }] }));
  });
  await page.goto('/play');
  await page.getByRole('navigation', { name: '플레이 단계' }).getByRole('button', { name: '조우·전투', exact: true }).click();
  const combat = page.getByRole('region', { name: '조우와 전투 도구' });
  await choose(combat, '조우 방식', 'search');
  await combat.getByRole('searchbox', { name: '생물 이름', exact: true }).fill('Fangvine');
  await combat.getByRole('button', { name: 'Fangvine', exact: true }).click();
  const bar = turnBar(combat);
  await expect(combat.getByRole('region', { name: '적 정보' })).toContainText('Botanical Exterminator 6/50 · 처치 시 +1');
  // No turn tracker: no round counter, turn buttons, action checkboxes or reaction counter.
  await expect(bar.getByRole('checkbox')).toHaveCount(0);
  await expect(bar.getByRole('button', { name: /턴 시작|턴 종료|반응 \+1|턴·라운드/ })).toHaveCount(0);
  // Abilities stand under the row while the PC is the one acting.
  const abilities = combat.getByRole('group', { name: '배운 Mastery 바로 쓰기' });
  await expect(abilities).toHaveCount(0);
  await takeSide(combat, 'PC 공격');
  const fire = abilities.getByRole('button', { name: /^Fire Bolt/ });
  await expect(fire).toContainText('Fangvine 취약 · 피해 ×2');
  await fire.click();
  await expect(combat.getByRole('region', { name: 'PC Mastery 능력' }).getByRole('button', { name: 'Fire Bolt', exact: true }))
    .toHaveAttribute('aria-pressed', 'true');
  await addSame(combat);
  const spellTarget = combat.getByRole('combobox', { name: '능력 대상', exact: true });
  await spellTarget.selectOption({ label: 'Fangvine 1' });
  // The new target is on screen; its ability button opens the same pane for it.
  await takeSide(combat, 'PC 공격');
  await fire.click();
  await expect(spellTarget.locator('option:checked')).toHaveText('Fangvine 2');

  const waiting = diceTray(page).locator('#play-jump-roll-target');
  await takeSide(combat, 'PC 공격');
  await expect(combat.getByRole('region', { name: 'PC Mastery 능력' })).toBeHidden();
  await expect(waiting).toContainText('공격자');
  await takeSide(combat, '적 행동');
  await expect(waiting).toContainText('D6');
  await bar.getByRole('button', { name: '벨트 확인 (1)', exact: true }).click();
  await expect(page.locator('#play-drawer')).toContainText('Bandage');
  await closeDrawer(page);
  await openPane(bar, '도주');
  await expect(combat.getByRole('region', { name: '전투 도주' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
