import type { RollResult } from '../../lib/dice';
import {
  forgivingColumns, forgivingLossCount, forgivingLossTotal, forgivingLostNames, forgivingRecord, toggleForgivingLoss,
  type ForgivingLosses,
} from '../../lib/forgiving-death';
import { CHARACTER_LOG_SLOT, usePlayCharacter, type PlayCharacter } from '../../lib/play-character';
import { PlayDraftScope, usePlayDraft, usePlayDraftState, usePlayRoll } from '../../lib/play-draft';
import type { PaperChange } from '../../lib/play-inventory';
import { playAction } from '../../lib/play-roll-history';
import { XRef } from '../bits';
import { PhysicalDiceRoll } from '../PhysicalDiceRoll';
import '../../styles/play-forgiving-death.css';

/** What Forgiving Death changed, so the death card can show it and take it back. */
export type ForgivenDeath = { text: string; lineId: string; character: PlayCharacter; inCombat: boolean };

const NO_LOSSES: ForgivingLosses = {};
const cap = (value: number, max: number | undefined) => max === undefined ? value : Math.min(value, max);

/** The optional Forgiving Death rule (Core p.87), offered on the death card in place of starting a new survivor. */
export function PlayForgivingDeath({ onForgiven }: { onForgiven: (done: ForgivenDeath) => void }) {
  return <PlayDraftScope name="forgiving-death"><ForgivingDeathForm onForgiven={onForgiven} /></PlayDraftScope>;
}

function ForgivingDeathForm({ onForgiven }: { onForgiven: (done: ForgivenDeath) => void }) {
  const pc = usePlayCharacter();
  const play = usePlayDraft();
  const commit = usePlayRoll();
  const [sanityRoll, setSanityRoll] = usePlayDraftState<RollResult | null>('forgiving-sanity', null);
  const [healthRoll, setHealthRoll] = usePlayDraftState<RollResult | null>('forgiving-health', null);
  const [losses, setLosses] = usePlayDraftState<ForgivingLosses>('forgiving-losses', NO_LOSSES);
  if (!pc || !play) return null;
  const { character } = pc;
  const columns = forgivingColumns(character);
  const needed = forgivingLossCount(character);
  const chosen = forgivingLossTotal(losses);
  const { health, healthMax, toughnessMax } = pc.vitals;
  const nextSanity = sanityRoll && pc.sanity !== undefined ? cap(pc.sanity + sanityRoll.total, pc.sanityMax) : undefined;
  const nextHealth = healthRoll && health !== undefined ? cap(health + healthRoll.total, healthMax) : undefined;
  const ready = !!sanityRoll && !!healthRoll && chosen === needed;
  // An enemy that killed the survivor loses interest and leaves: the fight is over and the room is clear.
  const battles = play.slots.battles as Record<string, { primaryId?: string | null; outcome?: string | null }> | undefined;
  const battle = battles?.[typeof play.slots.combat === 'string' ? play.slots.combat : 'place'];
  const inCombat = !!battle?.primaryId && !battle.outcome;

  const apply = () => {
    if (!sanityRoll || !healthRoll || !ready) return;
    const lost = forgivingLostNames(character, losses);
    const text = ['관대한 죽음 (선택 규칙)',
      nextSanity !== undefined ? `Sanity ${nextSanity}까지 회복 (2D6 ${sanityRoll.total})` : `Sanity 2D6 ${sanityRoll.total} 회복`,
      nextHealth !== undefined ? `Health ${nextHealth}까지 회복 (2D6 ${healthRoll.total})` : `Health 2D6 ${healthRoll.total} 회복`,
      toughnessMax !== undefined ? `Toughness 전부 회복 (${toughnessMax})` : 'Toughness 전부 회복',
      ...(lost.length ? [`잃은 Mastery 능력 ${lost.join(', ')}`] : []),
    ].join(' · ');
    const lineId = `forgiving-${crypto.randomUUID()}`;
    commit(() => {
      pc.update(forgivingRecord(character, losses));
      if (nextSanity !== undefined) pc.setScore('sanity', nextSanity);
      if (nextHealth !== undefined) pc.setVital('health', nextHealth);
      if (toughnessMax !== undefined) pc.setVital('toughness', toughnessMax);
      play.write(play.generation, CHARACTER_LOG_SLOT, (previous: PaperChange[]) => [...previous, { id: lineId, text }], []);
      setSanityRoll(null);
      setHealthRoll(null);
      setLosses(NO_LOSSES);
    }, playAction('관대한 죽음'));
    onForgiven({ text, lineId, character, inCombat });
  };

  return (
    <section className="forgiving-death" aria-label="관대한 죽음">
      <p>죽는 대신 Sanity 2D6과 Health 2D6을 회복하고 Toughness를 전부 채웁니다.
        {needed > 0 ? ` 대가로 Mastery 능력 ${needed}개를 잃고, 그 능력에 쓴 Ability Point는 돌아오지 않습니다.` : ''}</p>
      <PhysicalDiceRoll label="관대한 죽음 Sanity" dice="2D6" value={sanityRoll ?? undefined} onValue={setSanityRoll}
        resultText={(roll) => pc.sanity === undefined ? `Sanity +${roll.total}`
          : `Sanity ${pc.sanity} → ${cap(pc.sanity + roll.total, pc.sanityMax)}`} />
      <PhysicalDiceRoll label="관대한 죽음 Health" dice="2D6" value={healthRoll ?? undefined} onValue={setHealthRoll}
        resultText={(roll) => health === undefined ? `Health +${roll.total}` : `Health ${health} → ${cap(health + roll.total, healthMax)}`} />
      <p className="forgiving-death-toughness">Toughness {toughnessMax === undefined ? '전부 회복' : `${pc.vitals.toughness ?? 0} → ${toughnessMax}`}</p>
      {needed > 0 ? <fieldset className="forgiving-death-losses">
        <legend>잃을 Mastery 능력 · {chosen}/{needed}</legend>
        {columns.map((column) => <div key={column.id} className="forgiving-death-column">
          <span className="forgiving-death-mastery"><span lang="en">{column.name}</span>{column.amulet ? ' · Amulet' : ''}</span>
          <div className="forgiving-death-chips" role="group" aria-label={`${column.name} · 잃을 능력`}>
            {column.abilities.map(({ tier, name }) => {
              const pressed = tier > column.tier - (losses[column.id] ?? 0);
              const next = toggleForgivingLoss(losses, column, tier);
              return <button key={tier} type="button" aria-pressed={pressed} disabled={!pressed && forgivingLossTotal(next) > needed}
                onClick={() => setLosses(next)}><span lang="en">{name}</span> <span className="forgiving-death-tier">Tier {tier}</span></button>;
            })}
          </div>
        </div>)}
        <p className="forgiving-death-note">능력은 Tier 순서로 기록되므로 낮은 Tier를 고르면 그 위 Tier도 함께 잃습니다. Tier 1은 남습니다.</p>
      </fieldset> : <p className="forgiving-death-note">Mastery마다 능력 1개는 남겨야 해서 잃을 능력이 없습니다.</p>}
      <div className="forgiving-death-actions">
        <button type="button" className="btn" disabled={!ready} onClick={apply}>관대한 죽음 적용</button>
        {!ready && <span className="forgiving-death-note">남은 것: {[!sanityRoll && 'Sanity 2D6', !healthRoll && 'Health 2D6',
          chosen !== needed && `잃을 능력 ${needed - chosen}개`].filter(Boolean).join(', ')}</span>}
      </div>
      <XRef id="forgiving-death">선택 규칙: 관대한 죽음</XRef>
    </section>
  );
}
