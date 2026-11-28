import { useContext, useState } from 'react';
import { splitPcDamage } from '../../lib/damage';
import { itemUses, type ItemOutcome, type ItemUse, type TimedItemEffect } from '../../lib/item-use';
import { CHARACTER_LOG_SLOT, usePlayCharacter, type PlayCharacter } from '../../lib/play-character';
import { usePlayDraft, usePlayDraftState, usePlayRoll } from '../../lib/play-draft';
import { usePlayOngoingEffects } from '../../lib/play-effects';
import { GearEffectContext, useCarriedGear } from '../../lib/play-gear-effects';
import { useItemEffects } from '../../lib/play-item-effects';
import type { GearItem, PaperChange } from '../../lib/play-inventory';
import { playAction } from '../../lib/play-roll-history';
import { GROWTH_SKILLS } from '../../lib/skill-growth';
import { ChoiceButtons } from '../ChoiceButtons';
import { PhysicalDiceRoll } from '../PhysicalDiceRoll';
import { PhysicalSkillRoll, skillCheckSucceeded } from '../PhysicalSkillRoll';
import '../../styles/play-item-use.css';

type Draft = { rolls: Record<string, number>; passed?: boolean; skill?: string };
const EMPTY: Draft = { rolls: {} };
const SKILLS = [...GROWTH_SKILLS, 'Endurance', 'Resolve', 'Spellward', 'Parry'];

/** Writes paper lines into this place's character record, which the desk reads for Health, Aether, Sanity, XP and Exhaustion. */
function useCharacterLog() {
  const play = usePlayDraft();
  return (lines: string[]) => {
    if (!play || !lines.length) return;
    play.write(play.generation, CHARACTER_LOG_SLOT, (previous: PaperChange[]) =>
      [...previous, ...lines.map((text) => ({ id: `item-${crypto.randomUUID()}`, text }))], []);
  };
}

function damageLine(amount: number, type: string, source: string, toughness: number | undefined) {
  const { toughnessLoss, healthLoss } = splitPcDamage(amount, Math.max(0, toughness ?? 0), toughness === undefined);
  return `Toughness −${toughnessLoss} · Health −${healthLoss} (${source} · ${type} ${amount})`;
}

/** Using ledger items: potions, Fragments, Relics and magic item abilities, with every effect the app can apply done for you. */
export function PlayItemUse() {
  const items = useCarriedGear();
  const uses = (items ?? []).flatMap((item) => itemUses(item).map((use) => ({ item, use })));
  const [open, setOpen] = usePlayDraftState<string | null>('item-use-open', null);
  const effects = useItemEffects();
  if (!items) return null;
  return (
    <section className="play-item-use" aria-label="아이템 사용">
      <h3>아이템 사용</h3>
      {uses.length ? <ul className="play-item-list">
        {uses.map(({ item, use }) => <li key={use.key}>
          <div className="play-item-row">
            <span className="play-item-name">{use.title}</span>
            <span className="play-item-summary">{use.summary}{use.per && !/당 1회/.test(use.summary) && ` · ${use.per === 'camp' ? '캠프' : '휴식'}당 1회`}</span>
            <button type="button" className="btn ghost" aria-expanded={open === use.key}
              onClick={() => setOpen(open === use.key ? null : use.key)}>{open === use.key ? '닫기' : '사용'}</button>
          </div>
          {open === use.key && <ItemUseForm key={use.key} item={item} use={use} onDone={() => setOpen(null)} />}
        </li>)}
      </ul> : <p className="play-item-note">장부에 쓸 수 있는 물약·파편·유물·마법 아이템 능력이 없습니다.</p>}
      {effects.active.length > 0 && <ActiveItemEffects />}
    </section>
  );
}

