/**
 * Named play states for `npm run shots`. A fixture seeds the browser's storage and then clicks its way to the screen,
 * so "전투 중반" is one word in a request instead of a list of steps.
 */
const CHARACTER = {
  name: 'Dusk', level: 3, xp: 12, weapon: 'Bladed Weapons', defense: 'Dodge', exhaustion: 6, sanity: 7, sanityMax: 12,
  masteries: [{ id: 'm-wraith', tier: 2 }, { id: 'm-juggernaut', tier: 1 }],
  vitals: { health: 6, healthMax: 10, toughness: 11, toughnessMax: 20, aether: 5, aetherMax: 8 },
};
const SKILLS = { 'Bladed Weapons': 60, Dodge: 50, Resolve: 40, Perception: 60, Endurance: 40, Stealth: 45, Thievery: 35 };
const GEAR = [
  { id: 'sword', name: 'Bastard Sword', count: 1, location: 'equipped', weight: 'normal' },
  { id: 'plate', name: 'Plate', count: 1, location: 'equipped', weight: 'normal', integrity: 'D12' },
  { id: 'torch', name: 'Torch', count: 3, location: 'backpack', weight: 'normal' },
  { id: 'pot', name: 'Potion of Healing', count: 2, location: 'belt', weight: 'light' },
  { id: 'rope', name: 'Rope', count: 1, location: 'backpack', weight: 'normal' },
];

const MINIONS = [1, 2].map((number) => ({ id: `minion-${number}`, creatureId: 'cr-skeleton', label: `Skeleton ${number}`, damage: number - 1 }));

const tray = (page) => page.getByRole('region', { name: '다음 행동 바로가기' });
const settle = (page) => page.waitForTimeout(160);

export async function type(page, ...values) {
  const entry = tray(page).getByRole('textbox', { name: '다음 굴림 결과 입력' });
  for (const value of values) {
    await entry.fill(String(value));
    await entry.press('Enter');
    await settle(page);
  }
}

const stage = (page, name) => page.getByRole('navigation', { name: '플레이 단계' }).getByRole('button', { name, exact: true }).click();

async function fight(page, names) {
  await stage(page, '조우·전투');
  const tools = page.getByRole('region', { name: '조우와 전투 도구' });
  await tools.locator('[data-value="search"]').first().click();
  for (const [index, name] of names.entries()) {
    if (index) { await tools.getByRole('button', { name: '적 편성', exact: true }).click(); await tools.getByRole('button', { name: '다른 생물 추가', exact: true }).click(); }
    await tools.getByRole('searchbox').first().fill(name);
    await tools.getByRole('button', { name, exact: true }).last().click();
  }
  return tools;
}

const turnRow = (page) => page.getByRole('group', { name: '이번 턴 행동', exact: true });
/** Waits for the tray to point at the new side's die, or the first number typed would be lost. */
const side = async (page, name) => { await turnRow(page).getByRole('button', { name: new RegExp(`^${name}`) }).click(); await settle(page); };
const turnTool = (page, name) => turnRow(page).getByRole('button', { name: new RegExp(`^${name}`) }).first().click();

async function drawer(page, label) {
  const bar = page.getByRole('group', { name: '플레이 서랍' });
  const direct = bar.getByRole('button', { name: new RegExp(`^${label}`) }).first();
  if (await direct.isVisible()) {
    if (await direct.getAttribute('aria-expanded') !== 'true') await direct.click();
    return;
  }
  await bar.getByRole('button', { name: /^장부/ }).click();
  await page.locator('#play-drawer').getByRole('group', { name: '서랍 항목' }).getByRole('button', { name: new RegExp(`^${label}`) }).click();
}

const seeded = (slots = {}, pc = {}, gear = GEAR) => ({ slots: { pcCharacter: { ...CHARACTER, ...pc }, skillPresets: SKILLS, ...slots }, gear });

