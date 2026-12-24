import { creatureDefenses } from '../../content/creature-defenses';
import type { CreatureRecord } from '../../content/entries/creatures';
import { masteryCatalog } from '../../content/entries/masteries';
import { goalByName } from '../../lib/character-creation';
import { goalCounts } from '../../lib/character-progress';
import { damageReactionText, listedDamageReactions } from '../../lib/damage';
import { describeMasteryAbility } from '../../lib/mastery-play';
import { usePlayCharacter } from '../../lib/play-character';
import { usePlayDraftState } from '../../lib/play-draft';
import { usePlayOngoingEffects } from '../../lib/play-effects';
import { COMBAT_SIDE_SLOT, type CombatSide } from '../CreatureCombatCard';
import { USE_ABILITY_EVENT, type PlayAbilityRequest } from './PlayCharacter';
import { AddLingeringCondition } from './PlayLingering';
import { PlayStrip, type StripItem } from './PlayPanels';
import '../../styles/play-combat-tools.css';

type Target = { id: string; label: string; creature: CreatureRecord };

/** Personal goals that killing this enemy moves forward. */
export function EnemyGoals({ creature }: { creature: CreatureRecord }) {
  const pc = usePlayCharacter();
  if (!pc) return null;
  const gains = goalCounts({ defeated: [{ types: creature.types, overseer: creature.group === 'overseer' }], sheet: [], darkness: 0 });
  const goals = pc.goals.filter(({ name, progress }) => gains[name] && progress < (goalByName.get(name)?.target ?? 0));
  if (!goals.length) return null;
  return <ul className="play-enemy-goals" aria-label="선택한 적의 개인 목표">
    {goals.map(({ name, progress }) => <li key={name}><strong>{name} {progress}/{goalByName.get(name)?.target}</strong> · 처치 시 +{gains[name]}</li>)}
  </ul>;
}

/** Up to three learned abilities that can be used now, those this enemy is vulnerable to first. */
function AbilityShortcuts({ target, onMastery }: { target: Target; onMastery: () => void }) {
  const pc = usePlayCharacter();
  const { current } = usePlayOngoingEffects();
  if (!pc) return null;

  const { masteries = [], amulet } = pc.character;
  const learned = new Map<string, number>();
  for (const { id, tier } of [...masteries, ...(amulet ? [amulet] : [])]) {
    learned.set(id, Math.max(tier, learned.get(id) ?? 0));
  }
  const defenses = creatureDefenses(target.creature);
  const abilities = masteryCatalog.flatMap((mastery) => {
    const tier = learned.get(mastery.id) ?? 0;
    return mastery.abilities.filter((ability) => ability.tier <= tier).flatMap((ability) => {
      if (current.abilities.some(({ id, used, reserved }) => id === ability.id && (used || reserved))) return [];
      // A passive applies by itself: there is nothing to press.
      if (/패시브/.test(ability.use)) return [];
      const { roll, magical, targets } = describeMasteryAbility(ability);
      const effect = targets !== 'self' && roll?.mode === 'damage' && roll.type
        ? listedDamageReactions(roll.type, magical, defenses) : null;
      const detail = effect && (effect.vulnerable || effect.resistant || effect.restored) ? damageReactionText(effect) : '';
      return [{ ability, masteryId: mastery.id, tier, detail, priority: effect?.restored ? 2 : effect?.vulnerable ? 0 : 1 }];
    });
  }).sort((first, second) => first.priority - second.priority);
  if (!abilities.length) return null;

  return <div className="play-turn-abilities" role="group" aria-label="배운 Mastery 바로 쓰기">
    {abilities.slice(0, 3).map(({ ability, masteryId, tier, detail }) => <button className="btn ghost" type="button" key={ability.id}
      onClick={() => {
        document.dispatchEvent(new CustomEvent<PlayAbilityRequest>(USE_ABILITY_EVENT, { detail: {
          masteryId, tier, abilityId: ability.id, targetId: target.id,
        } }));
        onMastery();
      }}>
      <span lang="en">{ability.name}</span><small>{ability.use}{detail && ` · ${target.label} ${detail}`}</small>
    </button>)}
  </div>;
}

/**
 * Everything that can happen in this turn, on one row: the enemy acts, the PC attacks, or the PC does something else.
 * The chosen one opens right under the row.
 */
export function PlayTurnBar<T extends string>({ target, prefix, tool, items, onTool, onSide, masteryTool, belt, onBelt }: {
  target: Target;
  prefix: string;
  tool: T | null;
  items: StripItem<T>[];
  onTool: (tool: T | null) => void;
  /** A side was chosen: whatever is open above its roll makes room. */
  onSide: () => void;
  masteryTool: T;
  /** Kinds of items on the belt. */
  belt: number;
  onBelt?: () => void;
}) {
  const [side, setSide] = usePlayDraftState<CombatSide>(COMBAT_SIDE_SLOT, 'enemy');
  const pick = (next: CombatSide) => {
    setSide(next);
    onSide();
  };
  return <>
    <div className="play-turn-bar" role="group" aria-label="이번 턴 행동">
      <div className="seg" role="group" aria-label="공격하는 쪽">
        <button type="button" aria-pressed={side === 'enemy'} data-play-attack-side="enemy-attack" onClick={() => pick('enemy')}>
          적 행동 {target.creature.actionDice ?? 'D6'}</button>
        <button type="button" aria-pressed={side === 'pc'} data-play-attack-side="pc-attack" onClick={() => pick('pc')}>PC 공격</button>
      </div>
      <PlayStrip label="전투 진행 도구" prefix={prefix} value={tool} onChange={onTool} items={items} />
      {onBelt && <button className="toggle-btn play-turn-belt" type="button" aria-label={belt ? `벨트 확인 (${belt})` : '벨트 확인'} onClick={onBelt}>
        벨트{belt > 0 && <span className="play-strip-badge">{belt}</span>}</button>}
      <AddLingeringCondition />
    </div>
    {side === 'pc' && tool !== masteryTool && <AbilityShortcuts target={target} onMastery={() => onTool(masteryTool)} />}
  </>;
}
