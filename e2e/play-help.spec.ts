import { expect, test, type Page } from '@playwright/test';
import { openDrawer } from './helpers/play-desk';

const tray = (page: Page) => page.getByRole('region', { name: '다음 행동 바로가기' });

test('the side column answers the stage questions in place and hands other words to the site search', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 1024 });
  await page.goto('/play');
  const help = page.getByRole('region', { name: '이럴 땐?' });
  const question = help.getByRole('button', { name: '광원이 다 떨어졌어요' });
  await question.click();
  await expect(question).toHaveAttribute('aria-expanded', 'true');
  await expect(help).toContainText('Resolve를 판정해 실패하면 Sanity 1을 잃습니다');
  await help.getByRole('link', { name: '실명' }).click();
  await expect(page.getByRole('dialog', { name: /실명/ })).toBeVisible();
  await page.getByRole('dialog', { name: /실명/ }).getByRole('button', { name: '참고 패널 닫기' }).click();

  await help.getByRole('button', { name: '앱 사용' }).click();
  await expect(help.getByRole('button', { name: '주사위를 잘못 입력했어요' })).toBeVisible();
  const search = help.getByRole('searchbox', { name: '질문 찾기' });
  await search.fill('도주');
  await expect(help.getByRole('button', { name: '도망치고 싶어요' })).toBeVisible();
  await search.fill('Vaelorian');
  await expect(help).toContainText('이 질문 목록에는 맞는 것이 없습니다');
  await help.getByRole('button', { name: /색인 전체에서/ }).click();
  await expect(page.getByRole('dialog', { name: '규칙 검색' }).getByLabel('검색어')).toHaveValue('Vaelorian');
});

test('on a phone the questions, free checks and dice sit in one drawer, and a free result goes into the journal note', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/play');
  // The side column is under the stage here, so the questions live only in the drawer.
  await expect(page.locator('.play-context > .play-help')).toBeHidden();
  const drawer = await openDrawer(page, '이럴 땐?');
  await drawer.getByRole('button', { name: '방과 통로는 무엇이 다른가요?' }).click();
  await expect(drawer).toContainText('통로에서 15 이상');
  const tools = drawer.getByRole('region', { name: '자유 굴림과 판정' });
  await tools.getByRole('combobox', { name: '판정할 수치' }).selectOption('Reason');
  const check = tools.getByRole('group', { name: /자유 판정 · Reason/ });
  await check.getByLabel('Reason 수치', { exact: true }).fill('45');
  const roll = check.getByLabel('직접 굴린 D100', { exact: true });
  await roll.fill('62');
  await roll.press('Enter');
  await expect(check).toContainText('실패');
  await tools.getByRole('button', { name: '저널 메모에 남기기' }).click();
  await tools.getByRole('button', { name: '2D6', exact: true }).click();
  const dice = tools.getByRole('group', { name: /자유 굴림 2D6/ });
  await dice.getByLabel('직접 굴린 값').fill('3 5');
  await dice.getByRole('button', { name: '확인', exact: true }).click();
  await expect(dice.getByRole('status')).toContainText('8');
  await tools.getByRole('button', { name: '저널 메모에 남기기' }).click();
  await drawer.getByRole('button', { name: '서랍 닫기' }).click();
  await page.getByRole('navigation', { name: '플레이 단계' }).getByRole('button', { name: '저널', exact: true }).click();
  await expect(page.getByRole('textbox', { name: '덧붙일 메모 (선택)' })).toHaveValue('Reason 판정 · D100 62 / 45 · 실패\n2D6 · 3 + 5 = 8');
  // A free check is not a step of the place, so it never holds up moving on.
  await expect(tray(page).locator('#play-jump-roll-target')).toContainText('다음 장소');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('a die typed before its score is kept, and Enter in the score sends it', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 1024 });
  await page.addInitScript(() => {
    if (!localStorage.getItem('kn-play-room-v1')) localStorage.setItem('kn-play-room-v1', JSON.stringify({ slots: {
      pcCharacter: { name: 'Dusk', level: 2, weapon: 'Bladed Weapons', defense: 'Dodge' }, skillPresets: { Perception: 50, Dodge: 50 } } }));
  });
  await page.goto('/play');
  await page.getByRole('navigation', { name: '플레이 단계' }).getByRole('button', { name: '조우·전투', exact: true }).click();
  const tools = page.getByRole('region', { name: '조우와 전투 도구' });
  await tools.locator('[data-value="search"]').first().click();
  await tools.getByRole('searchbox').first().fill('Astral Beast');
  await tools.getByRole('button', { name: 'Astral Beast', exact: true }).last().click();
  const entry = tray(page).getByRole('textbox', { name: '다음 굴림 결과 입력' });
  for (const value of ['50', '40']) { await entry.fill(value); await entry.press('Enter'); }
  await page.getByRole('group', { name: '이번 턴 행동', exact: true }).getByRole('button', { name: /^적 행동/ }).click();
  await entry.fill('1');
  await entry.press('Enter');
  await expect(tray(page).locator('#play-jump-roll-target')).toContainText('Spellward');
  await entry.fill('66');
  await entry.press('Enter');
  await expect(tray(page).getByRole('status')).toContainText('먼저 입력할 값 · Spellward 수치');
  await expect(tray(page).getByRole('status')).toContainText('굴린 66');
  const score = page.getByRole('textbox', { name: 'Spellward 수치' });
  await expect(score).toBeFocused();
  await score.fill('45');
  await score.press('Enter');
  await expect(tray(page).locator('#play-jump-roll-target')).toContainText('Arcane 피해');
  await expect(entry).toBeFocused();
});
