import { tableById } from '../content';
import { armorStats } from './armor';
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

const RELICS = new Set((tableById.get('t-relics')?.rows ?? []).flatMap(({ label }) => label ? [label.toLowerCase()] : []));
const RARITIES = new Set((tableById.get('t-item-rarity')?.rows ?? []).flatMap(({ label }) => label ? [label] : []));

/** Magic items the ledger holds: anything with a rarity, still unattuned or identified, and relics. */
export function magicGear(items: readonly GearItem[]) {
  return items.filter(({ name, count }) => {
    const parts = name.split(' · ').map((part) => part.trim());
    return count > 0 && (parts.some((part) => RARITIES.has(part) || part === UNATTUNED || part === '감정함')
      || RELICS.has(parts[0].toLowerCase()) || unattunedPropertiesTable(name) !== null);
  });
}

/** The ledger name once the rarity and properties are known: "미조율" is replaced, or they are added after the item name. */
export function attunedName(name: string, details: readonly string[]) {
  const parts = name.split(' · ');
  const index = parts.findIndex((part) => part.trim() === UNATTUNED);
  if (index < 0) return [parts[0], ...details, ...parts.slice(1)].join(' · ');
  return [...parts.slice(0, index), ...details, ...parts.slice(index + 1)].join(' · ');
}

const isArmorDie = (value: unknown): value is ArmorDie => ARMOR_DICE.some((die) => die === value);

/** The Integrity a piece of armor starts with, read from the armor tables by its ledger name. */
export function baseIntegrity(name: string): ArmorDie | null {
  const value = armorStats(name)?.integrity;
  return isArmorDie(value) ? value : null;
}

const rank = (die: Integrity) => die === 'broken' ? ARMOR_DICE.length : ARMOR_DICE.indexOf(die);

/**
 * Gear a Repair can fix. Armor below the Integrity it started with qualifies; armor that failed at D4 is beyond
 * repair and discarded (Core p.83). A broken item that is not in the armor tables (a weapon) can still be repaired (p.125).
 */
export function repairableGear(items: readonly GearItem[]) {
  return items.flatMap((item) => {
    if (!item.integrity) return [];
    const base = baseIntegrity(item.name);
    const worn = base === null ? item.integrity === 'broken' : item.integrity !== 'broken' && rank(item.integrity) > rank(base);
    return worn ? [{ item, base }] : [];
  });
}

/**
 * The Integrity a Repair leaves: one die up the chain, never above the piece's initial die (Core p.83). Gear without
 * a table entry has no known maximum, so the player picks the die.
 */
export function repairTargets(current: Integrity, base?: ArmorDie | null): ArmorDie[] {
  if (!base) return ARMOR_DICE.filter((die) => rank(die) < rank(current));
  if (current === 'broken' || rank(current) <= rank(base)) return [];
  return [ARMOR_DICE[rank(current) - 1]];
}
