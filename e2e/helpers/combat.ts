import { expect, type Locator, type Page } from '@playwright/test';

/** The one row of the play desk that says what happens this turn: enemy action, PC attack, Mastery, Minions, flee, belt. */
export const turnBar = (scope: Locator | Page) => scope.getByRole('group', { name: '이번 턴 행동', exact: true });

export async function takeSide(scope: Locator | Page, side: 'PC 공격' | '적 행동') {
  const button = turnBar(scope).getByRole('group', { name: '공격하는 쪽' }).getByRole('button', { name: new RegExp(`^${side}`) });
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
}

/** What is open for the side taking its turn, under the turn bar. */
export const turnPane = (card: Locator) => card.locator('.creature-flow:not([hidden])');

/** Opens the 적 편성 menu beside the enemy's name (add a creature, choose the encounter again). */
export async function openLineup(combat: Locator) {
  const menu = combat.getByRole('button', { name: '적 편성', exact: true });
  if (await menu.getAttribute('aria-expanded') !== 'true') await menu.click();
}

export async function addSame(combat: Locator) {
  await openLineup(combat);
  await combat.getByRole('button', { name: '같은 생물 추가' }).click();
}
