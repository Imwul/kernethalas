import { exhaustionDisadvantage } from './character-progress';
import type { Edge } from './dice';
import { CHARACTER_WEAPONS, type usePlayCharacter } from './play-character';
import { gearRulesFor } from './play-gear-effects';
import { masteryAdvantage } from './mastery-rules';
import type { SkillTerm } from './play-skill';

type Character = ReturnType<typeof usePlayCharacter>;
const BLINDED_EXEMPT: readonly string[] = ['Reason', 'Resolve', 'Endurance', 'Spellward'];
const ROT_SKILLS: readonly string[] = [...CHARACTER_WEAPONS, '무기 Skill', 'Dodge', 'Athletics', 'Acrobatics'];

/** Skills used outside a fight; weapon Skills, Parry and Initiative are combat checks, Dodge is either (p.19). */
const NON_COMBAT_SKILLS: readonly string[] = ['Acrobatics', 'Athletics', 'Dodge', 'Medicine', 'Perception', 'Reason', 'Scavenge', 'Stealth', 'Thievery'];

/** Defaults for an unrolled check. An explicit edge still lets the player account for other effects at the table. */
export function pcCheckModifiers(pc: Character, skill: string, perk?: 'Scholar' | 'Trap Buster', rot = pc?.character.rotStage ?? 0, fighting = false) {
  const exhausted = rot < 7 && exhaustionDisadvantage(pc?.exhaustion);
  const rotDisadvantage = rot >= 6 && ROT_SKILLS.includes(skill);
  // Blinded (p.88): Disadvantage on every Skill check but Reason. Resistances are not Skills (p.20).
  const blinded = !!pc?.blinded && !BLINDED_EXEMPT.includes(skill);
  const disadvantage = exhausted || rotDisadvantage || blinded;
  // Core p.239: the Third Eye of Emaricus (held, not worn) gives Advantage on all Perception and Scavenging checks.
  const thirdEye = !!pc?.gear.thirdEye && (skill === 'Perception' || skill === 'Initiative' || skill === 'Scavenge');
  const gear = pc ? gearRulesFor(pc.gearRules, skill) : { fixed: [], advantage: [] };
  // Tracker “Survivor” and Zealot “Divine Guidance” (pp.50, 60).
  const mastery = pc ? masteryAdvantage(pc.mastery, skill) : [];
  const advantage = !!perk || thirdEye || gear.advantage.length > 0 || mastery.length > 0;
  const edge: Edge = disadvantage === advantage ? 'none' : disadvantage ? 'disadvantage' : 'advantage';
  const madness = skill === 'Resolve' ? pc?.madness.resolve ?? 0 : skill === 'Scavenge' ? pc?.madness.scavenging ?? 0 : 0;
  // Growing Darkness 21–22 lowers Spellward, 73–74 makes non-combat Skill checks Demanding.
  const dark = !pc ? 0 : skill === 'Spellward' ? pc.darkness.spellward
    : pc.darkness.dull && NON_COMBAT_SKILLS.includes(skill) && !(fighting && skill === 'Dodge') ? 10 : 0;
  const fixed: SkillTerm[] = [...(madness ? [{ label: '광기', value: -madness }] : []), ...(dark ? [{ label: '짙어지는 어둠', value: -dark }] : []), ...gear.fixed];
  return {
    edge,
    fixed,
    notes: [
      ...(exhausted ? [`Exhaustion ${pc?.exhaustion} · 모든 판정 불리`] : []),
      ...(rotDisadvantage ? [`부패병 ${rot}단계 · ${skill} 불리`] : []),
      ...(blinded ? ['광원 없음 · Blinded · 불리'] : []),
      ...(perk ? [`${perk} · 유리`] : []),
      ...(thirdEye ? ['Third Eye of Emaricus · 유리'] : []),
      ...gear.advantage.map((source) => `${source} · 유리`),
      ...mastery.map((source) => `${source} · 유리`),
      ...gear.fixed.map(({ label, value }) => `${label} · ${skill} ${value < 0 ? '−' : '+'}${Math.abs(value)}`),
      ...(disadvantage && advantage ? ['둘 다 해당 · 직접 고르세요'] : []),
      ...(madness ? [`광기 · ${skill} −${madness}`] : []),
      ...(dark ? [`짙어지는 어둠 · ${skill} −${dark}`] : []),
    ],
  };
}
