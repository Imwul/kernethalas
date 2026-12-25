import { expect, test, type Page } from '@playwright/test';

const tray = (page: Page) => page.getByRole('region', { name: '다음 행동 바로가기' });
const target = (page: Page) => tray(page).locator('#play-jump-roll-target');
/** Types each die into the tray, waiting for the tray to move on before the next one, as a player would. */
async function type(page: Page, ...values: string[]) {
  const entry = tray(page).getByRole('textbox', { name: '다음 굴림 결과 입력' });
  for (const value of values) {
    const before = await target(page).innerText();
    await entry.fill(value);
    await entry.press('Enter');
    await expect(target(page)).not.toHaveText(before);
  }
}

test('damage taken off the enemy Health on the desk ends the fight from the tray at 0, with undo and correction', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 1024 });
  await page.addInitScript(() => {
    if (!localStorage.getItem('kn-play-room-v1')) localStorage.setItem('kn-play-room-v1', JSON.stringify({ slots: {
      pcCharacter: { name: 'Dusk', level: 1, weapon: 'Bladed Weapons', defense: 'Dodge' }, skillPresets: { Perception: 50, Dodge: 50, 'Bladed Weapons': 60 } } }));
    if (!localStorage.getItem('kn-play-gear-v1')) localStorage.setItem('kn-play-gear-v1', JSON.stringify({ entries: [], items: [
      { id: 'sword', name: 'Bastard Sword', count: 1, location: 'equipped', weight: 'normal' }] }));
  });
  await page.goto('/play');
  await page.getByRole('navigation', { name: '플레이 단계' }).getByRole('button', { name: '조우·전투', exact: true }).click();
  const tools = page.getByRole('region', { name: '조우와 전투 도구' });
  await tools.locator('[data-value="search"]').first().click();
  await tools.getByRole('searchbox').first().fill('Blightfang Rats');
  await tools.getByRole('button', { name: 'Blightfang Rats', exact: true }).last().click();
  await type(page, '50', '40');
  // PC wins Initiative: hit, location, a D6 of 2 (no Armor; Slashing adds 1 to 3 or less).
  await type(page, '12', '90', '10', '2');
  await expect(target(page)).toContainText('적 Health에서 3 빼기');
  const step = tray(page).getByRole('button', { name: '다음 단계 진행' });
  await step.click();
  const left = page.getByRole('region', { name: '적 정보' }).locator('.creature-enemy-health');
  await expect(left).toHaveText('남은 Health 3 / 6');
  // Correcting the die corrects what was taken off.
  const damage = page.getByRole('region', { name: 'Blightfang Rats Health' });
  await page.getByRole('region', { name: '피해 계산기', exact: true }).locator('.dice-slot-face').last().click();
  await type(page, '5');
  await expect(damage.getByRole('button', { name: /반영한 값 고치기 · −5/ })).toBeVisible();
  await step.click();
  await expect(left).toHaveText('남은 Health 1 / 6');
  await tray(page).getByRole('button', { name: '직전 굴림 되돌리기' }).click();
  await expect(left).toHaveText('남은 Health 3 / 6');
  await step.click();
  await expect(left).toHaveText('남은 Health 1 / 6');

  await page.getByRole('button', { name: '새 공격 판정' }).click();
  await type(page, '13', '91', '10', '6');
  await step.click();
  await expect(left).toHaveText('남은 Health 0 / 6 · 처치');
  await expect(target(page)).toContainText('승리 후 전투 마치기');
});

test('damage from outside an attack result comes off the enemy Health by hand, and healing goes back', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 1024 });
  await page.addInitScript(() => {
    if (!localStorage.getItem('kn-play-room-v1')) localStorage.setItem('kn-play-room-v1', JSON.stringify({ slots: {
      pcCharacter: { name: 'Dusk', level: 1, weapon: 'Bladed Weapons', defense: 'Dodge' }, skillPresets: { Perception: 50, Dodge: 50, 'Bladed Weapons': 60 } } }));
  });
  await page.goto('/play');
  await page.getByRole('navigation', { name: '플레이 단계' }).getByRole('button', { name: '조우·전투', exact: true }).click();
  const tools = page.getByRole('region', { name: '조우와 전투 도구' });
  await tools.locator('[data-value="search"]').first().click();
  await tools.getByRole('searchbox').first().fill('Blightfang Rats');
  await tools.getByRole('button', { name: 'Blightfang Rats', exact: true }).last().click();
  await type(page, '50', '40');
  const panel = page.getByRole('region', { name: '적 정보' });
  await panel.getByRole('button', { name: '다른 피해·회복 반영' }).click();
  const amount = panel.getByRole('textbox', { name: 'Blightfang Rats Health에 반영할 양' });
  await amount.fill('4');
  await panel.getByRole('button', { name: '피해 빼기' }).click();
  await expect(panel.locator('.creature-enemy-health')).toHaveText('남은 Health 2 / 6');
  await amount.fill('1');
  await panel.getByRole('button', { name: '회복 더하기' }).click();
  await expect(panel.locator('.creature-enemy-health')).toHaveText('남은 Health 3 / 6');
  await amount.fill('3');
  await amount.press('Enter');
  await expect(panel.locator('.creature-enemy-health')).toHaveText('남은 Health 0 / 6 · 처치');
  await expect(target(page)).toContainText('승리 후 전투 마치기');
});
