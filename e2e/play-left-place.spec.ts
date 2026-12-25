import { expect, test, type Page } from '@playwright/test';

const tray = (page: Page) => page.getByRole('region', { name: '다음 행동 바로가기' });
async function type(page: Page, ...values: string[]) {
  const entry = tray(page).getByRole('textbox', { name: '다음 굴림 결과 입력' });
  for (const value of values) { await entry.fill(value); await entry.press('Enter'); }
}

test('a "다음 장소" pressed too soon can be taken back until the first roll in the new place', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 1024 });
  await page.goto('/play');
  await type(page, '29', '8', '5', '3', '40');
  const stages = page.getByRole('navigation', { name: '플레이 단계' });
  await stages.getByRole('button', { name: '저널', exact: true }).click();
  await page.getByRole('textbox', { name: '장소 이름 (선택)' }).fill('지하 묘실');
  await tray(page).getByRole('button', { name: '다음 단계 진행' }).click();
  const notice = page.getByRole('status').filter({ hasText: '다음 장소로 넘어왔습니다' });
  await expect(notice).toContainText('지하 묘실 기록은 저널에 남았습니다');
  await notice.getByRole('button', { name: '이전 장소로 되돌리기' }).click();
  await expect(stages.getByRole('button', { name: '저널', exact: true })).toHaveAttribute('aria-current', 'step');
  await expect(page.getByRole('textbox', { name: '장소 이름 (선택)' })).toHaveValue('지하 묘실');
  await stages.getByRole('button', { name: '탐험', exact: true }).click();
  await expect(page.getByRole('img', { name: /29번 방 모양/ })).toBeVisible();
  await stages.getByRole('button', { name: '저널', exact: true }).click();

  // Once something is rolled in the new place there is no going back.
  await tray(page).getByRole('button', { name: '다음 단계 진행' }).click();
  await expect(notice).toBeVisible();
  await type(page, '55');
  await expect(notice).toHaveCount(0);
});