function ItemUseForm({ item, use, onDone }: { item: GearItem; use: ItemUse; onDone: () => void }) {
  const pc = usePlayCharacter();
  const commit = usePlayRoll();
  const log = useCharacterLog();
  const ongoing = usePlayOngoingEffects();
  const effects = useItemEffects();
  const postEffect = useContext(GearEffectContext);
  const [draft, setDraft] = usePlayDraftState<Draft>(`item-use:${use.key}`, EMPTY);
  const abilityId = `item:${use.key}`;
  const spent = use.per && ongoing.current.abilities.some(({ id, used }) => id === abilityId && !!used);
  const rolled = (use.dice ?? []).every(({ id }) => draft.rolls[id] !== undefined);
  const checked = !use.check || draft.passed !== undefined;
  const chosen = !use.chooseSkill || !!draft.skill;
  const ready = rolled && checked && chosen && !spent;
  const result: ItemOutcome | null = ready ? use.outcome(draft.rolls, { passed: draft.passed, skill: draft.skill }) : null;
  const tough = pc?.vitals.toughness === undefined ? undefined : pc.vitals.toughness + (pc.vitals.tempToughness ?? 0);
  const preview = result ? [
    ...result.lines,
    ...(result.damage ? [damageLine(result.damage.amount, result.damage.type, use.title, tough)] : []),
    ...(result.skills ? Object.entries(result.skills).map(([skill, value]) => `${skill} +${value} (시트 반영)`) : []),
    ...(result.timed ? [`지속 효과 · ${result.timed.note}${result.timed.places ? ` · ${result.timed.places === 1 ? '이 장소' : `${result.timed.places}개 장소`}` : result.timed.untilCamp ? '' : ' · 영구'}`] : []),
  ] : [];

  const apply = () => {
    if (!result || !pc) return;
    commit(() => {
      log([...result.lines, ...(result.damage ? [damageLine(result.damage.amount, result.damage.type, use.title, tough)] : []),
        ...result.notes.map((note) => `${use.title} · ${note}`)]);
      const raise = result.maxRaise;
      if (raise?.health || raise?.aether || raise?.sanity || result.temp || result.abilityPoints) {
        const vitals = { ...pc.character.vitals };
        const add = (field: keyof NonNullable<PlayCharacter['vitals']>, amount = 0) => {
          if (amount && vitals[field] !== undefined) vitals[field] = (vitals[field] ?? 0) + amount;
        };
        add('healthMax', raise?.health); add('health', raise?.health);
        add('aetherMax', raise?.aether); add('aether', raise?.aether);
        if (result.temp?.toughness) vitals.tempToughness = (vitals.tempToughness ?? 0) + result.temp.toughness;
        if (result.temp?.sanity) vitals.tempSanity = (vitals.tempSanity ?? 0) + result.temp.sanity;
        const sanity = raise?.sanity && pc.character.sanityMax !== undefined
          ? { sanityMax: pc.character.sanityMax + raise.sanity, ...(pc.character.sanity !== undefined ? { sanity: pc.character.sanity + raise.sanity } : {}) } : {};
        pc.update({ vitals, ...sanity, ...(result.abilityPoints ? { bonusPoints: (pc.character.bonusPoints ?? 0) + result.abilityPoints } : {}) });
      }
      for (const [skill, value] of Object.entries(result.skills ?? {})) {
        const current = Number(pc.skill(skill));
        if (pc.skill(skill) && Number.isFinite(current)) pc.setSkill(skill, current + value);
      }
      if (result.removeConditions?.length) ongoing.removeConditions(result.removeConditions);
      if (result.addCondition) ongoing.addCondition(result.addCondition.id, result.addCondition.level);
      if (result.timed) {
        const { places, ...rest } = result.timed;
        const effect: TimedItemEffect = { ...rest, id: crypto.randomUUID(), name: item.name.split(' · ')[0], startPlace: effects.place,
          ...(places ? { untilPlace: effects.place + places - 1 } : {}) };
        effects.add(effect);
      }
      if (use.per) ongoing.trackAbility({ id: abilityId, name: use.title, used: use.per });
    }, playAction(`${use.title} 사용`));
    // The ledger loses the used item right away.
    if (use.consumes) void postEffect?.({ kind: 'count', name: item.name, amount: -1 }, `${use.title} · 1개 사용`);
    setDraft(EMPTY);
    onDone();
  };

  return (
    <div className="play-item-form">
      {spent && <p className="play-item-note">이번 {use.per === 'camp' ? '야영' : '휴식'} 주기에 이미 썼습니다.</p>}
      {(use.dice ?? []).map(({ id, dice, label }) => <PhysicalDiceRoll key={id} label={`${use.title} · ${label}`} dice={dice}
        onValue={(value) => setDraft((previous) => ({ ...previous, rolls: { ...previous.rolls, [id]: value.total } }))}
        resultText={(value) => `${label} ${value.total}`} />)}
      {use.check && <PhysicalSkillRoll label={use.check.label} skill={use.check.skill} slot={`item-check:${use.key}`}
        onResult={(check) => setDraft((previous) => ({ ...previous, passed: skillCheckSucceeded(check) }))} />}
      {use.chooseSkill && <ChoiceButtons label="+50을 받을 Skill" value={draft.skill ?? null}
        onChange={(skill) => setDraft((previous) => ({ ...previous, skill }))} options={SKILLS.map((skill) => ({ value: skill, label: skill }))} />}
      {result && <ul className="play-item-preview" aria-label="사용 결과">
        {preview.map((line) => <li key={line}>{line}</li>)}
        {result.notes.map((note) => <li key={note} className="play-item-note">{note}</li>)}
      </ul>}
      <button type="button" className="btn primary" disabled={!result} onClick={apply}>
        {use.consumes ? '사용하고 장부에서 1개 빼기' : '사용 기록'}
      </button>
    </div>
  );
}

