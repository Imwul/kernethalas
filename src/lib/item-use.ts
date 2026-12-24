/**
 * What using a ledger item does (core pp.126, 214–215, 221, 224–240): potions with their aging, Fragments,
 * Relics and Container Relics, and the "once per camp/rest" abilities magic items gain from their properties.
 * Each use returns paper lines the play desk already reads (Health, Aether, Sanity, XP, Exhaustion) plus the
 * changes it applies by itself (maximums, skills, conditions, lasting effects).
 */
import { tableById } from '../content';
import { woundsText } from './character-progress';
import type { GearItem } from './play-inventory';

export type ItemDie = { id: string; dice: string; label: string };
export type Condition = 'bleeding' | 'poisoned' | 'burning';

/** An effect that lasts some places or rounds after the item is used. */
export type TimedItemEffect = {
  id: string;
  name: string;
  note: string;
  /** The place (room number) it began in. */
  startPlace: number;
  /** Last place it applies in; absent means until removed (or the next camp). */
  untilPlace?: number;
  untilCamp?: true;
  bonuses?: { skill: string; value: number }[];
  sanityImmune?: true;
  /** A paper line for each later place: `text` for `places` places, then `after` until removed. */
  perPlace?: { text: string; places: number; after?: string };
  /** Damage the PC takes on leaving the place it began in. */
  exitDamage?: { dice: string; type: string };
  /** Wounds still to recover, 1 per round. */
  regen?: number;
};

export type ItemOutcome = {
  lines: string[];
  notes: string[];
  maxRaise?: { health?: number; aether?: number; sanity?: number };
  skills?: Record<string, number>;
  removeConditions?: Condition[];
  addCondition?: { id: Condition; level: number };
  /** `places` counts this place too; rounds-long effects last this place. */
  timed?: Omit<TimedItemEffect, 'id' | 'startPlace' | 'untilPlace' | 'name'> & { places?: number };
  abilityPoints?: number;
  damage?: { amount: number; type: string };
};

export type ItemUse = {
  key: string;
  title: string;
  summary: string;
  dice?: ItemDie[];
  /** A check that decides the outcome (spoiled potions). */
  check?: { skill: string; label: string };
  /** A skill to pick (Band of Knowledge). */
  chooseSkill?: true;
  consumes: boolean;
  /** Tracked with the desk's once-per-rest abilities. */
  per?: 'camp' | 'rest';
  /** `half`: Exhaustion halves the healed Wounds. */
  outcome: (rolls: Record<string, number>, extra: { passed?: boolean; skill?: string; half?: boolean }) => ItemOutcome;
};

const outcome = (partial: Partial<ItemOutcome>): ItemOutcome => ({ lines: [], notes: [], ...partial });
const die = (dice: string, label = dice): ItemDie[] => [{ id: 'main', dice, label }];
const key = (name: string) => name.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

/* ---------- Potions (p.221) and Potion Aging (p.126) ---------- */

type Aging = 'poison' | 'unstable' | 'inert' | 'weak' | 'normal' | 'aged' | 'perfect';

/** Aging labels as the potion's ledger name carries them ("Heal 물약 · 숙성"), and older saves' wording. */
const AGING_BY_LABEL: [Aging, RegExp][] = [
  ['poison', /^(?:노화 )?(?:변질|독으로 변함)/], ['unstable', /^(?:노화 )?불안정/], ['weak', /^(?:노화 )?(?:효력 약화|효력 일부 상실)/],
  ['inert', /^(?:노화 )?효력 상실/], ['aged', /^(?:노화 )?숙성/], ['perfect', /^(?:노화 )?완전 강화/],
];
const AGING_BY_ROLL = (roll: number): Aging => roll <= 2 ? 'poison' : roll <= 4 ? 'unstable' : roll <= 6 ? 'inert'
  : roll <= 10 ? 'weak' : roll <= 17 ? 'normal' : roll <= 19 ? 'aged' : 'perfect';

export function potionAging(name: string): Aging {
  const [first, ...parts] = name.split(' · ').map((part) => part.trim());
  // Earlier saves wrote the aging roll into the name: "Heal 물약 (노화 19)".
  const rolled = /\(노화 (\d+)\)/.exec(first)?.[1];
  if (rolled) return AGING_BY_ROLL(Number(rolled));
  for (const part of parts) {
    const found = AGING_BY_LABEL.find(([, pattern]) => pattern.test(part));
    if (found) return found[0];
  }
  return 'normal';
}

