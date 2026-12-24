import { expect, test, type Locator, type Page } from '@playwright/test';
import { choose } from './helpers/choice';
import { openPane } from './helpers/play-desk';
import { openLineup, takeSide } from './helpers/combat';
import { confirmDie } from './helpers/dice';

/** Rules the tray used to leave to memory. Page numbers are the core book's. */
const dock = (page: Page) => page.getByRole('region', { name: '다음 행동 바로가기' });
const target = (page: Page) => dock(page).locator('#play-jump-roll-target');
const stage = (page: Page, name: string) => page.getByRole('navigation', { name: '플레이 단계' }).getByRole('button', { name, exact: true }).click();
const chip = (page: Page, text: string) => page.locator('.play-alerts').first().getByText(text);
/** Answers a follow-up skill check in the exploration stage. */
async function answer(scope: Locator, label: string, skill: string, score: string, roll: string) {
  const check = scope.getByRole('group', { name: label, exact: true });
  await check.getByRole('textbox', { name: `${skill} 수치` }).fill(score);
  await check.getByRole('textbox', { name: '직접 굴린 D100' }).fill(roll);
  await confirmDie(check, '판정');
}
async function type(page: Page, ...values: string[]) {
  const entry = dock(page).getByRole('textbox', { name: '다음 굴림 결과 입력' });
  for (const value of values) { await entry.fill(value); await entry.press('Enter'); }
}

const PC = { name: 'Dusk', level: 1, weapon: 'Bladed Weapons', defense: 'Dodge', exhaustion: 0, sanity: 10, sanityMax: 12,
  vitals: { health: 10, healthMax: 10, toughness: 20, toughnessMax: 20, aether: 8, aetherMax: 8 } };
async function start(page: Page, slots: Record<string, unknown> = {}, pc: Record<string, unknown> = {}, gear: unknown[] = []) {
  await page.setViewportSize({ width: 1366, height: 1024 });
  await page.addInitScript(({ room, items }) => {
    if (localStorage.getItem('kn-play-room-v1')) return;
    localStorage.setItem('kn-play-room-v1', JSON.stringify(room));
    localStorage.setItem('kn-play-gear-v1', JSON.stringify({ entries: [], items }));
  }, { room: { slots: { pcCharacter: { ...PC, ...pc },
    skillPresets: { 'Bladed Weapons': 60, Dodge: 50, Resolve: 40, Perception: 60, Endurance: 40 }, ...slots } }, items: gear });
  await page.goto('/play');
  await expect(dock(page)).toBeVisible();
}
const ENTERED = { 'explore/place-choice': 'room', 'explore/entry-tension': { sides: 8, value: 5, nextDie: 8, darkness: false }, 'explore/encounter-roll': 3 };
async function fight(page: Page, ...names: string[]) {
  await stage(page, '조우·전투');
  const combat = page.getByRole('region', { name: '조우와 전투 도구' });
  await choose(combat, '조우 방식', 'search');
  for (const [index, name] of names.entries()) {
    if (index) {
      await openLineup(combat);
      await combat.getByRole('button', { name: '다른 생물 추가', exact: true }).click();
    }
    await combat.getByRole('searchbox').first().fill(name);
    await combat.getByRole('button', { name, exact: true }).last().click();
  }
  return { combat, card: combat.getByRole('region', { name: '전투 카드' }) };
}

test('an event that costs Sanity asks for Resolve first (p.92)', async ({ page }) => {
  await start(page, { ...ENTERED, 'explore/event-roll': 54 });
  const follow = page.getByRole('region', { name: '이벤트 후속 판정' });
  await answer(follow, 'Reason 판정', 'Reason', '30', '62');
  await expect(chip(page, 'Sanity 10/12')).toBeVisible();
  await answer(follow, 'Resolve 판정', 'Resolve', '40', '71');
  await expect(chip(page, 'Sanity 9/12')).toBeVisible();
});

