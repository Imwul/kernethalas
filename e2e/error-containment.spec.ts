import { expect, test } from '@playwright/test';

test.describe('without the offline copy', () => {
  // The offline worker can fetch the file after the one reload and save the page; this is the case where nothing can.
  test.use({ serviceWorkers: 'block' });

  test('a page file that does not arrive asks for a connection', async ({ page }) => {
    await page.route(/\/assets\/Bestiary-[^/]*\.js$/, (route) => route.abort());
    await page.goto('/bestiary');
    const failure = page.getByRole('alert').filter({ hasText: '파일을 받지 못했습니다' });
    await expect(failure).toContainText('연결을 확인');
    await expect(failure.getByRole('button', { name: '다시 불러오기' })).toBeVisible();
  });
});

test('a bug in one stage says so and leaves the other stages, the tray and the records working', async ({ page }) => {
  // A record of the wrong shape stands in for a bug in the after-fight tools.
  await page.addInitScript(() => {
    if (!localStorage.getItem('kn-play-room-v1')) localStorage.setItem('kn-play-room-v1', JSON.stringify({ slots: { 'equipment/trade-confirmed': 5 } }));
  });
  await page.goto('/play');
  const tray = page.getByRole('region', { name: '다음 행동 바로가기' });
  await tray.getByRole('textbox', { name: '다음 굴림 결과 입력' }).fill('29');
  await tray.getByRole('textbox', { name: '다음 굴림 결과 입력' }).press('Enter');
  await expect(page.getByRole('img', { name: /29번 방 모양/ })).toBeVisible();
  const stages = page.getByRole('navigation', { name: '플레이 단계' });
  await stages.getByRole('button', { name: '휴식·정리', exact: true }).click();
  const failure = page.getByRole('alert').filter({ hasText: '휴식·정리 화면에서 오류가 났습니다' });
  await expect(failure).toContainText('연결 문제가 아니라 사이트의 버그입니다');
  await expect(failure.getByRole('button', { name: '오류 내용 복사' })).toBeVisible();
  await stages.getByRole('button', { name: '탐험', exact: true }).click();
  await expect(page.getByRole('img', { name: /29번 방 모양/ })).toBeVisible();

  // The broken record breaks the stage again on reopening; clearing that stage's input lets play go on.
  await stages.getByRole('button', { name: '휴식·정리', exact: true }).click();
  await failure.getByRole('button', { name: '다시 열기' }).click();
  await expect(failure.getByRole('button', { name: '이 화면의 입력 비우고 다시 열기' })).toBeVisible();
  await failure.getByRole('button', { name: '이 화면의 입력 비우고 다시 열기' }).click();
  await expect(failure).toHaveCount(0);
  await expect(page.getByRole('region', { name: '휴식과 전리품 정리' })).toBeVisible();
  await stages.getByRole('button', { name: '탐험', exact: true }).click();
  await expect(page.getByRole('img', { name: /29번 방 모양/ })).toBeVisible();
});
