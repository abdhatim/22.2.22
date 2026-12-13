// The two of us as a lime and a clementine: picking a face, seals on reviews, and each page's drawing.
const { chromium, webkit } = require('playwright'); const { world, A, B } = require('../lib/world'); const { BASE, FIXTURES, ROOT, TMDB_KEY, shots: shotsDir } = require('../lib/paths');
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let fails = 0;
  for (const eng of [chromium, webkit]) {
    const b = await eng.launch(); const m = world(); const res = [];
    const ok = (c, t) => { res.push((c ? 'ok   ' : 'FAIL ') + t); if (!c) fails++; };
    const pa = await m.page(b, A, { viewport: { width: 390, height: 844 } });
    await pa.goto(BASE + '#/profile', { waitUntil: 'networkidle' }); await wait(800);
    ok(await pa.$eval('#btn-me', e => e.textContent.trim() === 'S' && !e.querySelector('img')), 'before picking, the seal shows the initial');
    ok(await pa.$eval('.searchbox', e => e.hidden && getComputedStyle(e).display === 'none'), 'no search on the profile');
    await pa.keyboard.press('/'); ok(await pa.evaluate(() => document.activeElement.id !== 'q'), 'the / key does not reach the hidden search');
    await pa.click('[data-face="lime"]'); await wait(600);
    ok(await pa.$eval('#btn-me img', e => e.src.endsWith('art/lime.webp')), 'picking the lime puts it in my seal at once');
    ok(await pa.$eval('[data-face="lime"]', e => e.getAttribute('aria-pressed') === 'true'), 'the lime button reads as chosen');
    ok(m.db.profiles.find(p => p.user_id === A).pronoun === 'he', 'it is saved to my profile');
    const pb = await m.page(b, B, { viewport: { width: 390, height: 844 } });
    await pb.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(900);
    const seals = await pb.$$eval('.review .seal img', xs => xs.map(x => x.src.split('/').pop()));
    ok(seals.includes('lime.webp') && seals.includes('clementine.webp'), 'she sees my lime on my review, and is the clementine without picking: ' + seals);
    ok(await pb.$eval('#btn-me img', e => e.src.endsWith('clementine.webp')), 'her own seal is the clementine');
    await pa.click('[data-face="clementine"]'); await wait(600);
    ok(m.db.profiles.find(p => p.user_id === A).pronoun === 'she', 'switching is saved too');
    await pa.goto(BASE + '#/books', { waitUntil: 'networkidle' }); await wait(500);
    ok(await pa.$eval('#stage', e => e.dataset.art === 'glasses' && !e.classList.contains('off')), 'books stage wears glasses');
    ok(await pa.$eval('.searchbox', e => !e.hidden), 'search is back on the lists');
    await pa.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(500);
    ok(await pa.$eval('#stage', e => e.dataset.art === 'beret'), 'films stage wears berets');
    await pa.goto(BASE + '#/shows', { waitUntil: 'networkidle' }); await wait(500);
    ok(await pa.$eval('#stage', e => e.dataset.art === 'shows'), 'shows stage holds the remote');
    await pa.goto(BASE + '#/book/OL20150260W', { waitUntil: 'networkidle' }); await wait(500);
    ok(await pa.$eval('#stage', e => e.classList.contains('off')), 'item pages have no stage');
    await pa.goto(BASE + '#/notes', { waitUntil: 'networkidle' }); await wait(500);
    ok(await pa.$eval('#stage', e => e.dataset.art === 'notes' && !e.classList.contains('off')), 'notebook stage holds the notepad');
    ok(!pa.errors.length && !pb.errors.length, 'no page errors ' + pa.errors.concat(pb.errors));
    console.log(eng.name()); console.log(res.join('\n'));
    await b.close();
  }
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
