import { expect, type Locator, type Page } from '@playwright/test';

/** Sends the die typed into this tool. On the play desk its own confirm button is out of sight: the tray submits the same form. */
export async function confirmDie(scope: Locator, name = '확인') {
  await scope.getByRole('button', { name, exact: true, includeHidden: true })
    .evaluate((button) => (button as HTMLButtonElement).form!.requestSubmit(button as HTMLButtonElement));
}

/** The tray at the bottom of the play desk, where every die is typed or rolled. */
export const diceTray = (page: Page) => page.getByRole('region', { name: '다음 행동 바로가기' });

/** Points the tray at one of a tool's dice by pressing its slot, then lets the app roll it. */
export async function rollFromTray(page: Page, tool: Locator) {
  await tool.locator('.dice-slot-face').first().click();
  await expect(tool.locator('.dice-slot').first()).toHaveAttribute('data-state', 'next');
  await diceTray(page).getByRole('button', { name: '다음 굴림 자동 굴리기' }).click();
}

/** The tray is waiting for this die: the card marks its slot, and what is typed in the tray goes there. */
export async function expectNextDie(input: Locator) {
  await expect(input.locator('xpath=ancestor::div[contains(@class, "dice-slot")][1]')).toHaveAttribute('data-state', 'next');
}
