/**
 * Screenshots of named play states on the three screens the site is made for, plus a layout check of each one.
 *
 *   npm run shots                      every fixture
 *   npm run shots -- combat-mid camp   only these
 *   npm run shots -- combat-mid --large --dark --full --out=.shots/before
 *
 * It starts its own dev server, so no build is needed. Images land in .shots/ (git-ignored: the dev server may show the
 * owner's local source text). See scripts/shot-fixtures.mjs for the state names.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { FIXTURES } from './shot-fixtures.mjs';
import { inspectLayout } from './layout-check.mjs';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.split('=')[1];
const names = args.filter((arg) => !arg.startsWith('--'));
const unknown = names.filter((name) => !FIXTURES[name]);
if (unknown.length) {
  console.error(`없는 상태: ${unknown.join(', ')}\n쓸 수 있는 상태:\n${Object.entries(FIXTURES).map(([id, { about }]) => `  ${id.padEnd(13)} ${about}`).join('\n')}`);
  process.exit(1);
}
const out = option('out') ?? '.shots';
mkdirSync(out, { recursive: true });

const SCREENS = [
  { id: '3440', width: 3440, height: 1440, touch: false },
  { id: 'ipad-land', width: 1366, height: 1024, touch: true },
  { id: 'ipad-port', width: 1024, height: 1366, touch: true },
  { id: 'phone', width: 390, height: 844, touch: true },
].filter(({ id }) => option('screen') ? id === option('screen') : id !== 'phone' || flag('phone'));

const server = option('url') ? null : await createServer({ logLevel: 'error',
  // A file saved meanwhile must not reload a page that is being photographed.
  server: { port: 5310, strictPort: false, hmr: false, watch: null } });
await server?.listen();
const base = option('url') ?? server.resolvedUrls.local[0].replace(/\/$/, '');
const browser = await chromium.launch();
let problems = 0;

/** A page that broke off under way is taken once more; a second failure is reported and the other screens go on. */
async function take(id, screen) {
  try { return await shoot(id, screen); } catch { /* taken again below */ }
  try { return await shoot(id, screen); } catch (error) {
    problems += 1;
    return `${id} · ${screen.id}\n   ✗ 찍지 못함: ${String(error).split('\n')[0].slice(0, 200)}`;
  }
}

async function shoot(id, screen) {
  const fixture = FIXTURES[id];
  const context = await browser.newContext({ viewport: { width: screen.width, height: screen.height }, hasTouch: screen.touch,
    locale: 'ko-KR', colorScheme: flag('dark') ? 'dark' : 'light' });
  const page = await context.newPage();
  // A state that cannot be reached should say so quickly.
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message.slice(0, 160)));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text().slice(0, 160)); });
  await page.addInitScript(({ seed, large }) => {
    if (large) localStorage.setItem('kn-reading-preferences-v1', JSON.stringify({ textSize: 'large', density: 'normal' }));
    if (!seed || localStorage.getItem('kn-play-room-v1')) return;
    localStorage.setItem('kn-play-room-v1', JSON.stringify({ slots: seed.slots }));
    localStorage.setItem('kn-play-gear-v1', JSON.stringify({ entries: [], items: seed.gear }));
  }, { seed: fixture.seed ?? null, large: flag('large') });
  let failed = '';
  try {
    // The dev server can be slow to answer on a busy machine; that says nothing about the state.
    await page.goto(base + (fixture.path ?? '/play'), { timeout: 40_000 });
    if (!fixture.path && fixture.seed) await page.getByRole('region', { name: '다음 행동 바로가기' }).waitFor();
    await fixture.run?.(page);
  } catch (error) { failed = String(error).split('\n')[0].slice(0, 200); }
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(350);
  const report = await page.evaluate(inspectLayout, { touch: screen.touch });
  const file = `${out}/${id}__${screen.id}${flag('large') ? '__large' : ''}${flag('dark') ? '__dark' : ''}.png`;
  await page.screenshot({ path: file, fullPage: flag('full') });
  await context.close();
  const found = Object.entries(report.problems).filter(([, list]) => list.length);
  problems += found.length + errors.length + (failed ? 1 : 0);
  return [`${id} · ${screen.id} · 높이 ${(report.height / screen.height).toFixed(1)}화면 → ${file}`,
    ...(failed ? [`   ✗ 상태를 만들지 못함: ${failed}`] : []),
    ...errors.map((error) => `   ✗ 콘솔: ${error}`),
    ...found.map(([kind, list]) => `   · ${kind} ${list.length}: ${list.slice(0, flag('all') ? 99 : 4).join(' | ')}`)].join('\n');
}

const jobs = (names.length ? names : Object.keys(FIXTURES)).flatMap((id) => SCREENS.map((screen) => [id, screen]));
// The first page warms the dev server's transforms; the rest share them.
const first = jobs.shift();
if (first) console.log(await take(...first));
await Promise.all(Array.from({ length: 5 }, async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) console.log(await take(...job));
}));
await browser.close();
await server?.close();
console.log(problems ? `\n확인할 것 ${problems}가지. 이미지를 열어 직접 보세요.` : '\n탐지된 문제 없음. 이미지를 열어 직접 보세요.');
