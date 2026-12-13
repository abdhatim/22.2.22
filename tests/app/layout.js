// Layout at every width, both engines, light and dark; then an accessibility scan.
const { chromium, webkit } = require('playwright');
const fs = require('fs');
const { world, A } = require('../lib/world');
const { BASE, FIXTURES, ROOT, TMDB_KEY, shots: shotsDir } = require('../lib/paths');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const wait = ms => new Promise(r => setTimeout(r, ms));
const PAGES = ['#/', '#/shows', '#/books', '#/notes', '#/note/bc3b399f-019b-434b-849c-2286a7f193c1', '#/film/666277', '#/film/976893',
  '#/show/1396', '#/book/OL20150260W', '#/book/OL1599742W', '#/book/OL4321141W', '#/profile', '#/us', '#/map'];
const WIDTHS = [320, 360, 390, 430, 768, 1024, 1440];

const probe = () => {
  const W = innerWidth, out = [];
  if (document.scrollingElement.scrollWidth > W + 1) out.push(`page is ${document.scrollingElement.scrollWidth}px wide`);
  for (const el of document.querySelectorAll('main:not([hidden]) *, .masthead *, .sections *')) {
    if (el.closest('[hidden],.results,.sr-only,[aria-hidden="true"],.perforation')) continue;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    if (r.right > W + 1 || r.left < -1) { out.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} spills ${Math.round(r.left)}..${Math.round(r.right)}`); if (out.length > 3) break; }
  }
  /* the last thing on the page can scroll clear of the phone tab bar */
  const bar = document.querySelector('.sections'), last = document.querySelector('main:not([hidden]) .page-end, main:not([hidden]) .list-foot, main:not([hidden]) .note-foot, main:not([hidden]) .signout-row');
  if (bar && last && getComputedStyle(bar).position === 'fixed') {
    const gap = document.scrollingElement.scrollHeight - (last.getBoundingClientRect().bottom + scrollY);
    if (gap < bar.offsetHeight) out.push(`last row sits under the tab bar (${Math.round(gap)}px < ${bar.offsetHeight}px)`);
  }
  /* text cut off inside buttons and labels */
  for (const el of document.querySelectorAll('main:not([hidden]) button, .sections a, .tab, .label')) {
    if (el.closest('[hidden]')) continue;
    const cs = getComputedStyle(el);
    if (cs.overflow === 'hidden' && cs.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 1) { out.push(`clipped: "${el.textContent.trim().slice(0, 30)}"`); break; }
  }
  return out;
};

(async () => {
  let runs = 0, bad = 0;
  for (const engine of [chromium, webkit].filter(e => !process.argv[2] || e.name() === process.argv[2])) {   // node layout.js webkit: one browser
    const b = await engine.launch();
    for (const dark of [false, true]) for (const w of WIDTHS) {
      const m = world();
      const p = await m.page(b, A, { viewport: { width: w, height: w < 700 ? 800 : 900 }, mode: dark ? 'evening' : 'matinee' });
      for (const hash of PAGES) {
        await p.goto(BASE + hash, { waitUntil: 'networkidle' }); await wait(350);
        const issues = await p.evaluate(probe); runs++;
        if (issues.length) { bad++; console.log(`${engine.name()} ${w}${dark ? ' dark' : ''} ${hash}: ${issues.join(' | ')}`); }
      }
      if (p.errors.length) console.log('ERRORS', engine.name(), w, p.errors.join(' | '));
      await p.ctx.close();
    }
    await b.close();
  }
  console.log(`layout: ${runs} page/width/engine/mode runs, ${bad} with problems`);

  // accessibility
  const b = await chromium.launch(); let axeBad = 0, axeRuns = 0;
  for (const dark of [false, true]) for (const w of [390, 1280]) {
    const m = world(); const p = await m.page(b, A, { viewport: { width: w, height: 900 }, mode: dark ? 'evening' : 'matinee' });
    for (const hash of [...PAGES, 'AUTH']) {
      if (hash === 'AUTH') { await p.evaluate(() => localStorage.clear()); await p.goto(BASE + '#/', { waitUntil: 'networkidle' }); }
      else await p.goto(BASE + hash, { waitUntil: 'networkidle' });
      await wait(700); await p.evaluate(AXE);
      const v = await p.evaluate(async () => (await axe.run(document, { resultTypes: ['violations'] })).violations.filter(x => ['serious', 'critical'].includes(x.impact)).map(x => `${x.id}: ${x.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ')}`));
      axeRuns++; if (v.length) { axeBad++; console.log(`axe ${w}${dark ? ' dark' : ''} ${hash}: ${v.join(' | ')}`); }
    }
    await p.ctx.close();
  }
  await b.close();
  console.log(`accessibility: ${axeRuns} page/mode/width runs, ${axeBad} with serious or critical issues`);
  process.exit(bad || axeBad ? 1 : 0);
})();
