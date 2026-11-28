import { expect, test, type Locator, type Page } from '@playwright/test';
import { detectTrap, skillRoll } from './helpers/skill-roll';
import { choose } from './helpers/choice';

async function physicalRoll(section: Locator, name: string, value: string) {
  const input = section.getByRole('textbox', { name, exact: true });
  await input.fill(value);
  await input.press('Enter');
}

async function enterPlace(page: Page, place: '방' | '통로', encounter: string) {
  await page.goto('/play');
  const explore = page.getByRole('region', { name: '장소 탐험', exact: true });
  await explore.getByRole('button', { name: place, exact: true }).click();
  const tension = explore.getByRole('region', { name: '긴장 주사위', exact: true });
  await tension.getByRole('combobox', { name: '긴장 주사위 크기' }).selectOption('6');
  await physicalRoll(tension, '긴장 주사위 굴린 값', '2');
  await physicalRoll(explore.getByRole('region', { name: '조우 판정', exact: true }), '직접 굴린 값', encounter);
  return { explore, tension };
}

test('a trap event opens the same environmental trap form at mobile width', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const { explore } = await enterPlace(page, '방', '9');
  const event = explore.getByRole('region', { name: '이벤트', exact: true });
  await physicalRoll(event, '직접 굴린 값', '7');
  const followUp = explore.getByRole('region', { name: '이벤트 후속 판정' });
  await followUp.getByRole('button', { name: '환경 함정 처리로', exact: true }).click();

  const actions = explore.getByRole('region', { name: '선택 탐험 행동' });
  await expect(actions.getByRole('button', { name: '환경 함정', exact: true })).toBeFocused();
  const trap = actions.getByRole('region', { name: '환경 함정 조사', exact: true });
  await expect(trap).toBeVisible();
  await expect(trap.getByRole('textbox', { name: '함정 여부 D10' })).toHaveCount(0);
  await expect(trap.getByRole('textbox', { name: '잠김 여부 D20' })).toHaveCount(0);
  await detectTrap(trap);
  await physicalRoll(trap, '함정 종류 D10', '2');
  await choose(trap, '함정 처리 방법', 'disarm');
  await skillRoll(trap, '해제 판정', 'Thievery', 50, 32, 4);
  await expect(trap.getByText('함정 해제 · XP +10', { exact: true })).toBeVisible();
  await page.reload();
  await followUp.getByRole('button', { name: '환경 함정 처리로', exact: true }).click();
  await expect(trap.getByText('함정 해제 · XP +10', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('room follow-up actions sit under one heading and a corridor offers only door investigation', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const { explore } = await enterPlace(page, '방', '9');
  await physicalRoll(explore.getByRole('region', { name: '이벤트', exact: true }), '직접 굴린 값', '59');
  const next = explore.getByRole('group', { name: '탐험 후속 행동' });
  for (const action of ['문·함정 조사', '환경 함정', '방 뒤지기', '깊은 수색']) {
    await expect(next.getByRole('button', { name: action, exact: true })).toBeVisible();
  }
  await expect(explore.getByRole('button', { name: '방 뒤지기로', exact: true })).toHaveCount(0);
  await expect(explore.getByRole('button', { name: '저널로', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1366);

  await explore.getByRole('button', { name: '통로', exact: true }).click();
  const encounter = explore.getByRole('region', { name: '조우 판정', exact: true });
  await encounter.getByRole('button', { name: /^D20 9 · .*다시 보기$/ }).click();
  await physicalRoll(encounter, '직접 굴린 값', '14');
  await expect(explore.getByRole('region', { name: '이벤트', exact: true })).toHaveCount(0);
  await expect(next.getByRole('button', { name: '문·함정 조사', exact: true })).toBeVisible();
  await expect(next.getByRole('button', { name: '방 뒤지기', exact: true })).toHaveCount(0);
  await expect(next.getByRole('button', { name: '깊은 수색', exact: true })).toHaveCount(0);
});

test('combat wrap-up links back to the current room with its encounter and tension rolls', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const { explore, tension } = await enterPlace(page, '방', '12');
  await explore.getByRole('button', { name: '조우 표로', exact: true }).click();
  const combat = page.getByRole('region', { name: '조우와 전투 도구' });
  await physicalRoll(combat, 'D6 결과', '4');
  await combat.getByRole('textbox', { name: 'D20 결과', exact: true }).fill('2');
  await combat.getByRole('button', { name: '생물 선택', exact: true }).click();
  await combat.getByRole('button', { name: '승리 후 전투 마치기', exact: true }).click();

  const resume = page.getByRole('group', { name: '이 장소 탐험 계속', exact: true });
  await expect(resume.getByRole('button', { name: '자물쇠·함정 처리', exact: true })).toBeVisible();
  await expect(resume.getByRole('button', { name: '방 뒤지기로', exact: true })).toBeVisible();
  await resume.getByRole('button', { name: '깊은 수색으로', exact: true }).click();
  const actions = explore.getByRole('region', { name: '선택 탐험 행동' });
  await expect(actions.getByRole('button', { name: '깊은 수색', exact: true })).toBeFocused();
  // finished entry rolls stay folded to their one-line results
  await expect(explore.getByRole('region', { name: '조우 판정', exact: true }).getByRole('button', { name: /^D20 12 · .*다시 보기$/ })).toBeVisible();
  await expect(tension.getByRole('button', { name: /^D6 2 · 다음 D4 다시 보기$/ })).toBeVisible();
  await expect(explore.getByRole('region', { name: '이벤트', exact: true })).toHaveCount(0);
  await actions.getByRole('button', { name: '깊은 수색 시작' }).click();
  const deep = actions.getByRole('region', { name: '깊은 수색 긴장 굴림' });
  await expect(deep.getByRole('combobox', { name: '긴장 주사위 크기' })).toHaveValue('4');
  await physicalRoll(deep, '긴장 주사위 굴린 값', '3');
  await expect(actions.getByRole('region', { name: '용기 조사', exact: true })).toBeVisible();
});

test('a disarmed trap gives its XP on the paper record at once, also on a door still locked', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const { explore } = await enterPlace(page, '방', '9');
  await physicalRoll(explore.getByRole('region', { name: '이벤트', exact: true }), '직접 굴린 값', '59');
  const actions = explore.getByRole('region', { name: '선택 탐험 행동' });
  await actions.getByRole('button', { name: '문·함정 조사', exact: true }).click();
  await choose(actions, '조사할 대상', 'present');
  const door = actions.getByRole('region', { name: '문 조사', exact: true });
  await detectTrap(door);
  await physicalRoll(door, '함정 여부 D10', '7');
  await physicalRoll(door, '잠김 여부 D20', '16');
  const trap = door.getByRole('region', { name: '함정 처리', exact: true });
  await physicalRoll(trap, '함정 종류 D10', '1');
  await choose(trap, '함정 처리 방법', 'disarm');
  await skillRoll(trap, '해제 판정', 'Thievery', 50, 31, 4);
  await expect(trap.getByText('함정 해제 · XP +10', { exact: true })).toBeVisible();
  // The lock is still closed: the disarm XP is already on the record.
  await page.getByRole('navigation', { name: '플레이 단계' }).getByRole('button', { name: '저널', exact: true }).click();
  await expect(page.getByRole('group', { name: '종이 시트에 반영' })).toContainText('XP +10');
});
