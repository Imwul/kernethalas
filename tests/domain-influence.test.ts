import { describe, expect, it } from 'vitest';
import { creatureDefenses } from '../src/content/creature-defenses';
import { creatures } from '../src/content/entries/creatures';
import { domainNotes, fieldedCreature } from '../src/lib/domain-influence';
import { listedDamageReactions } from '../src/lib/damage';

const plain = creatures.find((creature) => creature.group === 'creature' && /^\d+$/.test(creature.combatSkill) && creature.types.includes('Undead'))!;
const overseer = creatures.find((creature) => creature.group === 'overseer')!;

describe('Overseer Influence and Growing Darkness in combat', () => {
  it('rewrites the domain creature and leaves the Overseer to its own stats', () => {
    const domain = { influences: [{ roll: 4 }, { roll: 9 }, { roll: 6, damageType: 'Fire' }, { roll: 1 }, { roll: 10 }], darkness: [59], overseerId: overseer.id };
    const fielded = fieldedCreature(plain, domain, 10);
    expect(Number(fielded.combatSkill)).toBe(Number(plain.combatSkill) + 20);
    expect(Number(fielded.mind)).toBe(Number(plain.mind) + 20);
    expect(fielded.traits.some((trait) => /^Penetrating \(\d+\)$/.test(trait))).toBe(true);
    const defenses = creatureDefenses(fielded);
    expect(defenses.critImmune).toBe(true);
    expect(defenses.resistant).toEqual(['Fire']);
    expect(defenses.otherTraits.some((trait) => trait.startsWith('Domain: '))).toBe(false);
    expect(listedDamageReactions('Fire', false, defenses).resistant).toBe(true);
    expect(domainNotes(fielded)).toContain('Combat Skill +10 (Skilled)');

    const boss = fieldedCreature(overseer, domain, 10);
    expect(boss.combatSkill).toBe(overseer.types.includes('Undead') ? String(Number(overseer.combatSkill) + 10) : overseer.combatSkill);
    expect(creatureDefenses(boss).critImmune).toBe(false);
  });

  it('Vital counts a D6 per 5 levels', () => {
    expect(domainNotes(fieldedCreature(plain, { influences: [{ roll: 2 }], darkness: [] }, 12))).toEqual(['Health +2D6 (Vital · 레벨 5마다 D6)']);
  });
});
