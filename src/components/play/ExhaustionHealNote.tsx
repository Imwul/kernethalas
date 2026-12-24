import { usePlayCharacter } from '../../lib/play-character';
import { XRef } from '../bits';

/** Exhaustion 11+ halves every Wounds recovery (p.90; halves round up, p.70). `applied`: the tool halves the amount by itself. */
export function ExhaustionHealNote({ applied = false }: { applied?: boolean }) {
  const pc = usePlayCharacter();
  if (!pc?.halfHealing) return null;
  return <p className="perk-note exhaustion-heal-note">Exhaustion {pc.exhaustion} · Wounds 회복량 절반(올림){applied && ' 자동 적용'} <XRef id="exhaustion">규칙</XRef></p>;
}
