import { useEffect } from 'react';
import { usePlayCharacter } from '../../lib/play-character';
import { usePlayDraft, usePlayDraftState, usePlayRoll } from '../../lib/play-draft';
import type { PaperChange } from '../../lib/play-inventory';
import { pcDamageSplit, pcDamageText } from '../../lib/pc-damage';
import { playAction } from '../../lib/play-roll-history';
import { XRef } from '../bits';
import { PhysicalDiceRoll } from '../PhysicalDiceRoll';
import { PhysicalSkillRoll, skillCheckSucceeded } from '../PhysicalSkillRoll';
import { CHARACTER_LOG_SLOT } from './PlayExhaustion';

/**
 * Growing Darkness 61–62: after every Sanity loss an Endurance check, and D6 Psychic damage when it fails. It counts the
 * place's own Sanity losses, so the check shows up wherever the loss was recorded.
 */
export function PlaySanityStrain() {
  const pc = usePlayCharacter();
  const play = usePlayDraft();
  const commit = usePlayRoll();
  // Losses already answered. Null until the effect is on: a loss from before it does not ask for a check.
  const [handled, setHandled] = usePlayDraftState<number | null>('strain-handled', null);
  const [failed, setFailed] = usePlayDraftState('strain-failed', false);
  const active = !!pc?.darkness.sanityStrain;
  const losses = pc?.room.steps?.filter(({ sanity }) => sanity < 0).length ?? 0;
  const settled = !active ? null : handled === null ? losses : Math.min(handled, losses);
  useEffect(() => { if (settled !== handled) setHandled(settled); }, [settled, handled, setHandled]);
  if (!pc || !play || settled === null || losses <= settled) return null;
  const log = (text: string) => play.write(play.generation, CHARACTER_LOG_SLOT, (previous: PaperChange[]) =>
    [...previous, { id: `strain-${crypto.randomUUID()}`, text }], []);
  return (
    <section className="play-alert is-danger" aria-label="Sanity 손실 뒤 Endurance">
      <p className="play-alert-title">짙어지는 어둠 61–62 · Sanity를 잃어 Endurance 판정{losses - settled > 1 ? ` · ${losses - settled}번 남음` : ''}</p>
      {failed ? <PhysicalDiceRoll label="정신의 상처" dice="D6" resultText={(result) => `Psychic 피해 ${result.total}`} onValue={(result) => {
        log(pcDamageText(`Psychic 피해 ${result.total} (짙어지는 어둠)`, pcDamageSplit(result.total, pc, 0, 'Psychic')));
        setFailed(false);
        setHandled(settled + 1);
      }} /> : <PhysicalSkillRoll key={settled} label="Endurance 판정" skill="Endurance" slot={`check-strain-${settled}`} onResult={(result) => {
        if (skillCheckSucceeded(result)) setHandled(settled + 1);
        else setFailed(true);
      }} />}
      <div className="play-character-node-actions">
        <button type="button" className="btn ghost" onClick={() => commit(() => {
          setFailed(false);
          setHandled(settled + 1);
        }, playAction('Sanity 손실 뒤 Endurance 생략'))}>종이로 처리함</button>
        <XRef id="t-growing-darkness">짙어지는 어둠 표</XRef>
      </div>
    </section>
  );
}
