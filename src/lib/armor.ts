import { tableById } from '../content';
import type { GearItem } from './play-inventory';

const ARMOR_TABLES = [
  { table: 't-armor-torso', piece: '', slot: 'Torso' },
  { table: 't-armor-limbs', piece: 'Vambraces', slot: 'Vambraces' },
  { table: 't-armor-limbs', piece: 'Greaves', slot: 'Greaves' },
  { table: 't-helmets', piece: 'Helmet', slot: 'Helmet' },
  { table: 't-shields', piece: 'Shield', slot: 'Shield' },
] as const;

export type ArmorSlot = (typeof ARMOR_TABLES)[number]['slot'];
export type ArmorStats = {
  slot: ArmorSlot;
  /** Damage it takes off a hit on its location; a shield has none. */
  armor: number;
  integrity?: string;
  /** Skill changes while it is worn, e.g. Dodge −20 for Plate or Parry +15 for a Full Shield (core pp.210–211). */
  skills: { skill: string; value: number }[];
};

/** What each piece covers, by the PC's Hit Location row (core p.210). */
const COVERS: Record<string, ArmorSlot> = {
  Chest: 'Torso', Abdomen: 'Torso', 'Left Arm': 'Vambraces', 'Right Arm': 'Vambraces',
  'Left Leg': 'Greaves', 'Right Leg': 'Greaves', Head: 'Helmet',
};

const MANEUVERABILITY_SKILLS = ['Acrobatics', 'Dodge', 'Stealth'];
const readModifier = (text: string | undefined) => {
  const match = /([+−-])(\d+)/.exec(text ?? '');
  return match ? (match[1] === '+' ? 1 : -1) * Number(match[2]) : 0;
};

/** Reads a piece of armor from the armor tables by its ledger name ("Plate", "Rusty Heavy Helmet · Rare · …"). */
export function armorStats(name: string): ArmorStats | null {
  const key = name.split(' · ')[0].trim().toLowerCase();
  for (const { table, piece, slot } of ARMOR_TABLES) {
    for (const { label, cols } of tableById.get(table)?.rows ?? []) {
      if (!label || !cols) continue;
      const full = (piece ? `${label} ${piece}` : label).toLowerCase();
      if (key !== full && !key.endsWith(` ${full}`)) continue;
      const maneuverability = readModifier(cols.man);
      const perception = readModifier(cols.note);
      const parry = readModifier(cols.parry);
      return { slot, armor: Number(cols.prot ?? 0), integrity: cols.int, skills: [
        ...(maneuverability ? MANEUVERABILITY_SKILLS.map((skill) => ({ skill, value: maneuverability })) : []),
        ...(perception ? [{ skill: 'Perception', value: perception }] : []),
        ...(parry ? [{ skill: 'Parry', value: parry }] : []),
      ] };
    }
  }
  return null;
}

const wornArmor = (items: readonly GearItem[] | null | undefined) => (items ?? []).flatMap((item) => {
  if (item.location !== 'equipped' || item.count < 1 || item.integrity === 'broken') return [];
  const stats = armorStats(item.name);
  return stats ? [{ name: item.name.split(' · ')[0].trim(), stats }] : [];
});

/** A shield is on the PC's arm (equipped and unbroken). */
export const wearsShield = (items: readonly GearItem[] | null | undefined) => wornArmor(items).some(({ stats }) => stats.slot === 'Shield');

/** Skill changes from worn armor. Bulwark “Hard Training” (p.28) ignores the Maneuverability part. */
export function wornArmorBonuses(items: readonly GearItem[] | null | undefined, ignoreManeuverability = false) {
  return wornArmor(items).flatMap(({ name, stats }) => stats.skills
    .filter(({ skill }) => !(ignoreManeuverability && MANEUVERABILITY_SKILLS.includes(skill)))
    .map(({ skill, value }) => ({ skill, value, source: name })));
}

/**
 * Armor on one of the PC's Hit Locations; 0 when nothing worn covers it.
 * Null when the ledger is empty: the player keeps their gear elsewhere, so the Armor is unknown.
 */
export function wornArmorAt(items: readonly GearItem[] | null | undefined, location: string) {
  if (!items?.some(({ count }) => count > 0)) return null;
  const pieces = wornArmor(items).filter(({ stats }) => stats.slot === COVERS[location]);
  const best = pieces.sort((a, b) => b.stats.armor - a.stats.armor)[0];
  return { armor: best?.stats.armor ?? 0, source: best?.name };
}
