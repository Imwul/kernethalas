import { entryById } from '../../content';
import { creatureActionRule } from '../../content/creature-action-rules';
import { creatureDefenses } from '../../content/creature-defenses';
import { creatureById, type CreatureRecord } from '../../content/entries/creatures';
import { calculateCreatureAdaptation } from '../../lib/creature-adaptation';
import { creatureActionTable, creatureHitImpact, creatureHitTable, formatAttackDamage } from '../../lib/creature-combat';
import type { RollResult } from '../../lib/dice';
import { CHARACTER_LOG_SLOT, usePlayCharacter } from '../../lib/play-character';
import { PlayDraftScope, useClearPlayDraftScope, usePlayDraft, usePlayDraftState, usePlayRoll } from '../../lib/play-draft';
import type { PaperChange } from '../../lib/play-inventory';
import { minionAttack, necrolordApplies, npcCheck, type NpcDefender } from '../../lib/play-minions';
import { playAction } from '../../lib/play-roll-history';
import { usePlayMinions, type FieldedMinion } from '../../lib/use-play-minions';
import { OracleBody } from '../../views/Oracle';
import { XRef } from '../bits';
import { ChoiceButtons } from '../ChoiceButtons';
import { CreatureActionResolution } from '../CreatureActionResolution';
import { NpcExchange } from '../NpcExchange';
import { PhysicalDiceRoll } from '../PhysicalDiceRoll';
import { woundsText } from '../../lib/character-progress';
import { ExhaustionHealNote } from './ExhaustionHealNote';
import '../../styles/play-minions.css';

const NO_CHANGES: PaperChange[] = [];

/** Health meter of one Minion: a bar plus small −/+ steps for damage the desk did not compute. */
function MinionRow({ minion, acting, onAct }: { minion: FieldedMinion; acting?: boolean; onAct?: () => void }) {
  const roster = usePlayMinions();
  const commit = usePlayRoll();
  const pc = usePlayCharacter();
  const [sacrificing, setSacrificing] = usePlayDraftState('sacrifice-open', false);
  const [wounds, setWounds] = usePlayDraftState<RollResult | undefined>('sacrifice-wounds', undefined);
  const play = usePlayDraft();
  const undead = minion.creature.types.includes('Undead');
  const vitality = undead && !!pc?.mastery.has('Necrotic Vitality');
  const ratio = minion.max ? Math.max(0, Math.min(1, (minion.health ?? 0) / minion.max)) : 1;
  const step = (delta: number) => commit(() => delta < 0 ? roster.damage(minion.id, -delta) : roster.heal(minion.id, delta),
    playAction(`${minion.label} Health ${delta > 0 ? '+' : '−'}${Math.abs(delta)}`));
  // Gravecaller “Necrotic Vitality” (p.38): a Standard Action sacrifices an Undead Minion for D4 Wounds or 1 Sanity.
  const healed = wounds && woundsText(wounds.total, !!pc?.halfHealing);
  const sacrifice = (text: string) => commit(() => {
    roster.destroy(minion.id, '희생');
    play?.write(play.generation, CHARACTER_LOG_SLOT, (previous: PaperChange[]) =>
      [...previous, { id: `necrotic-vitality-${crypto.randomUUID()}`, text: `${text} (Necrotic Vitality · ${minion.label} 희생)` }], NO_CHANGES);
  }, playAction(`Necrotic Vitality · ${minion.label} 희생`));
  return (
    <li className="minion-row" data-low={ratio <= 0.34 || undefined}>
      <div className="minion-head">
        <strong lang="en">{minion.label}</strong>
        <span className="minion-source">{[minion.dominated ? 'Dominate' : minion.hold?.name, minion.hold && `최대 Aether −${minion.hold.reserved}`,
          necrolordApplies(minion.creature, roster.necrolord) && 'Necrolord'].filter(Boolean).join(' · ')}</span>
      </div>
      <div className="minion-health" role="group" aria-label={`${minion.label} Health`}>
        <span className="minion-bar" aria-hidden><span style={{ inlineSize: `${ratio * 100}%` }} /></span>
        <span className="minion-health-value">Health {minion.health ?? '?'}{minion.max !== null && `/${minion.max}`}</span>
        <button type="button" className="btn ghost minion-step" aria-label={`${minion.label} Health −1`} onClick={() => step(-1)}><span>−</span></button>
        <button type="button" className="btn ghost minion-step" aria-label={`${minion.label} Health +1`}
          disabled={minion.damage === 0} onClick={() => step(1)}><span>+</span></button>
      </div>
      <div className="minion-actions">
        {onAct && <button type="button" className="btn ghost minion-act" aria-pressed={!!acting} onClick={onAct}>행동</button>}
        {vitality && <button type="button" className="btn ghost" aria-expanded={sacrificing} onClick={() => setSacrificing(!sacrificing)}>희생</button>}
        <button type="button" className="btn ghost" onClick={() => roster.destroy(minion.id, minion.hold ? '해제' : '파괴')}>
          {minion.hold ? '해제·파괴' : '명부에서 빼기'}</button>
      </div>
      {vitality && sacrificing && <div className="minion-sacrifice">
        <p className="mastery-note">Necrotic Vitality · 표준 행동으로 이 언데드 소환수를 희생해 Wounds D4 또는 Sanity 1을 회복합니다.</p>
        <ExhaustionHealNote applied />
        <PhysicalDiceRoll label={`${minion.label} 희생 Wounds`} dice="D4" value={wounds} onValue={setWounds}
          resultText={() => healed ?? ''} />
        <div className="minion-actions">
          <button type="button" className="btn ghost" disabled={!healed} onClick={() => healed && sacrifice(healed)}>
            {healed ?? 'Wounds D4'}로 희생</button>
          <button type="button" className="btn ghost" onClick={() => sacrifice('Sanity +1')}>Sanity +1로 희생</button>
        </div>
      </div>}
    </li>
  );
}

