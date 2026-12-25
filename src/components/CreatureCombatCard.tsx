import { PhysicalDiceRoll } from './PhysicalDiceRoll';
import { PhysicalSkillRoll, skillCheckSucceeded } from './PhysicalSkillRoll';
import { CORRUPTING_TRAIT, domainNotes, FRENZIED_TRAIT, vitalDice } from '../lib/domain-influence';
import { useContext, useId, useRef, useState, type ReactNode } from 'react';
import { entryById, tableById, titleOf } from '../content';
import { creatureActionRule } from '../content/creature-action-rules';
import { creatureDefenses } from '../content/creature-defenses';
import { useMinionDefenders } from '../lib/use-play-minions';
import type { NpcDefender } from '../lib/play-minions';
import { NpcExchange } from './NpcExchange';
import { armorKo, TYPE_KO, type CreatureRecord } from '../content/entries/creatures';
import type { Entry, OracleTable } from '../content/schema';
import { calculateCreatureAdaptation, readCreatureLevel } from '../lib/creature-adaptation';
import { DAMAGE_TYPES, isPhysicalDamage, listedDamageReactions, type DamageType } from '../lib/damage';
import {
  creatureActionTable, creatureAttackDamage, creatureAttackPool, creatureHitImpact, creatureHitTable, creaturePenetration, hitCheck,
  creatureSpoilsTables, formatAttackDamage, poolDieCount,
} from '../lib/creature-combat';
import { creatureActionSource } from '../lib/overlay';
import { useDiceTray } from '../lib/dice-tray';
import { usePlayCharacter } from '../lib/play-character';
import { PlayDraftScope, useClearPlayDraftScope, usePlayDraftState, usePlayRoll } from '../lib/play-draft';
import type { PhysicalAttackResult } from '../lib/attack-defense';
import { attackWeapon, UNARMED, UNARMED_SKILL, type PcWeapon } from '../lib/play-weapons';
import { EnemyHealthContext, useEnemyHealthLeft, useEnemyHealthState, type EnemyHealth } from '../lib/enemy-health';
import { pcAttackPool } from '../lib/pc-attack';
import { conditionsInText, usePlayOngoingEffects } from '../lib/play-effects';
import { conditionImmunity, NO_MASTERY_RULES } from '../lib/mastery-rules';
import { enemyActed, enemyActionCleared, EnemyTurnsContext, enemyTurnsPerRound, NEW_ROUND, nextTurn, pcActed, type NextTurn } from '../lib/enemy-turns';
import { OracleBody } from '../views/Oracle';
import { TogglePanel } from './TogglePanel';
import { AttackFollowUpRoll, OpeningAttackContext } from './AttackFollowUps';
import { XRef } from './bits';
import { CheckCalculator, type AttackDice } from './CheckCalculator';
import { ChoiceButtons } from './ChoiceButtons';
import { CreatureAdaptation } from './CreatureAdaptation';
import { CreatureActionResolution } from './CreatureActionResolution';
import { CreatureTraitSummary } from './CreatureTraitSummary';
import type { CombatSummonControls } from './CreatureSummonRoll';
import { DamageCalculator, type IncomingAttack } from './DamageCalculator';
import { DamageTypeGuide } from './DamageTypeGuide';
import { EncounterStart } from './EncounterStart';
import { ApplyConditions } from './play/PlayLingering';
import { PlayDiscoveryMode } from './play/PlayDiscovery';
import '../styles/creature-combat.css';
import '../styles/play-minions.css';

const PC_HIT_TABLE = tableById.get('t-hit-humanoid')!;
/** Core p.79: when both sides fail, the defender takes 1 damage that nothing reduces. */
const BOTH_FAILED_DAMAGE = 1;
export type CombatSide = 'pc' | 'enemy';

/** The draft slot of the side whose attack is on screen; the play desk's turn bar switches it from outside the card. */
export const COMBAT_SIDE_SLOT = 'creature-side';

const NO_WEAPONS: readonly PcWeapon[] = [];

