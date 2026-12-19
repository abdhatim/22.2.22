// Frames of a section switch on a phone, in WebKit, to see a flicker: node tests/tools/flicker.js [from] [to]
const fs = require('fs');
const { webkit } = require('playwright'); const { world, B } = require('../lib/world'); const { BASE, OUT } = require('../lib/paths');
const wait = ms => new Promise(r => setTimeout(r, ms));
const out = OUT + '/flicker/'; fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const [from = 'film', to = 'show'] = process.argv.slice(2);
(async () => {
  const b = await webkit.launch();
  const m = world();
  const p = await m.page(b, B);
  await p.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(1500);
  if (await p.$('.greet')) { await p.mouse.click(200, 400); await wait(800); }
  await p.click(`.sections a[data-sec="${from}"]`); await wait(1500);
  // the page's own brightness, sampled every frame from inside the page, while the switch plays
  await p.evaluate(() => { window.__f = []; const t0 = performance.now(); const tick = () => { const g = document.querySelector('#grid'), v = document.querySelector('.view:not([hidden])');
    window.__f.push([Math.round(performance.now() - t0), g ? g.children.length : -1, v ? v.id : '', document.documentElement.classList.contains('vt') ]); if (performance.now() - t0 < 900) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  const shots = [];
  const start = Date.now();
  await p.click(`.sections a[data-sec="${to}"]`, { noWaitAfter: true });
  for (let i = 0; i < 14; i++) { const t = Date.now() - start; await p.screenshot({ path: `${out}${String(i).padStart(2, '0')}-${t}ms.png` }); shots.push(t); }
  console.log('frames at', shots.join(', '), 'ms');
  await b.close();
})();