/** Effects that are still running: remaining places, the bandage's per-place lines, healing per round, damage on leaving. */
function ActiveItemEffects() {
  const pc = usePlayCharacter();
  const commit = usePlayRoll();
  const log = useCharacterLog();
  const effects = useItemEffects();
  const [exitRoll, setExitRoll] = useState<Record<string, number>>({});
  const tough = pc?.vitals.toughness === undefined ? undefined : pc.vitals.toughness + (pc.vitals.tempToughness ?? 0);
  return (
    <section className="play-item-effects" aria-label="지속 중인 아이템 효과">
      <h4>지속 중인 효과</h4>
      <ul>
        {effects.active.map((effect) => {
          const left = effect.untilPlace === undefined ? (effect.untilCamp ? '다음 야영까지' : '영구')
            : effect.untilPlace === effects.place ? '이 장소까지' : `${effect.untilPlace - effects.place + 1}개 장소 남음`;
          const leaving = effect.exitDamage && effects.place > effect.startPlace;
          return <li key={effect.id}>
            <div className="play-item-row">
              <span className="play-item-name">{effect.name}</span>
              <span className="play-item-summary">{effect.note} · {left}</span>
              <button type="button" className="btn ghost" onClick={() => commit(() => effects.remove(effect.id), playAction(`${effect.name} 효과 끝`))}>끝내기</button>
            </div>
            {!!effect.regen && <button type="button" className="btn ghost" onClick={() => commit(() => {
              log([`Health +1 (${effect.name} · 라운드 회복)`]);
              if (effect.regen! <= 1) effects.remove(effect.id);
              else effects.patch(effect.id, { regen: effect.regen! - 1 });
            }, playAction(`${effect.name} 라운드 회복`))}>라운드 회복 +1 · 남은 {effect.regen}</button>}
            {leaving && effect.exitDamage && <div className="play-item-form">
              <PhysicalDiceRoll label={`${effect.name} · 방을 나감`} dice={effect.exitDamage.dice}
                onValue={(value) => setExitRoll((previous) => ({ ...previous, [effect.id]: value.total }))}
                resultText={(value) => `${effect.exitDamage!.type} ${value.total}`} />
              <button type="button" className="btn primary" disabled={exitRoll[effect.id] === undefined} onClick={() => commit(() => {
                log([damageLine(exitRoll[effect.id], effect.exitDamage!.type, effect.name, tough)]);
                effects.remove(effect.id);
              }, playAction(`${effect.name} 피해`))}>피해 기록</button>
            </div>}
          </li>;
        })}
      </ul>
    </section>
  );
}