export function CreatureCombatCard({ creature, entry, targetName, summons, showEncounterStart = true, showAftermath = true, desk = false, allowApplyingConditions = true, weapons = NO_WEAPONS, packmates, onDefeated }: {
  creature: CreatureRecord;
  /** The enemy's Health kept on the desk reached 0. */
  onDefeated?: () => void;
  /** Weapons the PC carries (gear ledger): the PC's attack takes damage type, Speed and traits from one of them. */
  weapons?: readonly PcWeapon[];
  /** Other living Pack creatures of this kind; their +5 each is already in the creature's Combat Skill. */
  packmates?: number;
  entry: Entry;
  targetName?: string;
  summons?: CombatSummonControls;
  showEncounterStart?: boolean;
  /** Play mode handles the end of a fight in its wrap-up stage. */
  showAftermath?: boolean;
  allowApplyingConditions?: boolean;
  /** On the play desk the enemy's stats and the turn bar stand outside the card, which holds only the exchange. */
  desk?: boolean;
}) {
  const panes = useId();
  const pcPane = `${panes}-pc`;
  const enemyPane = `${panes}-enemy`;
  const discovery = useContext(PlayDiscoveryMode) && !showAftermath;
  const [actionsRevealed, setActionsRevealed] = usePlayDraftState('creature-actions-revealed', false);
  const player = usePlayCharacter();
  const fielded = useFieldedStats(creature);
  const { adjustment, damageBonuses } = fielded;
  // Two flows instead of separate tools: the PC attacks, or the enemy acts (its action roll decides how).
  const [side, setSide] = usePlayDraftState<CombatSide>(COMBAT_SIDE_SLOT, 'enemy');
  const [actionValue, setActionValue] = usePlayDraftState<number | null>('creature-action', null);
  const [actionRevision, setActionRevision] = usePlayDraftState('creature-action-revision', 0);
  const [attackChoice, setAttackChoice] = usePlayDraftState('creature-attack-choice', 0);
  const [weaponName, setWeaponName] = usePlayDraftState('pc-weapon', '');
  const clearScope = useClearPlayDraftScope();
  const { value: combatSkill, unknown: unknownCS } = adjustment.stats.combatSkill;
  const action = creatureActionTable(creature, entry);
  const selectedAction = actionValue === null ? undefined : creature.actions.find(({ min, max }) => min <= actionValue && actionValue <= max);
  const selectedActionText = actionValue === null ? undefined : action.rows.find(({ min, max }) => min <= actionValue && actionValue <= max)?.ko;
  // A physical hit that asks for a check ("명중한 대상은 Endurance를 판정해 …") rolls it after the damage.
  const afterHit = player && allowApplyingConditions && selectedAction?.tag === 'Physical' && selectedActionText ? hitCheck(selectedActionText) : null;
  const actionScope = `action-follow-up-${actionRevision}`;
  // The rolled action decides how the creature attacks: its damage dice and type carry into the PC's damage.
  const attackOptions = selectedAction ? creatureAttackDamage(creature, selectedAction) : [];
  const chosenAttack = attackOptions[Math.min(attackChoice, attackOptions.length - 1)];
  const penetration = creaturePenetration(creature);
  const incoming: IncomingAttack | undefined = selectedAction && chosenAttack && {
    name: selectedAction.name, when: chosenAttack.when, armorIgnore: penetration,
    ...creatureAttackPool(chosenAttack, damageBonuses),
  };
  // The PC's attack: the weapon carried for the main weapon Skill, or bare hands for Unarmed Combat (Core p.81).
  const weapon = attackWeapon(weapons, weaponName, player?.character.weapon);
  // The PC's Damage Pool with each die's type: weapon, Masteries (Stonefists, Dedication, One With Your Weapon,
  // sustained Hellish/Infuse/Holy Weapon, Strength Icon) and dual wielding.
  const ongoing = usePlayOngoingEffects();
  const [dualWield, setDualWield] = usePlayDraftState('pc-dual-wield', false);
  const [strengthIcon, setStrengthIcon] = usePlayDraftState('pc-strength-icon', false);
  const oneHanded = weapons.reduce((count, item) => count + (item.twoHanded ? 0 : item.quantity ?? 1), 0);
  const canDualWield = !!weapon && !weapon.twoHanded && oneHanded >= 2;
  // Versatile (p.207): both hands on the weapon, so no shield and no second weapon.
  const [bothHands, setBothHands] = usePlayDraftState('pc-both-hands', false);
  const canUseBothHands = !!weapon?.versatile && !player?.shield && !(dualWield && canDualWield);
  const rules = player?.mastery ?? NO_MASTERY_RULES;
  const pool = pcAttackPool({
    weapon, unarmed: !!player && !weapon && (weaponName === UNARMED || player.character.weapon === UNARMED_SKILL), rules,
    sustained: ongoing.current.abilities.filter(({ reserved }) => !!reserved).map(({ id }) => id),
    dedication: player?.character.dedication, dualWield: dualWield && canDualWield, strengthIcon,
    bothHands: bothHands && canUseBothHands,
  });
  const outgoing: IncomingAttack | undefined = pool;
  // Dedication raises the weapon Skill itself, so parrying with the dedicated weapon gets the +10 too.
  const dedicatedWeapon = rules.has('Dedication') && weapon?.base === player?.character.dedication ? weapon : undefined;
  // Defensive (p.207): +10 when defending with the weapon alongside a shield.
  const parryBonuses = [...(dedicatedWeapon ? [{ label: 'Dedication', value: 10 }] : []),
    ...(weapon?.defensive && player?.shield ? [{ label: `${weapon.name} Defensive`, value: 10 }] : [])];
  const weaponParry = weapon && parryBonuses.length ? { skill: weapon.skill as string, bonuses: parryBonuses } : undefined;
  const hitTable = creatureHitTable(creature, entry, adjustment.armorBonuses);
  const unlocatedArmor = creatureHitImpact(creature, null, adjustment.armorBonuses).armor;
  const combatName = targetName ?? creature.name;
  const spoils = creatureSpoilsTables(creature);
  const defenses = creatureDefenses(creature);
  // Aiming at a Hit Location (Core p.80): the attack takes Disadvantage, and a hit lands there without a roll.
  // Duskblade “Sudden Strike” (p.30) drops the Disadvantage against a target unaware of the PC.
  const [aimLabel, setAimLabel] = usePlayDraftState('pc-aim', '');
  const [unaware, setUnaware] = usePlayDraftState('pc-target-unaware', false);
  // Blinded (p.88): basic melee attacks only, no aiming at a Hit Location.
  const aimRows = player?.blinded ? [] : hitTable?.rows.filter(({ label }) => !!label) ?? [];
  const aimed = aimRows.some(({ label }) => label === aimLabel) ? aimLabel : '';
  const suddenStrike = !!aimed && unaware && rules.has('Sudden Strike');
  const outcome = (enemyAttacks: boolean) => ({ result, exchangeId }: { result: PhysicalAttackResult; exchangeId: string }) => <>
    <PlayDraftScope name={`exchange-${exchangeId}`} key={exchangeId}>
      <AttackOutcome result={result} exchangeId={exchangeId} enemyAttacks={enemyAttacks} targetName={combatName}
        hitTable={enemyAttacks ? PC_HIT_TABLE : hitTable} fixedHit={entry.stats?.['Hit Location']}
        hitImpact={(label) => creatureHitImpact(creature, label, adjustment.armorBonuses)}
        unlocatedArmor={unlocatedArmor} defenses={defenses} attack={enemyAttacks ? incoming : outgoing} corrupting={creature.traits.includes(CORRUPTING_TRAIT)}
        venomous={creature.traits.includes('Venomous')}
        aimed={enemyAttacks ? undefined : aimed || undefined} afterHit={enemyAttacks ? afterHit : null} />
    </PlayDraftScope>
    {!enemyAttacks && nextExchange('pc')}
  </>;
  // Once an exchange is settled the next one starts with fresh dice: an earlier roll must not decide a new attack.
  const commit = usePlayRoll();
  const pcDice = useRef<AttackDice>(null);
  // Every enemy has its own turn (and Ruthlessness more), so the tray's next step follows the round, not just the last roll.
  const turns = useContext(EnemyTurnsContext);
  const opening = useContext(OpeningAttackContext);
  const acted = turns?.state.acted[turns.current] ?? 0;
  const ownTurns = enemyTurnsPerRound(creature.traits);
  const attackAgain = () => { commit(() => {
    if (turns?.state.pcDone) turns.update(() => NEW_ROUND);
    pcDice.current?.clear();
    setSide('pc');
  }); };
  const actAgain = () => { commit(() => {
    // An enemy with no turns left acts again only in the next round (the PC may have used an ability or an item as its turn).
    if (turns && acted >= ownTurns) turns.update(() => NEW_ROUND);
    setActionValue(null);
    setSide('enemy');
  }); };
  // An Initiative fumble costs the PC the first turn (p.72): the enemies go again.
  const skipPcTurn = () => { commit(() => {
    opening?.use('lost-turn');
    turns?.update(() => NEW_ROUND);
    setActionValue(null);
    setSide('enemy');
  }); };
  const nextExchange = (after: CombatSide): ReactNode => {
    if (!allowApplyingConditions || !player) return null;
    const next: NextTurn = turns ? nextTurn(after === 'pc' ? pcActed(turns.state) : turns.state, turns.enemies, turns.current)
      : { side: after === 'pc' ? 'enemy' : 'pc', newRound: false };
    const other = next.side === 'enemy' && next.enemy && turns && next.enemy.id !== turns.current ? next.enemy : null;
    const lost = next.side === 'pc' && !!opening?.loseTurn && !opening.usedBy;
    const more = next.side === 'enemy' && !other && !next.newRound && acted > 0 && ownTurns > 1;
    return <div className="creature-next" role="group" aria-label="다음 행동">
      {other && <button type="button" className="btn ghost" data-play-next="" onClick={() => commit(() => turns!.open(other.id))}>다음 적 · {other.label}</button>}
      {lost && <button type="button" className="btn ghost" data-play-next="" onClick={skipPcTurn}>PC 첫 턴 상실 · 적의 새 행동</button>}
      <button type="button" className="btn ghost" data-play-next={next.side === 'enemy' && !other ? '' : undefined} onClick={actAgain}>적의 새 행동 {action.dice}{more ? ` · ${acted + 1}/${ownTurns}턴` : ''}</button>
      <button type="button" className="btn ghost" data-play-next={next.side === 'pc' && !lost ? '' : undefined} onClick={attackAgain}>새 공격 판정</button>
    </div>;
  };
  const attacker = { name: combatName, combatSkill: unknownCS ? null : combatSkill };
  // Core p.93: the PC's Minions fight too, so an enemy's action may be aimed at one of them instead of the PC.
  const minionDefenders = useMinionDefenders();
  const [defenderId, setDefenderId] = usePlayDraftState('creature-defender', 'pc');
  const minionDefender = minionDefenders.find(({ id }) => id === defenderId);
  // On the desk the card keeps the enemy's Health from the damage put on it; at 0 the fight can end from the tray.
  const enemyHealth = useEnemyHealthState(combatName, desk && allowApplyingConditions ? adjustment.stats.health.value : null, onDefeated);

  return (
    <EnemyHealthContext.Provider value={enemyHealth}>
    <section className="creature-combat" aria-label="전투 카드">
      {!desk && <>
        <header className="creature-combat-head">
          <h2>전투 카드</h2>
          <span>{creatureKind(creature)}</span>
          {discovery && <XRef id={entry.id}>도감 전체 보기</XRef>}
        </header>
        <CreatureCombatInfo creature={creature} entry={entry} packmates={packmates} fielded={fielded} />
      </>}
      {showEncounterStart && <TogglePanel className="creature-encounter" label="조우 시작">
        <EncounterStart creature={creature} />
      </TogglePanel>}
      <div className="creature-roll-tools">
        {!desk && <div className="seg creature-side" role="group" aria-label="공격하는 쪽">
          <button type="button" aria-controls={enemyPane} aria-pressed={side === 'enemy'} data-play-attack-side="enemy-attack"
            onClick={() => setSide('enemy')}>적 행동 {action.dice}</button>
          <button type="button" aria-controls={pcPane} aria-pressed={side === 'pc'} data-play-attack-side="pc-attack"
            onClick={() => setSide('pc')}>PC 공격</button>
        </div>}
        <div id={enemyPane} className="creature-flow" data-play-attack-pane="enemy-attack" hidden={side !== 'enemy'}>
          {discovery && <div className="creature-action-discovery">
            {!actionsRevealed && <p>주사위를 굴리면 해당 행동과 필요한 판정이 열립니다.</p>}
            <button className="btn ghost" type="button" aria-expanded={actionsRevealed}
              onClick={() => setActionsRevealed(!actionsRevealed)}>
              {actionsRevealed ? '행동표 숨기기' : '전체 행동표 공개'}
            </button>
          </div>}
          {minionDefenders.length > 0 && <ChoiceButtons className="choice-inline" label="공격받는 쪽" value={minionDefender?.id ?? 'pc'}
            onChange={setDefenderId} options={[{ value: 'pc', label: 'PC' }, ...minionDefenders.map(({ id, name }) => ({ value: id, label: name }))]} />}
          <OracleBody t={action} value={actionValue} onValue={(value) => {
            // Rolling an action uses one of this enemy's turns; clearing the roll gives it back.
            if (turns && (value === null) !== (actionValue === null)) {
              turns.update((state) => value === null ? enemyActionCleared(state, turns.current) : enemyActed(state, turns.current));
            }
            clearScope(actionScope);
            setActionRevision((revision) => revision + 1);
            setAttackChoice(0);
            setActionValue(value);
          }} compact collapseTableBeforeRoll
            tableDisclosure={discovery ? actionsRevealed ? 'revealed' : 'hidden' : undefined}
            rollLabel={`${action.dice} 굴리기`} sourceForRow={(row) => row.label ? creatureActionSource(creature.id, row.label) : undefined} />
          {selectedAction && (
            <PlayDraftScope name={actionScope} key={actionScope}>
              {/* The PC answers in the action's own scope, where saved rolls and the roll history's links already live;
                  a Minion answering gets a scope of its own. */}
              {selectedAction.tag !== 'Physical' && (minionDefender
                ? <PlayDraftScope name={`defender-${minionDefender.id}`} key={minionDefender.id}>
                  <CreatureActionResolution action={selectedAction} rule={creatureActionRule(creature, selectedAction)} summons={summons}
                    damageBonuses={damageBonuses} defenders={[minionDefender]} />
                </PlayDraftScope>
                : <CreatureActionResolution key="pc" action={selectedAction} rule={creatureActionRule(creature, selectedAction)} summons={summons}
                  damageBonuses={damageBonuses} />)}
              {incoming && <section className="creature-enemy-attack" aria-label="적 공격">
                {attackOptions.length > 1 && <ChoiceButtons label="공격 방식" value={Math.min(attackChoice, attackOptions.length - 1)}
                  onChange={setAttackChoice} options={attackOptions.map((option, index) => ({
                    value: index, label: `${option.when} · ${formatAttackDamage(creatureAttackPool(option, damageBonuses))}`,
                  }))} />}
                <p className="creature-attack-line"><span>공격</span> <b lang="en">{incoming.name}</b>
                  {incoming.when && attackOptions.length === 1 && ` · ${incoming.when}`} · {formatAttackDamage(incoming, penetration)}</p>
                {minionDefender ? <PlayDraftScope name={`minion-defense-${minionDefender.id}-${attackChoice}`} key={`${minionDefender.id}-${attackChoice}`}>
                  <MinionDefense attacker={attacker} defender={minionDefender} attack={incoming} />
                </PlayDraftScope> : <PlayDraftScope name={`attack-${attackChoice}`} key={attackChoice}>
                  <CheckCalculator attackOnly creature={{ ...attacker, attacking: true, renderOutcome: outcome(true), parry: weaponParry,
                    dodgeOnly: creature.traits.includes('Savage'),
                    freeParry: dualWield && canDualWield }} />
                </PlayDraftScope>}
              </section>}
              {/* A condition the action names comes last: it takes hold only once the PC is hit or fails the check. */}
              {allowApplyingConditions && selectedActionText && !minionDefender && !(incoming && afterHit) && <ApplyConditions text={selectedActionText} />}
              {nextExchange('enemy')}
            </PlayDraftScope>
          )}
        </div>
        <div id={pcPane} className="creature-flow" data-play-attack-pane="pc-attack" hidden={side !== 'pc'}>
          <div className="creature-attack-setup">
          {(weapons.length > 1 || player && weapons.length > 0) && <ChoiceButtons className="choice-inline" label="무기" value={weapon?.name ?? UNARMED} onChange={setWeaponName}
            options={[...weapons.map(({ name }) => ({ value: name, label: name })), ...(player ? [{ value: UNARMED, label: UNARMED }] : [])]} />}
          {(canDualWield || canUseBothHands || rules.has('Strength Icon')) && <div className="creature-attack-options">
            {canUseBothHands && <label className="damage-check"><input type="checkbox" checked={bothHands}
              onChange={(event) => setBothHands(event.target.checked)} />양손으로 쥠 (Versatile) · 피해 +1</label>}
            {canDualWield && <label className="damage-check"><input type="checkbox" checked={dualWield}
              onChange={(event) => setDualWield(event.target.checked)} />쌍수 (한손 무기 두 개) · 피해 +1{rules.has('Dual Wielder') ? ' · Dual Wielder로 −40 없음' : ' · 공격 −40'}</label>}
            {rules.has('Strength Icon') && <label className="damage-check"><input type="checkbox" checked={strengthIcon}
              onChange={(event) => setStrengthIcon(event.target.checked)} />Strength Icon 설치됨 · 피해 풀 +2D4</label>}
          </div>}
          </div>
          {player?.blinded && <p className="checkcalc-note"><XRef id="blinded">Blinded</XRef> · 광원이 없어 부위 조준과 Mastery 능력을 쓸 수 없습니다.</p>}
          {aimRows.length > 0 && <div className="creature-attack-aim">
            <ChoiceButtons className="choice-inline" label="조준할 부위" value={aimed} onChange={setAimLabel} options={[
              { value: '', label: '없음 · 굴림' },
              ...aimRows.map(({ label, ko }) => ({ value: label!, label: ko })),
            ]} />
            {aimed && <>
              {rules.has('Sudden Strike') && <label className="damage-check"><input type="checkbox" checked={unaware}
                onChange={(event) => setUnaware(event.target.checked)} />대상이 나를 알아채지 못함 · Sudden Strike</label>}
              <p className="checkcalc-note">{suddenStrike ? 'Sudden Strike · 조준해도 Disadvantage 없음' : '부위 조준 · 공격 Disadvantage'}</p>
            </>}
          </div>}
          {outgoing && <p className="creature-attack-line"><span>공격</span> <b lang="en">{outgoing.name}</b> · {poolDieCount(outgoing.dice) > 1
            ? `피해 풀 ${outgoing.dice} · 주사위 하나를 고름` : formatAttackDamage(outgoing)}
            {outgoing.when && ` · ${outgoing.when}`}{weapon?.speed ? ` · Speed ${weapon.speed}` : ''}</p>}
          <PlayDraftScope name="pc-attack">
            <CheckCalculator ref={pcDice} attackOnly creature={{ ...attacker, attacking: false, renderOutcome: outcome(false),
              weapon: weapon ? { name: weapon.name, speed: weapon.speed, attackBonus: weapon.attackBonus, skill: weapon.skill, bonuses: pool?.attackBonuses }
                : pool && { name: UNARMED, speed: 0, attackBonus: 0, skill: UNARMED_SKILL },
              aimDisadvantage: !!aimed && !suddenStrike }} />
          </PlayDraftScope>
        </div>
      </div>
      {/* In play the defensive move and fumble rolls open under the attack itself; the reference page keeps the links. */}
      {showAftermath && <section className="creature-reactions" aria-label="방어 동작과 펌블">
        <h3>방어 동작과 펌블</h3>
        <div className="creature-reaction-links">
          <XRef id="t-defensive-move-pc">PC 방어 동작</XRef>
          <XRef id="t-defensive-move-npc">적 방어 동작</XRef>
          <XRef id="t-fumble-pc">PC 공격자 펌블</XRef>
          <XRef id="t-fumble-npc">적 공격자 펌블</XRef>
        </div>
      </section>}
      {showAftermath && <CreatureAftermath creature={creature} spoils={spoils} />}
      {!desk && <CreatureOtherStats creature={creature} />}
    </section>
    </EnemyHealthContext.Provider>
  );
}