test('the curse of event 70 follows into the next new room until a magic item is destroyed (p.112)', async ({ page }) => {
  await start(page, { ...ENTERED, 'explore/event-roll': 70 }, {}, [{ id: 'ring', name: 'Ring · Rare · +10 Dodge', count: 1, location: 'equipped', weight: 'light' }]);
  await answer(page.getByRole('region', { name: '이벤트 후속 판정' }), 'Resolve 판정', 'Resolve', '40', '71');
  await expect(chip(page, 'Sanity 10/12')).toBeVisible();
  await stage(page, '저널');
  await page.getByRole('button', { name: '다음 장소', exact: true }).click();
  const explore = page.getByRole('region', { name: '장소 탐험', exact: true });
  await explore.getByRole('button', { name: '방', exact: true }).click();
  const curse = explore.getByRole('region', { name: '빙의' });
  await expect(target(page)).toContainText('빙의 Resolve 판정');
  await type(page, '72');
  await expect(chip(page, 'Sanity 9/12')).toBeVisible();
  await curse.getByRole('button', { name: '마법 아이템을 파괴해 풀기' }).click();
  await curse.getByRole('button', { name: 'Ring 파괴' }).click();
  await expect(explore.getByText('빙의가 풀렸습니다 · Ring 파괴')).toBeVisible();
  await expect(chip(page, 'Sanity 9/12')).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('kn-play-gear-v1')!).items[0].count)).toBe(0);
});

test('Exhaustion 11 or more halves the Toughness a camp gives back (p.90)', async ({ page }) => {
  await start(page, {}, { exhaustion: 12, vitals: { ...PC.vitals, toughness: 5 } });
  await stage(page, '휴식·정리');
  const wrap = page.getByRole('region', { name: '휴식과 전리품 정리' });
  await wrap.getByRole('button', { name: '야영', exact: true }).click();
  await type(page, '15');
  await expect(wrap.getByRole('region', { name: '야영 기본 혜택' })).toContainText('절반(올림)만 회복');
  await expect(chip(page, 'Tgh 13/20')).toBeVisible();
  await expect(chip(page, 'Exh 2')).toBeVisible();
  await page.reload();
  await expect(chip(page, 'Tgh 13/20')).toBeVisible();
});

test('the tray gives a Ruthless enemy its extra turn, counts the second Reaction, then goes to the PC (pp.76, 132)', async ({ page }) => {
  await start(page);
  const { combat, card } = await fight(page, 'Carnage Devourer');
  await combat.getByRole('button', { name: /^조우 시작/ }).click();
  const check = card.getByRole('region', { name: '적 공격' }).getByRole('region', { name: '공격 판정 해석기' });
  const physical = async () => {
    await expect(target(page)).toContainText('행동');
    await type(page, '2');
    await expect(check).toBeVisible();
  };
  await physical();
  await expect(check.getByText('Savage · Parry할 수 없어 Dodge로만 방어합니다.')).toBeVisible();
  await check.getByRole('textbox', { name: '공격자 D100' }).fill('99');
  await check.getByRole('textbox', { name: '방어자 D100' }).fill('91');
  const again = card.getByRole('button', { name: /적의 새 행동 D6 · 2\/2턴/ });
  await expect(again).toHaveAttribute('data-play-next', '');
  await again.click();
  await physical();
  await expect(check.getByLabel('방어자 계산 수치')).toContainText('2번째 반응 −20');
  await check.getByRole('textbox', { name: '공격자 D100' }).fill('98');
  await check.getByRole('textbox', { name: '방어자 D100' }).fill('90');
  await expect(card.getByRole('button', { name: '새 공격 판정' }).first()).toHaveAttribute('data-play-next', '');
});

test('each enemy in a group acts before the PC, and Pack counts the ones still standing (p.132)', async ({ page }) => {
  await start(page);
  const { combat, card } = await fight(page, 'Corpse Ants', 'Corpse Ants');
  await expect(combat.getByRole('region', { name: '적 정보' }).getByText('Combat Skill +5 (살아 있는 무리 1)')).toBeVisible();
  await combat.getByRole('button', { name: /^조우 시작/ }).click();
  await type(page, '1');
  const other = card.getByRole('button', { name: '다음 적 · Corpse Ants 1' });
  await expect(other).toHaveAttribute('data-play-next', '');
  await other.click();
  await expect(combat.getByRole('heading', { name: 'Corpse Ants 1' })).toBeVisible();
  await type(page, '1');
  await expect(card.getByRole('button', { name: '새 공격 판정' }).first()).toHaveAttribute('data-play-next', '');
  await combat.getByRole('group', { name: '전투 대상', exact: true }).getByRole('button', { name: 'Corpse Ants 2', exact: true }).click();
  await choose(combat, 'Corpse Ants 2 상태', 'defeated');
  await combat.getByRole('group', { name: '전투 대상', exact: true }).getByRole('button', { name: 'Corpse Ants 1', exact: true }).click();
  await expect(combat.getByRole('region', { name: '적 정보' }).getByText('무리를 전투 대상에 추가하면 하나마다 +5')).toBeVisible();
});

