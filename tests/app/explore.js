// Rough use, the way phones get used: double taps, fast switching, late answers, odd search text, broken links,
// back and forward, long unbroken words, landscape, both of you at once, and leaving a sheet open. Phone size, both engines.
const { chromium, webkit } = require('playwright'); const { world, A, B } = require('../lib/world'); const { BASE } = require('../lib/paths');
const wait = ms => new Promise(r => setTimeout(r, ms));
const PHONE = { viewport: { width: 390, height: 844 }, ctx: { hasTouch: true } };

(async () => {
  let fails = 0;
  const only = process.argv[2];
  for (const [ename, eng] of [['chromium', chromium], ['webkit', webkit]]) {
    if (only && only !== ename) continue;
    const b = await eng.launch(); const res = [];
    const ok = (c, msg) => { res.push((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
    const skipGreet = async p => { if (await p.$('.greet')) { await p.mouse.click(10, 10); await wait(500); } };
    const open = async (m, who, hash, opts = PHONE) => { const p = await m.page(b, who, opts); await p.goto(BASE + hash, { waitUntil: 'networkidle' }); await wait(900); await skipGreet(p); return p; };
    const sideways = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const errors = [];

    // ---- 1. a double tap on "+ Watched" in search adds the film once, numbered once
    {
      const m = world(); const p = await open(m, A, '#/');
      await p.fill('#q', 'amelie'); await p.waitForSelector('#results .r-add:not(.wait) [data-add][data-st="watched"]', { timeout: 20000 });
      const id = await p.$eval('#results [data-add][data-st="watched"]', x => x.dataset.add);
      await p.$eval(`#results [data-add="${id}"][data-st="watched"]`, x => { x.click(); x.click(); });
      await wait(3500);
      ok(m.db.movies.filter(r => String(r.tmdb_id) === id).length === 1, 'double tap: stored once');
      ok((await p.$$(`#grid a.ticket[href="#/film/${id}"]`)).length === 1, 'double tap: one card on the shelf');
      const nums = await p.$$eval('#grid .stub-row span', l => l.map(x => x.textContent.replace(/\D/g, '')).filter(Boolean));
      ok(new Set(nums).size === nums.length, 'double tap: no number given twice ' + nums.join(','));
      errors.push(...p.errors); await p.ctx.close();
    }

    // ---- 2. tapping through the bottom bar as fast as a thumb can lands on the last section, whole
    {
      const m = world(); const p = await open(m, A, '#/');
      const order = ['show', 'notes', 'film', 'us', 'book', 'map', 'show', 'film', 'notes', 'book'];
      for (const s of order) await p.click(`.sections a[data-sec="${s}"]`, { noWaitAfter: true, delay: 0 });
      await wait(1200);
      const st = await p.evaluate(() => ({ on: document.querySelector('.sections a.on')?.dataset.sec, hash: location.hash,
        list: !document.querySelector('#view-list').hidden, books: [...document.querySelectorAll('#grid a.ticket')].every(a => a.getAttribute('href').startsWith('#/book/')),
        cards: document.querySelectorAll('#grid a.ticket').length, others: [...document.querySelectorAll('.view')].filter(v => !v.hidden).length }));
      ok(st.on === 'book' && st.hash === '#/books' && st.list && st.books && st.cards > 0 && st.others === 1, 'fast switching: ends on Books, only Books ' + JSON.stringify(st));
      errors.push(...p.errors); await p.ctx.close();
    }

    // ---- 3. a search still on its way when you switch sections never shows up in the new one
    {
      const m = world(); const p = await open(m, A, '#/');
      await p.fill('#q', 'past'); await p.$eval('#q', q => q.blur()); await p.click('.sections a[data-sec="book"]'); await wait(2500);
      const st = await p.evaluate(() => ({ hidden: document.querySelector('#results').hidden, films: document.querySelectorAll('#results [data-kind="film"]').length }));
      ok(st.hidden || st.films === 0, 'late answer: film results never show on Books ' + JSON.stringify(st));
      await p.fill('#q', 'secret history'); await p.waitForSelector('#results .res', { timeout: 20000 }); await wait(2500);
      ok(await p.$$eval('#results [data-kind]', l => l.every(x => x.dataset.kind === 'book')), 'late answer: Books search shows only books');
      errors.push(...p.errors); await p.ctx.close();
    }

    // ---- 4. odd things typed into search: nothing breaks, and nothing typed runs
    {
      const m = world(); const p = await open(m, A, '#/');
      for (const q of ['   ', 'a'.repeat(200), 'ابراهيم', '😀🎬', '100%', '#1 & <b>me</b>', '"quoted" \'single\'', 'crash (2004', '../../etc']) {
        await p.fill('#q', q); await wait(1600);
        const st = await p.evaluate(() => ({ hidden: document.querySelector('#results').hidden, b: !!document.querySelector('#results b'), w: document.documentElement.scrollWidth - innerWidth }));
        ok((q.trim().length < 2 ? st.hidden : true) && !st.b && st.w <= 0, `odd search ${JSON.stringify(q.slice(0, 20))}: ${JSON.stringify(st)}`);
      }
      await p.fill('#q', ''); ok(await p.$eval('#results', x => x.hidden), 'odd search: emptying the box closes the results');
      errors.push(...p.errors); await p.ctx.close();
    }

    // ---- 5. broken and odd links open something sensible, never a blank page or an error
    {
      const m = world(); const p = await open(m, A, '#/');
      for (const h of ['#/film/999999999', '#/shows/nope', '#/books/', '#/film/%E0%A4%A', '#/note/missing', '#/%%%', '#/film/666277/extra', '#//', '#/profile/x']) {
        await p.evaluate(x => { location.hash = x; }, h); await wait(700);
        const st = await p.evaluate(() => ({ views: [...document.querySelectorAll('.view')].filter(v => !v.hidden).map(v => v.id), text: (document.querySelector('.view:not([hidden])') || {}).innerText?.trim().length || 0 }));
        ok(st.views.length === 1 && st.text > 0, `link ${h}: one page with something on it ${JSON.stringify(st)}`);
      }
      errors.push(...p.errors); await p.ctx.close();
    }

    // ---- 6. back and forward through the app's pages
    {
      const m = world(); const p = await open(m, A, '#/');
      await p.click('#grid a.ticket'); await wait(900); const film = await p.evaluate(() => location.hash);
      await p.click('.sections a[data-sec="notes"]'); await wait(700);
      await p.goBack(); await wait(900); ok(await p.evaluate(() => location.hash) === film && !!(await p.$('#view-film:not([hidden]) h1')), 'back: to the film');
      await p.goBack(); await wait(900); ok(await p.evaluate(() => location.hash === '#/' || location.hash === '') && !!(await p.$('#view-list:not([hidden]) #grid a.ticket')), 'back: to the list');
      await p.goForward(); await wait(900); ok(await p.evaluate(() => location.hash) === film && !!(await p.$('#view-film:not([hidden]) h1')), 'forward: to the film again');
      errors.push(...p.errors); await p.ctx.close();
    }

    // ---- 7. +1 episode tapped five times fast moves exactly five episodes, on screen and for her
    {
      const m = world(); const p = await open(m, A, '#/show/1396');
      for (let i = 0; i < 5; i++) await p.click('#s-next', { noWaitAfter: true });
      await wait(2500);
      const row = m.db.shows.find(r => String(r.tmdb_id) === '1396');
      ok(row.season === 2 && row.episode === 10, `+1 five times: S2 E10 stored (S${row.season} E${row.episode})`);
      ok((await p.$eval('#view-film', e => e.innerText)).includes('S2 E10'), '+1 five times: the page says S2 E10');
      errors.push(...p.errors); await p.ctx.close();
    }

    // ---- 8. long unbroken words in a page, a review and a reply never push the page sideways on a small phone
    {
      const m = world(); const long = 'Laaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
      m.db.notes.push({ id: 'n-long', title: long + long, body: long.repeat(8), items: Array.from({ length: 30 }, (_, i) => ({ id: 'i' + i, text: long, done: i % 3 === 0 })), updated_at: new Date().toISOString(), updated_by: B, updated_by_name: 'Lina' });
      const r = m.db.reviews.find(x => x.user_id === B && x.tmdb_id === 666277); r.review = long.repeat(4);
      m.db.review_replies.push({ id: 'r-long', kind: 'film', item_id: '666277', review_user: B, user_id: A, user_name: 'Sakr', body: long.repeat(3), created_at: new Date().toISOString() });
      const p = await open(m, A, '#/notes', { ...PHONE, viewport: { width: 320, height: 640 } });
      ok(await sideways(p) <= 0, 'long words: the notebook holds at 320');
      await p.evaluate(() => { location.hash = '#/note/n-long'; }); await wait(1200);
      ok(await sideways(p) <= 0, 'long words: the page itself holds at 320');
      await p.evaluate(() => { location.hash = '#/film/666277'; }); await wait(1200);
      ok(await sideways(p) <= 0, 'long words: a review and a reply hold at 320');
      errors.push(...p.errors); await p.ctx.close();
    }

    // ---- 9. turned sideways: nothing spills, the bar stays usable
    {
      const m = world(); const p = await open(m, A, '#/', { ...PHONE, viewport: { width: 844, height: 390 } });
      for (const h of ['#/', '#/film/666277', '#/notes', '#/note/bc3b399f-019b-434b-849c-2286a7f193c1', '#/us', '#/profile']) {
        await p.evaluate(x => { location.hash = x; }, h); await wait(900);
        ok(await sideways(p) <= 0, `landscape ${h}: no sideways scroll`);
      }
      errors.push(...p.errors); await p.ctx.close();
    }

    // ---- 10. both of you add the same film at the same moment: one film, both lists right
    {
      const m = world(); const pa = await open(m, A, '#/'), pb = await open(m, B, '#/');
      for (const p of [pa, pb]) { await p.fill('#q', 'whiplash'); }
      await Promise.all([pa, pb].map(p => p.waitForSelector('#results .r-add:not(.wait) [data-add][data-st="watchlist"]', { timeout: 20000 })));
      const id = await pa.$eval('#results [data-add][data-st="watchlist"]', x => x.dataset.add);
      await Promise.all([pa, pb].map(p => p.click(`#results [data-add="${id}"][data-st="watchlist"]`)));
      await wait(3500);
      ok(m.db.movies.filter(r => String(r.tmdb_id) === id).length === 1, 'same film at once: one row');
      for (const p of [pa, pb]) { await p.reload({ waitUntil: 'networkidle' }); await wait(900); await skipGreet(p); await p.click('#tabs [data-tab="watchlist"]'); await wait(400); }
      const counts = await Promise.all([pa, pb].map(p => p.$$eval(`a.ticket[href="#/film/${id}"]`, l => l.length)));
      ok(counts.every(c => c === 1), 'same film at once: each list shows it once ' + counts);
      errors.push(...pa.errors, ...pb.errors); await pa.ctx.close(); await pb.ctx.close();
    }

    // ---- 11. leaving with a sheet or dialog open (the phone's back swipe) never leaves the page frozen
    {
      const m = world(); const p = await open(m, A, '#/notes');
      await p.click('.sections a[data-sec="film"]'); await wait(800);
      await p.click('#btn-import'); await p.waitForSelector('#modal:not([hidden])'); await wait(300);
      await p.goBack(); await wait(900);
      const a = await p.evaluate(() => ({ still: document.documentElement.classList.contains('still'), modal: !document.querySelector('#modal').hidden, sy: (window.scrollTo(0, 400), scrollY) }));
      ok(!a.still && !a.modal && a.sy > 0, 'back with the import sheet open: it closes and the page scrolls again ' + JSON.stringify(a));
      await p.goto(BASE + '#/film/666277'); await wait(1000);
      await p.click('#f-del'); await p.waitForSelector('.ask-ov'); await p.evaluate(() => { location.hash = '#/notes'; }); await wait(900);
      const c = await p.evaluate(() => ({ still: document.documentElement.classList.contains('still'), ask: !!document.querySelector('.ask-ov') }));
      ok(!c.still && !c.ask, 'leaving with the confirm dialog open: it goes, as Cancel ' + JSON.stringify(c));
      ok(m.db.movies.some(r => r.tmdb_id === 666277), 'leaving with the confirm dialog open: nothing was removed');
      errors.push(...p.errors); await p.ctx.close();
    }

    // ---- 12. a reload in the middle of things: a half-typed notebook page and the open film come back
    {
      const m = world(); const p = await open(m, A, '#/note/bc3b399f-019b-434b-849c-2286a7f193c1');
      await p.click('.note-page textarea'); await p.keyboard.press('End'); await p.keyboard.type(' plus snacks'); await wait(1600);
      await p.reload({ waitUntil: 'networkidle' }); await wait(1200); await skipGreet(p);
      ok((await p.$eval('.note-page textarea', t => t.value)).includes('plus snacks'), 'reload: what was typed on the page is still there');
      ok(m.db.notes.some(n => (n.body || '').includes('plus snacks')), 'reload: and it was saved');
      errors.push(...p.errors); await p.ctx.close();
    }

    // ---- 13. every page, opened straight from its link on a small phone, comes up whole in light and dark
    for (const dark of [false, true]) {
      const m = world(); const p = await open(m, A, '#/', { ...PHONE, viewport: { width: 320, height: 640 }, dark });
      for (const h of ['#/', '#/shows', '#/books', '#/notes', '#/us', '#/map', '#/profile', '#/film/843', '#/show/1396', '#/book/OL1599742W', '#/note/1912c2be-97bb-4abd-a991-ce8afe659071']) {
        await p.goto(BASE + h, { waitUntil: 'networkidle' }); await wait(800); await skipGreet(p);
        const st = await p.evaluate(() => ({ w: document.documentElement.scrollWidth - innerWidth, views: [...document.querySelectorAll('.view')].filter(v => !v.hidden).length }));
        ok(st.w <= 0 && st.views === 1, `${dark ? 'dark' : 'light'} ${h} at 320: whole ${JSON.stringify(st)}`);
      }
      errors.push(...p.errors); await p.ctx.close();
    }

    // ---- 14. double taps that write: a new page, a reply, a note for her; and flipping a film's status back and forth fast
    {
      const m = world(); const p = await open(m, A, '#/notes');
      const before = await p.$$eval('.note-card', l => l.length);
      await p.$eval('[data-act="note"]', x => { x.click(); x.click(); }); await wait(900);
      await p.evaluate(() => document.activeElement && document.activeElement.blur()); await wait(200);
      await p.click('.sections a[data-sec="notes"]'); await wait(900);
      ok(await p.$$eval('.note-card', l => l.length) === before, 'double tap on New page: no empty page left behind');
      ok(m.db.notes.length === 2, 'double tap on New page: nothing stored');

      await p.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(900);
      await p.click(`.review[data-ru="${B}"] [data-reply]`); await wait(300);
      await p.fill(`.review[data-ru="${B}"] .reply-in input`, 'Same here');
      await p.$eval(`.review[data-ru="${B}"] .reply-in`, f => { f.requestSubmit(); try { f.requestSubmit(); } catch (e) {} }); await p.keyboard.press('Enter').catch(() => {}); await wait(1500);
      ok(m.db.review_replies.filter(r => r.body === 'Same here').length === 1, 'double send on a reply: sent once');

      for (const s of ['watchlist', 'watched', 'watchlist', 'watched', 'watchlist']) await p.click(`[data-status="${s}"]`, { noWaitAfter: true });
      await wait(2500);
      const row = m.db.movies.find(r => r.tmdb_id === 666277);
      ok(row.status === 'watchlist', 'status flipped fast: the last tap wins on the server (' + row.status + ')');
      ok(await p.$eval('[data-status="watchlist"]', b => b.classList.contains('on') || b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-checked') === 'true'), 'status flipped fast: and on screen');

      await p.goto(BASE + '#/profile', { waitUntil: 'networkidle' }); await wait(900);
      if (await p.$('#gn-text')) {
        await p.fill('#gn-text', 'See you tonight');
        await p.$eval('#gn-text', t => { const f = t.closest('form'); f.requestSubmit(); try { f.requestSubmit(); } catch (e) {} }); await wait(1500);
        ok(m.db.greetings.filter(g => g.body === 'See you tonight').length === 1, 'double save on a note for her: saved once');
      } else ok(false, 'the note for her box is on the profile');
      errors.push(...p.errors); await p.ctx.close();
    }

    // ---- 15. the server busy for a moment (503 on writes): nothing is lost, it goes out once the server takes it again
    {
      const m = world(); const p = await open(m, A, '#/film/976893');
      m.busy = true;
      await p.click('[data-status="watched"]'); await wait(1500);
      ok(await p.$eval('[data-status="watched"]', b => b.classList.contains('on')), 'busy server: the change shows at once');
      ok(m.db.movies.find(r => r.tmdb_id === 976893).status === 'watchlist', 'busy server: not on the server yet');
      const t = await p.evaluate(() => document.querySelector('.toast')?.textContent || '');
      ok(!/could not/i.test(t), 'busy server: no "could not save" (' + t + ')');
      ok(await p.evaluate(() => (JSON.parse(localStorage.getItem('2222.outbox') || '[]')).length) >= 1, 'busy server: waiting on the phone');
      m.busy = false;
      await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await wait(2500);
      ok(m.db.movies.find(r => r.tmdb_id === 976893).status === 'watched', 'busy server: once it takes writes again, the change reaches it');
      errors.push(...p.errors); await p.ctx.close();
    }

    ok(errors.length === 0, 'no page errors anywhere ' + errors.join(' | '));
    console.log('--', ename); console.log(res.join('\n'));
    await b.close();
  }
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
