import { useEffect } from 'react';
import type { creatureDefenses } from '../content/creature-defenses';
import {
  calculateDirectDamage, DAMAGE_TYPES, ignoresArmor, isPhysicalDamage, listedDamageReactions, splitPcDamage, UNTYPED_DAMAGE,
  type DamageChoice, type DamageReactions, type DamageType,
} from '../lib/damage';
import { darkenedDamage } from '../lib/pc-damage';
import { formatAttackDamage, poolDieCount, type CreatureAttackPool } from '../lib/creature-combat';
import { pooledDie, type RollResult } from '../lib/dice';
import { useDiceTray } from '../lib/dice-tray';
import { usePlayDraft, usePlayDraftScope, usePlayDraftState, usePlayRoll } from '../lib/play-draft';
import { useEnemyHealth, type EnemyHealth } from '../lib/enemy-health';
import { woundsText } from '../lib/character-progress';
import { CHARACTER_LOG_SLOT, usePlayCharacter } from '../lib/play-character';
import { conditionImmunity, NO_MASTERY_RULES, PHOENIX_GLOVES_REACTION, pcDamageReactions } from '../lib/mastery-rules';
import { usePlayOngoingEffects } from '../lib/play-effects';
import type { PaperChange } from '../lib/play-inventory';
import { XRef } from './bits';
import { PerkNote } from './PerkNote';
import { TogglePanel } from './TogglePanel';
import { DamageTypeGuide } from './DamageTypeGuide';
import '../styles/damage-calculator.css';
import { ChoiceButtons } from './ChoiceButtons';
import { MinionDamageApply } from './MinionDamage';
import { PhysicalDiceRoll } from './PhysicalDiceRoll';
import { PhysicalSkillRoll, skillCheckSucceeded } from './PhysicalSkillRoll';

interface Impact {
  location: string;
  armor: number | null;
  weak: boolean;
  /** The worn piece the Armor comes from, or '' when nothing worn covers the location. */
  worn?: string;
}

/** The creature action that hit the PC: its Damage Pool, type and Armor it ignores (Penetrating). */
export type IncomingAttack = CreatureAttackPool & { name: string; when?: string; armorIgnore: number;
  /** Damage type of each die when the pool mixes them (the PC's own attack lists them always). */
  types?: readonly DamageType[] };

const REACTION_LABELS = [
  ['vulnerable', '취약'], ['resistant', '저항'], ['immune', '면역'], ['restored', '회복'],
] as const satisfies readonly [keyof DamageReactions, string][];

function readInteger(text: string, min: number): number | null {
  const value = Number(text);
  return /^[+-]?\d+$/.test(text.trim()) && Number.isSafeInteger(value) && value >= min ? value : null;
}