test('a damaging hit from a Venomous enemy calls for Endurance (p.133)', async ({ page }) => {
  await start(page);
  const { card } = await fight(page, 'Necropede');
  await card.getByRole('textbox', { name: '직접 굴린 값' }).first().fill('1');
  await card.getByRole('textbox', { name: '직접 굴린 값' }).first().press('Enter');
  const attack = card.getByRole('region', { name: '적 공격' });
  await attack.getByRole('textbox', { name: '공격자 D100' }).fill('31');
  await attack.getByRole('textbox', { name: '방어자 D100' }).fill('91');
  await attack.getByRole('button', { name: '확정 피해' }).click();
  await attack.getByRole('textbox', { name: '확정 피해량' }).fill('3');
  const venom = attack.getByRole('region', { name: 'Venomous Endurance' });
  await venom.getByRole('textbox', { name: '직접 굴린 D100' }).fill('71');
  await confirmDie(venom, '판정');
  await expect(venom).toContainText('중독 (1) 적용');
  await expect(chip(page, '중독')).toBeVisible();
});

test('with no light left a corridor asks too, and Blinded hampers Skills but not Resistances (pp.20, 88, 96)', async ({ page }) => {
  await start(page, { playLight: { remaining: 0, included: [] }, 'explore/place-choice': 'corridor' });
  const explore = page.getByRole('region', { name: '장소 탐험', exact: true });
  await expect(explore.getByRole('region', { name: '긴장 주사위', exact: true })).toHaveCount(0);
  await choose(explore, '입장할 때 쓸 광원', 'dark');
  await expect(explore.getByRole('region', { name: '긴장 주사위', exact: true })).toBeVisible();
  await expect(explore.getByRole('group', { name: '어두운 방 Resolve 판정' })).toHaveCount(0);
  const { card } = await fight(page, 'Necropede');
  await expect(card.getByText(/부위 조준과 Mastery 능력을 쓸 수 없습니다/)).toHaveCount(1);
  await takeSide(page, 'PC 공격');
  await expect(card.getByRole('group', { name: '조준할 부위' })).toHaveCount(0);
  const pcCheck = card.getByRole('region', { name: '공격 판정 해석기' }).last();
  await expect(pcCheck.getByRole('group', { name: '공격자 유불리' }).getByRole('button', { name: /Disadvantage/ })).toHaveAttribute('aria-pressed', 'true');
});

test('a mapped room remembers its search and its lasting event on a revisit (pp.111, 116)', async ({ page }) => {
  await start(page, { paperMap: [{ domainId: 1, paperId: 'B-07', area: 'room', note: '', tags: [], searched: { scavenge: 1, deep: true }, event: 60 }] });
  const explore = page.getByRole('region', { name: '장소 탐험', exact: true });
  await openPane(explore, '종이 지도 메모');
  await explore.getByRole('combobox', { name: '저장한 지도 번호' }).selectOption({ label: 'B-07 (방)' });
  await explore.getByRole('button', { name: '재방문에 불러오기' }).click();
  await explore.getByRole('textbox', { name: '긴장 주사위 굴린 값' }).fill('5');
  await confirmDie(explore, '긴장 주사위 확인');
  await expect(explore.getByText(/이 방의 이벤트는 들어올 때마다 다시 적용됩니다/)).toBeVisible();
  await expect(explore.getByRole('group', { name: 'Dodge 판정' })).toBeVisible();
  await explore.getByRole('button', { name: '방 뒤지기', exact: true }).click();
  await expect(explore.getByText('이미 뒤진 방입니다. 뒤지기는 방마다 한 번입니다.')).toBeVisible();
  await explore.getByRole('button', { name: '깊은 수색', exact: true }).click();
  await expect(explore.getByText('이미 깊은 수색을 한 방입니다.')).toBeVisible();
  await expect(explore.getByRole('button', { name: '깊은 수색 시작' })).toHaveCount(0);
});