const AGING_TEXT: Record<Aging, string> = {
  poison: '변질 · 마실 때 Endurance 실패 시 중독 (1)', unstable: '불안정 · 여는 순간 터져 Force 피해 2D4', inert: '효력 상실 · 아무 효과 없음',
  weak: '효력 약화 · 효과와 지속 시간 절반(올림)', normal: '', aged: '숙성 · 효과 2배, 지속 시간 1.5배', perfect: '완전 강화 · 효과가 영구히 유지',
};

/** How aging changes a number: halved (rounded up like every halved number, p.70) or doubled; durations grow by half instead. */
type Scale = { amount: (value: number) => number; rounds: (value: number) => number; places: (value: number) => number | undefined; label: string };

function scaleFor(aging: Aging): Scale {
  if (aging === 'weak') return { amount: (v) => Math.ceil(v / 2), rounds: (v) => Math.ceil(v / 2), places: (v) => Math.ceil(v / 2), label: ' · 효력 약화' };
  if (aging === 'aged') return { amount: (v) => v * 2, rounds: (v) => Math.ceil(v * 1.5), places: (v) => Math.ceil(v * 1.5), label: ' · 숙성' };
  if (aging === 'perfect') return { amount: (v) => v, rounds: (v) => v, places: () => undefined, label: ' · 완전 강화' };
  return { amount: (v) => v, rounds: (v) => v, places: (v) => v, label: '' };
}

type PotionDef = { dice?: string; diceLabel?: string; effect: (n: number, s: Scale, half: boolean) => ItemOutcome };

const POTIONS: Record<string, PotionDef> = {
  aether: { effect: (_, s) => outcome({ lines: [`Aether +${s.amount(5)} (Aether 물약)`] }) },
  antidote: { effect: () => outcome({ removeConditions: ['poisoned'], lines: ['중독 해제 (Antidote 물약)'] }) },
  coagulate: { effect: () => outcome({ removeConditions: ['bleeding'], lines: ['출혈 해제 (Coagulate 물약)'] }) },
  courage: { effect: () => outcome({ notes: ['Frightened 상태를 시트에서 지우세요.'] }) },
  flaming: { effect: (_, s) => outcome({ timed: { places: 1,
    note: `${s.rounds(5)}라운드 동안 이 무기 공격의 피해 풀에 Fire D4${s.amount(2) === 4 ? ' (굴린 값 2배)' : s.amount(2) === 1 ? ' (굴린 값 절반)' : ''}` } }) },
  frenzy: { dice: 'D6', diceLabel: '지속 라운드', effect: (n, s) => outcome({ timed: { places: 1,
    note: `${s.rounds(n)}라운드 동안 주는 피해 +2D6${s.amount(2) === 4 ? ' (굴린 값 2배)' : s.amount(2) === 1 ? ' (굴린 값 절반)' : ''} · 그동안 방어할 수 없음` } }) },
  heal: { dice: 'D6+2', diceLabel: '회복량', effect: (n, s, half) => outcome({ lines: [woundsText(s.amount(n), half, `Heal 물약${s.label}`)] }) },
  regeneration: { dice: 'D10+5', diceLabel: '총 회복량', effect: (n, s, half) => outcome({ timed: { note: '라운드마다 Wounds 1 회복', regen: half ? Math.ceil(s.amount(n) / 2) : s.amount(n), places: 1 } }) },
  poison: { effect: () => outcome({ timed: { note: '무기에 발라 둠 · 다음에 성공한 공격의 대상이 중독 (1)', places: 1 } }) },
  purge: { effect: () => outcome({ notes: ['Cursed와 Sickened 상태를 시트에서 지우세요.'] }) },
  rest: { dice: 'D4', diceLabel: 'Exhaustion 감소', effect: (n, s) => outcome({ lines: [`Exhaustion −${s.amount(n)} (Rest 물약${s.label})`] }) },
  satiation: { effect: () => outcome({ notes: ['Ration 1개를 먹은 것으로 칩니다. 야영 중이면 Ration "1개 사용"을 고르세요.'] }) },
  mindfulness: { effect: (_, s) => outcome({ lines: [`Sanity +${s.amount(1)} (Mindfulness 물약${s.label})`] }) },
  speed: { effect: () => outcome({ notes: ['이번 라운드에 표준 행동을 한 번 더 합니다.'] }) },
  stoneskin: { dice: 'D10', diceLabel: '지속 방 수', effect: (n, s) => outcome({
    notes: [`Armor +${s.amount(1)}을 시트에 적으세요.`],
    timed: { note: `Armor +${s.amount(1)} · Dodge·Acrobatics −${s.amount(10)}`, places: s.places(n),
      bonuses: [{ skill: 'Dodge', value: -s.amount(10) }, { skill: 'Acrobatics', value: -s.amount(10) }] },
  }) },
  strength: { dice: 'D10', diceLabel: '지속 방 수', effect: (n, s) => outcome({
    timed: { note: `Endurance·Athletics +${s.amount(10)}`, places: s.places(n),
      bonuses: [{ skill: 'Endurance', value: s.amount(10) }, { skill: 'Athletics', value: s.amount(10) }] },
  }) },
  vitality: { dice: 'D10', diceLabel: '임시 Toughness', effect: (n, s) => outcome({ lines: [`임시 Toughness +${s.amount(n)} (Vitality 물약${s.label})`],
    notes: ['효과가 남아 있는 동안 또 마시면 Acid 피해를 D10 받습니다.'] }) },
};

