import { expect, test, type Page } from '@playwright/test';

const tray = (page: Page) => page.getByRole('region', { name: '다음 행동 바로가기' });
async function type(page: Page, ...values: string[]) {
  const entry = tray(page).getByRole('textbox', { name: '다음 굴림 결과 입력' });
  for (const value of values) { await entry.fill(value); await entry.press('Enter'); }
}

test('an opened flight comes before the attack dice, and its retreat is the next step', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 1024 });
  await page.addInitScript(() => {
    if (!localStorage.getItem('kn-play-room-v1')) localStorage.setItem('kn-play-room-v1', JSON.stringify({ slots: {
      pcCharacter: { name: 'Dusk', level: 2, weapon: 'Bladed Weapons', defense: 'Dodge' }, skillPresets: { Perception: 50, Dodge: 50, 'Bladed Weapons': 55 } } }));
  });
  await page.goto('/play');
  await page.getByRole('navigation', { name: '플레이 단계' }).getByRole('button', { name: '조우·전투', exact: true }).click();
  const tools = page.getByRole('region', { name: '조우와 전투 도구' });
  await tools.locator('[data-value="search"]').first().click();
  await tools.getByRole('searchbox').first().fill('Necropede');
  await tools.getByRole('button', { name: 'Necropede', exact: true }).last().click();
  await type(page, '50', '40');
  await page.getByRole('group', { name: '이번 턴 행동', exact: true }).getByRole('button', { name: /^도주/ }).first().click();
  const shown = tray(page).locator('#play-jump-roll-target');
  await expect(shown).toContainText('도주 Dodge 판정');
  await type(page, '9');
  await expect(shown).toContainText('후퇴하고 적 편성 기록');
  await tray(page).getByRole('button', { name: '다음 단계 진행' }).click();
  // The retreat is written to the place's record first.
  await expect(page.getByRole('navigation', { name: '플레이 단계' }).getByRole('button', { name: '저널', exact: true }))
    .toHaveAttribute('aria-current', 'step');
  await expect(page.getByRole('region', { name: '이번 장소 기록' })).toContainText('후퇴');
});
