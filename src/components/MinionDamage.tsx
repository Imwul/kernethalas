import { creatureDefenses } from '../content/creature-defenses';
import { damageReactionText, listedDamageReactions, type DamageType } from '../lib/damage';
import { PlayDraftScope, usePlayDraftState, usePlayRoll } from '../lib/play-draft';
import { minionActionDamage } from '../lib/play-minions';
import { playAction } from '../lib/play-roll-history';
import { usePlayMinions } from '../lib/use-play-minions';

/**
 * Health left and an apply button for damage (or Restored healing) that landed on one of the PC's Minions.
 * `quiet` drops the red primary style where one action can hit several Minions or deal several amounts at once.
 */
export function MinionDamageApply({ minionId, amount, restored = false, quiet = false }: {
  minionId: string;
  amount: number | null;
  restored?: boolean;
  quiet?: boolean;
}) {
  const roster = usePlayMinions();
  const commit = usePlayRoll();
  const [recorded, setRecorded] = usePlayDraftState<string | null>('minion-damage-applied', null);
  const [outcome, setOutcome] = usePlayDraftState('minion-damage-outcome', '');
  const minion = roster.minions.find(({ id }) => id === minionId);
  if (amount === null) return null;
  const key = `${minionId}:${restored ? 'heal' : 'hit'}:${amount}`;
  const done = recorded === key;
  if (!minion && !done) return null;
  const label = minion?.label ?? '';
  const apply = () => commit(() => {
    if (!minion) return;
    if (restored) {
      roster.heal(minion.id, amount);
      setOutcome(`${minion.label} Health +${amount}`);
    } else {
      const left = roster.damage(minion.id, amount);
      setOutcome(left === 0 ? `${minion.label} 파괴${minion.hold ? ` · 최대 Aether +${minion.hold.reserved}` : ''}` : `${minion.label} Health −${amount}`);
    }
    setRecorded(key);
  }, playAction(`${label} ${restored ? '회복' : '피해'} ${amount}`));
  return (
    <section className="pc-damage-application minion-damage-application" aria-label={`${label || '소환수'} 피해 적용`}>
      <h3 lang="en">{label}</h3>
      {done ? <p className="damage-note" role="status">{outcome} 적용함</p> : minion && <>
        {minion.max !== null && minion.health !== null && <dl className="pc-damage-loss">
          <div><dt>Health</dt><dd>{minion.health}/{minion.max} → {restored
            ? Math.min(minion.max, minion.health + amount) : Math.max(0, minion.health - amount)}</dd></div>
        </dl>}
        {!restored && minion.health !== null && amount > 0 && amount >= minion.health && <p className="damage-note">
          Health 0 · 소환수가 파괴됩니다{minion.hold ? `. ${minion.hold.name}에 묶인 최대 Aether ${minion.hold.reserved}가 돌아옵니다` : ''}.</p>}
        <button type="button" className={quiet ? 'btn' : 'btn primary'} disabled={amount === 0} onClick={apply}
          data-play-next={!quiet && amount > 0 ? '' : undefined}>
          {restored ? `Health +${amount} 적용` : `소환수에 피해 ${amount} 적용`}
        </button>
      </>}
    </section>
  );
}

/** Damage a non-attack action deals to a Minion after its type's reactions (no Armor without a Hit Location), ready to apply. */
export function MinionActionDamage({ minionId, amount, type, magical }: { minionId: string; amount: number; type: DamageType; magical: boolean }) {
  const roster = usePlayMinions();
  const minion = roster.minions.find(({ id }) => id === minionId);
  if (!minion) return null;
  const result = minionActionDamage(minion.creature, amount, type, magical);
  const reactions = listedDamageReactions(type, magical, creatureDefenses(minion.creature));
  const reacts = reactions.vulnerable || reactions.resistant || reactions.restored;
  return <PlayDraftScope name={`minion-hit-${amount}-${type}`}>
    {reacts && <p className="damage-note"><span lang="en">{minion.label}</span> · {type} {damageReactionText(reactions)} → {result.amount}</p>}
    <MinionDamageApply minionId={minionId} amount={result.amount} restored={result.restored} quiet />
  </PlayDraftScope>;
}