test('a bite that asks for Endurance after the hit poisons the PC when the check fails (p.166)', async ({ page }) => {
  await start(page);
  const { combat, card } = await fight(page, 'Giant Spider');
  await takeSide(combat, '적 행동');
  await type(page, '1', '31', '92', '12', '3');
  await expect(target(page)).toContainText('명중 뒤 Endurance 판정');
  await type(page, '95');
  await expect(chip(page, '중독')).toBeVisible();
  const after = card.getByRole('region', { name: '명중 뒤 판정' });
  await expect(after).toContainText('Endurance 실패 · Poisoned (1) 상태가 된다');
  await dock(page).getByRole('button', { name: '직전 굴림 되돌리기' }).click();
  await expect(chip(page, '중독')).toHaveCount(0);
  await expect(target(page)).toContainText('명중 뒤 Endurance 판정');
  await type(page, '12');
  await expect(after).toContainText('Endurance 성공 · 추가 효과 없음');
  await expect(chip(page, '중독')).toHaveCount(0);
});

test('a fumbled Initiative costs the PC the first turn (p.72)', async ({ page }) => {
  await start(page);
  const { card } = await fight(page, 'Giant Spider');
  const step = dock(page).getByRole('button', { name: '다음 단계 진행' });
  const enemyTurn = async () => {
    await expect(target(page)).toContainText('행동');
    // Both checks fail: 1 damage to the PC and nothing else to roll.
    await type(page, '1', '98', '91');
    await expect(target(page)).toContainText('캐릭터에 피해 반영');
    await step.click();
  };
  await type(page, '99', '12');
  await enemyTurn();
  await expect(target(page)).toContainText('PC 첫 턴 상실 · 적의 새 행동');
  await step.click();
  await enemyTurn();
  // Only the first turn is lost.
  await expect(card.getByRole('button', { name: '새 공격 판정' }).first()).toHaveAttribute('data-play-next', '');
});

test('choosing who acts leaves the start of the fight behind', async ({ page }) => {
  await start(page);
  const { combat } = await fight(page, 'Giant Spider');
  const opening = combat.getByRole('region', { name: '조우 시작', exact: true });
  await expect(opening).toBeVisible();
  await expect(target(page)).toContainText('Initiative');
  await takeSide(combat, 'PC 공격');
  await expect(opening).toBeHidden();
  await expect(target(page)).toContainText('공격자');
});

test('a finished fight asks for no more dice and points to what comes after it', async ({ page }) => {
  await start(page);
  const { combat } = await fight(page, 'Giant Spider');
  await combat.getByRole('button', { name: '승리 후 전투 마치기' }).click();
  await stage(page, '조우·전투');
  await expect(combat.getByText('이 전투의 종료를 확정했습니다.')).toBeVisible();
  await expect(target(page)).toHaveText('휴식·정리로');
  await dock(page).getByRole('button', { name: '다음 단계 진행' }).click();
  await expect(page.getByRole('region', { name: '휴식과 전리품 정리' })).toBeVisible();
});

test('with Growing Darkness 61–62 every Sanity loss asks for Endurance, and failing it hurts (p.112)', async ({ page }) => {
  await start(page, { ...ENTERED, 'explore/event-roll': 54, domains: [{
    id: 1, name: '', overseerRoll: null, defeated: false, influence: { roll: null, damageRoll: null }, extra: {}, darkness: [{ id: 'old-61', roll: 61 }],
  }] });
  const strain = page.getByRole('region', { name: 'Sanity 손실 뒤 Endurance' });
  await expect(strain).toHaveCount(0);
  const follow = page.getByRole('region', { name: '이벤트 후속 판정' });
  await answer(follow, 'Reason 판정', 'Reason', '30', '62');
  await answer(follow, 'Resolve 판정', 'Resolve', '40', '71');
  await expect(chip(page, 'Sanity 9/12')).toBeVisible();
  await expect(target(page)).toContainText('Endurance 판정');
  await type(page, '95', '4');
  await expect(chip(page, 'Tgh 16/20')).toBeVisible();
  await expect(strain).toHaveCount(0);
});

test('undo takes back the one attack die just typed, not the enemy action before it', async ({ page }) => {
  await start(page);
  const { combat, card } = await fight(page, 'Giant Spider');
  await takeSide(combat, '적 행동');
  await type(page, '1', '31');
  await expect(target(page)).toContainText('방어자');
  await dock(page).getByRole('button', { name: '직전 굴림 되돌리기' }).click();
  await expect(target(page)).toContainText('공격자');
  await expect(card).toContainText('Venomous Bite');
  await expect(card.getByRole('textbox', { name: '공격자 D100', exact: true })).toHaveValue('');
});
