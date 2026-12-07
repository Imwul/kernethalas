import { tableById } from '../content';
import type { creatureDefenses } from '../content/creature-defenses';
import type { OracleTable } from '../content/schema';
import { resolveAttack, type CheckResult } from '../lib/dice';
import { PlayDraftScope, usePlayDraftState } from '../lib/play-draft';
import { OracleBody } from '../views/Oracle';
import { XRef } from './bits';
import { DamageCalculator, type IncomingAttack } from './DamageCalculator';
import { PhysicalSkillRoll } from './PhysicalSkillRoll';

const OUTCOMES = {
  hit: '공격자 명중',
  'critical-hit': 'Critical Strike',
  miss: '빗나감',
  defended: '방어 성공 → Defensive Move',
  'both-failed': '양쪽 실패 → 방어자 1 피해',
  reroll: '다시 굴림',
} as const;
const NPC_DEFENSE = tableById.get('t-defensive-move-npc');
const NPC_FUMBLE = tableById.get('t-fumble-npc');

type Side = { name: string; combatSkill: number | null };

/**
 * An attack between two creatures that are not the PC: a Minion and an enemy (Core pp.75–79, 93).
 * Both roll Combat Skill, the attacker with +10; a hit goes to the defender's Hit Location and Armor.
 * When the defender is one of the PC's Minions, the damage can be applied to its Health.
 */
export function NpcExchange({ attacker, defender, attack, hitTable, fixedHit, hitImpact, unlocatedArmor, defenses, minionId }: {
  attacker: Side;
  defender: Side;
  attack: IncomingAttack;
  hitTable?: OracleTable;
  fixedHit?: string;
  hitImpact: (label: string) => { armor: number | null; weak: boolean };
  unlocatedArmor: number | null;
  defenses: ReturnType<typeof creatureDefenses>;
  minionId?: string;
}) {
  const [attackCheck, setAttackCheck] = usePlayDraftState<CheckResult | null>('npc-attack-result', null);
  const [defenseCheck, setDefenseCheck] = usePlayDraftState<CheckResult | null>('npc-defense-result', null);
  const result = attackCheck && defenseCheck ? resolveAttack(attackCheck, defenseCheck) : null;
  // New dice make a new exchange: hit location, damage and follow-ups start over.
  const exchange = attackCheck && defenseCheck
    ? `npc-exchange-${attackCheck.read.value}-${attackCheck.skill}-${defenseCheck.read.value}-${defenseCheck.skill}` : '';
  return (
    <div className="npc-exchange">
      <div className="npc-exchange-checks">
        <PhysicalSkillRoll label={`${attacker.name} 공격 판정`} skill="Combat Skill" modifier={10} slot="npc-attack" context="npc"
          initialSkill={attacker.combatSkill === null ? '' : String(attacker.combatSkill)}
          onResult={setAttackCheck} onClear={() => setAttackCheck(null)} />
        <PhysicalSkillRoll label={`${defender.name} 방어 판정`} skill="Combat Skill" slot="npc-defense" context="npc"
          initialSkill={defender.combatSkill === null ? '' : String(defender.combatSkill)}
          onResult={setDefenseCheck} onClear={() => setDefenseCheck(null)} />
      </div>
      {result && <PlayDraftScope name={exchange} key={exchange}>
        <p className="npc-exchange-result" role="status"><strong>{OUTCOMES[result.outcome]}</strong> · {result.reason}</p>
        <NpcOutcome result={result} attack={attack} defender={defender.name} hitTable={hitTable} fixedHit={fixedHit}
          hitImpact={hitImpact} unlocatedArmor={unlocatedArmor} defenses={defenses} minionId={minionId} />
      </PlayDraftScope>}
    </div>
  );
}

function NpcOutcome({ result, attack, defender, hitTable, fixedHit, hitImpact, unlocatedArmor, defenses, minionId }: {
  result: ReturnType<typeof resolveAttack>;
  attack: IncomingAttack;
  defender: string;
  hitTable?: OracleTable;
  fixedHit?: string;
  hitImpact: (label: string) => { armor: number | null; weak: boolean };
  unlocatedArmor: number | null;
  defenses: ReturnType<typeof creatureDefenses>;
  minionId?: string;
}) {
  const [hitValue, setHitValue] = usePlayDraftState<number | null>('hit', null);
  const [defenseMove, setDefenseMove] = usePlayDraftState<number | null>('npc-defense-move', null);
  const [fumble, setFumble] = usePlayDraftState<number | null>('npc-fumble', null);
  const landed = result.outcome === 'hit' || result.outcome === 'critical-hit';
  const row = hitValue === null ? undefined : hitTable?.rows.find(({ min, max }) => min <= hitValue && hitValue <= max);
  const impact = row ? { location: row.ko, ...hitImpact(row.label ?? '') } : !hitTable ? { location: '몸통', ...hitImpact('Body') } : undefined;
  return (
    <div className="creature-attack-outcome">
      {landed && <>
        <section className="creature-hit-location" aria-label={`${defender} 명중 부위`}>
          <h4><span lang="en">{defender}</span> 명중 부위{hitTable ? ` ${hitTable.dice}` : ''}</h4>
          {hitTable ? <OracleBody t={hitTable} value={hitValue} onValue={setHitValue} compact collapseTableBeforeRoll play rollLabel={`${hitTable.dice} 굴리기`} />
            : <p className="creature-fixed-hit">{fixedHit}</p>}
        </section>
        <DamageCalculator impact={impact} unlocatedArmor={unlocatedArmor} defenses={defenses} initialCritical={result.outcome === 'critical-hit'}
          attack={attack} npcAttacker minionId={minionId} />
      </>}
      {result.outcome === 'both-failed' && <DamageCalculator unlocatedArmor={null} defenses={defenses} initialCritical={false}
        fixed={1} npcAttacker minionId={minionId} />}
      {result.outcome === 'defended' && NPC_DEFENSE && <div className="creature-attack-follow-up">
        <h4><span lang="en">{defender}</span> 방어 동작</h4>
        <OracleBody t={NPC_DEFENSE} value={defenseMove} onValue={setDefenseMove} compact collapseTableBeforeRoll play rollLabel="D10 굴리기" />
        <XRef id={NPC_DEFENSE.id}>적 방어 동작 표</XRef>
      </div>}
      {result.attackerFumble && NPC_FUMBLE && <div className="creature-attack-follow-up">
        <h4>공격자 펌블</h4>
        <OracleBody t={NPC_FUMBLE} value={fumble} onValue={setFumble} compact collapseTableBeforeRoll play rollLabel="D10 굴리기" />
        <XRef id={NPC_FUMBLE.id}>적 공격자 펌블 표</XRef>
      </div>}
    </div>
  );
}