const POTION_TABLE = tableById.get('t-potions');

function potionUse(item: GearItem): ItemUse | null {
  const kind = /^(.+?) 물약(?: \((?:마심|노화 \d+)\))?$/.exec(item.name.split(' · ')[0].trim())?.[1];
  const def = kind ? POTIONS[key(kind)] : undefined;
  if (!kind || !def) return null;
  const aging = potionAging(item.name);
  const scale = scaleFor(aging);
  const effectText = POTION_TABLE?.rows.find(({ label }) => label === kind)?.ko.replace(/\.$/, '') ?? '';
  const dice = aging === 'unstable' ? die('2D4', '폭발 Force 피해') : aging === 'poison' || aging === 'inert' || !def.dice ? undefined : die(def.dice, def.diceLabel);
  return {
    key: `potion:${item.id}`, title: `${kind} 물약 마시기`, consumes: true,
    summary: [aging === 'inert' || aging === 'unstable' || aging === 'poison' ? '' : effectText, AGING_TEXT[aging]].filter(Boolean).join(' · '),
    dice,
    check: aging === 'poison' ? { skill: 'Endurance', label: '변질된 물약 Endurance 판정' } : undefined,
    outcome: (rolls, { passed, half = false }) => {
      if (aging === 'inert') return outcome({ notes: ['효력을 잃은 물약이라 아무 일도 없습니다.'] });
      if (aging === 'unstable') return outcome({ damage: { amount: rolls.main ?? 0, type: 'Force' }, notes: ['여는 순간 물약이 터졌습니다.'] });
      if (aging === 'poison') return passed ? outcome({ notes: ['Endurance 성공 · 독을 버텨 냈습니다.'] })
        : outcome({ addCondition: { id: 'poisoned', level: 1 }, lines: ['중독 (1) (변질된 물약)'] });
      const result = def.effect(rolls.main ?? 0, scale, half);
      // Fully enhanced: whatever the potion does stays for good.
      if (aging === 'perfect' && result.timed) result.timed = { ...result.timed, places: undefined };
      return result;
    },
  };
}

/* ---------- Fragments (pp.214–215) ---------- */

