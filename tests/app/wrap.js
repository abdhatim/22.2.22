// Our year wrapped, in Chromium and WebKit, light and dark.
const { chromium, webkit } = require('playwright'); const { world, A, B } = require('../lib/world'); const { BASE, FIXTURES, ROOT, TMDB_KEY, shots: shotsDir } = require('../lib/paths');
const wait = ms => new Promise(r => setTimeout(r, ms));
const shots = shotsDir('wrap');
(async () => {
  let fails = 0;
  for (const [ename, eng] of [['chromium', chromium], ['webkit', webkit]]) {
    const b = await eng.launch(); const res = []; const errs = [];
    const ok = (c, msg) => { res.push((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
    const m = world();
    m.db.profiles.find(p => p.user_id === A).pronoun = 'he';
    for (const mv of m.db.movies) mv.added_by = A;
    m.db.movies.find(x => x.tmdb_id === 843).added_by = B;
    m.db.reviews.push({ tmdb_id: 843, user_id: B, user_name: 'Lina', stars: 3, review: null, updated_at: '2026-12-03T18:00:00Z' });
    m.db.memories.push({ kind: 'film', item_id: '666277', how: 'cinema', note: 'x', photo: null, updated_by: B, updated_at: '2026-12-03T18:00:00Z' });
    m.db.movies.push({ ...JSON.parse(JSON.stringify(m.db.movies[0])), tmdb_id: 111, status: 'watched', watched_on: '2025-06-01', created_at: '2025-05-01T10:00:00Z', details: { ...m.db.movies[0].details, title: 'Old One', runtime: 90 } });
    const dates = m.db.movies.filter(x => x.status === 'watched').map(x => x.watched_on);
    for (const dark of [false, true]) {
      const pa = await m.page(b, A, { dark }); pa.on('pageerror', e => errs.push(e.message));
      await pa.goto(BASE + '#/us', { waitUntil: 'networkidle' }); await wait(900);
      if (await pa.$('.greet')) { await pa.click('.greet'); await wait(500); }
      if (!dark) {
        ok(await pa.$('#wrap-go') !== null, 'Us has Our year');
        ok(await pa.$eval('#wrap-go', e => e.dataset.year === '2026' && e.textContent.includes('Our year so far')), 'the newest year first, so far');
        ok(await pa.$eval('.wrap-more', e => e.textContent.trim() === '2025'), 'last year is there too');
      }
      await pa.click('#wrap-go'); await wait(600);
      const n = await pa.$$eval('.w-bar i', x => x.length);
      if (!dark) { ok(n >= 6, 'several cards: ' + n + ' (dates ' + dates.join(',') + ')'); ok(await pa.evaluate(() => getComputedStyle(document.body).overflow === 'hidden'), 'the page behind stays still'); }
      const seen = [];
      for (let k = 0; k < n; k++) {
        seen.push(await pa.$eval('.w-stage', e => e.className.replace('w-stage ', '') + ':' + (e.querySelector('.w-kick') || {}).textContent));
        await pa.screenshot({ path: `${shots}${ename}${dark ? '-dark' : ''}-${k}.png` });
        if (k < n - 1) { await pa.mouse.click(330, 420); await wait(450); }
      }
      if (!dark) {
        ok(seen.some(s => s.includes('Films')) && seen.some(s => s.includes('Our favourite')) && seen.some(s => s.includes('Who picked')) && seen.some(s => s.includes('Memories')), 'the cards: ' + seen.join(' | '));
        await pa.mouse.click(330, 420); await wait(300);
        ok(await pa.$eval('.w-bar i:last-child', e => e.classList.contains('now')), 'tapping past the end stays on the last card');
        await pa.mouse.click(40, 420); await wait(400);
        ok(await pa.$eval('.w-bar i:nth-last-child(2)', e => e.classList.contains('now')), 'tapping the left side goes back');
        await pa.keyboard.press('ArrowRight'); await wait(300);
        ok(await pa.$('.w-close') !== null, 'the last card has Close');
        await pa.click('.w-close'); await wait(500);
        ok(await pa.$('.wrap') === null && await pa.evaluate(() => getComputedStyle(document.body).overflow !== 'hidden'), 'Close closes it');
        // 2025, and Escape
        await pa.click('.wrap-more [data-year="2025"]'); await wait(500);
        ok(await pa.$eval('.w-year', e => e.textContent === '2025') && await pa.$eval('.w-kick', e => e.textContent === 'Our year'), '2025 opens, not "so far"');
        await pa.keyboard.press('ArrowRight'); await wait(300);
        ok(await pa.$eval('.w-big', e => e.textContent === '1'), '2025: one film');
        await pa.keyboard.press('Escape'); await wait(400);
        ok(await pa.$('.wrap') === null, 'Escape closes it');
        // the counts match
        await pa.click('#wrap-go'); await wait(400); await pa.keyboard.press('ArrowRight'); await wait(300);
        const want = dates.filter(d => String(d).startsWith('2026')).length;
        ok(await pa.$eval('.w-big', e => Number(e.textContent)) === want, '2026 films: ' + want);
        await pa.keyboard.press('Escape'); await wait(300);
        await pa.setViewportSize({ width: 320, height: 568 }); await wait(200);
        await pa.click('#wrap-go'); await wait(400);
        let over = [];
        for (let k = 0; k < n; k++) { over.push(await pa.$eval('.w-slide', e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1 && e.scrollWidth <= e.clientWidth + 1; })); await pa.screenshot({ path: `${shots}${ename}-320-${k}.png` }); await pa.keyboard.press('ArrowRight'); await wait(350); }
        ok(over.every(Boolean), 'every card fits a small phone: ' + over.map(x => x ? '.' : 'X').join(''));
      }
      await pa.close();
    }
    ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
    console.log(ename); res.forEach(x => { if (x.startsWith('FAIL') || process.env.V) console.log(x); });
    await b.close();
  }
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
