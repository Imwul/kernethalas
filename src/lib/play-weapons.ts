import { STARTING_WEAPONS, type StartingWeapon } from './character-creation';
import { DAMAGE_TYPES, type DamageType } from './damage';
import type { GearItem } from './play-inventory';

/** What a carried weapon changes in an attack (Core pp.79, 208–209). */
export interface PcWeapon {
  quantity?: number;
  name: string;
  /** The weapon table entry it is (a relic or magic weapon keeps its base, e.g. Wyrmfang → Spear). */
  base: string;
  skill: StartingWeapon['skill'];
  type: DamageType;
  /** Subtracted from the target's Combat Skill when attacking. */
  speed: number;
  /** Powerful +1, Two-Handed +2, added to the chosen damage die. */
  damageBonus: number;
  damageNotes: string[];
  /** Simple: +10 Combat Skill. */
  attackBonus: number;
  /** Quick: +10 Initiative. */
  quick: boolean;
  /** Two-Handed: cannot be one of a dual-wielded pair (Core p.84). */
  twoHanded: boolean;
  /** Versatile: +1 damage while held in both hands (p.207). */
  versatile?: boolean;
  /** Defensive: +10 combat Skill when defending with it alongside a shield (p.207). */
  defensive?: boolean;
}

const DAMAGE_TRAITS: Record<string, number> = { Powerful: 1, 'Two-Handed': 2 };

export function weaponProfile(weapon: StartingWeapon): PcWeapon | null {
  const type = DAMAGE_TYPES.find((item) => item === weapon.damage);
  if (!type) return null;
  const damageNotes = weapon.traits.filter((trait) => DAMAGE_TRAITS[trait]).map((trait) => `${trait} +${DAMAGE_TRAITS[trait]}`);
  return {
    name: weapon.name,
    base: weapon.name,
    skill: weapon.skill,
    type,
    speed: Number(weapon.speed) || 0,
    damageBonus: weapon.traits.reduce((total, trait) => total + (DAMAGE_TRAITS[trait] ?? 0), 0),
    damageNotes,
    attackBonus: weapon.traits.includes('Simple') ? 10 : 0,
    quick: weapon.traits.includes('Quick'),
    twoHanded: weapon.traits.includes('Two-Handed'),
    versatile: weapon.traits.includes('Versatile'),
    defensive: weapon.traits.includes('Defensive'),
  };
}

const byName = new Map(STARTING_WEAPONS.map((weapon) => [weapon.name.toLowerCase(), weapon]));

/** Relic weapons (pp.234–240, 241): the table weapon they are and what they add to a hit. */
const RELIC_WEAPONS: Record<string, { base: string; damageBonus?: number; notes: string[] }> = {
  'ethereal requiem blade': { base: 'Saber', notes: ['Armor 무시', '원치 않게 떨어뜨리지 않음'] },
  'mace of eclipse': { base: 'Mace', notes: ['Force +2', '맞은 생물 Endurance 실패 시 Dazed (1)'] },
  'voidclasp gauntlets': { base: 'Cestus', notes: ['명중마다 Armor·저항과 무관하게 최소 1 피해', '조우당 1회 반응으로 공격 되돌리기'] },
  wyrmfang: { base: 'Spear', notes: ['피해 풀 +D6 Lightning', '피해를 줄 때마다 상대 공격 Skill −5'] },
  'mace of obliteration': { base: 'Mace', notes: ['Athletics 60·Bludgeoning Weapons 60 필요', '항상 Slashing 4, Armor 무시'] },
};

/** Properties a magic weapon's ledger name carries (core p.229), read into the attack. */
function magicWeaponProperties(parts: readonly string[]) {
  let damageBonus = 0;
  let speed = 0;
  const notes: string[] = [];
  for (const part of parts) {
    if (/^무기와 같은 유형 피해 \+(\d+)$/.test(part)) damageBonus += Number(/\+(\d+)/.exec(part)![1]);
    else if (/^이 무기 Speed \+(\d+)$/.test(part)) speed += Number(/\+(\d+)/.exec(part)![1]);
    else if (/^(Uncommon|Rare|Epic|미조율|감정함|속성 확인 중)$/.test(part) || /^Initiative \+\d+$/.test(part)) continue;
    else notes.push(part);
  }
  return { damageBonus, speed, notes };
}

/** Weapons from the weapon table that the gear ledger holds (unbroken, at least one), each once — plain, magic or relic. */
export function carriedWeapons(items: readonly GearItem[]): PcWeapon[] {
  const weapons = new Map<string, PcWeapon>();
  // Worn gloves with "무기 공격 피해 +1" add to every weapon attack (p.228).
  const gloves = items.filter((item) => item.location === 'equipped' && item.count > 0)
    .reduce((total, item) => total + (/(?:^| · )무기 공격 피해 \+(\d+)(?: · |$)/.test(item.name) ? Number(/무기 공격 피해 \+(\d+)/.exec(item.name)![1]) : 0), 0);
  for (const item of items) {
    if (item.count < 1 || item.integrity === 'broken') continue;
    const [first, ...parts] = item.name.split(' · ').map((part) => part.trim());
    const relic = RELIC_WEAPONS[first.toLowerCase()];
    const baseName = relic?.base ?? first.replace(/^Weapon /, '');
    const weapon = byName.get(baseName.toLowerCase());
    const label = relic || first !== baseName ? first : weapon?.name;
    if (!weapon || !label) continue;
    const existing = weapons.get(label);
    if (existing) {
      existing.quantity = (existing.quantity ?? 1) + item.count;
      continue;
    }
    const profile = weaponProfile(weapon);
    if (!profile) continue;
    const magic = first.startsWith('Weapon ') ? magicWeaponProperties(parts) : { damageBonus: 0, speed: 0, notes: [] };
    const damageBonus = profile.damageBonus + magic.damageBonus + (relic?.damageBonus ?? 0) + gloves;
    weapons.set(label, {
      ...profile, name: label, quantity: item.count, speed: profile.speed + magic.speed, damageBonus,
      damageNotes: [...profile.damageNotes, ...(magic.damageBonus ? [`마법 +${magic.damageBonus}`] : []), ...(gloves ? [`장갑 +${gloves}`] : []),
        ...magic.notes, ...(relic?.notes ?? [])],
    });
  }
  return [...weapons.values()];
}

export const UNARMED = '맨손';
export const UNARMED_SKILL = 'Unarmed Combat & Fist Weapons';

/** The weapon an attack uses: the one picked, else one for the main weapon Skill, else the first carried. */
export function attackWeapon(weapons: readonly PcWeapon[], picked: string, mainSkill?: string) {
  if (picked === UNARMED) return undefined;
  return weapons.find(({ name }) => name === picked) ?? weapons.find(({ skill }) => skill === mainSkill)
    ?? (mainSkill !== UNARMED_SKILL ? weapons[0] : undefined);
}
