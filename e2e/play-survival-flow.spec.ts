import { expect, test, type Page } from '@playwright/test';

const dock = (page: Page) => page.getByRole('region', { name: '다음 행동 바로가기' });
const target = (page: Page) => dock(page).locator('#play-jump-roll-target');
const nextStep = (page: Page) => dock(page).getByRole('button', { name: '다음 단계 진행' });
const undo = (page: Page) => dock(page).getByRole('button', { name: /되돌리기/ });
const stage = (page: Page, name: string) => page.getByRole('navigation', { name: '플레이 단계' }).getByRole('button', { name, exact: true }).click();

async function type(page: Page, value: string) {
  const entry = dock(page).getByRole('textbox', { name: '다음 굴림 결과 입력' });
  await entry.fill(value);
  await entry.press('Enter');
}

type Tracked = { xp?: number; masteries?: { id: string; tier: number }[]; exhaustion?: number; sanity?: number; health?: number; toughness?: number };
async function start(page: Page, { xp = 0, masteries = [], exhaustion = 0, sanity = 10, health = 8, toughness = 5 }: Tracked = {}, slots: Record<string, unknown> = {}) {
  await page.addInitScript((state) => {
    if (!localStorage.getItem('kn-play-room-v1')) localStorage.setItem('kn-play-room-v1', JSON.stringify(state));
  }, { slots: {
    pcCharacter: { name: 'Dusk', level: 1, xp, masteries, weapon: 'Bladed Weapons', defense: 'Dodge', exhaustion, sanity, sanityMax: 12,
      vitals: { health, healthMax: 10, toughness, toughnessMax: 20, aether: 8, aetherMax: 8 } },
    skillPresets: { 'Bladed Weapons': 60, Dodge: 50, Resolve: 40 },
    ...slots,
  } });
  await page.goto('/play');
  await expect(dock(page)).toBeVisible();
}

const chip = (page: Page, text: string | RegExp) => page.locator('.play-alerts').first().getByText(text);

test('Health 0 comes before every waiting die, and undoing a recorded death takes the grave back', async ({ page }) => {
  await start(page, { health: 0, toughness: 0 });
  await expect(target(page)).toContainText('사망 처리 열기');
  await nextStep(page).click();
  const drawer = page.locator('#play-drawer');
  const graves = () => page.evaluate(() => JSON.parse(localStorage.getItem('kn-play-graveyard-v1') ?? '[]').length);
  await drawer.getByRole('button', { name: '사망 기록 · 새 생존자로' }).click();
  await expect(drawer.getByRole('button', { name: '새 생존자 만들기' })).toBeVisible();
  expect(await graves()).toBe(1);
  await undo(page).click();
  await expect(drawer.getByText('사망 · Health 0')).toBeVisible();
  await expect(drawer.getByRole('button', { name: '새 생존자 만들기' })).toHaveCount(0);
  await expect.poll(graves).toBe(0);

  await drawer.getByRole('button', { name: '관대한 죽음 (선택 규칙)' }).click();
  const forgiving = drawer.getByRole('region', { name: '관대한 죽음' });
  await forgiving.getByRole('button', { name: /굴리기/ }).first().click();
  await forgiving.getByRole('button', { name: /굴리기/ }).last().click();
  await forgiving.getByRole('button', { name: '관대한 죽음 적용' }).click();
  await expect(chip(page, 'Tgh 20/20')).toBeVisible();
  await undo(page).click();
  await expect(drawer.getByText('사망 · Health 0')).toBeVisible();
  await expect(drawer.getByText(/관대한 죽음 적용 ·/)).toHaveCount(0);
});

test('Sanity 0 sends the tray to the Madness roll', async ({ page }) => {
  await start(page, { sanity: 0 });
  await expect(target(page)).toContainText('광기 판정 열기');
  await nextStep(page).click();
  await expect(page.locator('#play-drawer').getByText('Sanity 0 · 광기 판정')).toBeVisible();
});

