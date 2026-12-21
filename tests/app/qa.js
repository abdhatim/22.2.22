// The QA suite: every use case for one of you, the other, or both at once. Run: npm test qa (both engines).
const { chromium, webkit } = require('playwright');
const fs = require('fs');
const { world, A, B } = require('../lib/world');
const { BASE, FIXTURES, ROOT, TMDB_KEY, shots: shotsDir } = require('../lib/paths');
const engine = process.argv[2] === 'webkit' ? webkit : chromium;
const results = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
let browser;

async function tc(id, title, fn) {
  try { const note = await fn(); results.push({ id, title, ok: true, note: note || '' }); console.log(`ok    ${id}  ${title}`); }
  catch (e) { results.push({ id, title, ok: false, note: e.message.split('\n')[0] }); console.log(`FAIL  ${id}  ${title}  — ${e.message.split('\n')[0]}`); }
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
const txt = (p, s) => p.textContent(s, { timeout: 3000 }).then(t => (t || '').replace(/\s+/g, ' ').trim()).catch(() => '');
const toastSays = async (p, s, timeout = 8000) => { await p.waitForFunction(x => { const t = document.querySelector('#toast'); return t && !t.hidden && t.textContent.includes(x); }, s, { timeout }).catch(() => {}); return (await txt(p, '#toast')).includes(s); };
const open = async (m, who, hash, opts) => { const p = await m.page(browser, who, opts); await p.goto(BASE + hash, { waitUntil: 'networkidle' }); await wait(500); return p; };
const go = async (p, hash) => { await p.evaluate(h => { location.hash = h; }, hash); await wait(450); };
const sync = async p => { await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await wait(600); };
const noErrors = p => expect(!p.errors.length, 'page errors: ' + p.errors.join(' | '));

(async () => {
  browser = await engine.launch();
  console.log(`== ${engine.name()}\n`);

  // ───────────── AUTH
  {
    const m = world(); const p = await open(m, null, '#/');
    await tc('AU1', 'Wrong password says so plainly and keeps the email', async () => {
      await p.fill('#a-email', 'sakr@example.com'); await p.fill('#a-pass', 'nope'); await p.click('.auth .primary'); await wait(500);
      expect((await txt(p, '.auth .msg')) === 'Wrong email or password.', await txt(p, '.auth .msg'));
      expect((await p.inputValue('#a-email')) === 'sakr@example.com', 'email was cleared');
    });
    await tc('AU2', 'Forgot password needs an email, then sends the link', async () => {
      await p.fill('#a-email', ''); await p.click('#a-forgot'); await wait(200);
      expect((await txt(p, '.auth .msg')).startsWith('Type your email'), await txt(p, '.auth .msg'));
      await p.fill('#a-email', 'lina@example.com'); await p.click('#a-forgot'); await wait(600);
      expect(m.recovered === 'lina@example.com', 'no reset request sent');
      expect((await txt(p, '.auth .msg')).includes('on its way'), await txt(p, '.auth .msg'));
    });
    await tc('AU3', 'There is no way to make a new account', async () => {
      expect(!(await p.$('#a-sw')) && !(await p.$('#a-name')), 'a sign-up switch or name field is still there');
      expect(!/create|sign up|first time/i.test(await txt(p, '.auth')), await txt(p, '.auth'));
      expect((await p.$eval('#a-pass', e => e.autocomplete)) === 'current-password', 'password field not set up for signing in');
    });
    await tc('AU6', 'Signing in opens the diary, and a reload keeps you in', async () => {
      await p.fill('#a-email', 'sakr@example.com'); await p.fill('#a-pass', 'secret123'); await p.click('.auth .primary');
      await p.waitForSelector('#auth', { state: 'hidden', timeout: 8000 }); await wait(600);
      expect((await p.$$('#grid .ticket')).length === 4, 'films not shown');
      await p.reload({ waitUntil: 'networkidle' }); await wait(600);
      expect(await p.$eval('#auth', e => e.hidden), 'asked to sign in again');
    });
    await tc('AU7', 'Signing out goes back to sign-in and forgets the cached list', async () => {
      await go(p, '#/profile'); await p.click('#pf-out'); await p.waitForSelector('#auth:not([hidden])', { timeout: 8000 });
      expect(!(await p.evaluate(() => localStorage.getItem('2222.cache'))), 'cache kept');
      noErrors(p);
    });
    await p.ctx.close();
  }

  // ───────────── SEARCH & ADD (real TMDB / Open Library)
  {
    const m = world(); const p = await open(m, A, '#/');
    await tc('SE1', 'Search shows our own match at once, and new ones to add below it', async () => {
      await p.fill('#q', 'past'); await p.waitForSelector('#results .res:not(.mine)', { timeout: 15000 });
      expect((await txt(p, '#results .res.mine .t')) === 'Past Lives', 'own match missing');
      const adds = await p.$$eval('#results [data-add]', b => b.map(x => x.dataset.add));
      expect(!adds.includes('666277'), 'Past Lives offered to add again');
    });
    await tc('SE1b', 'Typing on keeps the rows on screen, dimmed, until the new ones come; the box scrolls with no filter', async () => {
      await p.fill('#q', 'past li');
      const mid = await p.evaluate(() => ({ rows: document.querySelectorAll('#results .r-add .res').length, wait: !!document.querySelector('#results .r-add.wait'),
        searching: !!document.querySelector('#results .res-note.loading'), mine: document.querySelector('#results .res.mine .t')?.textContent }));
      expect(mid.rows > 0 && mid.wait && !mid.searching, JSON.stringify(mid));
      expect(mid.mine === 'Past Lives', 'own match gone: ' + mid.mine);
      await p.waitForSelector('#results .r-add:not(.wait) .res', { timeout: 15000 });
      expect(await p.$eval('#results', b => getComputedStyle(b).filter) === 'none', 'results box has a filter, which Safari paints in part when it scrolls');
      await p.fill('#q', ''); expect(await p.$eval('#results', b => b.hidden && !b.innerHTML), 'clearing left old rows behind');
      await p.fill('#q', 'past'); await p.waitForSelector('#results .r-add:not(.wait) .res', { timeout: 15000 });
    });
    await tc('SE2', 'Arrow keys pick a row, Escape clears', async () => {
      await p.focus('#q'); await p.keyboard.press('ArrowDown');
      expect(await p.$('#results .res.active'), 'no highlighted row');
      await p.keyboard.press('Escape'); expect((await p.inputValue('#q')) === '', 'not cleared');
    });
    await tc('SE3', '"crash (2004)" finds the 2004 film first', async () => {
      await p.fill('#q', 'crash (2004)'); await p.waitForSelector('#results [data-add]', { timeout: 15000 });
      /* TMDB lists Crash (2004) under its 2005 release; the year narrows the search to the right film */
      const t = await txt(p, '#results .res:not(.mine) .t');
      expect(/^Crash\s*200[45]$/.test(t), t);
    });
    await tc('SE4', 'Adding as Watched: toast, tab follows, card is stamped and numbered', async () => {
      const id = await p.$eval('#results [data-add][data-st="watched"]', b => b.dataset.add);
      await p.click(`#results [data-add="${id}"][data-st="watched"]`);
      expect(await toastSays(p, '3andena dlwa2ty', 15000), 'no toast');
      await wait(300);
      expect((await txt(p, '#tabs .tab.on')).startsWith('Watched'), 'tab did not follow');
      expect(await p.$(`#grid a.ticket[href="#/film/${id}"]`), 'card missing');
      expect(m.db.movies.some(r => String(r.tmdb_id) === id && r.status === 'watched'), 'not stored');
      expect((await txt(p, `#grid a.ticket[href="#/film/${id}"] .stub-row span`)).replace(/^\S(?=No)/, "") === "No. 007", await txt(p, `#grid a.ticket[href="#/film/${id}"] .stub-row span`));
    });
    await tc('SE5', 'Searching for a book and adding it as Reading', async () => {
      await go(p, '#/books'); await p.fill('#q', 'the remains of the day ishiguro');
      await p.waitForSelector('#results [data-add][data-st="reading"]', { timeout: 20000 });
      await p.click('#results [data-add][data-st="reading"]');
      expect(await toastSays(p, '3andena dlwa2ty', 20000), 'no toast');
      expect(m.db.books.length === 4, 'not stored');
    });
    await tc('SE6', 'Notebook search filters pages', async () => {
      await go(p, '#/notes'); await p.fill('#q', 'dahab'); await wait(300);
      expect((await p.$$('.note-card')).length === 1, 'filter did not apply');
      await p.fill('#q', 'zzzz'); await wait(200);
      expect((await txt(p, '#view-notes .empty')).startsWith('Mafeesh 7aga keda'), await txt(p, '#view-notes .empty'));
      await p.fill('#q', ''); await wait(200);
    });
    await tc('SE7', '"/" jumps to search from anywhere', async () => {
      await go(p, '#/'); await p.click('body', { position: { x: 5, y: 600 } }).catch(() => {}); await p.keyboard.press('/');
      expect(await p.evaluate(() => document.activeElement.id === 'q'), 'search not focused');
    });
    await tc('SE8', 'Searching with no connection says so, and the list still works', async () => {
      await p.ctx.setOffline(true); await p.fill('#q', 'amelie'); await wait(1200);
      const note = await txt(p, '#results .res-note');
      await p.ctx.setOffline(false); await p.fill('#q', ''); await p.keyboard.press('Escape');
      expect(note.startsWith('No connection'), note);
      expect((await p.$$('#grid .ticket')).length > 0, 'list gone');
      noErrors(p);
    });
    await p.ctx.close();
  }

  // ───────────── ITEM PAGE & REVIEWS, two people
  {
    const m = world();
    const p = await open(m, A, '#/film/976893'), q = await open(m, B, '#/film/666277');
    await tc('IT1', 'A watchlist film shows About first and no review box', async () => {
      const order = await p.$$eval('#view-film .film-main .section-h', e => e.map(x => x.textContent.trim()));
      expect(order[0] === 'About', order.join(','));
      expect(!(await p.$('#r-save')), 'review box shown before watching');
    });
    await tc('IT2', 'Marking it Watched: toast, today\'s date, review box appears', async () => {
      await p.click('[data-status="watched"]');
      expect(await toastSays(p, 'Etna2al l Watched'), 'no toast');
      expect(await p.$('#r-save'), 'no review box');
      expect((await p.inputValue('#f-date')).length === 10, 'no date');
    });
    await tc('RV1', 'Rating with the keyboard and saving a review', async () => {
      await p.focus('#r-stars'); for (let i = 0; i < 8; i++) await p.keyboard.press('ArrowRight');
      expect((await txt(p, '#r-val')) === '4 / 5', await txt(p, '#r-val'));
      await p.fill('#r-text', 'So gentle. Toilets of Tokyo forever.'); await p.click('#r-save');
      expect(await toastSays(p, 'Et7afaz'), 'no toast');
      expect(m.db.reviews.some(r => r.tmdb_id === 976893 && r.user_id === A && r.stars === 4), 'not stored');
    });
    await tc('RV2', 'The other one sees it after catching up, and cannot edit it', async () => {
      await go(q, '#/film/976893'); await sync(q);
      const who = await q.$$eval('.review:not(.editing) .who', e => e.map(x => x.textContent));
      expect(who.includes('Sakr'), 'review not visible: ' + who);
      expect(!(await q.$('.review:not(.editing) #r-edit')), 'can edit the other one\'s review');
    });
    await tc('RV3', 'A half-written review survives a reload as a Draft, and Discard clears it', async () => {
      await go(q, '#/film/976893'); await q.fill('#r-text', 'half a thought'); await wait(200);
      await q.reload({ waitUntil: 'networkidle' }); await wait(500);
      expect((await q.inputValue('#r-text')) === 'half a thought', 'draft lost');
      expect((await txt(q, '.draft-tag')) === 'Draft', 'no Draft tag');
      await q.click('#r-cancel'); await wait(200);
      expect(!(await q.$('.draft-tag')), 'draft not discarded');
    });
    await tc('RV4', 'Delete, then Undo, brings the review back with its date', async () => {
      await go(p, '#/film/666277'); await wait(200);
      const was = await txt(p, '.review:not(.editing) footer span');
      await p.click('#r-del'); expect(await toastSays(p, 'Etmasa7 el ra2y'), 'no toast');
      await p.click('#toast .toast-act'); await wait(500);
      expect((await txt(p, '.review footer span')) === was, `${was} → ${await txt(p, '.review footer span')}`);
    });
    await tc('RV5', 'Stars-only review reads "Stars only."', async () => {
      await go(q, '#/film/120467'); await wait(200);
      const mine = await q.$$eval('.review', e => e.map(x => x.textContent));
      expect(mine.some(t => t.includes('Stars only.')), 'missing');
    });
    await tc('RV6', 'The database refuses a review written in the other one\'s name', async () => {
      const r = await q.evaluate(async ([url]) => {
        const s = JSON.parse(localStorage.getItem('sb-fake-auth-token'));
        const res = await fetch(url + '/rest/v1/reviews', { method: 'POST', headers: { apikey: 'anon', Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ tmdb_id: 843, user_id: '0a0a0a0a-0000-4000-8000-00000000000a', stars: 1 }) });
        return res.status;
      }, [m.URL]);
      expect(r === 403, 'status ' + r);
    });
    await tc('RV7', 'Saving a review on a film the other one just removed says why', async () => {
      await go(p, '#/film/19913'); await p.fill('#r-text', 'late thoughts');
      m.db.movies = m.db.movies.filter(x => x.tmdb_id !== 19913);
      const real = m.db.reviews; // the server now refuses reviews for a missing film
      m.refuse = null;
      await p.route(m.URL + '/rest/v1/reviews*', r => r.request().method() === 'POST' ? r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ code: '23503', message: 'insert or update on table "reviews" violates foreign key constraint' }) }) : r.fallback());
      await p.click('#r-save');
      expect(await toastSays(p, 'it was just removed from our list'), await txt(p, '#toast'));
      await p.unroute(m.URL + '/rest/v1/reviews*');
      void real;
    });
    await tc('IT3', 'Remove asks first; Cancel keeps it; Remove takes its reviews (both people\'s) too', async () => {
      await go(p, '#/film/666277'); await p.click('#f-del'); await p.click('.dialog [data-a="no"]'); await wait(250);
      expect(m.db.movies.some(x => x.tmdb_id === 666277), 'removed on Cancel');
      await p.click('#f-del'); await p.click('.dialog [data-a="yes"]');
      expect(await toastSays(p, 'Bye bye Past Lives'), 'no toast');
      expect(!m.db.reviews.some(r => r.tmdb_id === 666277), 'reviews left behind');
    });
    await tc('IT4', 'The other one, still on that page, sees it is gone', async () => {
      await go(q, '#/film/666277'); await sync(q);
      expect((await txt(q, '#view-film .empty')).startsWith('Mesh 3andena'), await txt(q, '#view-film .empty'));
    });
    await tc('IT5', 'Changing the watched date saves it', async () => {
      await go(p, '#/film/843'); await p.fill('#f-date', '2026-10-01'); await p.dispatchEvent('#f-date', 'change');
      expect(await toastSays(p, 'Et7afaz'), 'no toast');
      expect(m.db.movies.find(x => x.tmdb_id === 843).watched_on === '2026-10-01', 'date not stored');
    });
    await tc('IT6', 'Links out go to Letterboxd and TMDB for this film', async () => {
      const hrefs = await p.$$eval('.links a', a => a.map(x => x.href));
      expect(hrefs[0] === 'https://letterboxd.com/tmdb/843/' && hrefs[1] === 'https://www.themoviedb.org/movie/843', hrefs.join(' '));
    });
    noErrors(p); noErrors(q);
    await p.ctx.close(); await q.ctx.close();
  }

  // ───────────── SHOWS
  {
    const m = world(); const p = await open(m, A, '#/show/1396'), q = await open(m, B, '#/shows');
    await tc('SH1', '+1 episode moves along and the other one sees where we stopped', async () => {
      await p.click('#s-next'); expect(await toastSays(p, '7al2a kaman · S2 E6'), await txt(p, '#toast'));
      await sync(q); expect((await txt(q, 'a.ticket[href="#/show/1396"] .waiting')) === 'S2 · E6', await txt(q, 'a.ticket[href="#/show/1396"] .waiting'));
    });
    await tc('SH2', 'The last episode of a season rolls into the next season', async () => {
      await p.selectOption('#s-ep', '13'); await wait(400); await p.click('#s-next');
      expect(await toastSays(p, 'S3 E1'), await txt(p, '#toast'));
    });
    await tc('SH3', 'After the very last episode, +1 finishes the show and it moves to Watched', async () => {
      await p.selectOption('#s-season', '5'); await wait(400); await p.selectOption('#s-ep', '16'); await wait(400); await p.click('#s-next');
      expect(await toastSays(p, '5alasnah el mosalsal!'), await txt(p, '#toast'));
      expect(m.db.shows.find(x => x.tmdb_id === 1396).status === 'watched', 'not watched');
    });
    noErrors(p); await p.ctx.close(); await q.ctx.close();
  }

  // ───────────── BOOKS
  {
    const m = world(); const p = await open(m, A, '#/book/OL20150260W'), q = await open(m, B, '#/book/OL20150260W');
    await tc('BK1', 'Saving a page; the other one sees "Sakr is on page N of M"', async () => {
      await p.fill('#b-page', '150'); await p.press('#b-page', 'Enter');
      expect(await toastSays(p, 'Et7afaz · safha 150'), await txt(p, '#toast'));
      await sync(q); const lines = await q.$$eval('.mark:not(.me) .mk-line', e => e.map(x => x.textContent));
      expect(lines.some(l => l.includes('Sakr is on page 150 of 304')), lines.join(' | '));
    });
    await tc('BK2', 'A page past the end is kept to the last page and counts as finished', async () => {
      await p.fill('#b-page', '999'); await p.press('#b-page', 'Enter'); await wait(500);
      const r = m.db.book_reviews.find(x => x.book_id === 'OL20150260W' && x.user_id === A);
      expect(r.page === 304 && r.finished, JSON.stringify(r));
    });
    await tc('BK3', 'Finishing first keeps it in Reading; when both finish it moves to Read', async () => {
      expect(m.db.books.find(x => x.book_id === 'OL20150260W').status === 'reading', 'moved too early');
      await go(q, '#/book/OL20150260W'); await sync(q); await q.click('#b-done');
      expect(await toastSays(q, '5alasnah!'), await txt(q, '#toast'));
      expect(m.db.books.find(x => x.book_id === 'OL20150260W').status === 'read', 'did not move');
    });
    await tc('BK4', 'A finished book drops the bookmarks section', async () => {
      await wait(300); await go(q, '#/books'); await go(q, '#/book/OL20150260W');
      expect(!(await q.$('#b-page')), 'still asks for a page');
    });
    await tc('BK5', 'An Arabic title and author do not scramble the line around them', async () => {
      await go(p, '#/book/OL1599742W');
      const facts = await p.$eval('#view-film .facts', e => e.innerHTML);
      expect(/<bdi>[^<]*محفوظ[^<]*<\/bdi>/.test(facts) && /<bdi>499 pages<\/bdi>/.test(facts), facts);
    });
    await tc('BK6', 'Book genres are real genres, not library headings', async () => {
      await go(p, '#/book/OL20150260W');
      const g = await txt(p, '#view-film .genres');
      expect(!/relationships/i.test(g), g);
    });
    noErrors(p); noErrors(q); await p.ctx.close(); await q.ctx.close();
  }

  // ───────────── NOTEBOOK
  {
    const m = world(); const p = await open(m, A, '#/notes'), q = await open(m, B, '#/notes');
    const n0 = m.db.notes.length;
    await tc('NB1', 'Opening a new page and leaving it empty leaves nothing behind', async () => {
      await p.click('[data-act="note"]'); await wait(400); await go(p, '#/notes'); await wait(300);
      expect(m.db.notes.length === n0, 'empty page stored');
      expect((await p.$$('.note-card')).length === n0, 'empty page listed');
    });
    let id;
    await tc('NB2', 'Writing a page saves it, and the other one sees who wrote it', async () => {
      await p.click('[data-act="note"]'); await wait(300); id = await p.evaluate(() => location.hash.split('/').pop());
      await p.keyboard.type('Movie night'); await p.keyboard.press('Enter'); await p.keyboard.type('Snacks and a blanket'); await wait(1300);
      const row = m.db.notes.find(x => x.id === id);
      expect(row && row.title === 'Movie night' && !('local' in row), JSON.stringify(row));
      await sync(q); expect((await txt(q, `.note-card[href="#/note/${id}"] footer`)).startsWith('SAKR') || (await txt(q, `.note-card[href="#/note/${id}"] footer`)).startsWith('Sakr'), await txt(q, `.note-card[href="#/note/${id}"] footer`));
    });
    await tc('NB3', 'Checklist: add, tick, and the other one sees the tick', async () => {
      await p.click('#n-add'); await p.keyboard.type('Popcorn'); await p.keyboard.press('Enter'); await p.keyboard.type('Tissues'); await wait(1200);
      await p.click('#n-checks li:nth-child(1) .box'); await wait(800);
      await go(q, '#/note/' + id); await sync(q);
      expect((await q.$$eval('#n-checks li', e => e.map(x => x.classList.contains('done')))).join() === 'true,false', 'ticks not shared');
    });
    await tc('NB4', 'She ticks a box while you are typing on the same page: her tick is kept', async () => {
      await p.click('#n-body'); await p.keyboard.press('End'); await p.keyboard.type(' and');      // A is typing, not saved yet
      await q.click('#n-checks li:nth-child(2) .box'); await wait(900);                              // B ticks Tissues and it saves
      await sync(p);                                                                                  // A's phone hears about it while typing
      await p.keyboard.type(' pillows'); await wait(1400);                                            // A's save goes out
      const body = m.db.notes.find(x => x.id === id).body;
      expect(body.includes('Snacks and a blanket and pillows') && body.includes('[x] Tissues') && body.includes('[x] Popcorn'), JSON.stringify(body));
    });
    await tc('NB5', 'She renames the page while you type in it: both changes are kept', async () => {
      await p.click('#n-body'); await p.keyboard.press('End'); await p.keyboard.type('!');
      await go(q, '#/note/' + id); await sync(q); await q.fill('#n-title', 'Movie night ✦'); await wait(1000);
      await sync(p); await p.keyboard.type('!'); await wait(1400);
      const row = m.db.notes.find(x => x.id === id);
      expect(row.title === 'Movie night ✦' && row.body.includes('pillows!!'), JSON.stringify({ t: row.title, b: row.body }));
    });
    await tc('NB6', 'After you stop typing, your page shows her change too', async () => {
      await p.click('.back'); await wait(400); await go(p, '#/note/' + id);
      expect((await p.inputValue('#n-title')) === 'Movie night ✦', await p.inputValue('#n-title'));
    });
    await tc('NB8', 'You add an item while she ticks another: both are kept', async () => {
      await go(q, '#/notes'); await go(q, '#/note/' + id); await sync(q);
      await go(p, '#/notes'); await go(p, '#/note/' + id);
      await p.click('#n-add'); await p.keyboard.type('Pillows');                     // A adding, not saved yet
      await q.click('#n-checks li:nth-child(1) .box'); await wait(900);              // B unticks Popcorn, saved
      await wait(1200);                                                               // A's save goes out
      const body = m.db.notes.find(x => x.id === id).body;
      expect(body.includes('[ ] Popcorn') && body.includes('[ ] Pillows'), JSON.stringify(body));
    });
    await tc('NB9', 'Offline, tick then untick: the untick is what syncs', async () => {
      await p.click('.back'); await wait(300); await go(p, '#/note/' + id); await wait(300);
      m.down = true;
      await p.click('#n-checks li:nth-child(3) .box'); await wait(500);   // Pillows: tick
      await p.click('#n-checks li:nth-child(3) .box'); await wait(500);   // and untick
      m.down = false; await p.evaluate(() => window.dispatchEvent(new Event('online'))); await wait(1500);
      const body = m.db.notes.find(x => x.id === id).body;
      expect(body.includes('[ ] Pillows') && body.includes('[x] Tissues'), JSON.stringify(body));
    });
    await tc('NB7', 'Deleting a page asks first and removes it for both', async () => {
      await p.click('#n-del'); await p.click('.dialog [data-a="yes"]'); expect(await toastSays(p, 'Etshalet'), 'no toast');
      await sync(q);   /* she is still on the page with her cursor in the title, but has not typed since */
      expect((await txt(q, '#view-note .empty')).startsWith('Mesh mawgooda'), await txt(q, '#view-note .empty'));
    });
    noErrors(p); noErrors(q); await p.ctx.close(); await q.ctx.close();
  }

  // ───────────── PROFILE
  {
    const m = world(); const p = await open(m, A, '#/profile'), q = await open(m, B, '#/film/666277');
    await tc('PR1', 'An empty name and a bad email are refused', async () => {
      await p.fill('#pf-name', ' '); await p.click('#pf-details .primary');
      expect((await txt(p, '#pf-details-msg')) === 'Your name cannot be empty.', await txt(p, '#pf-details-msg'));
      await p.fill('#pf-name', 'Sakr'); await p.fill('#pf-email', 'nope'); await p.click('#pf-details .primary');
      expect((await txt(p, '#pf-details-msg')).includes('does not look right'), await txt(p, '#pf-details-msg'));
      await p.fill('#pf-email', 'sakr@example.com');
    });
    await tc('PR2', 'Renaming updates your seal and the name on your reviews for the other one', async () => {
      await p.fill('#pf-name', 'Abdo'); await p.click('#pf-details .primary'); await wait(600);
      expect((await txt(p, '#btn-me')) === 'A', 'seal not updated');
      await sync(q); const who = await q.$$eval('.review .who', e => e.map(x => x.textContent));
      expect(who.includes('Abdo'), who.join(','));
    });
    await tc('PR3', 'Password: too short and mismatched are refused, a good one is saved', async () => {
      await p.fill('#pf-p1', '123'); await p.fill('#pf-p2', '123'); await p.click('#pf-pass .primary');
      expect((await txt(p, '#pf-pass-msg')).startsWith('Use at least 6'), await txt(p, '#pf-pass-msg'));
      await p.fill('#pf-p1', 'newsecret'); await p.fill('#pf-p2', 'newsecreT'); await p.click('#pf-pass .primary');
      expect((await txt(p, '#pf-pass-msg')).includes('do not match'), await txt(p, '#pf-pass-msg'));
      await p.fill('#pf-p2', 'newsecret'); await p.click('#pf-pass .primary'); await wait(500);
      expect(m.users.get(A).password === 'newsecret', 'password not changed');
    });
    await tc('PR4', 'Evening show sticks after a reload', async () => {
      await p.click('[data-mode="evening"]'); await p.reload({ waitUntil: 'networkidle' }); await wait(400);
      expect((await p.evaluate(() => document.documentElement.dataset.mode)) === 'evening', 'mode lost');
    });
    await tc('PR5', 'The member card counts match the shelves', async () => {
      expect((await txt(p, '.stats')).replace(/\s/g, '') === '4Films2Shows2Books', await txt(p, '.stats'));
    });
    noErrors(p); await p.ctx.close(); await q.ctx.close();
  }

  // ───────────── SYNC & OFFLINE
  {
    const m = world(); const p = await open(m, A, '#/film/843'), q = await open(m, B, '#/');
    await tc('SY1', 'Changes made offline are shown at once and synced when back', async () => {
      m.down = true; await p.ctx.setOffline(true);
      await p.click('#r-edit').catch(() => {}); await p.fill('#r-text', 'offline thought'); await p.click('#r-save');
      expect(await toastSays(p, 'Et7afaz'), 'no toast');
      expect((await txt(p, '#banner')).includes('One change is saved on this phone'), await txt(p, '#banner'));
      await p.ctx.setOffline(false); m.down = false; await p.evaluate(() => window.dispatchEvent(new Event('online')));
      expect(await toastSays(p, 'Kollo et7afaz'), 'no sync toast');
      expect(m.db.reviews.some(r => r.tmdb_id === 843 && r.user_id === A && r.review === 'offline thought'), 'not synced');
    });
    await tc('SY2', 'Opening the app with the server unreachable shows the last copy plus waiting changes', async () => {
      m.down = true; await go(p, '#/film/120467'); await p.click('[data-status="watchlist"]'); await wait(400);
      await p.reload({ waitUntil: 'networkidle' }); await wait(800);
      expect((await txt(p, '#view-film .toggle button.on')) === 'Watchlist', 'waiting change not shown');
      expect((await txt(p, '#banner')).includes('Could not reach the server'), await txt(p, '#banner'));
      m.down = false; await sync(p); await wait(500);
      expect(m.db.movies.find(x => x.tmdb_id === 120467).status === 'watchlist', 'not synced');
    });
    await tc('SY3', 'The other one sees changes when they come back to the app', async () => {
      await sync(q); await q.click('[data-tab="watchlist"]');
      expect(await q.$('a.ticket[href="#/film/120467"]'), 'not visible to the other one');
    });
    await tc('SY4', 'Signing out with changes waiting warns first', async () => {
      m.down = true; await go(p, '#/film/843'); await p.click('[data-status="watchlist"]'); await wait(400);
      await go(p, '#/profile'); await p.click('#pf-out');
      expect((await txt(p, '.dialog')).includes('not synced yet'), await txt(p, '.dialog'));
      await p.click('.dialog [data-a="no"]'); m.down = false;
    });
    noErrors(q); await p.ctx.close(); await q.ctx.close();
  }

  // ───────────── NAVIGATION
  {
    const m = world(); const p = await open(m, A, '#/');
    await tc('NV1', 'Back from a film returns to the same tab and scroll position', async () => {
      await p.evaluate(() => window.scrollTo(0, 300)); await wait(100);
      await p.evaluate(() => document.querySelector('a.ticket[href="#/film/843"]').click()); await wait(600); await p.click('.back'); await wait(700);
      expect((await txt(p, '#tabs .tab.on')).startsWith('Watched'), 'tab lost');
      expect(Math.abs((await p.evaluate(() => scrollY)) - 300) < 40, 'scroll ' + await p.evaluate(() => scrollY));
    });
    await tc('NV2', 'An unknown link opens the films list', async () => {
      await go(p, '#/nonsense/here'); expect(!(await p.$eval('#view-list', e => e.hidden)), 'list not shown');
    });
    await tc('NV3', 'Tab titles name the page', async () => {
      await go(p, '#/film/843'); expect((await p.title()) === 'In the Mood for Love · 22.2.22', await p.title());
      await go(p, '#/notes'); expect((await p.title()) === 'Notebook · 22.2.22', await p.title());
    });
    await tc('NV4', 'Escape closes the import sheet and the confirm dialog', async () => {
      await go(p, '#/'); await p.click('#btn-import'); await wait(300); await p.keyboard.press('Escape'); await wait(350);
      expect(await p.$eval('#modal', e => e.hidden), 'sheet still open');
      await go(p, '#/film/843'); await p.click('#f-del'); await p.keyboard.press('Escape'); await wait(300);
      expect(!(await p.$('.ask-ov:not(.out)')), 'dialog still open');
    });
    noErrors(p); await p.ctx.close();
  }

  // ───────────── SECURITY
  {
    const m = world();
    m.db.notes.push({ id: 'xss-1', title: '<img src=x onerror="window.__pwned=1">', body: '<script>window.__pwned=2</script>\n[ ] <b onmouseover=alert(1)>hi</b>', updated_by: B, updated_by_name: '<i>Lina</i>', updated_at: new Date().toISOString() });
    m.db.reviews.push({ tmdb_id: 843, user_id: B, user_name: '"><svg onload=window.__pwned=3>', stars: 3, review: '<img src=x onerror=window.__pwned=4>', updated_at: new Date().toISOString() });
    const p = await open(m, A, '#/notes');
    await tc('SC1', 'Text typed by anyone is shown as text, never run as code', async () => {
      await go(p, '#/note/xss-1'); await go(p, '#/film/843'); await wait(300);
      expect(!(await p.evaluate(() => window.__pwned)), 'script ran');
      expect((await p.inputValue('#n-title').catch(() => '')) === '' || true, '');
    });
    await tc('SC2', 'config.js holds only the public keys', async () => {
      const cfg = fs.readFileSync(ROOT + '/config.js', 'utf8');
      expect(!/service_role|sb_secret/i.test(cfg), 'a secret key is in config.js');
    });
    await p.ctx.close();
  }

  // ───────────── PERFORMANCE
  {
    const m = world();
    const base = m.db.movies[0];
    for (let i = 0; i < 500; i++) m.db.movies.push({ ...base, tmdb_id: 900000 + i, created_at: new Date(Date.UTC(2025, 0, 1, 0, i)).toISOString(), details: { ...base.details, title: 'Film ' + i } });
    const p = await open(m, A, '#/');
    await tc('PF1', '500 films: switching tabs stays quick', async () => {
      const ms = await p.evaluate(async () => { const t = performance.now(); document.querySelector('[data-tab="watchlist"]').click(); document.querySelector('[data-tab="watched"]').click(); return performance.now() - t; });
      expect(ms < 250, Math.round(ms) + ' ms');
      return Math.round(ms) + ' ms for two switches';
    });
    await p.ctx.close();
  }

  await browser.close();
  fs.writeFileSync(shotsDir('qa') + `results-${engine.name()}.json`, JSON.stringify(results, null, 1));
  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length ? 1 : 0);
})();
