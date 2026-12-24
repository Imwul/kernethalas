import { describe, expect, it } from 'vitest';

// Node's file functions, untyped: the site itself has no Node types, and Vitest hands out stylesheets as empty modules.
const fs = await import('node:fs' as string) as { readdirSync(path: string): string[]; readFileSync(path: string, encoding: 'utf8'): string };
const files = fs.readdirSync('src/styles').filter((name) => name.endsWith('.css'))
  .map((name) => ({ name, css: fs.readFileSync(`src/styles/${name}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '') }));

/** Page titles that follow the window, and the few sizes set relative to the text around them. */
const ALLOWED = /^(?:clamp\([\d.]+rem, [\d.]+vw, [\d.]+rem\)|max\(var\(--t-[a-z-]+\), [\d.]+em\)|[\d.]+em|inherit)$/;
/** Text inside SVG drawings is measured in the drawing's own units, and the one hero numeral has its own size. */
const EXCEPTIONS = ['.plan-svg .edge-label', '.plan-svg .n-kind', '.plan-svg .n-title', '.plan-svg .n-en', '.room-shape-number', '.readout'];

describe('styles', () => {
  it('are all read', () => { expect(files.filter(({ css }) => css.length > 100).length).toBeGreaterThan(50); });
  it('take every font size from the nine tokens in app.css', () => {
    const loose = files.flatMap(({ name, css }) => {
      return [...css.matchAll(/(?<![\w-])font(-size)?:\s*([^;{}]+)/g)].flatMap(({ 1: long, 2: value, index }) => {
        const before = css.slice(0, index);
        const selector = before.slice(Math.max(before.lastIndexOf('}'), before.lastIndexOf('{', before.lastIndexOf('{') - 1)) + 1, before.lastIndexOf('{')).trim();
        if (EXCEPTIONS.includes(selector)) return [];
        const size = long ? value.trim() : value.match(/(?:var\(--t-[a-z-]+\)|clamp\([^)]*\)|[\d.]+(?:px|rem|em|%))(?=\s*\/|\s)/)?.[0] ?? '';
        if (!size || /^var\(--t-[a-z-]+\)$/.test(size) || ALLOWED.test(size)) return [];
        // The one root size behind 큰 글자.
        if (name === 'reading-preferences.css' && size === '112.5%') return [];
        return [`${name} ${selector}: ${value.trim()}`];
      });
    });
    expect(loose).toEqual([]);
  });
});
