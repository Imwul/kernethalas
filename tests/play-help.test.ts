import { describe, expect, it } from 'vitest';
import { kindOf } from '../src/content';
import { PLAY_HELP } from '../src/content/play-help';
import { findPlayHelp, playHelpFor } from '../src/components/play/PlayHelp';
import { readDiceExpression } from '../src/components/play/PlayFreeTools';

describe('이럴 땐? questions', () => {
  it('have unique ids and point only at entries that exist', () => {
    expect(new Set(PLAY_HELP.map(({ id }) => id)).size).toBe(PLAY_HELP.length);
    const broken = PLAY_HELP.flatMap(({ id, refs }) => refs.filter((ref) => !kindOf(ref)).map((ref) => `${id} → ${ref}`));
    expect(broken).toEqual([]);
  });

  it('give every game question a rule to read further, and every stage a list of its own', () => {
    expect(PLAY_HELP.filter(({ app, refs }) => !app && refs.length === 0).map(({ id }) => id)).toEqual([]);
    for (const stage of ['explore', 'combat', 'wrapup'] as const) expect(playHelpFor(stage, 'stage').length).toBeGreaterThanOrEqual(6);
    expect(playHelpFor('explore', 'app').every(({ app }) => app)).toBe(true);
  });

  it('keep Magical wording honest and answers in full sentences', () => {
    for (const { id, a } of PLAY_HELP) {
      expect(a.trim().endsWith('.') || a.trim().endsWith('다'), id).toBe(true);
      expect(a.length, id).toBeLessThan(260);
    }
  });

  it('are found by any word of the question, answer or search words', () => {
    expect(findPlayHelp('도주').map(({ id }) => id)).toContain('flee');
    expect(findPlayHelp('횃불').map(({ id }) => id)).toContain('light-out');
    expect(findPlayHelp('양쪽 실패').map(({ id }) => id)).toContain('both-fail');
    expect(findPlayHelp('잘못 입력').map(({ id }) => id)).toContain('app-undo');
    expect(findPlayHelp('   ')).toEqual([]);
  });
});

describe('the tray and the questions agree', () => {
  it('have a question for every rule the tray can name', async () => {
    const fs = await import('node:fs' as string) as { readFileSync(path: URL, encoding: 'utf8'): string };
    const source = fs.readFileSync(new URL('../src/lib/roll-rules.ts', import.meta.url), 'utf8');
    const ids = [...new Set([...source.matchAll(/'([a-z][a-z0-9-]+)'\]/g)].map((match) => match[1]))];
    const covered = new Set(PLAY_HELP.flatMap(({ refs }) => refs));
    expect(ids.filter((id) => !covered.has(id))).toEqual([]);
  });
});

describe('free dice expressions', () => {
  it('read the usual ways of writing dice and refuse the rest', () => {
    expect(readDiceExpression('2d6 + 1')).toBe('2D6+1');
    expect(readDiceExpression('D4+D6')).toBe('D4+D6');
    expect(readDiceExpression('d100')).toBe('D100');
    expect(readDiceExpression('6')).toBeNull();
    expect(readDiceExpression('')).toBeNull();
    expect(readDiceExpression('2D')).toBeNull();
  });
});

describe('enemy Health on the desk', () => {
  it('takes each exchange once, so a corrected or undone exchange corrects the total', async () => {
    const { enemyHealthLeft } = await import('../src/lib/enemy-health');
    expect(enemyHealthLeft(6, {})).toBe(6);
    expect(enemyHealthLeft(6, { a: 3 })).toBe(3);
    expect(enemyHealthLeft(6, { a: 5 })).toBe(1);
    expect(enemyHealthLeft(6, { a: 5, b: 4 })).toBe(0);
    // Restored healing (negative) never goes past the start.
    expect(enemyHealthLeft(6, { a: 2, b: -5 })).toBe(6);
  });
});