/** The roster: every Minion with its Health, kept from place to place until destroyed. */
export function PlayMinionRoster({ actorId, onAct, heading = true }: {
  /** The Minion whose turn is open under the roster. */
  actorId?: string;
  onAct?: (minionId: string) => void;
  heading?: boolean;
}) {
  const roster = usePlayMinions();
  const actor = roster.alive.find(({ id }) => id === actorId) ?? roster.alive[0];
  const commit = usePlayRoll();
  if (!roster.minions.length) return null;
  const hurt = roster.minions.some(({ damage }) => damage > 0);
  return (
    <section className="play-minions" aria-label="소환수">
      {heading && <h3>소환수 <span className="minion-count">{roster.minions.length}</span></h3>}
      <ul className="minion-list">
        {roster.minions.map((minion) => <PlayDraftScope name={`minion-row-${minion.id}`} key={minion.id}>
          <MinionRow minion={minion} acting={minion.id === actor?.id} onAct={onAct && (minion.health ?? 1) > 0 ? () => onAct(minion.id) : undefined} />
        </PlayDraftScope>)}
      </ul>
      {hurt && <div className="minion-actions">
        <button type="button" className="btn ghost" onClick={() => commit(() => roster.healAll(), playAction('소환수 Health 전부 회복'))}>
          방 정리 · 전부 회복</button>
      </div>}
      <p className="minion-rules">승리로 방을 정리하면 Health를 전부 회복합니다. Sanity 규칙을 받지 않고, 내 턴에 원하는 순서로 행동합니다. <XRef id="minions">소환수 규칙</XRef></p>
    </section>
  );
}

type EnemyTarget = { id: string; label: string; creature: CreatureRecord };

/** The enemy a Minion's action is aimed at, answering with its own stat block. */
function enemyDefender(target: EnemyTarget, level: number | null): NpcDefender {
  return { id: target.id, name: target.label, creature: target.creature, check: (stat) => npcCheck(stat, target.creature, level) };
}

