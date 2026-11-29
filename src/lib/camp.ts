/**
 * Core pp.123–125 for the camp check and activities, p.212 for Bedroll,
 * and pp.120–122 for Growing Darkness 17–18.
 */
type CampResource =
  | 'Ration'
  | 'Crafting Supplies'
  | 'Cooking Ingredients'
  | 'Attunement Crystal'
  | 'Bandage'
  | 'Lamp Oil'
  | 'Lockpick'
  | 'Torch'
  | 'Ritual Components';

type Materials = Partial<Record<CampResource, number>>;

export interface CampActivity {
  id: string;
  label: string;
  /** The row name; label stays the count field's accessible name. */
  short: string;
  spend?: readonly [CampResource, number];
  produce?: CampResource;
  exhaustion: number;
  check: number;
  perUnit?: true;
  /** Only with this Mastery Feature (Emissary “Spiritual Healing”, Ritualist “Ritual Components”). */
  feature?: string;
}

export const CAMP_BARRICADE = {
  id: 'barricade', label: '방어벽 재료 수', short: '방어벽', spend: ['Crafting Supplies', 1], exhaustion: 1, check: 5, perUnit: true,
} as const satisfies CampActivity;

export const CAMP_ACTIVITIES = [
  { id: 'cooking', label: '요리할 Ration 수', short: '요리', spend: ['Cooking Ingredients', 1], produce: 'Ration', exhaustion: 1, check: -1 },
  { id: 'bandages', label: '제작할 Bandage 수', short: 'Bandage 제작', spend: ['Crafting Supplies', 1], produce: 'Bandage', exhaustion: 1, check: -1 },
  { id: 'lamp-oil', label: '제작할 Lamp Oil 수', short: 'Lamp Oil 제작', spend: ['Crafting Supplies', 2], produce: 'Lamp Oil', exhaustion: 1, check: -2 },
  { id: 'lockpicks', label: '제작할 Lockpick 수', short: 'Lockpick 제작', spend: ['Crafting Supplies', 1], produce: 'Lockpick', exhaustion: 1, check: -2 },
  { id: 'torches', label: '제작할 Torch 수', short: 'Torch 제작', spend: ['Crafting Supplies', 1], produce: 'Torch', exhaustion: 1, check: -2 },
  { id: 'treat', label: '치료할 상태 수', short: '상태 치료', spend: ['Bandage', 1], exhaustion: 1, check: 0, perUnit: true },
  { id: 'repair', label: '수리할 장비 수', short: '장비 수리', spend: ['Crafting Supplies', 2], exhaustion: 2, check: -2 },
  { id: 'attune', label: '조율할 마법 아이템 수', short: '아이템 조율', spend: ['Attunement Crystal', 1], exhaustion: 1, check: 0, perUnit: true },
  // Core p.32: Pray heals D4 Sanity (rolled when the camp check is recorded), +2 Exhaustion, camp check −1.
  { id: 'pray', label: 'Pray 횟수 (0 또는 1)', short: 'Pray', exhaustion: 2, check: -1, feature: 'Spiritual Healing' },
  // Core p.46: one activity turns any number of Crafting Supplies into Ritual Components, camp check −4.
  { id: 'components', label: '만들 Ritual Component 수', short: 'Prepare Components', spend: ['Crafting Supplies', 1], produce: 'Ritual Components', exhaustion: 0, check: -4, feature: 'Ritual Components' },
] as const satisfies readonly CampActivity[];

export type CampActivityId = typeof CAMP_BARRICADE.id | (typeof CAMP_ACTIVITIES)[number]['id'];
export type CampQuantities = Partial<Record<CampActivityId, number>>;

interface CampPlan {
  quantities: CampQuantities;
  hasRation: boolean;
  sleep: boolean;
  bedroll: boolean;
  darkness: boolean;
  extraCheck: number;
}

export function campTotals(plan: CampPlan) {
  const usedActivities: readonly (CampActivity & { id: CampActivityId })[] =
    plan.sleep ? [CAMP_BARRICADE] : [CAMP_BARRICADE, ...CAMP_ACTIVITIES];
  const spent: Materials = {};
  const produced: Materials = {};
  let exhaustion = plan.sleep ? -5 : 0;
  let check = plan.extraCheck + (plan.sleep ? 2 : 0) + Number(plan.bedroll) - Number(plan.darkness);

  for (const activity of usedActivities) {
    const count = plan.quantities[activity.id] ?? 0;
    if (!count) continue;
    if (activity.spend) {
      const [resource, units] = activity.spend;
      spent[resource] = (spent[resource] ?? 0) + units * count;
    }
    if (activity.produce) produced[activity.produce] = count;
    const batches = activity.perUnit ? count : 1;
    exhaustion += activity.exhaustion * batches;
    check += activity.check * batches;
  }

  const cookedRations = produced.Ration ?? 0;
  const ration = plan.hasRation ? 'carried' : cookedRations > 0 ? 'cooked' : 'missing';
  if (ration === 'carried') spent.Ration = 1;
  if (ration === 'cooked') {
    if (cookedRations === 1) delete produced.Ration;
    else produced.Ration = cookedRations - 1;
  }
  return { spent, produced, exhaustion, check, ration, sleepHealth: plan.sleep ? 1 : 0 } as const;
}

export function resolveCampCheck(roll: number, modifier: number, hasRation: boolean) {
  const total = roll + modifier;
  const passed = total >= 12;
  const benefits = passed ? (hasRation ? 'full' : 'half') : (hasRation ? 'half' : 'unclear');
  return { total, passed, benefits } as const;
}