export function DamageCalculator({ impact, unlocatedArmor, defenses, initialCritical, pc = false, confirmedFirst = false, attack, fixed, corrupting = false, venomous = false,
  npcAttacker = false, minionId }: {
  /** The attacker carries the Corrupting Influence: 5+ damage in one attack calls for Resolve. */
  corrupting?: boolean;
  /** The attacker is Venomous and its attack hit: damage calls for Endurance (p.133). */
  venomous?: boolean;
  /** A creature attacks another creature (the PC's Minion or an enemy): the PC's own damage rules stay out. */
  npcAttacker?: boolean;
  /** The defender is this Minion of the PC's: the damage can be applied to its Health. */
  minionId?: string;
  impact?: Impact;
  unlocatedArmor: number | null;
  defenses?: ReturnType<typeof creatureDefenses>;
  initialCritical: boolean;
  pc?: boolean;
  confirmedFirst?: boolean;
  attack?: IncomingAttack;
  /** Damage the exchange already set (both sides failed: 1), entered as confirmed damage that Armor does not reduce. */
  fixed?: number;
}) {
  // The enemy's Health on the desk, when the combat card keeps it (one entry per exchange).
  const enemy = useEnemyHealth();
  const scope = usePlayDraftScope();
  const [rollText, setRollText] = usePlayDraftState('damage-roll', attack && !attack.dice ? String(attack.mod) : '');
  const [type, setType] = usePlayDraftState<DamageChoice | ''>('damage-type', attack?.type ?? '');
  const [modifierText, setModifierText] = usePlayDraftState('damage-modifier', attack?.dice && attack.mod ? String(attack.mod) : '');
  const [poolRoll, setPoolRoll] = usePlayDraftState<RollResult | undefined>('damage-pool-roll', undefined);
  const [critical, setCritical] = usePlayDraftState<1 | 2 | 3>('damage-critical', initialCritical ? 2 : 1);
  // Overseer Influence "Tough": the domain's creatures are immune to Critical Strikes.
  const critImmune = !pc && !!defenses?.critImmune;
  const [useImpact, setUseImpact] = usePlayDraftState('damage-use-impact', true);
  const [armorOverride, setArmorOverride] = usePlayDraftState<string | null>('damage-armor', null);
  const [ignoreText, setIgnoreText] = usePlayDraftState('damage-ignore', attack?.armorIgnore ? String(attack.armorIgnore) : '');
  const [reductionText, setReductionText] = usePlayDraftState('damage-reduction', '');
  const [magical, setMagical] = usePlayDraftState('damage-magical', false);
  const [reactionOverrides, setReactionOverrides] = usePlayDraftState<Partial<DamageReactions>>('damage-reactions', {});
  const [confirmed, setConfirmed] = usePlayDraftState('damage-confirmed', confirmedFirst || fixed !== undefined);
  const [confirmedText, setConfirmedText] = usePlayDraftState('damage-confirmed-amount', fixed === undefined ? '' : String(fixed));
  const [manualWeak, setManualWeak] = usePlayDraftState('damage-weak-spot', false);

  const activeImpact = useImpact ? impact : undefined;
  const currentArmor = activeImpact ? activeImpact.armor : unlocatedArmor;
  const armorText = armorOverride ?? (currentArmor === null ? '' : String(currentArmor));
  // '' is still unpicked. Untyped damage counts: Armor applies and no type rule changes it.
  const damageType = type === '' || type === UNTYPED_DAMAGE ? null : type;
  const typed = type !== '';
  const bypass = damageType !== null && ignoresArmor(damageType);
  const roll = readInteger(rollText, 1);
  const modifier = readInteger(modifierText || '0', -Infinity);
  const armor = readInteger(armorText, 0);
  const extraArmorIgnore = readInteger(ignoreText || '0', 0);
  const reduction = readInteger(reductionText || '0', 0);
  // The PC's own reactions: Bastion, Fireheart, Necrolord, Vicious Warrior (Masteries) and worn Phoenix gloves.
  const player = usePlayCharacter();
  const attackKey = !pc && player && attack ? JSON.stringify([attack.name, attack.dice, attack.type, attack.types, attack.mod]) : '';
  const [previousAttack, setPreviousAttack] = usePlayDraftState('damage-attack-key', '');
  const defaultType = attack?.type ?? '';
  const defaultModifier = attack?.dice && attack.mod ? String(attack.mod) : '';
  useEffect(() => {
    if (!attackKey || previousAttack === attackKey) return;
    setPreviousAttack(attackKey);
    if (!previousAttack && (!poolRoll || poolRoll.expr === attack?.dice)) return;
    setPoolRoll(undefined);
    setRollText('');
    setType(defaultType);
    setModifierText(defaultModifier);
    setReactionOverrides({});
  }, [attackKey, previousAttack, poolRoll, attack?.dice, defaultType, defaultModifier,
    setPreviousAttack, setPoolRoll, setRollText, setType, setModifierText, setReactionOverrides]);
  const own = pc ? pcDamageReactions(player?.mastery ?? NO_MASTERY_RULES, damageType, player?.gear.phoenixGloves ? [PHOENIX_GLOVES_REACTION] : []) : null;
  const ownReactions = own ? Object.fromEntries(Object.entries(own.reactions).filter(([, on]) => on)) as Partial<DamageReactions> : {};
  const reactions = { ...listedDamageReactions(damageType ?? '', magical, defenses), ...ownReactions, ...reactionOverrides };
  // The PC's own hit in play: Hexmancer “Unescapable Curse” +1 against a Cursed target (p.40),
  // Wrathspawn “Vicious Warrior” heals 1 Wound whenever the PC deals damage (p.58).
  const pcAttacking = !pc && !npcAttacker && !!attack && !!player;
  // Core p.81: the PC picks the die from their own pool (highest first); a creature picks only when the types differ.
  const pickOwn = !!attack?.dice && poolDieCount(attack.dice) > 1 && (pcAttacking || new Set(attack.types ?? []).size > 1);
  const curseFeature = pcAttacking && player.mastery.has('Unescapable Curse');
  const [cursedTarget, setCursedTarget] = usePlayDraftState('damage-cursed-target', false);
  const curseBonus = curseFeature && cursedTarget ? 1 : 0;
  // Wrathspawn “Savage Will” (p.58): once per Rest, 1 Aether per +1 damage, declared after the hit, not doubled by a Critical Strike.
  const ongoingEffects = usePlayOngoingEffects();
  const play = usePlayDraft();
  const tray = useDiceTray();
  const commit = usePlayRoll();
  const savageFeature = pcAttacking && player.mastery.has('Savage Will');
  const [savageText, setSavageText] = usePlayDraftState('damage-savage-will', '');
  const [savageRecorded, setSavageRecorded] = usePlayDraftState('damage-savage-will-recorded', false);
  const savageSpent = ongoingEffects.current.abilities.some(({ id, used }) => id === SAVAGE_WILL && !!used);
  const savageAether = readInteger(savageText || '0', 0);
  const savageMax = player?.vitals.aether;
  const savageInvalid = savageAether === null || savageMax !== undefined && savageAether > savageMax;
  const savage = savageFeature && (!savageSpent || savageRecorded) && !savageInvalid ? savageAether ?? 0 : 0;
  const weak = activeImpact?.weak ?? (pc && !impact && manualWeak);
  const result = typed && roll !== null && modifier !== null && (armor !== null || bypass) && extraArmorIgnore !== null && reduction !== null
    ? calculateDirectDamage({ roll, modifier: modifier + curseBonus, unmultiplied: savage, armor: armor ?? 0, extraArmorIgnore, reduction, critical: critImmune ? 1 : critical, weak, reactions, type: damageType })
    : null;
  const overflow = !!result && (!Number.isSafeInteger(result.beforeArmor) || !Number.isSafeInteger(result.reacted));
  const invalid = (rollText !== '' && roll === null) || modifier === null || (!bypass && armorText !== '' && armor === null)
    || extraArmorIgnore === null || reduction === null || overflow;
  const fixedAmount = readInteger(confirmedText, 0);
  const landed = confirmed ? fixedAmount : !invalid && result && !result.restored ? result.amount : null;
  const incomingAmount = landed === null ? null : darkenedDamage(landed, pc ? player : null);
  const darkness = landed === null || incomingAmount === null ? 0 : incomingAmount - landed;
  const changeType = (next: DamageChoice | '') => {
    setType(next);
    setReactionOverrides({});
  };
  const extraCount = [extraArmorIgnore, reduction].filter((value) => (value ?? 0) > 0).length + Object.keys(reactionOverrides).length;

  // The calculation below already applies the type's rules, so on the play desk the explanation opens on demand.
  const guide = damageType && <DamageTypeGuide type={damageType} reactions={defenses || own?.sources.length || Object.keys(reactionOverrides).length ? reactions : undefined}
    immuneConditions={defenses?.immuneConditions} />;
  const refs = (!confirmed || (pc && !confirmedFirst)) && (
    <div className="damage-refs">
      {!confirmed && <><XRef id="damage-pool" /><XRef id="damage-types" /><XRef id="vulnerability">피해 반응</XRef></>}
      {pc && !confirmedFirst && <XRef id="damage-to-pc" />}
    </div>
  );

  const entryMode = (pc || confirmed) && (
    <div className="seg damage-entry-mode" role="group" aria-label={pc ? '받는 피해 입력 방식' : '피해 입력 방식'}>
      <button type="button" aria-pressed={!confirmed} onClick={() => setConfirmed(false)}>공격 피해</button>
      <button type="button" aria-pressed={confirmed} onClick={() => setConfirmed(true)}>확정 피해</button>
    </div>
  );
  const impactCheck = impact && (
    <label className="damage-check">
      <input type="checkbox" checked={useImpact} onChange={(event) => {
        setUseImpact(event.target.checked);
        setArmorOverride(null);
      }} />
      {impact.location} 명중 적용{impact.weak && ' · 약점'}
      {impact.worn !== undefined && (impact.worn ? ` · ${impact.worn} Armor ${impact.armor}` : ' · 착용한 방어구 없음')}
    </label>
  );

  return (
    <section className="damage-calc" aria-label={pc ? 'PC 받는 피해 계산기' : '피해 계산기'}>
      {/* On the play desk the damage die follows the Hit Location at once; what is only changed now and then comes after it. */}
      {(!tray || confirmed) && entryMode}
      {confirmed && fixed !== undefined && (
        <p className="damage-note">양쪽 실패의 {fixed} 피해는 Armor·저항으로 줄지 않습니다. <XRef id="q-both-fail">판정 규칙</XRef></p>
      )}
      {confirmed ? (
        <div className="damage-fields">
          <label className="field damage-confirmed"><span>확정 피해량</span>
            <input inputMode="numeric" value={confirmedText} onChange={(event) => setConfirmedText(event.target.value)}
              aria-invalid={confirmedText !== '' && fixedAmount === null || undefined} placeholder="예: 3" />
            {confirmedText !== '' && fixedAmount === null && <span className="field-err">0 이상의 정수를 입력하세요.</span>}
          </label>

        </div>
      ) : (
        <>
          {!tray && (impactCheck || <p className="damage-note">명중 부위 표에서 결과를 고르거나 Armor를 직접 입력하세요.</p>)}
          {attack && <div className="damage-attack-source">
            {/* The combat card already names the attack above its check. */}
            {!tray && <p><span>공격</span> <b lang="en">{attack.name}</b>{attack.when && ` · ${attack.when}`} · {pickOwn
              ? `피해 풀 ${attack.dice} · 주사위 하나를 고름` : formatAttackDamage(attack, attack.armorIgnore)}</p>}
            {attack.dice && <PhysicalDiceRoll label={`${attack.name} 피해`} dice={attack.dice} value={poolRoll}
              resultText={(value) => pickOwn ? `${attack.types?.[pooledDie(value).index] ?? attack.type} · 고른 주사위`
                : poolDieCount(attack.dice) > 1 ? `${attack.type} · 가장 높은 눈` : attack.type}
              pool={{ choose: pickOwn, labels: attack.types }} onValue={(value) => {
                const picked = pooledDie(value);
                setPoolRoll(value);
                setRollText(String(picked.face));
                // A die of another type (Hellish Weapon's Infernal, …) deals that type.
                const dieType = attack.types?.[picked.index];
                if (dieType && dieType !== type) changeType(dieType);
              }} />}
          </div>}
          <ChoiceButtons className="choice-inline" label="공격 판정" value={critical} onChange={setCritical} options={[
            { value: 1, label: '일반 명중' }, { value: 2, label: '치명타 ×2' }, { value: 3, label: '특수 치명타 ×3' },
          ]} />
          {critImmune && critical > 1 && <p className="damage-note">이 도메인의 적은 Critical Strike에 면역이라 배수를 적용하지 않습니다 (Tough).</p>}
          {!pc && !npcAttacker && critical > 1 && <PerkNote perk="Precision Striker">치명타 피해를 다시 굴릴 수 있습니다.</PerkNote>}
          <div className="damage-fields">
            {/* With the tray, the damage die above is where its result is entered and corrected. */}
            {!(tray && attack?.dice) && <label className="field"><span>선택 주사위</span>
              <input inputMode="numeric" value={rollText} onChange={(event) => setRollText(event.target.value)}
                aria-invalid={rollText !== '' && roll === null || undefined} placeholder="예: 4" />
            </label>}
            <label className="field"><span>피해 유형</span>
              <select value={type} onChange={(event) => changeType(event.target.value as DamageChoice | '')}>
                <option value="">유형 선택</option>
                <option value={UNTYPED_DAMAGE}>유형 없음</option>
                {DAMAGE_TYPES.map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
            <label className="field"><span>고정 피해 보정</span>
              <input value={modifierText} onChange={(event) => setModifierText(event.target.value)}
                aria-invalid={modifier === null || undefined} placeholder="0" />
            </label>
            <label className="field"><span>대상 부위 Armor</span>
              <input value={armorText} onChange={(event) => setArmorOverride(event.target.value)} disabled={bypass}
                inputMode="numeric" aria-invalid={!bypass && armorText !== '' && armor === null || undefined} placeholder="직접 입력" />
            </label>
            {tray && impactCheck}
            {savageFeature && (!savageSpent || savageRecorded) && <div className="damage-savage">
              <label className="field"><span>Savage Will Aether</span>
                <input inputMode="numeric" value={savageText} disabled={savageRecorded} placeholder="0"
                  aria-invalid={savageInvalid || undefined} onChange={(event) => setSavageText(event.target.value)} />
              </label>
              {savageInvalid && <span className="field-err">{savageMax !== undefined ? `0–${savageMax} 사이` : '0 이상의 정수'}</span>}
              {play && savage > 0 && <button type="button" className="btn ghost" disabled={savageRecorded} onClick={() => commit(() => {
                play.write(play.generation, CHARACTER_LOG_SLOT, (previous: PaperChange[]) =>
                  [...previous, { id: `savage-${crypto.randomUUID()}`, text: `Aether −${savage} (Savage Will · 피해 +${savage})` }], []);
                ongoingEffects.trackAbility({ id: SAVAGE_WILL, name: 'Savage Will', used: 'rest' });
                setSavageRecorded(true);
              })}>{savageRecorded ? `Savage Will · Aether −${savage} 기록함` : `Savage Will 사용 · Aether −${savage}`}</button>}
            </div>}
            {savageFeature && savageSpent && !savageRecorded && <p className="damage-note">Savage Will · 이번 휴식에 이미 사용</p>}
            {curseFeature && <label className="damage-check"><input type="checkbox" checked={cursedTarget}
              onChange={(event) => setCursedTarget(event.target.checked)} />대상 Cursed · Unescapable Curse +1</label>}
            {pc && !impact && (
              <label className="damage-check"><input type="checkbox" checked={manualWeak}
                onChange={(event) => setManualWeak(event.target.checked)} />약점 명중</label>
            )}
            {defenses?.resistsNonMagicalPhysical && damageType && isPhysicalDamage(damageType) && (
              <label className="damage-check"><input type="checkbox" checked={magical} onChange={(event) => {
                setMagical(event.target.checked);
                setReactionOverrides({});
              }} />마법 피해</label>
            )}
          </div>
          {own && own.sources.length > 0 && <p className="damage-note" role="status">{own.sources.join(' · ')}</p>}
          {!tray && guide}
          {type === UNTYPED_DAMAGE && <p className="damage-note">유형 없는 피해 · Armor를 그대로 빼고 유형 규칙은 적용하지 않습니다.</p>}
          <div className="damage-more">
          <TogglePanel className="damage-extra" label="추가 피해 보정" badge={extraCount || undefined}>
            <div className="damage-fields">
              <label className="field"><span>추가로 무시할 Armor</span>
                <input inputMode="numeric" value={ignoreText} onChange={(event) => setIgnoreText(event.target.value)}
                  aria-invalid={extraArmorIgnore === null || undefined} placeholder="0" />
              </label>
              <label className="field"><span>유형별 피해 감소</span>
                <input inputMode="numeric" value={reductionText} onChange={(event) => setReductionText(event.target.value)}
                  aria-invalid={reduction === null || undefined} placeholder="0" />
              </label>
              {typed && (
                <fieldset className="damage-reactions">
                  <legend>{damageType ?? '유형 없는'} 피해 반응</legend>
                  {REACTION_LABELS.map(([key, label]) => (
                    <label className="damage-check" key={key}><input type="checkbox" checked={reactions[key]}
                      onChange={(event) => setReactionOverrides({ ...reactionOverrides, [key]: event.target.checked })} />{label}</label>
                  ))}
                </fieldset>
              )}
            </div>
          </TogglePanel>
          {tray && <TogglePanel label={damageType ? `${damageType} 피해 규칙` : '피해 규칙'}>{guide}{refs}</TogglePanel>}
          {tray && entryMode}
          </div>
          {invalid ? <p className="field-err" role="alert">주사위 값은 양의 정수로 입력하세요. Armor·무시·감소에는 0 이상의 정수를 사용하세요.</p>
            : result && (
              <DamageBreakdown result={result} armor={armor ?? 0} critical={critImmune ? 1 : critical} weak={weak}
                type={damageType} reactions={reactions} reduction={reduction ?? 0} pc={pc} />
            )}
          {typed && roll !== null && armorText === '' && !bypass && (
            <p className="damage-note">Armor를 입력하면 피해를 계산합니다.</p>
          )}
        </>
      )}
      {pcAttacking && player.mastery.has('Vicious Warrior') && !confirmed && !invalid && result && !result.restored && result.amount > 0
        && <ViciousWarrior />}
      {darkness > 0 && <p className="damage-note" role="status">짙어지는 어둠 55–56 · {landed} + {darkness} = {incomingAmount} 피해</p>}
      {pc && <PcDamageApplication amount={incomingAmount} type={confirmed ? null : damageType}
        restored={!confirmed && !invalid && result?.restored ? result.amount : null} />}
      {pc && corrupting && incomingAmount !== null && incomingAmount >= 5 && <CorruptingCheck amount={incomingAmount} />}
      {pc && venomous && incomingAmount !== null && incomingAmount > 0 && <VenomousCheck />}
      {!pc && minionId && <MinionDamageApply minionId={minionId}
        amount={!confirmed && !invalid && result?.restored ? result.amount : incomingAmount}
        restored={!confirmed && !invalid && !!result?.restored} />}
      {!pc && !minionId && npcAttacker && incomingAmount !== null && incomingAmount > 0 && <p className="damage-note">
        적 Health를 앱에서 관리한다면 적 정보의 “다른 피해·회복 반영”에서 이 피해를 빼 주세요.</p>}
      {!pc && !minionId && !npcAttacker && enemy && <EnemyHealthApply enemy={enemy} id={scope}
        amount={!confirmed && !invalid && result?.restored ? result.amount : incomingAmount}
        restored={!confirmed && !invalid && !!result?.restored} />}
      {(!tray || confirmed) && refs}
    </section>
  );
}

/** Overseer Influence "Corrupting" (p.100): a hit of 5+ damage calls for Resolve; failing costs 1 Sanity. */
function CorruptingCheck({ amount }: { amount: number }) {
  const play = usePlayDraft();
  const commit = usePlayRoll();
  const [result, setResult] = usePlayDraftState<'passed' | 'failed' | null>('corrupting-result', null);
  return (
    <section className="pc-damage-application" aria-label="Corrupting Resolve">
      <h3>Corrupting · 피해 {amount}</h3>
      <PhysicalSkillRoll label="Corrupting Resolve 판정" skill="Resolve" slot="corrupting-resolve" readOnly={result !== null}
        onResult={(check) => {
          const passed = skillCheckSucceeded(check);
          commit(() => {
            setResult(passed ? 'passed' : 'failed');
            if (!passed && play) play.write(play.generation, CHARACTER_LOG_SLOT, (previous: PaperChange[]) =>
              [...previous, { id: `corrupting-${crypto.randomUUID()}`, text: 'Sanity −1 (Corrupting · Resolve 실패)' }], []);
          });
        }} />
      {result && <p className="damage-note">{result === 'passed' ? 'Resolve 성공 · Sanity 유지' : 'Resolve 실패 · Sanity −1 기록'}</p>}
    </section>
  );
}

/** Venomous (p.133): a hit that damages the PC calls for Endurance; failing gives Poisoned (1). */
function VenomousCheck() {
  const pc = usePlayCharacter();
  const commit = usePlayRoll();
  const { addCondition } = usePlayOngoingEffects();
  const [result, setResult] = usePlayDraftState<'passed' | 'failed' | null>('venomous-result', null);
  const immune = pc ? conditionImmunity(pc.mastery, 'poisoned') : null;
  return (
    <section className="pc-damage-application" aria-label="Venomous Endurance">
      <h3>Venomous</h3>
      {immune ? <p className="damage-note">{immune} · 중독 면역</p>
        : <PhysicalSkillRoll label="Venomous Endurance 판정" skill="Endurance" slot="venomous-endurance" readOnly={result !== null}
          onResult={(check) => {
            const passed = skillCheckSucceeded(check);
            commit(() => {
              setResult(passed ? 'passed' : 'failed');
              if (!passed) addCondition('poisoned', 1);
            });
          }} />}
      {result && <p className="damage-note">{result === 'passed' ? 'Endurance 성공 · 중독되지 않음' : 'Endurance 실패 · 중독 (1) 적용'}</p>}
    </section>
  );
}

/** Wrathspawn “Vicious Warrior” (p.58): dealing damage heals 1 Wound; recorded once per hit. */
function ViciousWarrior() {
  const play = usePlayDraft();
  const commit = usePlayRoll();
  const [done, setDone] = usePlayDraftState('damage-vicious-warrior', false);
  if (!play) return null;
  return <div className="damage-note" role="group" aria-label="Vicious Warrior">
    <button type="button" className="btn ghost" disabled={done} onClick={() => commit(() => {
      play.write(play.generation, CHARACTER_LOG_SLOT, (previous: PaperChange[]) =>
        [...previous, { id: `vicious-${crypto.randomUUID()}`, text: woundsText(1, false, 'Vicious Warrior') }], []);
      setDone(true);
    })}>{done ? 'Vicious Warrior · Wounds +1 기록함' : 'Vicious Warrior · Wounds +1 기록'}</button>
  </div>;
}

const lossText = (value: number) => value > 0 ? `−${value}` : '0';
const WILL_TO_SURVIVE = 'mastery-passive:will-to-survive';
const SAVAGE_WILL = 'mastery-passive:savage-will';

export function PcDamageApplication({ amount, type, restored }: { amount: number | null; type: string | null; restored: number | null }) {
  const pc = usePlayCharacter();
  const play = usePlayDraft();
  const commit = usePlayRoll();
  const [toughnessText, setToughnessText] = usePlayDraftState('damage-toughness', '');
  const [directHealth, setDirectHealth] = usePlayDraftState('damage-direct-health', false);
  const [recorded, setRecorded] = usePlayDraftState<string | null>('damage-recorded', null);
  // The tracked Toughness fills the field until the player types another value.
  // Temporary Toughness is spent first, so it counts toward what the hit can take before Health.
  const tracked = pc?.vitals.toughness === undefined ? undefined : pc.vitals.toughness + (pc.vitals.tempToughness ?? 0);
  const shownToughness = toughnessText === '' && tracked !== undefined ? String(tracked) : toughnessText;
  const toughness = readInteger(shownToughness, 0);
  const split = amount !== null && (directHealth || toughness !== null)
    ? splitPcDamage(amount, toughness ?? 0, directHealth)
    : null;
  // Tracker “Will to Survive” (p.50): once per Camp Rest an attack that would drop Health to 0 or less leaves 1.
  const ongoing = usePlayOngoingEffects();
  const health = pc?.vitals.health;
  const baseKey = split ? `${amount}:${split.toughnessLoss}:${split.healthLoss}` : null;
  const spent = ongoing.current.abilities.some(({ id, used }) => id === WILL_TO_SURVIVE && !!used);
  // Once recorded, the saved loss keeps the result: Health and the spent flag have both changed by then.
  const [survivedLoss, setSurvivedLoss] = usePlayDraftState<number | null>('damage-will-to-survive', null);
  const recordedSurvive = survivedLoss !== null && recorded === `${baseKey}:survive`;
  const survive = !!split && (recordedSurvive
    || !spent && !!pc?.mastery.has('Will to Survive') && health !== undefined && health >= 1 && split.healthLoss >= health);
  const loss = split && survive ? { ...split, healthLoss: recordedSurvive ? survivedLoss : health! - 1 } : split;
  const label = [amount ?? restored, type].filter((part) => part !== null && part !== '').join(' ');
  const healed = restored === null ? '' : woundsText(restored, !!pc?.halfHealing, `받은 피해 ${label} · 회복`);
  const key = restored !== null ? `restored:${restored}` : baseKey ? `${baseKey}${survive ? ':survive' : ''}` : null;
  const done = key !== null && recorded === key;
  const record = () => {
    if (!play || !key) return;
    const text = restored !== null ? healed
      : loss ? `Toughness −${loss.toughnessLoss} · Health −${loss.healthLoss} (받은 피해 ${label}${survive ? ' · Will to Survive로 Health 1' : ''})` : '';
    if (!text) return;
    commit(() => {
      play.write(play.generation, CHARACTER_LOG_SLOT, (previous: PaperChange[]) =>
        [...previous, { id: `pc-damage-${crypto.randomUUID()}`, text }], []);
      if (loss && !directHealth) setToughnessText(shownToughness);
      if (survive && loss) {
        ongoing.trackAbility({ id: WILL_TO_SURVIVE, name: 'Will to Survive', used: 'camp' });
        setSurvivedLoss(loss.healthLoss);
      }
      setRecorded(key);
    });
  };

  return (
    <section className="pc-damage-application" aria-label="PC 피해 적용">
      <h3>PC 피해 적용</h3>
      {restored === null && <div className="damage-fields">
        <label className="field"><span>현재 Toughness</span>
          <input inputMode="numeric" value={shownToughness} disabled={directHealth || done}
            aria-invalid={!directHealth && shownToughness !== '' && toughness === null || undefined}
            onChange={(event) => setToughnessText(event.target.value)} placeholder="예: 3" />
        </label>
        <label className="damage-check"><input type="checkbox" checked={directHealth} disabled={done}
          onChange={(event) => setDirectHealth(event.target.checked)} />Health 직접 적용</label>
      </div>}
      {restored !== null ? (
        <p className="damage-note" aria-live="polite">{healed} · Toughness부터 채우고 남은 만큼 Health</p>
      ) : loss ? (
        <dl className="pc-damage-loss" aria-live="polite">
          <div><dt>Toughness</dt><dd>{lossText(loss.toughnessLoss)}</dd></div>
          <div><dt>Health</dt><dd>{lossText(loss.healthLoss)}</dd></div>
        </dl>
      ) : amount !== null && (
        <p className="damage-note">현재 Toughness를 0 이상의 정수로 입력하세요.</p>
      )}
      {survive && !done && <p className="damage-note" role="status">Will to Survive · Health가 0 대신 1로 남습니다. 캠프 휴식 전까지 다시 일어나지 않습니다.</p>}
      {play && pc && key && (pc.vitals.toughness !== undefined || pc.vitals.health !== undefined) && <button type="button" className="btn primary"
        data-play-next={done ? undefined : ''} disabled={done} onClick={record}>
        {done ? '캐릭터에 반영됨' : restored !== null ? 'Wounds 회복 반영' : '캐릭터에 피해 반영'}
      </button>}
    </section>
  );
}

function DamageBreakdown({ result, armor, critical, weak, type, reactions, reduction, pc }: {
  result: ReturnType<typeof calculateDirectDamage>;
  armor: number;
  critical: number;
  weak: boolean;
  type: DamageType | null;
  reactions: DamageReactions;
  reduction: number;
  pc: boolean;
}) {
  const { base, multiplier, piercing, unmultiplied, beforeArmor, armorIgnore, absorbed, afterArmor, slashing, reacted, reduced, amount, restored } = result;
  const modifierLabel = critical > 1 && weak ? '치명타·약점' : weak ? '약점' : '치명타';
  const bypass = type !== null && ignoresArmor(type);
  const reactionLabel = reactions.immune ? '면역' : reactions.vulnerable && reactions.resistant ? '취약·저항 상쇄'
    : reactions.vulnerable ? '취약 ×2' : reactions.resistant ? '저항 ½ · 올림' : '';
  return (
    <div className="damage-result">
      <dl>
        <div><dt>주사위 + 고정 보정</dt><dd>{base}</dd></div>
        {multiplier > 1 && <div><dt>{modifierLabel} ×{multiplier}</dt><dd>{base * multiplier}</dd></div>}
        {piercing > 0 && <div><dt>Piercing 치명타 +{piercing}</dt><dd>{beforeArmor - unmultiplied}</dd></div>}
        {unmultiplied > 0 && <div><dt>Savage Will +{unmultiplied} (배수 없음)</dt><dd>{beforeArmor}</dd></div>}
        {(armor > 0 || bypass) && (
          <div><dt>{bypass ? 'Armor 무시' : `Armor −${absorbed}`}{!bypass && armorIgnore > 0 && ` (${armorIgnore} 무시)`}</dt><dd>{afterArmor}</dd></div>
        )}
        {reactionLabel && <div><dt>{reactionLabel}</dt><dd>{reacted}</dd></div>}
        {reduction > 0 && <div><dt>유형별 피해 감소 −{reduction}</dt><dd>{reduced}</dd></div>}
        {slashing > 0 && <div><dt>Slashing 3 이하 +{slashing}</dt><dd>{amount}</dd></div>}
      </dl>
      <p role="status">{restored ? (pc ? 'Wounds 회복' : 'Health 회복') : '최종 피해'} <strong>{amount}</strong> <span>{type ?? '유형 없음'}</span></p>
      {type === 'Acid' && amount > 0 && !restored && (
        <p className="damage-note">Acid 피해를 입은 부위는 캠프 수리 전까지 Armor −1.</p>
      )}
    </div>
  );
}

/** The damage this exchange put on the enemy, taken off the Health the combat card keeps; at 0 the enemy is defeated. */
function EnemyHealthApply({ enemy, id, amount, restored }: { enemy: EnemyHealth; id: string; amount: number | null; restored: boolean }) {
  if (amount === null || (amount === 0 && enemy.taken[id] === undefined)) return null;
  const value = restored ? -amount : amount;
  const applied = enemy.taken[id];
  const done = applied === value;
  const before = Math.max(0, Math.min(enemy.max, enemy.left + (applied ?? 0)));
  const after = Math.max(0, Math.min(enemy.max, before - value));
  return (
    <section className="pc-damage-application enemy-health-application" aria-label={`${enemy.name} Health`}>
      <dl className="pc-damage-loss">
        <div><dt lang="en">{enemy.name} Health</dt><dd>{done ? `${enemy.left}/${enemy.max}` : `${before} → ${after}`}</dd></div>
      </dl>
      {done ? <p className="damage-note" role="status">{enemy.left === 0 ? 'Health 0 · 처치로 표시했습니다. 승리 후 전투를 마칠 수 있습니다.'
        : `반영함 · 남은 Health ${enemy.left}/${enemy.max}`}</p>
        : <button type="button" className="btn primary" data-play-next="" onClick={() => enemy.apply(id, value)}>
          {applied !== undefined ? `반영한 값 고치기 · ${restored ? `+${amount}` : `−${amount}`}`
            : restored ? `적 Health +${amount} 회복 반영` : `적 Health에서 ${amount} 빼기`}</button>}
      {!done && applied === undefined && <p className="damage-note">적 Health를 종이로 관리한다면 이 단계는 건너뛰어도 됩니다.</p>}
    </section>
  );
}
