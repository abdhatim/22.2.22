// A phone's search results scrolled to the bottom, in WebKit, to see every row drawn whole: node tests/tools/search-shot.js [query]
const fs = require('fs');
const { webkit } = require('playwright'); const { world, B } = require('../lib/world'); const { serve } = require('../lib/server'); const { OUT } = require('../lib/paths');
const wait = ms => new Promise(r => setTimeout(r, ms));
const out = OUT + '/search/'; fs.mkdirSync(out, { recursive: true });
const q = process.argv[2] || 'ibrahim';
(async () => {
  const server = await serve(), base = `http://127.0.0.1:${server.address().port}/`;
  const b = await webkit.launch();
  for (const scheme of ['dark', 'light']) {
    const m = world(); const p = await m.page(b, B, { dark: scheme === 'dark', dpr: 2 });
    await p.goto(base + '#/', { waitUntil: 'networkidle' }); await wait(1200);
    if (await p.$('.greet')) { await p.mouse.click(200, 400); await wait(800); }
    await p.fill('#q', q); await p.waitForSelector('#results .r-add:not(.wait) .res', { timeout: 20000 }); await wait(1500);
    for (const [i, at] of [[0, 0], [1, 0.5], [2, 1]].entries()) {
      await p.$eval('#results', (x, f) => { x.scrollTop = (x.scrollHeight - x.clientHeight) * f; }, at[1]); await wait(500);
      await p.screenshot({ path: `${out}${scheme}-${i}.png` });
    }
    await p.ctx.close();
  }
  await b.close(); server.close();
})();
