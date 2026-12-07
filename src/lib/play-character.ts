import { masteryRules } from './mastery-rules';
import { createContext, useContext } from 'react';
import { usePlayDraft } from './play-draft';
import { SKILL_PRESETS_SLOT, skillPresetName } from './play-skill';
import { EMPTY_PLAY_ONGOING, PLAY_EFFECTS_SLOT, LINGERING_ENTRY_SLOT, LINGERING_RECORDED_SLOT, readPlayOngoing, type LingeringCondition, type PlayOngoing } from './play-effects';
import { SKILL_GROWTH_SLOT, type GrowthSkill } from './skill-growth';
import { CarriedGearContext, gearCheckRules, gearEffects, gearMaxBonus } from './play-gear-effects';
import { activeItemEffects, ITEM_EFFECTS_SLOT } from './item-use';
import { placeNumber, readItemEffects } from './play-item-effects';
import { minionReservedAether, PLAY_MINIONS_SLOT, readPlayMinions, type PlayMinion } from './play-minions';

/**
 * What the player copies once from the paper sheet: name, level, XP, main weapon, defense, Masteries,
 * Personal Goals and Exhaustion. Skill values live in the skill preset slot, so the Skill adjustments and this tab share them.
 * XP and Exhaustion are the values carried into the current place; what this place's records add is shown on top
 * and folded in when the player moves on.
 */
export const PLAY_CHARACTER_SLOT = 'pcCharacter';
/** Paper changes the character tab records for the current place (Sanity, Exhaustion, damage taken). */
export const CHARACTER_LOG_SLOT = 'character/sheet-log';
export const SURVIVOR_BASELINE_SLOT = 'survivorBaseline';
export const MADNESS_TIMING_SLOT = 'madnessTiming';
export const CHARACTER_WEAPONS = ['Bladed Weapons', 'Bludgeoning Weapons', 'Shafted Weapons', 'Unarmed Combat & Fist Weapons'] as const;
export const CHARACTER_DEFENSES = ['Dodge', ...CHARACTER_WEAPONS] as const;
/** Older saves allowed up to six; the rules allow two plus an Amulet Mastery (p.21). */
export const CHARACTER_MASTERY_LIMIT = 6;
export const BASE_MASTERY_LIMIT = 2;
export const ACTIVE_GOAL_LIMIT = 2;
/** Core p.240: a Blank Diary lets the survivor pursue a third Personal Goal. */
export const DIARY_GOAL_LIMIT = 3;
export const XP_TO_LEVEL = 1000;

export type CharacterMastery = { id: string; tier: number };
/** tempToughness and tempSanity are spent before the real values (Vitality potion, Fragments). */
export type Vitals = Partial<Record<'health' | 'healthMax' | 'toughness' | 'toughnessMax' | 'aether' | 'aetherMax' | 'tempToughness' | 'tempSanity', number>>;
const VITAL_FIELDS = ['health', 'healthMax', 'toughness', 'toughnessMax', 'aether', 'aetherMax', 'tempToughness', 'tempSanity'] as const;
/** Maximums raised (or lowered) by worn gear, added to the sheet's values. */
export type MaxBonus = { health: number; toughness: number; aether: number; sanity: number };
export const NO_MAX_BONUS: MaxBonus = { health: 0, toughness: 0, aether: 0, sanity: 0 };
export type CharacterGoal = { name: string; progress: number };
export type PlayCharacter = {
  name?: string;
  level?: number;
  xp?: number;
  weapon?: string;
  defense?: string;
  masteries?: CharacterMastery[];
  /** The worn Amulet's Mastery; tier is how many Amulet abilities are unlocked (kept when the Amulet is swapped). */
  amulet?: CharacterMastery;
  goals?: CharacterGoal[];
  completedGoals?: string[];
  exhaustion?: number;
  /** Current stage of the Rot. Zero means uninfected. */
  rotStage?: number;
  /** current Sanity carried into this place (this place's records add on top) and the sheet's maximum */
  sanity?: number;
  sanityMax?: number;
  /** Health, Toughness and Aether carried into this place (records add on top) and the sheet's maximums before gear */
  vitals?: Vitals;
  /** Madness table results so far (p.91); most of them stack */
  madness?: number[];
  perks?: string[];
  /** Ability Points beyond level + 1 (Gloomheart Seed). */
  bonusPoints?: number;
  /** Ability Points given up with the abilities lost to Forgiving Death (p.87): they do not come back to spend. */
  forfeitedPoints?: number;
  /** Weapon Master “Dedication” (p.54): the weapon table entry chosen once, e.g. 'Longsword'. */
  dedication?: string;
};