/**
 * A Minion's turn (Core p.93): it acts in the PC's turn like any creature. Its action roll decides how;
 * Physical actions are attacks against the enemy's Combat Skill, Magical ones are resisted with Magic Resistance.
 */
export function PlayMinionTurn({ targets, selectedId, actorId }: {
  /** Enemies still fighting, the selected one first. */
  targets: EnemyTarget[];
  selectedId?: string;
  /** Picked with 행동 on its roster row. */
  actorId: string;
}) {
  const roster = usePlayMinions();
  const actor = roster.alive.find(({ id }) => id === actorId) ?? roster.alive[0];
  if (!actor) return <p className="play-combat-note">행동할 수 있는 소환수가 없습니다.</p>;
  return (
    <section className="minion-turn" aria-label="소환수 행동">
      <PlayDraftScope name={`minion-${actor.id}`} key={actor.id}>
        <MinionAction actor={actor} targets={targets} selectedId={selectedId} level={roster.level} necrolord={roster.necrolord} />
      </PlayDraftScope>
    </section>
  );
}

function MinionAction({ actor, targets, selectedId, level, necrolord }: {
  actor: FieldedMinion;
  targets: EnemyTarget[];
  selectedId?: string;
  level: number | null;
  necrolord: boolean;
}) {
  const [actionValue, setActionValue] = usePlayDraftState<number | null>('minion-action', null);
  const [revision, setRevision] = usePlayDraftState('minion-action-revision', 0);
  const [attackChoice, setAttackChoice] = usePlayDraftState('minion-attack-choice', 0);
  const [targetId, setTargetId] = usePlayDraftState('minion-target', '');
  const clear = useClearPlayDraftScope();
  const entry = entryById.get(actor.creature.id);
  if (!entry) return null;
  const table = creatureActionTable(actor.creature, entry);
  const action = actionValue === null ? undefined : actor.creature.actions.find(({ min, max }) => min <= actionValue && actionValue <= max);
  const target = targets.find(({ id }) => id === targetId) ?? targets.find(({ id }) => id === selectedId) ?? targets[0];
  const scope = `minion-action-${revision}`;
  const attacks = action?.tag === 'Physical' ? minionAttack(actor.creature, action, actor.stats, necrolord) : [];
  const attack = attacks[Math.min(attackChoice, attacks.length - 1)];
  const rule = action && action.tag !== 'Physical' ? creatureActionRule(actor.creature, action) : undefined;
  const undeadBonus = necrolordApplies(actor.creature, necrolord) ? ['+D6 Necrotic (Necrolord)'] : [];
  const area = !!rule?.targetScope;
  return (
    <>
      <div className="minion-turn-head">
        <h4><span lang="en">{actor.label}</span> 행동</h4>
        <dl>
          <div><dt>Combat Skill</dt><dd>{actor.stats.combatSkill ?? actor.creature.combatSkill}</dd></div>
          <div><dt>Magic Resistance</dt><dd>{actor.stats.magicResistance ?? actor.creature.magicResistance}</dd></div>
        </dl>
      </div>
      {targets.length > 1 && <ChoiceButtons className="choice-inline" label="공격할 적" value={target?.id ?? ''} onChange={(id) => {
        clear(scope);
        setRevision((value) => value + 1);
        setTargetId(id);
      }} options={targets.map(({ id, label }) => ({ value: id, label }))} />}
      <OracleBody t={table} value={actionValue} onValue={(value) => {
        clear(scope);
        setRevision((number) => number + 1);
        setAttackChoice(0);
        setActionValue(value);
      }} compact collapseTableBeforeRoll rollLabel={`${table.dice} 굴리기`} />
      {action && target && <PlayDraftScope name={scope} key={scope}>
        {attack && <section className="creature-enemy-attack" aria-label="소환수 공격">
          {attacks.length > 1 && <ChoiceButtons className="choice-inline" label="공격 방식" value={Math.min(attackChoice, attacks.length - 1)} onChange={setAttackChoice}
            options={attacks.map((option, index) => ({ value: index, label: option.when ?? option.name }))} />}
          <p className="creature-attack-line"><span>공격</span> <b lang="en">{attack.name}</b> · {minionAttackText(attack)} → <span lang="en">{target.label}</span></p>
          <PlayDraftScope name={`minion-attack-${attackChoice}-${target.id}`} key={`${attackChoice}-${target.id}`}>
            <EnemyDefense actor={actor} target={target} attack={attack} level={level} />
          </PlayDraftScope>
        </section>}
        {action.tag === 'Physical' && !attack && <p className="play-combat-note">이 행동의 피해를 행동표에서 확인하세요.</p>}
        {rule && <CreatureActionResolution action={action} rule={rule} damageBonuses={[...actor.stats.damageBonuses, ...undeadBonus]}
          defenders={area ? targets.map((item) => enemyDefender(item, level)) : [enemyDefender(target, level)]} />}
        {rule && !rule.resistance && !rule.after && !rule.damage?.length && <p className="play-combat-note">행동표의 효과를 그대로 적용합니다.</p>}
      </PlayDraftScope>}
      <p className="minion-rules">소환수는 Skill이 없어 판정 이름에 가장 가까운 능력치로 굴립니다(Spellward → Magic Resistance, Dodge → Combat Skill · 편집 판단).</p>
    </>
  );
}

