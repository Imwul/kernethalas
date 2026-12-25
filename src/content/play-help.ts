/**
 * "이럴 땐?" — the questions a player asks at the table when a rule slips their mind, with the short answer in our own
 * words and the entries that hold the full rule (and its page). The answers restate entries already in the index; when
 * a rule changes there, change it here too. `app` items explain the play desk itself, not the game.
 */
export type PlayHelpStage = 'explore' | 'combat' | 'wrapup' | 'journal';

export interface PlayHelpItem {
  id: string;
  /** Stages where the question is listed first. Empty: a general question, listed under "언제든". */
  stages: PlayHelpStage[];
  q: string;
  a: string;
  refs: string[];
  /** Extra words people may search with. */
  keys?: string;
  app?: boolean;
}

export const PLAY_HELP: PlayHelpItem[] = [
  // ── 언제든 ─────────────────────────────────────────────
  {
    id: 'check', stages: [], q: '판정은 어떻게 성공하나요?',
    a: 'D100을 굴려 Skill(또는 Resistance) 수치 이하가 나오면 성공입니다. 11, 22처럼 두 자리가 같으면 더블로, 성공이면 대성공, 실패면 대실패입니다. 00은 100으로 읽습니다.',
    refs: ['skill-check', 'critical-success', 'dice-notation'], keys: 'D100 성공 실패 더블 대성공 대실패 00',
  },
  {
    id: 'edge', stages: [], q: 'Advantage와 Disadvantage는 어떻게 적용하나요?',
    a: 'D100을 굴린 뒤 두 자리를 뒤집어 읽을 수 있습니다. Advantage면 뒤집는 편이 유리할 때만, Disadvantage면 뒤집는 편이 불리할 때만 뒤집습니다. 예: Skill 50에 62가 나오면 Advantage로 26을 읽어 성공합니다.',
    refs: ['advantage'], keys: '유리 불리 이점 뒤집기',
  },
  {
    id: 'damage-order', stages: ['combat'], q: '피해는 어디부터 깎나요?',
    a: '따로 적혀 있지 않으면 Toughness를 먼저 깎고, Toughness가 0이 된 뒤 남은 피해가 Health를 깎습니다. Health가 0이 되면 사망합니다.',
    refs: ['damage-to-pc', 'attributes', 'death'], keys: 'Toughness Health 피해 순서 체력',
  },
  {
    id: 'death', stages: [], q: 'Health가 0이 됐어요',
    a: '사망입니다. 선택 규칙 "관대한 죽음"을 쓴다면 대신 Sanity 2D6, Health 2D6, Toughness 전부를 회복하고 원하는 Mastery 능력 2개를 잃습니다(Mastery마다 하나 이상은 남김). 적에게 쓰러졌다면 적이 떠나 방이 정리됩니다.',
    refs: ['death', 'forgiving-death'], keys: '사망 죽음 쓰러짐 HP 0',
  },
  {
    id: 'sanity', stages: [], q: 'Sanity를 잃게 됐어요',
    a: '잃기 전에 먼저 Resolve를 판정합니다. 성공하면 버티고, 실패해야 정해진 만큼 잃습니다. Sanity가 0이 되면 D10 광기 표를 굴리고, 살아남으면 잃었던 Sanity를 모두 되찾습니다.',
    refs: ['sanity', 'q-resolve-when', 'madness'], keys: '정신력 Resolve 광기 Madness',
  },
  {
    id: 'exhaustion', stages: [], q: 'Exhaustion이 쌓이면 어떻게 되나요?',
    a: '11부터 모든 회복량이 절반(올림)이 되고, 16부터 모든 판정에 Disadvantage를 받으며, 21 이상이면 사망합니다. Ration을 먹으면 −1(전투 중 불가), 숨 고르기 −2, 야영 −10입니다.',
    refs: ['exhaustion'], keys: '피로 Exh 회복 절반 21',
  },
  {
    id: 'rounding', stages: [], q: '절반이 나오면 올림인가요, 내림인가요?',
    a: '따로 적혀 있지 않으면 항상 올림입니다. 야영 혜택이 절반이 될 때처럼 내림이라고 적힌 경우만 내립니다.',
    refs: ['rounding', 'setting-camp'], keys: '반올림 올림 내림 절반',
  },
  {
    id: 'terms', stages: [], q: 'Wounds, Temporary, Sustained, ⅃는 무슨 뜻인가요?',
    a: '"X Wounds 회복"은 Toughness를 먼저 최대까지 채우고 남은 만큼 Health를 회복한다는 뜻입니다. Temporary는 쓰거나 쉴 때까지 남고 최대치를 넘을 수 있습니다. Sustained 능력은 켜 둔 동안 비용만큼 최대 Aether가 줄어듭니다. ⅃는 현재 레벨입니다.',
    refs: ['game-terms', 'healing'], keys: '용어 Wounds Temporary Sustained 레벨 기호',
  },
  {
    id: 'resistance', stages: [], q: 'Endurance·Resolve·Spellward는 Skill과 무엇이 다른가요?',
    a: '세 가지 저항은 D100으로 판정하지만 Skill이 아닙니다. 따로 선언하지 않고 쓰며, Stunned나 Paralyzed 상태에서도 굴립니다. Endurance는 독·피로·환경, Resolve는 공포와 Sanity 손실, Spellward는 주문과 Magical 행동을 막습니다. 써서 성장하지 않습니다.',
    refs: ['resistances'], keys: '저항 Endurance Resolve Spellward 차이',
  },
  {
    id: 'once-per-rest', stages: ['wrapup'], q: '"휴식당 1회" 능력은 언제 다시 쓰나요?',
    a: 'Once per Rest는 숨 고르기나 야영 중 먼저 오는 휴식 뒤 다시 쓸 수 있습니다. Once per Camp Rest는 야영을 해야 돌아옵니다.',
    refs: ['once-per-rest'], keys: '휴식당 1회 야영당 쿨타임 재사용',
  },
  {
    id: 'level-up', stages: ['wrapup', 'journal'], q: '레벨업은 언제, 무엇을 받나요?',
    a: 'XP가 1,000이 되면 레벨업합니다. Ability Point 1점을 얻고 레벨업 혜택 하나를 고릅니다. 일반 전투 조우에서 이기면 XP +50입니다.',
    refs: ['leveling-up', 'combat-end'], keys: 'XP 경험치 레벨 Ability Point',
  },
  {
    id: 'skill-growth', stages: ['wrapup'], q: '기술 성장 표시는 어떻게 쓰나요?',
    a: 'Skill 판정에서 더블이 나오면 성공 여부와 상관없이 그 Skill에 표시합니다. 야영에서 D100을 굴려 Skill 수치를 넘으면 +D4, 아니면 +1 오릅니다(최대 80).',
    refs: ['skill-improvement'], keys: '성장 더블 야영 Skill 올리기',
  },

  // ── 탐험 ───────────────────────────────────────────────
  {
    id: 'room-order', stages: ['explore'], q: '새 방에 들어가면 무엇부터 굴리나요?',
    a: '새 도메인이면 Overseer부터 정합니다. 그다음 방·통로 모양(D100) → 은신처(출구) 소모 주사위 → 긴장 주사위 → 조우 판정(D20) → 조우가 없으면 이벤트(D100, 방만) → 뒤지기 같은 선택 행동 순서입니다.',
    refs: ['p-explore-room', 'room-shape', 'encounter-check', 'events'], keys: '순서 새 방 입장 탐험 절차',
  },
  {
    id: 'room-corridor', stages: ['explore'], q: '방과 통로는 무엇이 다른가요?',
    a: '모양 D100이 1–25면 통로, 26–100이면 방입니다. 조우는 방에서 D20 10 이상, 통로에서 15 이상이고, 이벤트 표는 방에서만 굴립니다. 은신처 방에서는 조우 판정을 하지 않습니다.',
    refs: ['room-shape', 'encounter-check', 'events'], keys: '통로 방 차이 조우 기준',
  },
  {
    id: 'light-out', stages: ['explore'], q: '광원이 다 떨어졌어요',
    a: 'Blinded 상태가 되어 Reason을 뺀 모든 Skill 판정에 Disadvantage를 받고, 새 방에 들어갈 때마다 Resolve를 판정해 실패하면 Sanity 1을 잃습니다.',
    refs: ['q-lightsource-out', 'lightsource', 'blinded'], keys: '횃불 램프 어둠 실명 Torch Lamp',
  },
  {
    id: 'light-use', stages: ['explore', 'wrapup'], q: '광원은 언제 줄어드나요?',
    a: '들어가는 방·통로마다 1씩 씁니다(되돌아갈 때도 마찬가지). Torch와 Lamp는 20개 방, Candle은 10개 방을 버팁니다. 숨 고르기는 광원을 5 씁니다.',
    refs: ['lightsource', 'take-a-breather'], keys: '광원 소모 Torch Lamp Candle 20',
  },
  {
    id: 'retrace', stages: ['explore'], q: '이미 지나온 방으로 돌아가요',
    a: '다시 들어설 때마다 긴장 주사위만 굴립니다. 조우 판정과 이벤트는 건너뛰고, 광원은 평소처럼 씁니다. 도망쳐 나온 방이라면 남은 적이 Health를 모두 회복한 채 기다립니다.',
    refs: ['retracing', 'q-flee'], keys: '되돌아가기 재방문 돌아가기',
  },
  {
    id: 'tension', stages: ['explore', 'wrapup'], q: '긴장 주사위가 바닥났어요',
    a: '긴장 주사위는 D8 → D6 → D4로 작아지는 소모 주사위입니다. D4에서 1–2가 나오면 짙어지는 어둠 표(D100)를 굴리고 다시 D8로 돌아갑니다. 그 효과는 그 도메인에 계속 남습니다.',
    refs: ['tension-die', 'growing-darkness', 'p-tension'], keys: '긴장 Tension 짙어지는 어둠 D4',
  },
  {
    id: 'lair', stages: ['explore'], q: '은신처와 출구는 어떻게 찾나요?',
    a: '새 방을 놓을 때마다 은신처 소모 주사위(D10부터)를 굴려 D4에서 1–2가 나오면 그 방이 Overseer의 은신처입니다. 은신처를 찾은 뒤에는 출구 소모 주사위(D8부터)로 같은 방식으로 출구를 찾습니다.',
    refs: ['lair-check', 'domain-exit-check'], keys: '은신처 Lair 출구 Exit Overseer',
  },
  {
    id: 'locks', stages: ['explore'], q: '문이 잠겼거나 함정이 있을 것 같아요',
    a: '두 단계로 처리합니다. 먼저 조사해 함정이 있는지, 잠겼는지 알아내고, 그다음 함정을 해체·우회·발동하거나 자물쇠를 따거나 부숩니다. 자물쇠 따기는 따로 정하지 않으면 Normal 난이도입니다.',
    refs: ['locks-traps', 'p-locks-traps', 'traps'], keys: '자물쇠 함정 잠김 문 Thievery 해체',
  },
  {
    id: 'overseer', stages: ['explore'], q: '새 도메인에 들어왔어요',
    a: '첫 방·통로에서 D10으로 Overseer와 그 영향력을 각각 정합니다. 영향력은 그 도메인의 모든 적을 강화하지만 Overseer 자신에게는 붙지 않고, Overseer를 처치하면 사라집니다.',
    refs: ['overseer-influence', 'q-overseer-influence-who', 'domains'], keys: '도메인 Overseer 영향력 Influence',
  },
  {
    id: 'doors', stages: ['explore'], q: '이 방에 문이 있는지 모르겠어요',
    a: '공식 지도 타일에는 문이 그려져 있습니다. 다른 타일을 쓰거나 무작위로 정하려면 D10을 굴려 1–5면 문이 있습니다. 문이 있으면 자물쇠·함정 절차를 따릅니다.',
    refs: ['doors', 'locks-traps'], keys: '문 출입구 D10',
  },
  {
    id: 'scavenge', stages: ['explore'], q: '방을 뒤지고 싶어요',
    a: '방마다 한 번 Scavenge 판정을 하고, 성공하면 D20 뒤지기 표를 굴립니다. 깊은 수색도 방마다 한 번 할 수 있지만, 하자마자 긴장 주사위를 판정하고 Exhaustion +2를 받습니다.',
    refs: ['scavenging', 'deep-search', 'p-scavenge'], keys: '뒤지기 수색 Scavenge 깊은 수색',
  },
  {
    id: 'bandage', stages: ['explore', 'wrapup'], q: '전투 밖에서 상처를 치료하고 싶어요',
    a: 'Bandage 1개를 쓰고 Medicine 판정에 성공하면 Toughness를 D4 회복하거나, 출혈 또는 중독을 없앱니다. Toughness 회복은 방마다 한 번입니다. Health는 마법, 물약, 숨 고르기, 야영으로만 회복합니다.',
    refs: ['bandage-treatment', 'healing'], keys: '붕대 치료 Medicine 회복 출혈 중독',
  },
  {
    id: 'lingering', stages: ['explore', 'wrapup'], q: '전투가 끝났는데 출혈·중독이 남았어요',
    a: '전투 밖에서는 남은 출혈·화상·중독이 상태마다 방(장소)마다 Health 1 피해를 줍니다. Bandage와 Medicine으로 출혈·중독을 없앨 수 있습니다.',
    refs: ['lingering-damage', 'bandage-treatment'], keys: '지속 피해 출혈 중독 화상 방마다',
  },
  {
    id: 'potion', stages: ['explore', 'wrapup'], q: '물약을 찾았어요',
    a: 'Medicine 판정으로 감정합니다. 실패하면 마셔 봐야 압니다. 종류는 감정에 성공하거나 마신 뒤에 굴리고, 감정한 뒤에는 물약 노화 표를 굴립니다.',
    refs: ['potions', 'p-potion'], keys: '물약 포션 감정 Medicine',
  },
  {
    id: 'trader', stages: ['explore', 'wrapup'], q: '상인을 만났어요',
    a: '적대하지 않는 상인입니다. 일반 아이템은 가격의 50%에 사들이고, 마법 아이템은 희귀도별 고정가에 삽니다. 한 번 만나면 그 도메인에 계속 머뭅니다.',
    refs: ['traders'], keys: '상인 팔기 사기 거래',
  },
  {
    id: 'encumbrance', stages: ['explore', 'wrapup'], q: '가방이 꽉 찼어요',
    a: '장착 슬롯 10개(양손 무기면 9개), 휴대 슬롯 10개입니다. Normal 물건은 1칸, Heavy는 2칸, Light는 10개까지 1칸, 동전과 보석은 100개당 1칸입니다.',
    refs: ['encumbrance', 'belt'], keys: '소지 한도 슬롯 무게 가방',
  },
  {
    id: 'rot', stages: ['explore', 'wrapup'], q: '부패병(Rot)에 노출됐어요',
    a: 'Endurance를 판정해 실패하면 감염됩니다. 감염된 뒤에는 휴식할 때마다 Endurance를 판정해 실패하면 한 단계 진행하고, 8단계가 되면 괴물이 됩니다.',
    refs: ['the-rot'], keys: '부패 Rot 감염',
  },

  // ── 전투 ───────────────────────────────────────────────
  {
    id: 'combat-flow', stages: ['combat'], q: '전투는 어떤 순서로 하나요?',
    a: '기습 여부를 보고 Initiative(PC Perception 대 적 Mind 대항 판정)를 굴립니다. 이긴 진영이 전투가 끝날 때까지 먼저 행동합니다. 적의 턴에는 그 적의 행동 표를 먼저 굴립니다.',
    refs: ['p-combat-round', 'initiative', 'magical-attacks'], keys: 'Initiative 선공 순서 라운드',
  },
  {
    id: 'encounter', stages: ['combat'], q: '조우 표로 적을 정하는 방법은요?',
    a: 'D6 일반 표에서 1–3이면 A, 4–6이면 B 표로 가서 D20으로 생물을 찾습니다. 생물 블록의 Number만큼 나오고, 현재 레벨에 맞춰 Level Adaptation을 누적해서 적용합니다. 규칙이 생물을 직접 정하면 그 생물을 씁니다.',
    refs: ['encounter-setup', 'encounter-difficulty'], keys: '조우 표 A B Number 레벨 적응',
  },
  {
    id: 'surprise', stages: ['combat'], q: '기습하고 싶어요',
    a: '적에게 기습당하지 않았다면 전투 전에 Stealth 대 적 Mind로 대항 판정을 합니다. Alert 특성을 가진 적은 기습할 수 없습니다.',
    refs: ['surprise', 'p-initiative', 'creature-traits'], keys: '기습 Stealth 은신 Alert',
  },
  {
    id: 'actions', stages: ['combat'], q: '내 턴에 무엇을 할 수 있나요?',
    a: '표준 행동 1번(공격, 능력, 도주, 아이템 사용, 무기 교체)과 자유 행동 1번(벨트 아이템 사용, 엎드리기, 비용 없는 능력 등)을 씁니다. 반응은 횟수 제한이 없지만 같은 라운드 두 번째부터 −20씩 누적됩니다.',
    refs: ['action-types', 'combat-actions'], keys: '행동 표준 자유 반응 턴',
  },
  {
    id: 'attack', stages: ['combat'], q: '공격 판정은 어떻게 하나요?',
    a: '공격자는 무기 Skill +10, 방어자는 Dodge나 Parry로 동시에 D100을 굴립니다. 둘 다 성공하면 더 높게 굴린 쪽이 이깁니다. 공격할 때 무기의 Speed만큼 방어자의 Skill을 깎습니다.',
    refs: ['attack-check', 'p-attack', 'weapon-speed'], keys: '공격 방어 대항 +10 Speed',
  },
  {
    id: 'hit-location', stages: ['combat'], q: '명중 부위는 어떻게 쓰나요?',
    a: '물리 공격이 명중하면 대상의 몸 구조에 맞는 D20 명중 부위 표를 굴리고, 그 부위의 Armor가 피해를 흡수합니다. 약점 부위면 피해가 두 배입니다. 마법 공격과 상태 피해에는 쓰지 않습니다.',
    refs: ['hit-location', 'weak-spot', 'armor'], keys: '명중 부위 D20 머리 몸통 Armor 약점',
  },
  {
    id: 'both-fail', stages: ['combat'], q: '공격과 방어가 모두 실패했어요',
    a: '방어자가 1 피해를 받습니다. 이 1 피해는 Armor나 저항으로 줄지 않습니다. 공격자의 실패가 펌블이었다면 펌블 표도 따로 굴립니다.',
    refs: ['q-both-fail', 'fumble'], keys: '양쪽 실패 둘 다 실패 1 피해',
  },
  {
    id: 'defended', stages: ['combat'], q: '방어에 성공했어요',
    a: '방어자가 자기 쪽 Defensive Move 표(D10)를 굴려 보너스 효과를 얻습니다. PC용과 적용 표가 다릅니다. 마법 행동을 Spellward로 막은 경우에는 굴리지 않습니다.',
    refs: ['defensive-move', 'q-defensive-move-when'], keys: '방어 성공 Defensive Move 방어 동작',
  },
  {
    id: 'doubles', stages: ['combat'], q: '전투에서 더블이 나왔어요',
    a: 'Skill 이하 더블은 치명타입니다. 방어자도 대성공을 굴리지 않았다면 공격자가 이기고 피해가 두 배입니다. Skill을 넘는 더블로 공격하면 펌블이라 펌블 표를 굴립니다. 방어자의 대실패는 그냥 실패입니다.',
    refs: ['critical-strike', 'fumble'], keys: '치명타 크리 펌블 더블 대실패',
  },
  {
    id: 'damage-calc', stages: ['combat'], q: '피해 계산 순서가 헷갈려요',
    a: '피해 풀에서 주사위 하나 고르기 → 고정 보정 → 치명타·약점 ×2 → 명중 부위 Armor 빼기(유형별 무시 반영) → 취약·저항·면역 → 유형별 피해 감소 → Slashing 3 이하 +1 → Toughness, 그다음 Health 순서입니다.',
    refs: ['q-damage-order', 'damage-pool', 'armor', 'damage-types'], keys: '피해 계산 순서 Armor 방어구',
  },
  {
    id: 'damage-types', stages: ['combat'], q: '피해 유형마다 무엇이 다른가요?',
    a: 'Slashing·Piercing·Bludgeoning만 Armor의 영향을 받고, 나머지는 대부분 Armor를 무시합니다. Bludgeoning은 Armor 1을 무시하고, Piercing은 치명타 때 +2, Slashing은 Armor 뒤 3 이하면 +1입니다. Acid는 맞은 부위 Armor를 1 줄입니다.',
    refs: ['damage-types', 'vulnerability'], keys: '피해 유형 Slashing Piercing Bludgeoning Acid',
  },
  {
    id: 'magic-attack', stages: ['combat'], q: '적이 마법 행동을 했어요',
    a: 'Magical 행동은 공격 판정 없이 발현합니다. PC가 Spellward를 판정해 성공하면 피합니다. 행동 설명이 다른 판정(Dodge, Endurance 등)을 지정하면 그 판정을 씁니다. 명중 부위는 굴리지 않습니다.',
    refs: ['magical-attacks', 'resistances'], keys: '마법 Spellward 저항 Magical',
  },
  {
    id: 'many-enemies', stages: ['combat'], q: '적이 여럿이에요',
    a: '적은 각자 자기 턴에 행동합니다. 방어도 반응이라 같은 라운드 두 번째 반응부터 −20, −40…이 누적되고, 다음 라운드가 시작되면 초기화됩니다. 무리 생물은 개체마다 Health와 공격을 따로 처리합니다.',
    refs: ['q-multiple-enemies', 'defense-reaction-penalty', 'multiple-targets'], keys: '여럿 다수 연속 방어 페널티 무리',
  },
  {
    id: 'flee', stages: ['combat'], q: '도망치고 싶어요',
    a: '표준 행동으로 Dodge를 판정합니다. 성공하면 이전 방으로 물러나고, 실패하면 길이 막혀 벗어나지 못합니다. 나중에 그 방에 돌아가면 남은 적이 Health를 모두 회복해 있습니다.',
    refs: ['q-flee', 'combat-actions'], keys: '도주 도망 후퇴 Flee',
  },
  {
    id: 'prone', stages: ['combat'], q: 'Prone(넘어짐)이 됐어요',
    a: '넘어진 동안에는 Disadvantage로 기본 근접 공격만 할 수 있고, 상대는 나를 Advantage로 공격합니다. 자기 턴에 자유 행동으로 일어날 수 있지만, 그때 상대가 Defensive Move를 굴립니다.',
    refs: ['q-prone-stand', 'q-prone-limits', 'prone'], keys: '넘어짐 Prone 일어나기',
  },
  {
    id: 'weak-spot', stages: ['combat'], q: '약점을 노리고 싶어요',
    a: '공격을 Disadvantage로 굴려 약점 부위를 노립니다. 명중하면 피해가 두 배입니다. 치명타가 겹쳐도 세 배가 되지는 않습니다.',
    refs: ['q-weak-spot', 'weak-spot'], keys: '약점 조준 부위 노리기',
  },
  {
    id: 'statuses', stages: ['combat'], q: '출혈·중독·화상은 어떻게 처리하나요?',
    a: '출혈과 중독은 매 라운드 수치만큼, 화상은 없앨 때까지 1 Fire 피해를 줍니다. 모두 Armor를 무시합니다. 중독은 걸린 다음 라운드부터 자기 턴에 자유 행동으로 Endurance를 판정해 벗어날 수 있습니다.',
    refs: ['bleeding', 'poisoned', 'burning', 'conditions'], keys: '출혈 중독 화상 상태',
  },
  {
    id: 'sacrifice', stages: ['combat'], q: '치명타를 맞게 생겼어요',
    a: '치명타를 받기 직전에 무기나 방패를 희생해 그 공격의 피해를 전부 없앨 수 있습니다. 희생한 장비는 야영에서 수리할 때까지 쓸 수 없습니다.',
    refs: ['sacrifice-gear'], keys: '희생 방패 무기 치명타 막기',
  },
  {
    id: 'fear', stages: ['combat'], q: 'Frightening 적을 만났어요',
    a: '전투를 시작할 때 Resolve를 판정해 실패하면 Frightening 적은 Sanity 2, Horrifying 적은 Sanity 4를 잃게 합니다(여럿이면 가장 큰 손실 하나만). 상태 이상 Frightened와는 다른 규칙입니다.',
    refs: ['frightening-horrifying', 'q-frightening'], keys: '공포 Frightening Horrifying 전율',
  },
  {
    id: 'combat-end', stages: ['combat', 'wrapup'], q: '전투가 끝나면 무엇을 하나요?',
    a: 'Toughness를 D4 회복하고, 이번 전투에서 쓴 방어구마다 Integrity 소모 주사위를 굴립니다. 일반 전투 조우에서 이기면 XP +50이고, 처치한 적의 전리품을 굴립니다.',
    refs: ['combat-end', 'armor-integrity', 'spoils'], keys: '전투 종료 회복 XP 내구도',
  },

  // ── 휴식·정리 ──────────────────────────────────────────
  {
    id: 'rest-choice', stages: ['wrapup'], q: '숨 고르기와 야영 중 무엇을 하죠?',
    a: '숨 고르기는 Toughness D10+2, Health 1을 회복하고 Exhaustion을 2 줄이지만 광원 5를 쓰고 긴장 주사위가 한 단계 내려갑니다. 야영은 Ration을 먹고 활동을 한 뒤 D20 야영 판정을 해, 성공하면 Toughness 전부, Health 1, Sanity D4, Exhaustion −10을 받습니다.',
    refs: ['p-rest', 'take-a-breather', 'setting-camp'], keys: '휴식 숨 고르기 야영 Breather Camp',
  },
  {
    id: 'camp-fail', stages: ['wrapup'], q: '야영 판정에 실패했어요',
    a: 'D20 12 미만이면 실패입니다. 전투 조우 표를 굴려 싸우고, 그 뒤 야영 혜택은 절반(내림)만 받습니다.',
    refs: ['camp-check', 'setting-camp'], keys: '야영 실패 Camp Check 조우',
  },
  {
    id: 'no-ration', stages: ['wrapup'], q: '야영하려는데 Ration이 없어요',
    a: 'Cooking 활동으로 만들어 바로 먹을 수 있습니다. 끝내 먹지 못하면 야영 혜택이 절반(내림)이 됩니다.',
    refs: ['setting-camp', 'camp-activities'], keys: 'Ration 식량 요리 Cooking',
  },
  {
    id: 'spoils', stages: ['wrapup'], q: '전리품은 어떻게 굴리나요?',
    a: '적의 Spoils 항목을 따릅니다. 전리품 표는 D6을 굴려 1–3이면 Mundane, 4–5면 Valuable, 6이면 Precious 표로 가서 한 번 더 굴립니다.',
    refs: ['spoils'], keys: '전리품 Spoils 보상',
  },
  {
    id: 'integrity', stages: ['wrapup'], q: '방어구 내구도는 언제 굴리나요?',
    a: '방어구를 쓴 전투가 끝나면 그 방어구의 Integrity 소모 주사위를 굴립니다. 1–2가 나오면 한 단계 작아지고, D4에서 1–2가 나오면 망가집니다. 야영의 Repair로 한 단계 올립니다.',
    refs: ['armor-integrity', 'camp-activities'], keys: '내구도 Integrity 수리 방어구',
  },
  {
    id: 'attune', stages: ['wrapup'], q: '마법 아이템을 쓰고 싶어요',
    a: '조율 전에는 일반 아이템처럼 작동합니다. 야영의 Attune 활동에서 Attunement Crystal 1개를 써야 속성을 알아내고 쓸 수 있습니다. Fragment와 Relic은 조율 없이 바로 씁니다.',
    refs: ['attunement', 'magic-item-generation', 'fragments', 'relics'], keys: '조율 Attune 마법 아이템 Crystal',
  },

  // ── 앱 사용 ───────────────────────────────────────────
  {
    id: 'app-undo', stages: [], app: true, q: '주사위를 잘못 입력했어요',
    a: '바로 앞 굴림이면 아래 트레이의 "되돌리기"(키보드 U)를 누릅니다. 더 앞의 굴림이면 "굴림 이력"에서 그 굴림의 "수정"을 눌러 거기서부터 다시 입력합니다. 그 뒤에 이어진 굴림도 함께 다시 확인합니다.',
    refs: [], keys: '되돌리기 실수 잘못 수정 취소 이력',
  },
  {
    id: 'app-unknown', stages: [], app: true, q: '앱이 다루지 않는 상황이 나왔어요',
    a: '"이럴 땐?" 서랍의 자유 굴림으로 필요한 주사위나 판정을 굴리고, 체력·Sanity 같은 수치는 캐릭터 서랍의 "상태"에서 직접 고칩니다. 결과는 저널의 메모에 적어 두면 장소 기록에 함께 남습니다.',
    refs: [], keys: '예외 직접 수동 이상한 상황 없는 규칙 자유 굴림',
  },
  {
    id: 'app-scores', stages: [], app: true, q: '판정할 때마다 수치를 넣어야 해요',
    a: '"캐릭터" 서랍의 기본 칸에 Skill과 저항 수치, 공격 무기와 방어 기술을 넣어 두면 판정마다 자동으로 채워집니다. 방어구 감점은 앱이 따로 빼니 종이 시트의 기본값을 그대로 넣으세요. 트레이가 "먼저 입력할 값"을 알려 주면 그 칸을 채우고 Enter를 누르면 됩니다.',
    refs: [], keys: '수치 Skill 입력 자동 캐릭터 기본값 비어',
  },
  {
    id: 'app-tray', stages: [], app: true, q: '아래 트레이는 무엇을 하나요?',
    a: '지금 필요한 굴림 하나를 보여 줍니다. 실물 주사위 값을 입력하거나 "굴리기"를 누르면 그 도구에 결과가 들어가고 다음 굴림으로 넘어갑니다. 굴릴 것이 없으면 다음 단계를 "진행" 버튼으로 보여 줍니다.',
    refs: [], keys: '트레이 입력 굴리기 진행 다음',
  },
  {
    id: 'app-enemy-health', stages: ['combat'], app: true, q: '적의 Health는 어디서 관리하나요?',
    a: 'PC의 공격 피해가 나오면 "적 Health에서 빼기"로 깎고, 남은 값은 적 이름 아래에 보입니다. 주문·소환수·함정 피해는 적 정보의 "다른 피해·회복 반영"에서 뺍니다. 0이 되면 그 적은 처치로 표시됩니다. 종이로 관리한다면 이 단계는 건너뛰고, 쓰러진 적을 직접 "처치"로 표시합니다.',
    refs: ['combat-end', 'encounter-difficulty'], keys: '적 체력 Health 처치 승리 전투 끝내기 빼기 남은',
  },
  {
    id: 'app-stop', stages: ['journal'], app: true, q: '오늘은 여기까지 하고 싶어요',
    a: '"오늘 여기까지"(휴대폰은 ⋯ 메뉴 안)에서 다음에 할 일을 적어 두면, 다음에 열 때 그 자리에서 이어집니다. 기록은 이 기기에 저장되니 다른 기기로 옮기려면 "저장" 서랍에서 저장 지점을 만들어 내보냅니다.',
    refs: [], keys: '종료 저장 이어하기 백업 오늘 여기까지',
  },
  {
    id: 'app-backup', stages: ['journal'], app: true, q: '기록이 날아갈까 걱정돼요',
    a: '기록은 이 기기의 브라우저에 저장되고, 새로 고치거나 닫았다 열어도 남습니다. 브라우저 데이터를 지우면 사라지니, "저장" 서랍의 "전체 백업 내려받기"로 파일을 받아 두세요. 저장 탭에 붉은 점이 보이면 아직 백업하지 않은 기록이 있다는 뜻입니다.',
    refs: [], keys: '백업 저장 파일 데이터 사라짐 기기 옮기기',
  },
  {
    id: 'app-wrong-step', stages: ['journal'], app: true, q: '"다음 장소"를 너무 일찍 눌렀어요',
    a: '새 장소에서 아직 아무것도 굴리지 않았다면 탐험 화면 맨 위의 "이전 장소로 되돌리기"로 그대로 돌아갑니다. 이미 굴렸다면 지난 장소는 저널 기록과 "이력"에 남아 있으니, 빠진 결과는 종이에 옮기고 저널 메모에 적어 둡니다.',
    refs: [], keys: '다음 장소 잘못 되돌리기 실수 이전 장소',
  },
  {
    id: 'app-error', stages: [], app: true, q: '화면에 오류가 났어요',
    a: '오류는 그 도구 안에만 갇히고, 지금까지의 기록은 이 기기에 그대로 있습니다. "다시 열기"를 누르고, 직전 굴림 뒤에 생겼다면 그 굴림을 되돌린 다음 다시 열어 보세요. 그래도 안 되면 페이지를 새로 고칩니다.',
    refs: [], keys: '오류 에러 버그 멈춤 새로고침',
  },
];

export const PLAY_HELP_GENERAL = '언제든';