const FRAGMENTS: Record<string, Omit<ItemUse, 'key' | 'consumes'>> = {
  '가시 단검': { title: '가시 단검 쓰기', summary: '마지막 일격으로 쓰러뜨린 적이 내 Skeleton으로 일어납니다.',
    outcome: () => outcome({ notes: ['이 단검으로 적을 0 Health로 만들면 그 생물이 내 Skeleton(202쪽)이 됩니다.'] }) },
  '어둠 망토': { title: '어둠 망토 두르기', summary: '5개 방 동안(또는 공격할 때까지) 투명, 전투 조우 무시',
    outcome: () => outcome({ timed: { note: '투명 · 전투 조우를 무시할 수 있음 · 공격하면 끝', places: 5 } }) },
  '거울 조각': { title: '거울 조각 깨기', summary: '4라운드 동안 Dodge +30',
    outcome: () => outcome({ timed: { note: '환영 분신 · 4라운드', places: 1, bonuses: [{ skill: 'Dodge', value: 30 }] } }) },
  '녹슨 사슬': { title: '녹슨 사슬 감기', summary: '임시 Sanity +10',
    outcome: () => outcome({ lines: ['임시 Sanity +10 (녹슨 사슬)'] }) },
  '검은 심장 아뮬렛': { title: '검은 심장 아뮬렛 부수기', summary: '아군이 받을 피해를 대신 받음',
    outcome: () => outcome({ notes: ['자유 행동 · 아군이 받을 피해를 내가 받습니다. 일주일 동안 공감을 느끼지 못합니다.'] }) },
  '금 간 외눈 안경': { title: '금 간 외눈 안경 쓰기', summary: '표준 행동 · Resolve 성공 시 대상 3D10 Psychic',
    dice: die('3D10', 'Psychic 피해'), outcome: (rolls) => outcome({ notes: [`Resolve에 성공하면 대상이 Psychic ${rolls.main} 피해를 받습니다.`] }) },
  '녹색 약병': { title: '녹색 약병 던지기', summary: '모든 대상에게 3D6 Acid', dice: die('3D6', 'Acid 피해'),
    outcome: (rolls) => outcome({ notes: [`모든 대상이 Acid ${rolls.main} 피해를 받습니다.`] }) },
  '작은 해골': { title: '작은 해골 쓰기', summary: '다음 방 3곳의 내용을 미리 굴림',
    outcome: () => outcome({ notes: ['다음 방 3곳의 내용을 지금 굴려 적어 둡니다.'] }) },
  '저주 붕대': { title: '저주 붕대 감기', summary: '방마다 Toughness 2 · D6개 방이 지나면 방마다 Health −1', dice: die('D6', '안전한 방 수'),
    outcome: (rolls) => outcome({ timed: { note: `방마다 Toughness 2 회복 · ${rolls.main}개 방 뒤로는 방마다 Health −1 (풀면 끝)`,
      perPlace: { text: 'Toughness +2 (저주 붕대)', places: rolls.main ?? 1, after: 'Health −1 (저주 붕대)' } } }) },
  '붉은 물약': { title: '붉은 물약 마시기', summary: '다음 Athletics 판정 +50',
    outcome: () => outcome({ timed: { note: '다음 Athletics 판정 1회 · 쓰면 지우세요', places: 1, bonuses: [{ skill: 'Athletics', value: 50 }] } }) },
  '까마귀 깃털 펜던트': { title: '까마귀 깃털 펜던트 걸기', summary: '4라운드 동안 표준 행동 +1',
    outcome: () => outcome({ timed: { note: '표준 행동 +1 · 4라운드', places: 1 } }) },
  '가시 건틀릿': { title: '가시 건틀릿 끼기', summary: '이 방에서 Unarmed·Fist +50, 공격 2D6 Fire · 방을 나가면 2D6 Fire',
    outcome: () => outcome({ timed: { note: '공격은 2D6 Fire 피해 · 방을 나가면 내가 2D6 Fire', places: 1,
      bonuses: [{ skill: 'Unarmed Combat & Fist Weapons', value: 50 }], exitDamage: { dice: '2D6', type: 'Fire' } } }) },
  '검은 액체': { title: '검은 액체 마시기', summary: '4개 방 동안 Sanity 손실 면역',
    outcome: () => outcome({ timed: { note: 'Sanity 손실 면역 · 그 뒤로 감정이 무뎌짐', places: 4, sanityImmune: true } }) },
  '로켓': { title: '로켓 열기', summary: '대상 하나 Restrained', outcome: () => outcome({ notes: ['유령 거미 떼가 대상 하나를 Restrained 상태로 만듭니다.'] }) },
  '흑요석 호루라기': { title: '흑요석 호루라기 불기', summary: '지정한 대상 3D10 Psychic', dice: die('3D10', 'Psychic 피해'),
    outcome: (rolls) => outcome({ notes: [`지정한 대상이 Psychic ${rolls.main} 피해를 받습니다.`] }) },
  '역병 플라스크': { title: '역병 플라스크 열기', summary: '모든 적 3D4 Poison', dice: die('3D4', 'Poison 피해'),
    outcome: (rolls) => outcome({ notes: [`모든 적이 Poison ${rolls.main} 피해를 받습니다.`] }) },
  '부서진 하프': { title: '부서진 하프 연주', summary: '대상 하나 Charmed', outcome: () => outcome({ notes: ['대상 하나가 Charmed 상태가 됩니다.'] }) },
  '해진 주문서': { title: '해진 주문서 펼치기', summary: '무작위 Mastery의 능력 하나를 한 번 사용',
    dice: die('D20', '무작위 Mastery'), outcome: (rolls) => outcome({ notes: [`무작위 Mastery 표 ${rolls.main}의 능력 하나를 골라 한 번 씁니다.`] }) },
  '자수정 반지': { title: '자수정 반지 끼기', summary: '임시 Toughness 2D10', dice: die('2D10', '임시 Toughness'),
    outcome: (rolls) => outcome({ lines: [`임시 Toughness +${rolls.main} (자수정 반지)`] }) },
  '불길한 모래시계': { title: '불길한 모래시계 뒤집기', summary: '모든 적 Dazed (3)', outcome: () => outcome({ notes: ['나를 뺀 모두가 느려집니다 · 모든 적 Dazed (3).'] }) },
};

