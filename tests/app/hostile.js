// A hostile world: the far ends of the time zones at New Year's Eve, a phone whose storage refuses to save,
// a film database that is slow or down, and posters that never come. The app must keep working and stay honest.
const { chromium, webkit } = require('playwright'); const { world, A, B } = require('../lib/world'); const { BASE } = require('../lib/paths');
const wait = ms => new Promise(r => setTimeout(r, ms));
const PHONE = { viewport: { width: 390, height: 844 }, ctx: { hasTouch: true } };

(async () => {
  let fails = 0;
  const only = process.argv[2];
  for (const [ename, eng] of [['chromium', chromium], ['webkit', webkit]]) {
    if (only && only !== ename) continue;
    const b = await eng.launch(); const res = [];
    const ok = (c, msg) => { res.push((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; return c; };
    const skipGreet = async p => { if (await p.$('.greet')) { await p.mouse.click(10, 10); await wait(500); } };
    const errors = [];

    // ---- 1. late on New Year's Eve at both ends of the world: "watched today" is today where you are, and shows as that day
    for (const tz of ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'America/Los_Angeles', 'Africa/Cairo']) {
      const m = world();
      const p = await m.page(b, A, { ...PHONE, ctx: { ...PHONE.ctx, timezoneId: tz } });
      /* 23:50 on 31 December where the phone is */
      const guess = Date.UTC(2026, 11, 31, 23, 50), seen = new Date(new Date(guess).toLocaleString('en-US', { timeZone: tz }) + ' UTC').getTime();
      await p.clock.install({ time: new Date(guess - (seen - guess)) });
      await p.goto(BASE + '#/film/976893', { waitUntil: 'domcontentloaded' }); await wait(1500); await skipGreet(p);
      const local = await p.evaluate(() => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours()].join('-'); });
      await p.click('[data-status="watched"]'); await wait(1200);
      const row = m.db.movies.find(r => r.tmdb_id === 976893);
      const want = await p.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
      ok(row.watched_on === want, `${tz} at ${local}: watched on ${row.watched_on}, the phone's own day ${want}`);
      const shown = await p.$eval('#view-film', e => e.innerText);
      const [y, mo, d] = want.split('-').map(Number);
      const label = new Date(y, mo - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
      ok(shown.toLowerCase().includes(label.toLowerCase()), `${tz}: the page says ${label}`);
      await p.evaluate(() => { location.hash = '#/us'; }); await wait(1200);
      ok(await p.$('#view-us:not([hidden])') !== null, `${tz}: the Us page opens on the last day of the year`);
      errors.push(...p.errors); await p.ctx.close();
    }

    // ---- 2. a phone whose storage is full: saving to it fails, the app goes on
    {
      const m = world();
      const p = await m.page(b, A, PHONE);
      await p.addInitScript(() => {
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) { if (/auth-token|seeded/.test(k)) return set.call(this, k, v); throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); };
      });
      await p.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(1000); await skipGreet(p);
      ok(await p.$('#grid a.ticket') !== null, 'full storage: the shelves come up');
      await p.click('#grid a.ticket'); await wait(900);
      ok(await p.$('#view-film:not([hidden]) h1') !== null, 'full storage: a film opens');
      await p.evaluate(() => { location.hash = '#/note/bc3b399f-019b-434b-849c-2286a7f193c1'; }); await wait(900);
      await p.click('.note-page textarea'); await p.keyboard.press('End'); await p.keyboard.type(' typed on a full phone'); await p.evaluate(() => document.activeElement.blur()); await wait(1800);
      ok(m.db.notes.some(n => (n.body || '').includes('typed on a full phone')), 'full storage: typing still reaches the server');
      await p.evaluate(() => { location.hash = '#/film/976893'; }); await wait(900); await p.click('[data-status="watched"]'); await wait(1200);
      ok(m.db.movies.find(r => r.tmdb_id === 976893).status === 'watched', 'full storage: a change still reaches the server');
      errors.push(...p.errors); await p.ctx.close();
    }

    // ---- 3. the film database slow, then down: search says so, adding fails plainly, the shelves stay
    {
      const m = world(); const p = await m.page(b, A, PHONE);
      let mode = 'slow';
      await p.route(/api\.themoviedb\.org/, async r => { if (mode === 'down') return r.abort('connectionrefused'); await wait(5000); return r.continue(); });
      await p.goto(BASE + '#/', { waitUntil: 'domcontentloaded' }); await wait(1500); await skipGreet(p);
      await p.fill('#q', 'amelie'); await wait(1200);
      ok((await p.$eval('#results', x => x.innerText)).includes('Searching'), 'slow film database: the search says it is searching');
      await p.waitForSelector('#results [data-add]', { timeout: 20000 }).catch(() => {});
      ok(await p.$('#results [data-add]') !== null, 'slow film database: the results come when it answers');
      mode = 'down';
      await p.click('#results [data-add]'); await wait(2500);
      const toast = await p.evaluate(() => document.querySelector('.toast')?.textContent || '');
      ok(/could not add/i.test(toast), 'film database down: adding says it could not (' + toast + ')');
      await p.fill('#q', 'whiplash'); await wait(2500);
      const t = await p.$eval('#results', x => x.innerText);
      ok(/no connection|could not|failed|error/i.test(t) && !/Searching/.test(t), 'film database down: search says so, not "Searching" for ever (' + t.replace(/\s+/g, ' ').slice(0, 80) + ')');
      await p.fill('#q', ''); ok(await p.$('#grid a.ticket') !== null, 'film database down: the shelves stay');
      errors.push(...p.errors.filter(e => !/Failed to load resource|ERR_CONNECTION_REFUSED/.test(e))); await p.ctx.close();
    }

    // ---- 4. posters and covers that never come: the cards keep their place with the title on them
    {
      const m = world(); const p = await m.page(b, A, PHONE);
      await p.route(/image\.tmdb\.org|covers\.openlibrary\.org/, r => r.abort('connectionrefused'));
      await p.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(1500); await skipGreet(p);
      const cards = await p.$$eval('#grid a.ticket', l => l.map(a => { const art = a.querySelector('.art'), r = art.getBoundingClientRect(); return { h: Math.round(r.height), text: art.innerText.trim().length, img: !!art.querySelector('img:not([hidden])') }; }));
      ok(cards.length > 0 && cards.every(c => c.h > 100 && c.text > 0), 'no posters: every card keeps its shape and shows its title ' + JSON.stringify(cards.slice(0, 3)));
      await p.click('#grid a.ticket'); await wait(1000);
      ok(await p.$eval('#view-film', e => e.innerText.length > 100), 'no posters: a film page still reads');
      errors.push(...p.errors.filter(e => !/Failed to load resource|ERR_CONNECTION_REFUSED/.test(e))); await p.ctx.close();
    }

    ok(errors.length === 0, 'no page errors ' + errors.join(' | '));
    console.log('--', ename); console.log(res.join('\n'));
    await b.close();
  }
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
