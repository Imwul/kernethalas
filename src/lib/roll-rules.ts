/**
 * Which rule entry explains the roll or step the dice tray is showing, read from its label. The tray's "규칙" button
 * opens it, so a player who forgot why a die is rolled finds out without leaving the desk. The first match wins, so the
 * narrow names (짙어지는 어둠 before 긴장, 깊은 수색 before 뒤지기) come first.
 */
const RULES: readonly [RegExp, string][] = [
  [/짙어지는 어둠|Growing Darkness/i, 'growing-darkness'],
  [/긴장|Tension/i, 'tension-die'],
  [/은신처|Lair/i, 'lair-check'],
  [/출구|Exit/i, 'domain-exit-check'],
  [/모양/, 'room-shape'],
  [/조우 판정/, 'encounter-check'],
  [/Overseer/, 'overseer-influence'],
  [/전투 조우|조우 표|조우표/, 'encounter-setup'],
  [/이벤트|Event/i, 'events'],
  [/기습|Stealth/i, 'surprise'],
  [/Initiative|선공/i, 'initiative'],
  [/방어 동작|Defensive Move/i, 'defensive-move'],
  [/펌블|Fumble/i, 'fumble'],
  [/명중 부위|Hit Location/i, 'hit-location'],
  [/공격자|방어자|공격 판정|PC 공격|적 공격/, 'attack-check'],
  [/도주|Flee/i, 'q-flee'],
  // An enemy's turn starts with its action table.
  [/^행동$|적 행동|새 행동|행동 표/, 'magical-attacks'],
  [/Spellward|Magic Resistance/, 'magical-attacks'],
  [/광기|Madness/i, 'madness'],
  [/Resolve|Sanity/, 'q-resolve-when'],
  [/Integrity|내구도/i, 'armor-integrity'],
  [/야영|Camp/i, 'camp-check'],
  [/숨 고르기|Breather/i, 'take-a-breather'],
  [/Toughness 회복|전투 후/, 'combat-end'],
  [/깊은 수색/, 'deep-search'],
  [/뒤지기|Scavenge|Scavenging/i, 'scavenging'],
  [/함정|Trap/i, 'traps'],
  [/자물쇠|잠김|Thievery|Lock/i, 'locks-traps'],
  [/붕대|Bandage|Medicine/i, 'bandage-treatment'],
  [/물약|Potion/i, 'potions'],
  [/성장/, 'skill-improvement'],
  [/광원|Torch|Lamp/i, 'lightsource'],
  [/문 /, 'doors'],
  [/전리품|Spoils|Mundane|Valuable|Precious|자원|Resources/i, 'spoils'],
  [/지속 피해|출혈|중독|화상/, 'lingering-damage'],
  [/Endurance/, 'resistances'],
  [/Athletics|Acrobatics|Dodge|Perception|Reason|판정/, 'skill-check'],
  [/피해|Damage/i, 'damage-pool'],
  [/사망|Health 0/, 'death'],
];

/** The stage's own procedure, for a label no rule above names. */
const STAGE_RULE: Record<string, string> = { explore: 'p-explore-room', combat: 'p-combat-round', wrapup: 'p-rest', journal: 'p-explore-room' };

export function ruleForRoll(label: string, stage: string) {
  return RULES.find(([pattern]) => pattern.test(label))?.[1] ?? STAGE_RULE[stage] ?? null;
}