function minionAttackText(attack: ReturnType<typeof minionAttack>[number]) {
  if (attack.types && new Set(attack.types).size > 1) return `피해 풀 ${attack.dice} (${attack.types.join(' / ')}) · 주사위 하나를 고름`;
  return formatAttackDamage(attack, attack.armorIgnore);
}

/** The enemy defends the Minion's attack with its Combat Skill; a hit lands on its own Hit Location table and Armor. */
function EnemyDefense({ actor, target, attack, level }: {
  actor: FieldedMinion;
  target: EnemyTarget;
  attack: ReturnType<typeof minionAttack>[number];
  level: number | null;
}) {
  const entry = entryById.get(target.creature.id);
  if (!entry) return null;
  const adaptation = calculateCreatureAdaptation(target.creature, level);
  const hitTable = creatureHitTable(target.creature, entry, adaptation.armorBonuses);
  return <NpcExchange
    attacker={{ name: actor.label, combatSkill: actor.stats.combatSkill }}
    defender={{ name: target.label, combatSkill: adaptation.stats.combatSkill.value }}
    attack={attack} hitTable={hitTable} fixedHit={entry.stats?.['Hit Location']}
    hitImpact={(label) => creatureHitImpact(target.creature, label, adaptation.armorBonuses)}
    unlocatedArmor={creatureHitImpact(target.creature, null, adaptation.armorBonuses).armor}
    defenses={creatureDefenses(target.creature)} />;
}

const SUMMON_OPTIONS = ['cr-skeleton', 'cr-wight', 'cr-arcane-companion', 'cr-fire-elemental', 'cr-frost-elemental']
  .flatMap((id) => { const creature = creatureById.get(id); return creature ? [creature] : []; });

/** Adds a Minion straight to the roster: a summon recorded on paper, one carried from an earlier session, or one raised by an item. */
export function PlayMinionAdd() {
  const roster = usePlayMinions();
  const commit = usePlayRoll();
  const [creatureId, setCreatureId] = usePlayDraftState('minion-add', '');
  return (
    <div className="minion-add">
      <ChoiceButtons label="추가할 소환수" value={creatureId} onChange={setCreatureId}
        options={SUMMON_OPTIONS.map(({ id, name }) => ({ value: id, label: <span lang="en">{name}</span> }))} />
      <button type="button" className="btn ghost" disabled={!creatureId || roster.full} onClick={() => commit(() => {
        roster.summon(creatureId);
        setCreatureId('');
      }, playAction('소환수 직접 추가'))}>명부에 추가</button>
    </div>
  );
}