const creatureKind = (creature: CreatureRecord) => [
  creature.group === 'overseer' ? 'Overseer' : creature.group === 'overseer-summon' ? 'Overseer 소환수' : creature.group === 'minion' ? 'Mastery 소환수' : '일반 생물',
  ...creature.types.map((type) => TYPE_KO[type] ?? type),
].join(' · ');

/** The creature's stats at the PC's level: the sheet's, unless another level is typed in for this creature. */
function useFieldedStats(creature: CreatureRecord) {
  const [typedLevel, setLevelText] = usePlayDraftState('creature-level', '');
  const sheetLevel = usePlayCharacter()?.level ?? '';
  const levelText = typedLevel || sheetLevel;
  const adjustment = calculateCreatureAdaptation(creature, readCreatureLevel(levelText));
  // An Overseer's Frenzied Influence adds 1 to all damage the domain's creatures deal.
  const damageBonuses = creature.traits.includes(FRENZIED_TRAIT) ? [...adjustment.damageBonuses, '+1'] : adjustment.damageBonuses;
  return { levelText, setLevelText, adjustment, damageBonuses, fromSheet: !!sheetLevel && !typedLevel };
}

/** What to know about the enemy at any point of the fight: its numbers, what hurts it and what it does by itself. */
function CreatureCombatInfo({ creature, entry, packmates, fielded }: {
  creature: CreatureRecord;
  entry: Entry;
  packmates?: number;
  /** Held by the parent: outside the play desk nothing else would carry a typed level over to the attacks. */
  fielded: ReturnType<typeof useFieldedStats>;
}) {
  const { levelText, setLevelText, adjustment, fromSheet } = fielded;
  const desk = !!useDiceTray();
  const domainChanges = domainNotes(creature);
  const defenses = creatureDefenses(creature);
  const ruthlessness = creature.traits.map((trait) => /^Ruthlessness \((\d+)\)$/i.exec(trait)).find(Boolean);
  return <>
    <CreatureAdaptation creature={creature} levelText={levelText} onLevelChange={setLevelText} hideLevel={desk && fromSheet} />
    <dl className="creature-combat-meta">
      {!desk && <div><dt>개체 수</dt><dd>{creature.number}</dd></div>}
      <div><dt>Armor</dt><dd>{armorKo(creature.armor)}</dd></div>
      <div><dt>명중 부위</dt><dd>{entry.stats?.['Hit Location']}</dd></div>
      {packmates !== undefined && <div><dt>Pack</dt><dd>{packmates ? `Combat Skill +${packmates * 5} (살아 있는 무리 ${packmates})` : '무리를 전투 대상에 추가하면 하나마다 +5'}</dd></div>}
      {ruthlessness && <div><dt>라운드당 턴</dt><dd>{Number(ruthlessness[1]) + 1}{!desk && <> <XRef id="ruthlessness">{ruthlessness[0]}</XRef></>}</dd></div>}
    </dl>
    {domainChanges.length > 0 && <section className="creature-domain" aria-label="이 도메인의 영향">
      <h3><XRef id="overseer-influence">이 도메인의 영향</XRef></h3>
      <ul>{domainChanges.map((change) => <li key={change}>{change}</li>)}</ul>
      {vitalDice(creature) && <PhysicalDiceRoll label="Vital 추가 Health" dice={`${vitalDice(creature)}D6`}
        resultText={(value) => adjustment.stats.health.value === null ? `Health +${value.total}` : `Health ${adjustment.stats.health.value + value.total} (+${value.total})`}
        onValue={() => {}} />}
    </section>}
    <CreatureDefenseSummary defenses={defenses} />
    {!desk && <CreatureDamageGuide defenses={defenses} />}
    <CreatureTraitSummary traits={ruthlessness ? [...defenses.otherTraits, ruthlessness[0]] : defenses.otherTraits} />
  </>;
}

