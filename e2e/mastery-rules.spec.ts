import { expect, test, type Locator, type Page } from '@playwright/test';
import { closeDrawer, openDrawer, openPane } from './helpers/play-desk';
import { choose, chosen } from './helpers/choice';
import { detectTrap } from './helpers/skill-roll';
import { expectNextDie } from './helpers/dice';

const button = (scope: Page | Locator, name: string | RegExp) => scope.getByRole('button', { name, exact: true });
const textbox = (scope: Locator, name: string) => scope.getByRole('textbox', { name, exact: true });

async function physical(scope: Locator, name: string, value: string) {
  const input = textbox(scope, name);
  await input.fill(value);
  await input.press('Enter');
}

async function learn(page: Page) {
  const drawer = await openDrawer(page, '캐릭터');
  const tabs = drawer.getByRole('group', { name: '캐릭터 항목' });
  await button(tabs, /^기본/).click();
  await textbox(drawer, 'PC 레벨').fill('8');
  await button(tabs, /^Mastery/).click();
  const trees = drawer.getByRole('region', { name: 'Mastery 테크트리' });
  const pick = async (name: string) => {
    await button(trees, '+ 기본 Mastery 고르기').click();
    const browser = trees.getByRole('region', { name: 'Mastery 둘러보기' });
    await button(browser.getByRole('list', { name: 'Mastery 목록' }), new RegExp(`^${name}`)).click();
    await button(browser, '이 Mastery 선택').click();
  };
  await pick('Tracker');
  await pick('Wraith');
  await button(trees.getByRole('list', { name: /Tracker 테크트리/ }), /Avoid Danger/).click();
  await button(trees, /Tier V까지 배움으로 표시/).click();
  await button(trees.getByRole('list', { name: /Wraith 테크트리/ }), /Spatial Awareness/).click();
  await button(trees, /Tier II까지 배움으로 표시/).click();
  await closeDrawer(page);
}

test('learned Masteries change the Tension Die, detection and trap avoidance', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/play');
  await learn(page);
  // The die in play stays as it is; a new domain starts at D10.
  const domain = await openDrawer(page, '도메인');
  await domain.getByRole('button', { name: '새 도메인', exact: true }).click();
  await expect(domain).toContainText('긴장 D10 · XP +50');
  await domain.getByRole('button', { name: 'D10으로 새 도메인 시작', exact: true }).click();
  await page.getByRole('button', { name: '이 도메인으로 탐험 시작', exact: true }).click();
  await closeDrawer(page);
  const explore = page.getByRole('region', { name: '장소 탐험', exact: true });
  await explore.getByRole('button', { name: '방', exact: true }).click();
  const entry = explore.getByRole('region', { name: '긴장 주사위', exact: true });
  // Avoid Danger: the Tension Die starts at D10.
  await expect(chosen(entry, '긴장 주사위 크기')).toHaveAttribute('data-value', '10');
  await physical(entry, '긴장 주사위 굴린 값', '7');

  const actions = explore.getByRole('region', { name: '선택 탐험 행동' });
  await openPane(actions, '문·함정 조사');
  await choose(actions, '조사할 대상', 'present');
  const door = actions.getByRole('region', { name: '문 조사' });
  // Survivor: Perception has Advantage by default.
  await expect(door.getByText('Survivor · 유리')).toBeVisible();
  await detectTrap(door);
  await physical(door, '함정 여부 D10', '8');
  await physical(door, '잠김 여부 D20', '15');
  const trap = door.getByRole('region', { name: '함정 처리' });
  await physical(trap, '함정 종류 D10', '2');
  await choose(trap, '함정 처리 방법', 'trigger');
  // Hard to Hit swaps Dodge for Acrobatics; Spatial Awareness adds +20 to it.
  await choose(trap, '회피 Skill', 'Acrobatics');
  await expect(trap).toContainText('함정 발동 · Acrobatics +20으로 회피 판정 · Hard to Hit · Spatial Awareness +20');
  await expect(trap.getByRole('group', { name: '회피 판정', exact: true }).getByLabel('Acrobatics 수치', { exact: true })).toBeVisible();
});

test('Divine Guidance requires the replacement roll and refreshes on a confirmed rest', async ({ page }) => {
  await page.setViewportSize({ width: 3440, height: 1440 });
  await page.addInitScript(() => {
    if (localStorage.getItem('kn-play-room-v1')) return;
    localStorage.setItem('kn-play-room-v1', JSON.stringify({ slots: {
      pcCharacter: { name: 'Pilgrim', level: 1, masteries: [{ id: 'm-zealot', tier: 1 }] },
    } }));
  });
  await page.goto('/play');
  const stages = page.getByRole('navigation', { name: '플레이 단계' });
  const explore = page.getByRole('region', { name: '장소 탐험', exact: true });
  await button(explore, '방').click();
  await physical(explore.getByRole('region', { name: '긴장 주사위', exact: true }), '긴장 주사위 굴린 값', '3');
  await physical(explore.getByRole('region', { name: '조우 판정', exact: true }), '직접 굴린 값', '1');
  const event = explore.getByRole('region', { name: '이벤트', exact: true });
  await physical(event, '직접 굴린 값', '55');
  await button(explore, /^D100 55 .*다시 보기/).click();
  const reroll = button(event, 'Divine Guidance · 이벤트 다시 굴리기');
  await reroll.click();
  await button(stages, '저널').click();
  await button(page, '다음 장소').click();
  const pending = page.getByRole('region', { name: '이동 전에 마칠 판정', exact: true });
  await button(pending, 'Divine Guidance · 이벤트 D100').click();
  await expectNextDie(textbox(event, '직접 굴린 값'));
  await physical(event, '직접 굴린 값', '40');
  await button(explore, /^D100 40 .*다시 보기/).click();
  await expect(event).toContainText('Divine Guidance · 이전 결과 D100 55');
  await expect(reroll).toHaveCount(0);

  await button(stages, '휴식·정리').click();
  const wrap = page.getByRole('region', { name: '휴식과 전리품 정리' });
  await button(wrap, '숨 고르기').click();
  await physical(wrap.getByRole('group', { name: '숨 고르기 회복 D10', exact: true }), '직접 굴린 값', '5');
  await button(wrap, '숨 고르기 완료 확인').click();
  await button(stages, '탐험').click();
  await expect(reroll).toBeVisible();
});