/** `run` reaches the state on /play; `path` opens another page instead; `focus` names what the shot should centre on. */
export const FIXTURES = {
  fresh: { about: '새 캠페인의 첫 화면', seed: null },
  explore: { about: '첫 장소에 들어가기 전', seed: seeded() },
  'explore-mid': { about: '방 판정을 네 번 굴린 뒤', seed: seeded(), run: (page) => type(page, 29, 8, 5, 14) },
  'combat-pick': { about: '조우할 적을 고르기 전', seed: seeded(), run: (page) => stage(page, '조우·전투') },
  'combat-start': { about: '적을 고르고 Initiative를 굴리기 전', seed: seeded(), run: (page) => fight(page, ['Veilshifter']) },
  'combat-mid': { about: '첫 공격이 끝난 전투', seed: seeded(), run: async (page) => { await fight(page, ['Veilshifter']); await type(page, 55, 3, 42, 7); } },
  'combat-pack': { about: '적 셋과 싸우는 전투', seed: seeded(), run: async (page) => { await fight(page, ['Corpse Ants', 'Corpse Ants', 'Necropede']); await type(page, 55, 3); } },
  'combat-enemy': { about: '적이 공격해 PC가 맞은 뒤', seed: seeded(), run: async (page) => {
    await fight(page, ['Giant Spider']);
    await side(page, '적 행동');
    await type(page, 1, 31, 79, 12);
  } },
  'combat-mastery': { about: '전투 중 Mastery를 연 화면', seed: seeded(), run: async (page) => { await fight(page, ['Veilshifter']); await turnTool(page, 'Mastery·마법'); } },
  'combat-minions': { about: '소환수와 함께 싸우는 전투', seed: seeded({ pcMinions: MINIONS }), run: async (page) => { await fight(page, ['Necropede']); await turnTool(page, '소환수'); } },
  'combat-flee': { about: '도주를 연 전투', seed: seeded(), run: async (page) => { await fight(page, ['Veilshifter']); await turnTool(page, '도주'); } },
  'combat-lingering': { about: '중독에 걸린 채 싸우는 전투', seed: seeded(), run: async (page) => {
    await fight(page, ['Giant Spider']);
    await side(page, '적 행동');
    // Hit, damaged, and the Endurance check after the hit failed.
    await type(page, 1, 31, 79, 12, 3, 95);
  } },
  'combat-done': { about: '이기고 끝낸 전투를 다시 본 화면', seed: seeded(), run: async (page) => { await FIXTURES.wrapup.run(page); await stage(page, '조우·전투'); } },
  camp: { about: '야영 판정 뒤', seed: seeded(), run: async (page) => {
    await stage(page, '휴식·정리');
    await page.getByRole('region', { name: '휴식과 전리품 정리' }).getByRole('button', { name: '야영', exact: true }).click();
    await type(page, 15);
  } },
  wrapup: { about: '전투를 이긴 뒤 정리', seed: seeded(), run: async (page) => {
    const tools = await fight(page, ['Veilshifter']);
    const finish = tools.getByRole('button', { name: '승리 후 전투 마치기' });
    if (!await finish.isVisible()) await tools.getByRole('button', { name: '전투 마치기', exact: true }).click();
    await finish.click();
  } },
  journal: { about: '장소를 마치고 기록', seed: seeded(), run: async (page) => { await type(page, 29, 8, 5, 14); await stage(page, '저널'); } },
  dying: { about: 'Health 0', seed: seeded({}, { vitals: { ...CHARACTER.vitals, health: 0 } }) },
  gear: { about: '장비 서랍', seed: seeded(), run: (page) => drawer(page, '장비') },
  sheet: { about: '캐릭터 서랍', seed: seeded(), run: (page) => drawer(page, '캐릭터') },
  domain: { about: '도메인 서랍', seed: seeded(), run: (page) => drawer(page, '도메인') },
  workbench: { about: '작업대', path: '/workbench' },
  creator: { about: '캐릭터 생성', path: '/atlas/p-new-run' },
  bestiary: { about: '도감', path: '/bestiary' },
  oracle: { about: '이벤트 표', path: '/oracle/t-events' },
  entry: { about: '색인 항목', path: '/ref/cr-veilshifter' },
  procedure: { about: '방 탐험 절차', path: '/atlas/p-explore-room' },
};
