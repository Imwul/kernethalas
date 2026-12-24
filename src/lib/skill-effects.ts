import { healingText } from './character-progress';
import type { CheckOutcome } from './dice';
import { pcDamageSplit, pcDamageText } from './pc-damage';

/** A critical or fumble whose effect changes the sheet, waiting for its die. */
export type SheetEffect = { id: string; rule: SheetEffectRule };

type Pc = Parameters<typeof pcDamageSplit>[1] & { vitals: { aether?: number } } | null | undefined;
type Rule = { title: string; dice: string; text: (total: number, pc: Pc) => string };

const hurt = (amount: number, type: string, source: string, pc: Pc) =>
  pcDamageText(`${type} 피해 ${amount} (${source})`, pcDamageSplit(amount, pc, 0, type));

/** Core pp.71–73 (non-combat criticals) and p.79 (player fumble 5). */
const RULES = {
  'acrobatics:fumble': { title: 'Acrobatics 대실패 · Bludgeoning 피해', dice: 'D6', text: (total, pc) => hurt(total, 'Bludgeoning', 'Acrobatics 대실패', pc) },
  'athletics:fumble': { title: 'Athletics 대실패 · Exhaustion 증가', dice: 'D4', text: (total) => `Exhaustion +${total} (Athletics 대실패)` },
  'endurance:critical': { title: 'Endurance 대성공 · Health +1, Exhaustion 감소', dice: 'D4', text: (total) => `Health +1 · Exhaustion −${total} (Endurance 대성공)` },
  'endurance:fumble': { title: 'Endurance 대실패 · Exhaustion 증가', dice: 'D4', text: (total) => `Exhaustion +${total} (Endurance 대실패)` },
  'medicine:critical': { title: 'Medicine 대성공 · Toughness 회복', dice: 'D10', text: (total, pc) => healingText('Toughness', total, !!pc?.halfHealing, 'Medicine 대성공') },
  'medicine:fumble': { title: 'Medicine 대실패 · Bludgeoning 피해', dice: '2D6', text: (total, pc) => hurt(total, 'Bludgeoning', 'Medicine 대실패', pc) },
  'resolve:critical': { title: 'Resolve 대성공 · Sanity 회복', dice: 'D4+1', text: (total) => `Sanity +${total} (Resolve 대성공)` },
  'resolve:fumble': { title: 'Resolve 대실패 · Sanity 감소', dice: 'D4', text: (total) => `Sanity −${total} (Resolve 대실패)` },
  'attack-fumble:5': { title: 'PC 공격자 펌블 · Aether 감소', dice: 'D8', text: (total, pc) => pc?.vitals.aether === 0
    ? hurt(1, 'Piercing', 'PC 공격자 펌블 · Aether 없음', pc) : `Aether −${total} (PC 공격자 펌블)` },
} as const satisfies Record<string, Rule>;

export type SheetEffectRule = keyof typeof RULES;
export const SHEET_EFFECTS_SLOT = 'sheetEffects';
export const NO_SHEET_EFFECTS: readonly SheetEffect[] = [];

export function isSheetEffectRule(value: unknown): value is SheetEffectRule {
  return typeof value === 'string' && Object.hasOwn(RULES, value);
}

export function skillSheetEffect(skill: string, outcome: CheckOutcome): SheetEffectRule | null {
  const rule = `${skill.trim().toLowerCase()}:${outcome}`;
  return isSheetEffectRule(rule) ? rule : null;
}

export const sheetEffectRule = (rule: SheetEffectRule): Rule => RULES[rule];