function CreatureOtherStats({ creature }: { creature: CreatureRecord }) {
  return (
    <TogglePanel className="creature-other-stats" label="기타 능력치와 레벨 적응">
      <dl className="creature-combat-meta">
        <div><dt>Mind</dt><dd>{creature.mind}</dd></div>
        <div><dt>Body</dt><dd>{creature.body}</dd></div>
        <div><dt>Endurance</dt><dd>{creature.endurance}</dd></div>
      </dl>
      {creature.levelAdaptation && (
        <div className="creature-adaptation-source">
          <h3>레벨 적응 기준</h3>
          <ul>
            {creature.levelAdaptation.split(/(?=After level \d+:)/i).map((part) => <li key={part}>{part.trim()}</li>)}
          </ul>
        </div>
      )}
    </TogglePanel>
  );
}

/** The enemy's side of the play desk: who it is and its numbers, in a column that stays put while the exchange moves on. */
export function CreatureEnemyPanel({ creature, entry, packmates, source, children, targetName, trackHealth = false, onDefeated }: {
  creature: CreatureRecord;
  targetName?: string;
  /** The fight is on and this enemy still stands: damage from outside an attack result can be taken off its Health. */
  trackHealth?: boolean;
  onDefeated?: () => void;
  entry: Entry;
  packmates?: number;
  /** How it joined the fight: the table and roll, or added by name. */
  source: string;
  /** The enemy's name and the lineup menu. */
  children: ReactNode;
}) {
  const discovery = useContext(PlayDiscoveryMode);
  const fielded = useFieldedStats(creature);
  const max = fielded.adjustment.stats.health.value;
  const left = useEnemyHealthLeft(max);
  const health = useEnemyHealthState(targetName ?? creature.name, trackHealth ? max : null, onDefeated);
  return (
    <section className="creature-combat creature-enemy-panel" aria-label="적 정보">
      {children}
      {left !== null && max !== null && <p className="creature-enemy-health" role="status" data-down={left === 0 || undefined}>
        남은 Health <strong>{left}</strong> / {max}{left === 0 && ' · 처치'}</p>}
      {health && <EnemyHealthAdjust health={health} />}
      <p className="creature-enemy-kind"><span>{creatureKind(creature)} · 개체 수 {creature.number}</span><span>{source}</span>{discovery && <XRef id={entry.id}>도감 전체 보기</XRef>}</p>
      <CreatureCombatInfo creature={creature} entry={entry} packmates={packmates} fielded={fielded} />
      <div className="creature-enemy-more">
        <CreatureDamageGuide defenses={creatureDefenses(creature)} />
        <CreatureOtherStats creature={creature} />
      </div>
    </section>
  );
}

