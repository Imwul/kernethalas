import { tableById } from '../content';
import { ARMOR_DICE, type GearItem, type Integrity } from './play-inventory';

/**
 * Links the Attune and Repair camp activities (core pp.124–125) to the gear ledger.
 * Magic items logged from the loot journal keep "미조율" in their name until a camp attunes them.
 */
export const UNATTUNED = '미조율';
const STARTING_MAGIC_ARMOR = '마법 흉갑';

export type ArmorDie = Exclude<Integrity, 'broken'>;

/** The property table for a magic item written to the ledger, or null if it is not an unattuned magic item. */
export function unattunedPropertiesTable(name: string) {
  const parts = name.split(' · ').map((part) => part.trim());
  if (parts[0] === STARTING_MAGIC_ARMOR && !parts.slice(1).some((part) => tableById.get('t-item-rarity')?.rows.some(({ label }) => label === part))) {
    return 't-props-armor';
  }
  if (!parts.includes(UNATTUNED)) return null;
  const kind = tableById.get('t-item')?.rows.find(({ label }) => label && (parts[0] === label || parts[0].startsWith(`${label} `)));
  return kind?.next?.find(({ id }) => id.startsWith('t-props-'))?.id ?? null;
}

export function unattunedMagicItems(items: readonly GearItem[]) {
  return items.flatMap((item) => {
    const propertiesId = item.count > 0 ? unattunedPropertiesTable(item.name) : null;
    return propertiesId ? [{ item, propertiesId }] : [];
  });
}

/** The ledger name once the rarity and properties are known: "미조율" is replaced, or they are added after the item name. */
export function attunedName(name: string, details: readonly string[]) {
  const parts = name.split(' · ');
  const index = parts.findIndex((part) => part.trim() === UNATTUNED);
  if (index < 0) return [parts[0], ...details, ...parts.slice(1)].join(' · ');
  return [...parts.slice(0, index), ...details, ...parts.slice(index + 1)].join(' · ');
}

const ARMOR_STATS = [
  { table: 't-armor-torso', piece: '' },
  { table: 't-armor-limbs', piece: 'Vambraces' },
  { table: 't-armor-limbs', piece: 'Greaves' },
  { table: 't-helmets', piece: 'Helmet' },
  { table: 't-shields', piece: 'Shield' },
] as const;

const isArmorDie = (value: unknown): value is ArmorDie => ARMOR_DICE.some((die) => die === value);

/** The Integrity a piece of armor starts with, read from the armor tables by its ledger name. */
export function baseIntegrity(name: string): ArmorDie | null {
  const key = name.split(' · ')[0].trim().toLowerCase();
  for (const { table, piece } of ARMOR_STATS) {
    for (const row of tableById.get(table)?.rows ?? []) {
      if (!row.label) continue;
      const full = (piece ? `${row.label} ${piece}` : row.label).toLowerCase();
      const value = row.cols?.int;
      if ((key === full || key.endsWith(` ${full}`)) && isArmorDie(value)) return value;
    }
  }
  return null;
}

const rank = (die: Integrity) => die === 'broken' ? ARMOR_DICE.length : ARMOR_DICE.indexOf(die);

/** Gear with Integrity that is broken or below the Integrity it started with. */
export function repairableGear(items: readonly GearItem[]) {
  return items.flatMap((item) => {
    if (!item.integrity) return [];
    const base = baseIntegrity(item.name);
    const worn = item.integrity === 'broken' || (base !== null && rank(item.integrity) > rank(base));
    return worn ? [{ item, base }] : [];
  });
}

/** The repaired Integrity choices: up from the current die (a broken item can go back to any die). */
export function repairTargets(current: Integrity): ArmorDie[] {
  return ARMOR_DICE.filter((die) => rank(die) < rank(current));
}