test('a failed camp leads to its encounter, and a passed one asks for the Sanity D4', async ({ page }) => {
  await start(page);
  await stage(page, '휴식·정리');
  await page.getByRole('group', { name: '정리할 항목' }).getByRole('button', { name: '야영', exact: true }).click();
  await type(page, '3');
  await expect(target(page)).toContainText('야영 중 조우로');
  await undo(page).click();
  await type(page, '18');
  await expect(target(page)).toContainText('야영 Sanity 회복 · D4');
  await type(page, '2');
  await expect(chip(page, 'Sanity 12/12')).toBeVisible();
  await expect(chip(page, 'Tgh 20/20')).toBeVisible();
  await expect(chip(page, 'HP 9/10')).toBeVisible();
});

test('Exhaustion 11 halves a breather once, at the rate before the breather lowers it', async ({ page }) => {
  await start(page, { exhaustion: 11 });
  await stage(page, '휴식·정리');
  await page.getByRole('group', { name: '정리할 항목' }).getByRole('button', { name: '숨 고르기', exact: true }).click();
  await type(page, '8');
  // D10 8 + 2 = 10, halved.
  await expect(chip(page, 'Tgh 10/20')).toBeVisible();
  await expect(chip(page, 'Exh 9')).toBeVisible();
  await page.reload();
  await expect(chip(page, 'Tgh 10/20')).toBeVisible();
});

test('damage taken on entering a room is recorded before the room’s own dice', async ({ page }) => {
  await start(page, {}, { ongoingEffects: { conditions: ['bleeding'], abilities: [] }, lingeringAtEntry: ['bleeding'] });
  await page.getByRole('region', { name: '장소 탐험', exact: true }).getByRole('button', { name: '방', exact: true }).click();
  await expect(target(page)).toContainText('피해 기록 · Health −1');
  await nextStep(page).click();
  await expect(chip(page, 'HP 7/10')).toBeVisible();
  await expect(target(page)).not.toContainText('피해 기록');
});

test('a level-up raises the tracked maximum by the rolled benefit and Battle Form', async ({ page }) => {
  await start(page, { xp: 1000, toughness: 12, masteries: [{ id: 'm-bulwark', tier: 3 }] });
  await page.locator('.play-alerts').first().getByRole('button', { name: '레벨업 가능' }).click();
  const levelUp = page.getByRole('region', { name: '레벨업과 능력 해금' });
  await levelUp.getByRole('button', { name: /^Bulwark/ }).click();
  await levelUp.getByRole('button', { name: 'Toughness +D6' }).click();
  await type(page, '4');
  await expect(target(page)).toContainText('레벨업 기록');
  await nextStep(page).click();
  // D6 4, plus the new level 2 for Battle Form.
  await expect(chip(page, 'Tgh 18/26')).toBeVisible();
  await undo(page).click();
  await expect(chip(page, 'Tgh 12/20')).toBeVisible();
});

test('a new survivor starts without the gear of the one who died', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    if (!localStorage.getItem('kn-play-gear-v1')) localStorage.setItem('kn-play-gear-v1', JSON.stringify({ entries: [], items: [
      { id: 'heirloom', name: 'Old Lute', count: 1, location: 'pack', weight: 'normal' },
    ] }));
  });
  await start(page, { health: 0, toughness: 0 });
  await nextStep(page).click();
  const drawer = page.locator('#play-drawer');
  await drawer.getByRole('button', { name: '사망 기록 · 새 생존자로' }).click();
  await drawer.getByRole('button', { name: '새 생존자 만들기' }).click();
  const creator = page.locator('.play-character-workspace .creator');
  await creator.getByRole('button', { name: '완전 자동 생성' }).click();
  await expect(creator.getByRole('checkbox', { name: /이전 생존자의 장비는 장부에서 비우기/ })).toBeChecked();
  await creator.getByRole('button', { name: '캐릭터 탭에 저장' }).click();
  await expect(creator).toBeHidden();
  const names = () => page.evaluate(() => JSON.parse(localStorage.getItem('kn-play-gear-v1') ?? '{}').items.map((item: { name: string }) => item.name));
  await expect.poll(names).not.toContain('Old Lute');
  expect((await names()).length).toBeGreaterThan(0);
});