/** One of the PC's Minions defends with its Combat Skill (p.93); a hit lands on its own Hit Location table and Armor. */
function MinionDefense({ attacker, defender, attack }: {
  attacker: { name: string; combatSkill: number | null };
  defender: NpcDefender;
  attack: IncomingAttack;
}) {
  const entry = entryById.get(defender.creature.id);
  if (!entry) return null;
  const { armorBonuses } = calculateCreatureAdaptation(defender.creature, defender.level ?? null);
  return <NpcExchange attacker={attacker} defender={{ name: defender.name, combatSkill: defender.check('Combat Skill').value }}
    attack={attack} hitTable={creatureHitTable(defender.creature, entry, armorBonuses)} fixedHit={entry.stats?.['Hit Location']}
    hitImpact={(label) => creatureHitImpact(defender.creature, label, armorBonuses)}
    unlocatedArmor={creatureHitImpact(defender.creature, null, armorBonuses).armor}
    defenses={creatureDefenses(defender.creature)} minionId={defender.minionId} />;
}

type HitImpact = { armor: number | null; weak: boolean };

/** What follows one attack exchange, right under its result: hit location and damage, or the defense/fumble roll. */
function AttackOutcome({ result, exchangeId, enemyAttacks, targetName, hitTable, fixedHit, hitImpact, unlocatedArmor, defenses, attack, corrupting = false, venomous = false, aimed, afterHit }: {
  corrupting?: boolean;
  venomous?: boolean;
  result: PhysicalAttackResult;
  exchangeId: string;
  enemyAttacks: boolean;
  targetName: string;
  hitTable?: OracleTable;
  fixedHit?: string;
  hitImpact: (label: string) => HitImpact;
  unlocatedArmor: number | null;
  defenses: ReturnType<typeof creatureDefenses>;
  /** The attack that landed: the creature's action, or the PC's weapon. */
  attack?: IncomingAttack;
  /** The PC aimed at this Hit Location: no roll. */
  aimed?: string;
  /** The check this hit asks of the PC, and what failing it does. */
  afterHit: ReturnType<typeof hitCheck>;
}) {
  const [hitValue, setHitValue] = usePlayDraftState<number | null>('hit', null);
  const landed = result.outcome === 'hit' || result.outcome === 'critical-hit';
  const aimedRow = aimed ? hitTable?.rows.find(({ label }) => label === aimed) : undefined;
  const row = aimedRow ?? (hitValue === null ? undefined : hitTable?.rows.find(({ min, max }) => min <= hitValue && hitValue <= max));
  // The PC's armor comes from the worn pieces in the gear ledger; a creature's comes from its stat block.
  const worn = usePlayCharacter()?.armorAt(row?.label ?? '');
  const impact = enemyAttacks
    ? row && { location: row.ko, armor: worn?.armor ?? null, worn: worn ? worn.source ?? '' : undefined, weak: row.label === 'Head' }
    : row ? { location: row.ko, ...hitImpact(row.label ?? '') } : !hitTable ? { location: '몸통', ...hitImpact('Body') } : undefined;
  const side = enemyAttacks ? 'enemy' : 'pc';
  return (
    <div className="creature-attack-outcome">
      {landed && <>
        <section className="creature-hit-location" aria-label={enemyAttacks ? 'PC 명중 부위' : '적 명중 부위'}>
          <h4>{enemyAttacks ? 'PC' : '적'} 명중 부위{hitTable ? ` ${hitTable.dice}` : ''}</h4>
          {aimedRow ? <p className="creature-fixed-hit">조준 · {aimedRow.ko}</p>
            : hitTable ? <OracleBody t={hitTable} value={hitValue} onValue={setHitValue} compact collapseTableBeforeRoll play brief rollLabel={`${hitTable.dice} 굴리기`} />
            : <p className="creature-fixed-hit">{fixedHit}</p>}
        </section>
        <DamageCalculator impact={impact} unlocatedArmor={enemyAttacks ? null : unlocatedArmor} defenses={enemyAttacks ? undefined : defenses}
          initialCritical={result.outcome === 'critical-hit'} pc={enemyAttacks} attack={attack}
          corrupting={enemyAttacks && corrupting} venomous={enemyAttacks && venomous} />
        {afterHit && <HitCheck {...afterHit} />}
      </>}
      {result.outcome === 'both-failed' && (
        <DamageCalculator unlocatedArmor={null} defenses={enemyAttacks ? undefined : defenses} initialCritical={false}
          pc={enemyAttacks} fixed={BOTH_FAILED_DAMAGE} />
      )}
      {result.outcome === 'defended' && <div className="creature-attack-follow-up">
        <AttackFollowUpRoll kind={enemyAttacks ? 'pc-defense' : 'enemy-defense'} exchangeId={exchangeId} side={side} targetName={targetName} />
        <XRef id={enemyAttacks ? 't-defensive-move-pc' : 't-defensive-move-npc'}>{enemyAttacks ? 'PC' : '적'} 방어 동작</XRef>
      </div>}
      {result.attackerFumble && <div className="creature-attack-follow-up">
        <AttackFollowUpRoll kind={enemyAttacks ? 'enemy-fumble' : 'pc-fumble'} exchangeId={exchangeId} side={side} targetName={targetName} />
        <XRef id={enemyAttacks ? 't-fumble-npc' : 't-fumble-pc'}>{enemyAttacks ? '적' : 'PC'} 공격자 펌블</XRef>
      </div>}
    </div>
  );
}