export const PERKS = ['Living Shadow', 'Lucky Find', 'Precision Striker', 'Scavenger', 'Scholar', 'Trap Buster'] as const;
/** Cumulative Madness effects (p.91) read from the results so far. */
export function madnessEffects(results: readonly number[] = []) {
  const count = (result: number) => results.filter((value) => value === result).length;
  return {
    rollPenalty: count(2), toughnessMax: count(3), extraSanityLoss: count(4), scavenging: count(5) * 10,
    resolve: count(6) * 10, xpLoss: count(7) * 10, dead: results.includes(1),
  };
}

const EMPTY_CHARACTER: PlayCharacter = {};
const EMPTY_PRESETS: Record<string, number> = {};

const isLevel = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 1 && (value as number) <= 99;
const isCount = (value: unknown, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= max;
const oneOf = (items: readonly string[]) => (value: unknown) => typeof value === 'string' && items.includes(value);
const isMastery = (item: unknown, min = 1): item is CharacterMastery => !!item && typeof item === 'object'
  && typeof (item as CharacterMastery).id === 'string' && /^m-[a-z0-9-]{1,60}$/.test((item as CharacterMastery).id)
  && Number.isSafeInteger((item as CharacterMastery).tier) && (item as CharacterMastery).tier >= min && (item as CharacterMastery).tier <= 10
  && Object.keys(item).length === 2;
const isName = (value: unknown) => typeof value === 'string' && value.trim().length > 0 && value.length <= 60;

export function isPlayCharacter(value: unknown): value is PlayCharacter {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { name, level, xp, weapon, defense, masteries, amulet, goals, completedGoals, exhaustion, rotStage, sanity, sanityMax, madness, perks, vitals, bonusPoints, forfeitedPoints, dedication, ...rest } = value as Record<string, unknown>;
  if (Object.keys(rest).length) return false;
  if (name !== undefined && !(typeof name === 'string' && name.length <= 40)) return false;
  if (level !== undefined && !isLevel(level)) return false;
  // stored values may sit below zero while this place's records add to them (see currentProgress)
  if (xp !== undefined && !(Number.isSafeInteger(xp) && Math.abs(xp as number) <= 1_000_000)) return false;
  if (exhaustion !== undefined && !(Number.isSafeInteger(exhaustion) && Math.abs(exhaustion as number) <= 99)) return false;
  if (rotStage !== undefined && !isCount(rotStage, 8)) return false;
  if (sanity !== undefined && !(Number.isSafeInteger(sanity) && Math.abs(sanity as number) <= 999)) return false;
  if (sanityMax !== undefined && !isCount(sanityMax, 999)) return false;
  if (bonusPoints !== undefined && !isCount(bonusPoints, 99)) return false;
  if (forfeitedPoints !== undefined && !isCount(forfeitedPoints, 99)) return false;
  if (dedication !== undefined && !isName(dedication)) return false;
  if (vitals !== undefined && !(!!vitals && typeof vitals === 'object' && !Array.isArray(vitals)
    && Object.entries(vitals).every(([key, score]) => VITAL_FIELDS.some((field) => field === key)
      && Number.isSafeInteger(score) && Math.abs(score as number) <= 999))) return false;
  if (madness !== undefined && !(Array.isArray(madness) && madness.length <= 100 && madness.every((result) => Number.isSafeInteger(result) && result >= 1 && result <= 10))) return false;
  if (perks !== undefined && !(Array.isArray(perks) && perks.every(oneOf(PERKS)) && new Set(perks).size === perks.length)) return false;
  if (weapon !== undefined && !oneOf(CHARACTER_WEAPONS)(weapon)) return false;
  if (defense !== undefined && !oneOf(CHARACTER_DEFENSES)(defense)) return false;
  if (amulet !== undefined && !isMastery(amulet, 0)) return false;
  if (goals !== undefined && !(Array.isArray(goals) && goals.length <= DIARY_GOAL_LIMIT && goals.every((goal) => !!goal && typeof goal === 'object'
    && isName(goal.name) && Number.isSafeInteger(goal.progress) && Math.abs(goal.progress) <= 1_000_000 && Object.keys(goal).length === 2)
    && new Set(goals.map(({ name: goal }) => goal)).size === goals.length)) return false;
  if (completedGoals !== undefined && !(Array.isArray(completedGoals) && completedGoals.length <= 100 && completedGoals.every(isName)
    && new Set(completedGoals).size === completedGoals.length)) return false;
  if (masteries === undefined) return true;
  return Array.isArray(masteries) && masteries.length <= CHARACTER_MASTERY_LIMIT
    && masteries.every((item) => isMastery(item))
    && new Set(masteries.map(({ id }) => id)).size === masteries.length
    && (amulet === undefined || !masteries.some(({ id }) => id === (amulet as CharacterMastery).id));
}

/** Ability Points: two at creation, one more per level (pp.21, 62), less any given up to Forgiving Death. */
export function abilityPoints(character: PlayCharacter) {
  const used = (character.masteries ?? []).reduce((total, { tier }) => total + tier, 0) + (character.amulet?.tier ?? 0);
  const total = character.level === undefined ? undefined
    : character.level + 1 + (character.bonusPoints ?? 0) - (character.forfeitedPoints ?? 0);
  return { used, total, left: total === undefined ? undefined : total - used };
}

export type SurvivorBaseline = { lineIds: string[]; xpSpent: number; goals: Record<string, number> };
export type MadnessTiming = { result: 4 | 7; previousLines: string[] };
export type SurvivorSnapshot = {
  character: PlayCharacter;
  presets: Record<string, number>;
  continuity?: {
    baseline: SurvivorBaseline | null;
    madnessTiming: MadnessTiming[];
    ongoing: PlayOngoing;
    entryConditions: LingeringCondition[];
    recordedConditions?: LingeringCondition[] | null;
    pendingGrowth: GrowthSkill[];
    /** The previous survivor's Minions, restored if the new survivor is undone. */
    minions?: PlayMinion[];
  };
};

/** What the current survivor's place records add to the paper sheet. */
export type RoomProgress = {
  xp: number;
  exhaustion: number;
  sanity: number;
  /** Health, Toughness and Aether changes this place's records show */
  vitals?: { health: number; toughness: number; aether: number; tempToughness?: number };
  xpItems: string[];
  exhaustionItems: string[];
  sanityItems: string[];
  /** Personal Goal progress this place's records show (kills by type, Lore Books, …) */
  goals: Record<string, number>;
  lineIds: string[];
  baseline?: SurvivorBaseline;
  priorSurvivor?: SurvivorBaseline;
};
export const NO_ROOM_PROGRESS: RoomProgress = { xp: 0, exhaustion: 0, sanity: 0, xpItems: [], exhaustionItems: [], sanityItems: [], goals: {}, lineIds: [] };
export const CharacterRoomContext = createContext<RoomProgress>(NO_ROOM_PROGRESS);

const vitalNow = (stored: number | undefined, change: number, max: number | undefined) => {
  if (stored === undefined) return undefined;
  const value = Math.max(0, stored + change);
  return max === undefined ? value : Math.min(value, max);
};

/** Current Health, Toughness and Aether with their maximums (sheet + gear). */
export function currentVitals(character: PlayCharacter, room: RoomProgress, bonus: MaxBonus = NO_MAX_BONUS) {
  const stored = character.vitals ?? {};
  const change = room.vitals ?? { health: 0, toughness: 0, aether: 0 };
  const max = (base: number | undefined, extra: number) => base === undefined ? undefined : Math.max(0, base + extra);
  // Temporary Toughness takes the place's losses first.
  const tempToughness = (stored.tempToughness ?? 0) + (change.tempToughness ?? 0);
  const absorbed = change.toughness < 0 ? Math.min(tempToughness, -change.toughness) : 0;
  const healthMax = max(stored.healthMax, bonus.health);
  const toughnessMax = max(stored.toughnessMax, bonus.toughness);
  const aetherMax = max(stored.aetherMax, bonus.aether);
  return {
    health: vitalNow(stored.health, change.health, healthMax), healthMax,
    toughness: vitalNow(stored.toughness, change.toughness + absorbed, toughnessMax), toughnessMax,
    tempToughness: tempToughness - absorbed,
    aether: vitalNow(stored.aether, change.aether, aetherMax), aetherMax,
  };
}

export function currentProgress(character: PlayCharacter, room: RoomProgress, bonus: MaxBonus = NO_MAX_BONUS) {
  const raised = bonus.sanity && character.sanityMax !== undefined ? { ...character, sanityMax: character.sanityMax + bonus.sanity } : character;
  // Temporary Sanity takes the place's losses first.
  const tempSanity = character.vitals?.tempSanity ?? 0;
  const sanityAbsorbed = room.sanity < 0 ? Math.min(tempSanity, -room.sanity) : 0;
  const sanity = character.sanity === undefined ? undefined : character.sanity + room.sanity + sanityAbsorbed;
  character = raised;
  return {
    vitals: { ...currentVitals(character, room, bonus), tempSanity: tempSanity - sanityAbsorbed },
    xp: character.xp === undefined ? undefined : Math.max(0, character.xp + room.xp),
    exhaustion: character.exhaustion === undefined ? undefined : Math.max(0, character.exhaustion + room.exhaustion),
    sanity: sanity === undefined ? undefined : Math.max(0, character.sanityMax === undefined ? sanity : Math.min(sanity, character.sanityMax)),
    goals: (character.goals ?? []).map((goal) => ({ ...goal, progress: Math.max(0, goal.progress + (room.goals[goal.name] ?? 0)) })),
  };
}

/** Carries this place's XP and Exhaustion into the record before the next place starts. */
export function foldRoomProgress(character: PlayCharacter, room: RoomProgress, bonus: MaxBonus = NO_MAX_BONUS): PlayCharacter {
  // Worn gear can lift maximums above the sheet's values; the clamps use those raised maximums.
  const now = currentProgress(character, room, bonus);
  const { health, toughness, aether } = now.vitals;
  // Core p.18: all Aether is replenished on entering a new room.
  const refilled = now.vitals.aetherMax ?? aether;
  const { tempToughness, tempSanity } = now.vitals;
  const vitals = character.vitals && { ...character.vitals,
    ...(health !== undefined ? { health } : {}), ...(toughness !== undefined ? { toughness } : {}), ...(refilled !== undefined ? { aether: refilled } : {}),
    ...(character.vitals.tempToughness !== undefined || tempToughness ? { tempToughness } : {}), ...(character.vitals.tempSanity !== undefined ? { tempSanity } : {}) };
  return {
    ...character,
    ...(now.xp !== undefined ? { xp: Math.min(now.xp, 1_000_000) } : {}),
    ...(now.exhaustion !== undefined ? { exhaustion: Math.min(now.exhaustion, 99) } : {}),
    ...(now.sanity !== undefined ? { sanity: Math.min(now.sanity, 999) } : {}),
    ...(vitals ? { vitals } : {}),
    ...(character.goals ? { goals: now.goals.map((goal) => ({ ...goal, progress: Math.min(goal.progress, 1_000_000) })) } : {}),
  };
}

/** Reads and edits the character record; null outside play mode. */
export function usePlayCharacter() {
  const play = usePlayDraft();
  const room = useContext(CharacterRoomContext);
  const carried = useContext(CarriedGearContext);
  if (!play) return null;
  const gear = gearEffects(carried);
  const character = (play.slots[PLAY_CHARACTER_SLOT] as PlayCharacter | undefined) ?? EMPTY_CHARACTER;
  const itemEffects = activeItemEffects(readItemEffects(play.slots), placeNumber(play.slots));
  // Lasting item effects (Strength potion, mirror shard, …) add to checks like worn gear does.
  const wornRules = gearCheckRules(carried);
  const gearRules = { ...wornRules, bonuses: [...wornRules.bonuses,
    ...itemEffects.flatMap(({ name, bonuses }) => (bonuses ?? []).map(({ skill, value }) => ({ skill, value, source: name })))] };
  // Worn gear raising a maximum (Sanity, Health, Toughness, Aether) adds to the maximum written on the sheet.
  // Madness result 3 lowers maximum Toughness by 1 each time (p.91).
  const gearBonus = gearMaxBonus(gearRules);
  // Sustained abilities hold part of maximum Aether while they last; so does every Minion until it is gone.
  const reserved = readPlayOngoing(play.slots).abilities.reduce((total, { reserved: held }) => total + (held ?? 0), 0)
    + minionReservedAether(readPlayMinions(play.slots));
  const maxBonus = { ...gearBonus, toughness: gearBonus.toughness - madnessEffects(character.madness).toughnessMax, aether: gearBonus.aether - reserved };
  const presets = (play.slots[SKILL_PRESETS_SLOT] as Record<string, number> | undefined) ?? EMPTY_PRESETS;
  const write = <T>(slot: string, value: T) => play.write<T | undefined>(play.generation, slot, value, undefined);
  const madnessTiming = (play.slots[MADNESS_TIMING_SLOT] as MadnessTiming[] | undefined) ?? [];
  const skill = (name: string | undefined) => {
    const key = skillPresetName(name);
    return key && Object.hasOwn(presets, key) ? String(presets[key]) : '';
  };
  return {
    character,
    presets,
    level: character.level === undefined ? '' : String(character.level),
    skill,
    /** The PC's attack value from the main weapon, and the defense value from the chosen defense skill. */
    attackSkill: skill(character.weapon),
    defenseSkill: skill(character.defense),
    room,
    /** XP, Exhaustion, Sanity and goal progress including what this place has recorded so far. */
    ...currentProgress(character, room, maxBonus),
    /** Maximum Sanity including worn gear, when the sheet maximum is known. */
    sanityMax: character.sanityMax === undefined ? undefined : character.sanityMax + maxBonus.sanity,
    maxBonus,
    /** The part of maxBonus.aether held by Sustained abilities and Minions rather than added by gear. */
    reservedAether: reserved,
    madness: madnessEffects(character.madness),
    hasPerk: (perk: (typeof PERKS)[number]) => !!character.perks?.includes(perk),
    /** Rules switched on by gear in the ledger (Third Eye, Blank Diary, ...). */
    gear,
    /** Passive Mastery Features and abilities the character has (Survivor, Bastion, ...). */
    mastery: masteryRules(character),
    gearRules,
    goalLimit: gear.diary ? DIARY_GOAL_LIMIT : ACTIVE_GOAL_LIMIT,
    points: abilityPoints(character),
    update(patch: Partial<PlayCharacter>) {
      play.write(play.generation, PLAY_CHARACTER_SLOT, (previous: PlayCharacter) => {
        const next: PlayCharacter = { ...previous, ...patch };
        for (const key of Object.keys(next) as (keyof PlayCharacter)[]) if (next[key] === undefined) delete next[key];
        return next;
      }, EMPTY_CHARACTER);
    },
    /** A new survivor starts with their own skills and ignores earlier changes to the paper sheet. */
    replace(next: PlayCharacter, skills?: Record<string, number>) {
      write(PLAY_CHARACTER_SLOT, next);
      const known = Object.fromEntries(Object.entries(skills ?? {}).flatMap(([name, score]) => {
        const key = skillPresetName(name);
        return key && Number.isSafeInteger(score) && score >= 0 ? [[key, score]] : [];
      }));
      write(SKILL_PRESETS_SLOT, known);
      write(SURVIVOR_BASELINE_SLOT, room.baseline ?? null);
      write(MADNESS_TIMING_SLOT, []);
      write(PLAY_EFFECTS_SLOT, EMPTY_PLAY_ONGOING);
      write(LINGERING_ENTRY_SLOT, []);
      write(LINGERING_RECORDED_SLOT, null);
      write(SKILL_GROWTH_SLOT, []);
      write(ITEM_EFFECTS_SLOT, []);
      write(PLAY_MINIONS_SLOT, []);
    },
    snapshot(): SurvivorSnapshot {
      return { character, presets, continuity: {
        baseline: room.priorSurvivor ?? null,
        madnessTiming,
        ongoing: readPlayOngoing(play.slots),
        entryConditions: (play.slots[LINGERING_ENTRY_SLOT] as LingeringCondition[] | undefined) ?? [],
        recordedConditions: (play.slots[LINGERING_RECORDED_SLOT] as LingeringCondition[] | undefined) ?? null,
        pendingGrowth: (play.slots[SKILL_GROWTH_SLOT] as GrowthSkill[] | undefined) ?? [],
        minions: readPlayMinions(play.slots),
      } };
    },
    restore({ character: previous, presets: previousPresets, continuity }: SurvivorSnapshot) {
      write(PLAY_CHARACTER_SLOT, previous);
      write(SKILL_PRESETS_SLOT, previousPresets);
      if (!continuity) return;
      write(SURVIVOR_BASELINE_SLOT, continuity.baseline);
      write(MADNESS_TIMING_SLOT, continuity.madnessTiming);
      write(PLAY_EFFECTS_SLOT, continuity.ongoing);
      write(LINGERING_ENTRY_SLOT, continuity.entryConditions);
      write(LINGERING_RECORDED_SLOT, continuity.recordedConditions ?? null);
      write(SKILL_GROWTH_SLOT, continuity.pendingGrowth);
      if (continuity.minions) write(PLAY_MINIONS_SLOT, continuity.minions);
    },
    recordMadnessTiming(result: 4 | 7) {
      write(MADNESS_TIMING_SLOT, [...madnessTiming, { result, previousLines: room.lineIds }]);
    },
    /** Sets the current value shown now (this place's records stay on top of the stored one). */
    setVital(key: 'health' | 'toughness' | 'aether', value: number | undefined) {
      play.write(play.generation, PLAY_CHARACTER_SLOT, (previous: PlayCharacter) => {
        const vitals = { ...previous.vitals };
        if (value === undefined) delete vitals[key];
        else vitals[key] = Math.max(0, Math.min(999, value)) - (room.vitals?.[key] ?? 0);
        return { ...previous, vitals };
      }, EMPTY_CHARACTER);
    },
    /** Sets the current Sanity shown now; this place's records and spent temporary Sanity stay on top of the stored one. */
    setSanity(value: number) {
      const tempSanity = character.vitals?.tempSanity ?? 0;
      const absorbed = room.sanity < 0 ? Math.min(tempSanity, -room.sanity) : 0;
      play.write(play.generation, PLAY_CHARACTER_SLOT, (previous: PlayCharacter) =>
        ({ ...previous, sanity: Math.max(0, Math.min(999, value)) - room.sanity - absorbed }), EMPTY_CHARACTER);
    },
    /** Stores the sheet maximum without gear, so worn gear keeps adding on top. */
    setVitalMax(key: 'health' | 'toughness' | 'aether', shown: number | undefined) {
      play.write(play.generation, PLAY_CHARACTER_SLOT, (previous: PlayCharacter) => {
        const vitals = { ...previous.vitals };
        const field = `${key}Max` as const;
        if (shown === undefined) delete vitals[field];
        else vitals[field] = Math.max(0, Math.min(999, shown - maxBonus[key]));
        return { ...previous, vitals };
      }, EMPTY_CHARACTER);
    },
    setSkill(name: string, value: number | undefined) {
      const key = skillPresetName(name);
      if (!key) return;
      play.write(play.generation, SKILL_PRESETS_SLOT, (previous: Record<string, number>) => {
        const next = { ...previous };
        if (value === undefined) delete next[key];
        else next[key] = value;
        return next;
      }, EMPTY_PRESETS);
    },
  };
}