/* ---------- Relics (pp.234–240) and Container Relics (p.220) ---------- */

const CONSUMABLE_RELICS: Record<string, Omit<ItemUse, 'key' | 'consumes'>> = {
  'draught of vitality': { title: 'Draught of Vitality 마시기', summary: '영구 Health +D4', dice: die('D4'),
    outcome: (rolls) => outcome({ maxRaise: { health: rolls.main }, lines: [`최대 Health +${rolls.main} (Draught of Vitality)`] }) },
  'elixir of arcane ascendance': { title: 'Elixir of Arcane Ascendance 마시기', summary: '영구 Aether +D4', dice: die('D4'),
    outcome: (rolls) => outcome({ maxRaise: { aether: rolls.main }, lines: [`최대 Aether +${rolls.main} (Elixir of Arcane Ascendance)`] }) },
  'mindward elixir': { title: 'Mindward Elixir 마시기', summary: '영구 Sanity +D4', dice: die('D4'),
    outcome: (rolls) => outcome({ maxRaise: { sanity: rolls.main }, lines: [`최대 Sanity +${rolls.main} (Mindward Elixir)`] }) },
  'gloomheart seed': { title: 'Gloomheart Seed 먹기', summary: 'Ability Point +1',
    outcome: () => outcome({ abilityPoints: 1, lines: ['Ability Point +1 (Gloomheart Seed)'] }) },
  'potion of forgotten fate': { title: 'Potion of Forgotten Fate 마시기', summary: '시작 Mastery 하나를 잊고 새 Mastery에 같은 Ability Point 배정',
    outcome: () => outcome({ notes: ['캐릭터 탭 Mastery에서 시작 Mastery 하나를 지우고, 같은 Ability Point를 새 Mastery에 배정하세요.'] }) },
  'heart fragment of amal-tul': { title: 'Heart Fragment of Amal-Tul 먹기', summary: 'XP +200, Sanity −D6', dice: die('D6', 'Sanity 손실'),
    outcome: (rolls) => outcome({ lines: ['XP +200 (Heart Fragment of Amal-Tul)', `Sanity −${rolls.main} (Heart Fragment of Amal-Tul)`] }) },
  'vial of potency — aether': { title: 'Vial of Potency 마시기', summary: '영구 Aether +D4', dice: die('D4'),
    outcome: (rolls) => outcome({ maxRaise: { aether: rolls.main }, lines: [`최대 Aether +${rolls.main} (Vial of Potency)`] }) },
  'vial of potency — health': { title: 'Vial of Potency 마시기', summary: '영구 Health +D4', dice: die('D4'),
    outcome: (rolls) => outcome({ maxRaise: { health: rolls.main }, lines: [`최대 Health +${rolls.main} (Vial of Potency)`] }) },
  'vial of potency — sanity': { title: 'Vial of Potency 마시기', summary: '영구 Sanity +D4', dice: die('D4'),
    outcome: (rolls) => outcome({ maxRaise: { sanity: rolls.main }, lines: [`최대 Sanity +${rolls.main} (Vial of Potency)`] }) },
  'vial of potency — endurance': { title: 'Vial of Potency 마시기', summary: '영구 Endurance +5',
    outcome: () => outcome({ skills: { Endurance: 5 }, lines: ['Endurance +5 (Vial of Potency)'] }) },
  'vial of potency — spellward': { title: 'Vial of Potency 마시기', summary: '영구 Spellward +5',
    outcome: () => outcome({ skills: { Spellward: 5 }, lines: ['Spellward +5 (Vial of Potency)'] }) },
};