/** "명중한 대상은 Endurance를 판정해 실패하면 …": rolled after the damage; failing puts the lasting condition on the sheet. */
function HitCheck({ skill, effect }: { skill: string; effect: string }) {
  const pc = usePlayCharacter();
  const commit = usePlayRoll();
  const { addCondition } = usePlayOngoingEffects();
  const [result, setResult] = usePlayDraftState<'passed' | 'failed' | null>('hit-check-result', null);
  const conditions = conditionsInText(effect).filter(({ id }) => !pc || !conditionImmunity(pc.mastery, id));
  return (
    <section className="pc-damage-application" aria-label="명중 뒤 판정">
      <PhysicalSkillRoll label={`명중 뒤 ${skill} 판정`} skill={skill} slot="hit-check" readOnly={result !== null}
        onResult={(check) => {
          const passed = skillCheckSucceeded(check);
          commit(() => {
            setResult(passed ? 'passed' : 'failed');
            if (!passed) conditions.forEach(({ id, level }) => addCondition(id, level));
          });
        }} />
      <p className="damage-note" role="status">{result === 'passed' ? `${skill} 성공 · 추가 효과 없음` : `${result ? `${skill} 실패` : '실패하면'} · ${effect}`}</p>
    </section>
  );
}

function CreatureDamageGuide({ defenses }: { defenses: ReturnType<typeof creatureDefenses> }) {
  const [type, setType] = usePlayDraftState<DamageType | ''>('creature-damage-preview', '');
  const [magical, setMagical] = usePlayDraftState('creature-damage-preview-magical', false);
  return (
    <TogglePanel className="creature-damage-guide" label="피해 유형과 대상 반응" badge={type || undefined}>
      <div className="creature-resolution-body">
        <div className="creature-guide-controls">
          <label className="field"><span>공격 전 피해 유형</span>
            <select value={type} onChange={(event) => setType(event.target.value as DamageType | '')}>
              <option value="">유형 선택</option>
              {DAMAGE_TYPES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
          {defenses.resistsNonMagicalPhysical && type && isPhysicalDamage(type) && (
            <label className="damage-check"><input type="checkbox" checked={magical}
              onChange={(event) => setMagical(event.target.checked)} />마법 피해</label>
          )}
        </div>
        {type && <DamageTypeGuide type={type} reactions={listedDamageReactions(type, magical, defenses)}
          immuneConditions={defenses.immuneConditions} />}
      </div>
    </TogglePanel>
  );
}

function CreatureDefenseSummary({ defenses }: { defenses: ReturnType<typeof creatureDefenses> }) {
  const rows = [
    { key: 'vulnerable', label: '취약 ×2', items: defenses.vulnerable },
    { key: 'resistant', label: '저항 ½', items: [...(defenses.resistsNonMagicalPhysical ? ['비마법 물리 피해'] : []), ...defenses.resistant] },
    { key: 'restored', label: '회복', items: defenses.restored },
    { key: 'immune', label: '상태 면역', items: defenses.immuneConditions.map((condition) => titleOf(condition.toLowerCase()).ko) },
  ].filter(({ items }) => items.length > 0);
  if (!rows.length) return null;

  return (
    <section className="creature-defenses" aria-label="피해 반응과 상태 면역">
      <h3><XRef id="vulnerability">피해 반응</XRef></h3>
      <dl>
        {rows.map(({ key, label, items }) => <div key={key} className={key}><dt>{label}</dt><dd>{items.join(' · ')}</dd></div>)}
      </dl>
    </section>
  );
}

function CreatureAftermath({ creature, spoils }: { creature: CreatureRecord; spoils: string[] }) {
  const overseer = creature.group === 'overseer';
  const hasSpoils = spoils.length > 0 || (creature.spoils && !/^[–—-]$/.test(creature.spoils));

  return (
    <section className="creature-aftermath" aria-label="전투 종료">
      <h3>전투 종료</h3>
      <dl className="creature-aftermath-list">
        <div><dt><XRef id="combat-end">회복</XRef></dt><dd>전투가 끝나면 Toughness D4 회복</dd></div>
        <div><dt><XRef id="armor-integrity">방어구 내구도</XRef></dt><dd>이번 전투에서 사용한 방어구의 Integrity 굴림</dd></div>
        <div><dt><XRef id="lingering-damage">지속 피해</XRef></dt><dd>출혈·화상·중독이 남으면 상태마다 방당 Health 1 피해</dd></div>
        {(overseer || creature.group === 'creature') && <div>
          <dt><XRef id={overseer ? 'overseers' : 'leveling-up'}>경험치</XRef></dt>
          <dd>{overseer ? 'Overseer 처치 시 XP +200, Sanity D4 회복' : '일반 전투 조우에서 승리하면 XP +50'}</dd>
        </div>}
      </dl>
      {hasSpoils && (
        <section className="creature-spoils" aria-label="처치 보상">
          <h4>처치 보상</h4>
          {spoils.length > 0 ? (
            <div className="creature-spoils-links">
              {spoils.map((id) => <XRef key={id} id={id} showKind />)}
              {overseer && <XRef id="overseers">Overseer 처치 효과</XRef>}
            </div>
          ) : <p>{creature.spoils}</p>}
        </section>
      )}
    </section>
  );
}

/** Damage or healing that did not come from an attack result here (a spell, a Minion, a trap), taken off the enemy's Health by hand. */
function EnemyHealthAdjust({ health }: { health: EnemyHealth }) {
  const [text, setText] = useState('');
  const amount = /^\d{1,3}$/.test(text.trim()) ? Number(text.trim()) : null;
  const apply = (sign: 1 | -1) => {
    if (!amount) return;
    health.apply(`hand-${Date.now().toString(36)}`, sign * amount);
    setText('');
  };
  return (
    <TogglePanel className="creature-health-adjust" label="다른 피해·회복 반영">
      <p className="damage-note">주문·소환수·함정처럼 공격 결과 밖에서 생긴 피해를 적 Health에 반영합니다.</p>
      <div className="creature-health-adjust-row">
        <label className="field"><span>양</span>
          <input inputMode="numeric" value={text} placeholder="예: 4" aria-label={`${health.name} Health에 반영할 양`}
            onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') apply(1); }} /></label>
        <button type="button" className="btn" disabled={!amount} onClick={() => apply(1)}>피해 빼기</button>
        <button type="button" className="btn ghost" disabled={!amount} onClick={() => apply(-1)}>회복 더하기</button>
      </div>
    </TogglePanel>
  );
}
