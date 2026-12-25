import { describe, expect, it } from 'vitest';
import { kindOf } from '../src/content';
import { ruleForRoll } from '../src/lib/roll-rules';

describe('the tray names the rule behind each roll', () => {
  it.each([
    ['방 · 통로 모양', 'explore', 'room-shape'],
    ['은신처 소모 주사위', 'explore', 'lair-check'],
    ['긴장 주사위', 'explore', 'tension-die'],
    ['짙어지는 어둠', 'explore', 'growing-darkness'],
    ['조우 판정', 'explore', 'encounter-check'],
    ['조우 표로', 'explore', 'encounter-setup'],
    ['전투 조우 — B', 'combat', 'encounter-setup'],
    ['PC Initiative', 'combat', 'initiative'],
    ['행동', 'combat', 'magical-attacks'],
    ['공격자', 'combat', 'attack-check'],
    ['명중 부위 — 인간형', 'combat', 'hit-location'],
    ['Venomous Bite 피해', 'combat', 'damage-pool'],
    ['Spellward 판정', 'combat', 'magical-attacks'],
    ['Resolve', 'combat', 'q-resolve-when'],
    ['야영 판정', 'wrapup', 'camp-check'],
    ['방 뒤지기 1회차', 'explore', 'scavenging'],
    ['다음 장소', 'journal', 'p-explore-room'],
  ])('%s → %s', (label, stage, id) => {
    expect(ruleForRoll(label, stage)).toBe(id);
  });

  it('only ever names entries that exist', async () => {
    const fs = await import('node:fs' as string) as { readFileSync(path: URL, encoding: 'utf8'): string };
    const source = fs.readFileSync(new URL('../src/lib/roll-rules.ts', import.meta.url), 'utf8');
    const ids = [...source.matchAll(/'([a-z][a-z0-9-]+)'\]/g)].map((match) => match[1]);
    expect(ids.length).toBeGreaterThan(20);
    expect(ids.filter((id) => !kindOf(id))).toEqual([]);
  });
});