const RELIC_ABILITIES: Record<string, Omit<ItemUse, 'key' | 'consumes'>> = {
  'ring of arcane tempest': { title: 'Ring of Arcane Tempest', summary: '캠프당 1회 · 방의 모든 적에게 2D10 Arcane', per: 'camp',
    dice: die('2D10', 'Arcane 피해'), outcome: (rolls) => outcome({ notes: [`방의 모든 적이 Arcane ${rolls.main} 피해를 받습니다.`] }) },
  'gloves of the blazing phoenix': { title: 'Gloves of the Blazing Phoenix', summary: '캠프당 1회 · Flamecaster Tier 4 Summon Fire Elemental', per: 'camp',
    outcome: () => outcome({ notes: ['Fire Elemental을 소환합니다 · 방을 나가면 사라집니다.'] }) },
  'band of knowledge': { title: 'Band of Knowledge', summary: '야영 뒤 Skill 하나 +50 (다음 야영까지)', chooseSkill: true,
    outcome: (_, { skill }) => outcome({ timed: { note: `${skill} +50 · 다음 야영까지`, untilCamp: true, bonuses: skill ? [{ skill, value: 50 }] : [] } }) },
};

/* ---------- Magic item properties with a limited use (pp.225–229) ---------- */

const LIMITED = /^(캠프당|휴식당|조우당|도메인당|방당|조우마다 한 번,|방마다 한 번,) ?1?회?[ ,]?(.*)$/;

function propertyUses(item: GearItem): ItemUse[] {
  if (item.location !== 'equipped') return [];
  const [source, ...parts] = item.name.split(' · ').map((part) => part.trim());
  return parts.flatMap((part, index) => {
    const match = LIMITED.exec(part);
    if (!match) return [];
    const per = match[1] === '캠프당' ? 'camp' as const : match[1] === '휴식당' ? 'rest' as const : undefined;
    const heal = /(D10(?:\+\d+)?) Wounds/.exec(part);
    return [{
      key: `property:${item.id}:${index}`, title: `${source} · ${(match[2] || part).split(/[:.]/)[0]}`, summary: part, consumes: false, per,
      dice: heal ? die(heal[1], 'Wounds 회복') : /2D6\+2/.test(part) ? die('2D6+2', 'Bludgeoning 피해') : undefined,
      outcome: (rolls, { half = false }) => heal ? outcome({ lines: [woundsText(rolls.main ?? 0, half, source)], notes: ['자신이 아닌 대상을 치유했다면 이 줄은 지우세요.'] })
        : outcome({ notes: [rolls.main ? `${part} · 결과 ${rolls.main}` : part] }),
    }];
  });
}

/** Everything the ledger item can be used for right now. */
export function itemUses(item: GearItem): ItemUse[] {
  if (item.count < 1 || item.integrity === 'broken') return [];
  const base = item.name.split(' · ')[0].trim();
  const uses: ItemUse[] = [];
  const potion = potionUse(item);
  if (potion) uses.push(potion);
  const fragment = FRAGMENTS[base];
  if (fragment) uses.push({ ...fragment, key: `fragment:${item.id}`, consumes: true });
  const relic = CONSUMABLE_RELICS[key(base)];
  if (relic) uses.push({ ...relic, key: `relic:${item.id}`, consumes: true });
  const ability = RELIC_ABILITIES[key(base)];
  if (ability) uses.push({ ...ability, key: `relic-ability:${item.id}`, consumes: false });
  return [...uses, ...propertyUses(item)];
}

/** Lasting effects still running in this place. */
export function activeItemEffects(effects: readonly TimedItemEffect[], place: number) {
  return effects.filter((effect) => effect.untilPlace === undefined || place <= effect.untilPlace);
}

/** The paper lines lasting effects add to a place after the one they began in. */
export function itemEffectLines(effects: readonly TimedItemEffect[], place: number) {
  return activeItemEffects(effects, place).flatMap((effect) => {
    const per = effect.perPlace;
    if (!per || place <= effect.startPlace) return [];
    const nth = place - effect.startPlace;
    const text = nth <= per.places ? per.text : per.after;
    return text ? [{ id: `item-effect:${effect.id}:${place}`, text }] : [];
  });
}

export function isTimedItemEffect(value: unknown): value is TimedItemEffect {
  if (!value || typeof value !== 'object') return false;
  const effect = value as Partial<TimedItemEffect>;
  return typeof effect.id === 'string' && typeof effect.name === 'string' && typeof effect.note === 'string'
    && Number.isSafeInteger(effect.startPlace)
    && (effect.untilPlace === undefined || Number.isSafeInteger(effect.untilPlace))
    && (effect.bonuses === undefined || Array.isArray(effect.bonuses) && effect.bonuses.every((bonus) =>
      !!bonus && typeof bonus.skill === 'string' && Number.isSafeInteger(bonus.value)))
    && (effect.regen === undefined || Number.isSafeInteger(effect.regen));
}

export const ITEM_EFFECTS_SLOT = 'itemEffects';
