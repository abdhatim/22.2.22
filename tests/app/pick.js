// The reaction picker: emoji centred, the + for any emoji, small phones; and no focus outline on the wrapped.
const { chromium, webkit } = require('playwright'); const { world, A, B } = require('../lib/world'); const { BASE, FIXTURES, ROOT, TMDB_KEY, shots: shotsDir } = require('../lib/paths');
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let fails = 0; const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
  for (const [n, eng] of [['chromium', chromium], ['webkit', webkit]]) {
    console.log('--', n);
    const b = await eng.launch(); const m = world();
    for (const w of [390, 320]) {
      const p = await m.page(b, A, { dpr: 3, viewport: { width: w, height: 760 } });
      await p.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(1200);
      if (await p.$('.greet')) { await p.mouse.click(200, 400); await wait(500); }
      const sel = `.review[data-ru="${B}"]`;
      await p.evaluate(s => document.querySelector(s).scrollIntoView({ block: 'center' }), sel); await wait(200);
      await p.click(`${sel} [data-react]`); await wait(400);
      ok(await p.$$eval(`${sel} .react-pick button`, x => x.length) === 7, w + ': six emoji and +');
      const r = await p.$eval(`${sel} .react-pick`, e => { const r = e.getBoundingClientRect(); return [r.left, r.right, innerWidth]; });
      ok(r[0] >= 0 && r[1] <= r[2], w + ': picker on screen ' + r.map(Math.round));
      await p.hover(`${sel} .react-pick button:nth-child(3)`); await wait(400);
      const box = await p.$eval(`${sel} .react-pick`, e => { const r = e.getBoundingClientRect(); return { x: r.x - 6, y: r.y - 6, width: r.width + 12, height: r.height + 12 }; });
      await p.screenshot({ path: `${shotsDir('pick')}${n}-${w}.png`, clip: box });
      await p.click(`${sel} [data-more]`); await wait(300);
      ok(await p.evaluate(() => document.activeElement && document.activeElement.matches('.pick-in')), w + ': + opens a focused box');
      await p.keyboard.press('ArrowLeft'); 
      await p.keyboard.type('hi'); await wait(200);
      ok(await p.$('.pick-in') !== null && !m.db.review_reactions.length, w + ': plain letters do nothing');
      await p.fill('.pick-in', 'hi 🫶🏽 x'); await wait(700);
      const row = m.db.review_reactions.find(x => x.user_id === A);
      ok(row && row.emoji === '🫶🏽', w + ': any emoji is saved: ' + (row && row.emoji));
      ok(await p.$eval(`${sel} .react-chip.mine`, e => e.textContent.includes('🫶🏽')), w + ': and shows under her review');
      await p.click(`${sel} [data-react]`); await wait(400);
      ok(await p.$eval(`${sel} .react-pick [aria-checked="true"]`, e => e.textContent === '🫶🏽'), w + ': the picker shows it as mine');
      await p.keyboard.press('Escape'); await wait(200);
      ok(await p.$('.react-pick') === null, w + ': Escape closes');
      await p.click(`${sel} .react-chip.mine`); await wait(600);
      ok(!m.db.review_reactions.some(x => x.user_id === A), w + ': tap the chip to take it back');
      ok(!p.errors.length, w + ': no errors ' + p.errors.join(' | '));
      await p.ctx.close();
    }
    // wrapped: no focus outline on open or after taps
    const p = await m.page(b, A);
    await p.goto(BASE + '#/us', { waitUntil: 'networkidle' }); await wait(1000);
    if (await p.$('.greet')) { await p.mouse.click(200, 400); await wait(500); }
    if (await p.$('#wrap-go')) {
      await p.click('#wrap-go'); await wait(600); await p.mouse.click(330, 420); await wait(400); await p.mouse.click(330, 420); await wait(400);
      const o = await p.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a); return [a.className, cs.outlineStyle, cs.outlineWidth]; });
      ok(o[1] === 'none' || o[2] === '0px', 'wrapped: no outline on ' + o.join(' '));
      await p.keyboard.press('ArrowRight'); await wait(300); await p.keyboard.press('Escape'); await wait(400);
      ok(await p.$('.wrap') === null, 'wrapped: keys still work');
    } else ok(false, 'no wrapped card');
    await b.close();
  }
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
