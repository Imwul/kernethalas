import { expect, test, type Locator, type Page } from '@playwright/test';
import { choose } from './helpers/choice';
import { openDrawer, openPane } from './helpers/play-desk';
import { confirmDie } from './helpers/dice';

async function seed(page: Page) {
  await page.addInitScript(() => {
    if (localStorage.getItem('kn-play-room-v1')) return;
    localStorage.setItem('kn-play-room-v1', JSON.stringify({ slots: {
      pcCharacter: { name: 'Bone', level: 4, vitals: { aether: 12, aetherMax: 12, health: 10, healthMax: 10 },
        masteries: [{ id: 'm-gravecaller', tier: 4 }] },
    } }));
  });
}

async function typed(container: Locator, name: string, value: string) {
  const input = container.getByRole('textbox', { name, exact: true }).first();
  await input.fill(value);
  await input.press('Enter');
}

async function fight(page: Page) {
  await page.getByRole('button', { name: '조우·전투', exact: true }).click();
  const combat = page.getByRole('region', { name: '조우와 전투 도구' });
  await choose(combat, '조우 방식', 'search');
  await combat.getByRole('searchbox', { name: '생물 이름', exact: true }).fill('Necropede');
  await combat.getByRole('button', { name: 'Necropede', exact: true }).click();
  return combat;
}

async function raiseSkeleton(combat: Locator) {
  await openPane(combat, 'Mastery·마법');
  const mastery = combat.getByRole('region', { name: 'PC Mastery 능력' });
  await mastery.getByRole('button', { name: 'Raise Skeleton', exact: true }).click();
  await mastery.getByRole('button', { name: '소환 기록 · 명부에 추가' }).click();
  return mastery;
}

test('summoned Skeletons hold Aether, fight for the PC and give the Aether back when destroyed', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await seed(page);
  await page.goto('/play');
  const combat = await fight(page);

  // Each Skeleton holds its own 2 Aether (Sustained), so the ability can raise another one.
  const mastery = await raiseSkeleton(combat);
  await expect(mastery).toContainText('시트의 현재 Aether 10 · 필요 2');
  await mastery.getByRole('button', { name: '소환 기록 · 명부에 추가' }).click();
  await expect(mastery).toContainText('시트의 현재 Aether 8 · 필요 2');
  await expect(mastery.getByRole('button', { name: '전투 밖에서 유지 해제 기록' })).toHaveCount(0);

  await openPane(combat, '소환수 2');
  const roster = combat.getByRole('region', { name: '소환수', exact: true });
  await expect(roster.getByRole('listitem')).toHaveCount(2);
  await expect(roster).toContainText('Skeleton 1');
  await expect(roster).toContainText('Skeleton 2');

  // The Minion's turn: its own action table, Combat Skill +10 against the enemy's.
  await roster.getByRole('button', { name: '행동', exact: true }).first().click();
  const turn = combat.getByRole('region', { name: '소환수 행동', exact: true });
  await typed(turn, '직접 굴린 값', '1');
  await expect(turn).toContainText('Rabid Slash · D4 Slashing → Necropede');
  const minionRolls = turn.getByRole('textbox', { name: '직접 굴린 D100' });
  await minionRolls.nth(0).fill('12');
  await minionRolls.nth(0).press('Enter');
  await expect(turn).toContainText('보정 후 Combat Skill 40');

  // The enemy attacks a Skeleton instead of the PC: the Skeleton defends with its Combat Skill and takes the damage.
  const card = combat.getByRole('region', { name: '전투 카드' });
  await card.getByRole('group', { name: '공격받는 쪽', exact: true }).getByRole('button', { name: 'Skeleton 1' }).click();
  if (await card.getByRole('region', { name: '적 공격' }).count() === 0) await typed(card, '직접 굴린 값', '1');
  const enemy = card.getByRole('region', { name: '적 공격' });
  await expect(enemy).toContainText('Skeleton 1 방어 판정');
  const rolls = enemy.getByRole('textbox', { name: '직접 굴린 D100' });
  await rolls.nth(0).fill('10');
  await rolls.nth(0).press('Enter');
  await rolls.nth(1).fill('95');
  await rolls.nth(1).press('Enter');
  await typed(enemy.getByRole('region', { name: /Skeleton 1 명중 부위/ }), '직접 굴린 값', '10');
  const damage = enemy.getByRole('group', { name: /Bone Slam 피해/ });
  await damage.getByRole('textbox', { name: '직접 굴린 값' }).fill('2');
  await confirmDie(damage);
  await expect(enemy).toContainText('4/4 → 2');
  await enemy.getByRole('button', { name: '소환수에 피해 2 적용' }).click();
  await expect(enemy).toContainText('Skeleton 1 Health −2 적용함');
  await expect(roster.getByRole('group', { name: 'Skeleton 1 Health' })).toContainText('2/4');

  // Clearing the room heals them all (p.93).
  await roster.getByRole('button', { name: '방 정리 · 전부 회복' }).click();
  await expect(roster.getByRole('group', { name: 'Skeleton 1 Health' })).toContainText('4/4');

  // At 0 Health the Skeleton is destroyed and its Sustained Aether returns.
  for (let step = 0; step < 4; step += 1) await roster.getByRole('button', { name: 'Skeleton 1 Health −1' }).click();
  await expect(roster.getByRole('listitem')).toHaveCount(1);
  await expect(roster).not.toContainText('Skeleton 1');
  // Maximum Aether is back to 10: only Skeleton 2 still holds its 2.
  await openPane(combat, 'Mastery·마법');
  await expect(mastery).toContainText('시트의 현재 Aether 10 · 필요 2');

  await page.getByRole('button', { name: '저널', exact: true }).click();
  const journal = page.getByRole('region', { name: '이번 장소 기록' });
  await expect(journal).toContainText('Skeleton 1 소환 · 소환수 명부에 추가');
  await expect(journal).toContainText('최대 Aether +2 (Skeleton 1 파괴 · Raise Skeleton 유지 끝)');

  // Winning the fight clears the room, so a hurt Minion is whole again.
  await page.getByRole('button', { name: '조우·전투', exact: true }).click();
  await openPane(combat, '소환수 1');
  await roster.getByRole('button', { name: 'Skeleton 2 Health −1' }).click();
  await expect(roster.getByRole('group', { name: 'Skeleton 2 Health' })).toContainText('3/4');
  await combat.getByRole('button', { name: '승리 후 전투 마치기' }).click();
  const drawer = await openDrawer(page, '캐릭터');
  await drawer.getByRole('button', { name: /^상태\s/ }).click();
  await expect(drawer.getByRole('group', { name: 'Skeleton 2 Health' })).toContainText('4/4');
});

test('the roster fits a 360px screen and a Minion can be added by hand from the character tab', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seed(page);
  await page.goto('/play');
  const drawer = await openDrawer(page, '캐릭터');
  await drawer.getByRole('button', { name: /^상태\s/ }).click();
  await drawer.getByRole('button', { name: '소환수 직접 추가' }).click();
  await choose(drawer, '추가할 소환수', 'cr-wight');
  await drawer.getByRole('button', { name: '명부에 추가', exact: true }).click();
  const roster = drawer.getByRole('region', { name: '소환수', exact: true });
  await expect(roster).toContainText('Wight 1');
  await expect(roster.getByRole('group', { name: 'Wight 1 Health' })).toContainText('/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
