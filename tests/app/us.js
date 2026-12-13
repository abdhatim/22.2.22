// New since you looked, the Us page (roulette, where we disagree), in Chromium and WebKit.
const { chromium, webkit } = require('playwright'); const { world, A, B } = require('../lib/world'); const { BASE, FIXTURES, ROOT, TMDB_KEY, shots: shotsDir } = require('../lib/paths');
const wait = ms => new Promise(r => setTimeout(r, ms));
const shots = shotsDir('us');
const t = d => new Date(Date.UTC(2026, 11, d, 18)).toISOString();
(async () => {
  let fails = 0;
  for (const [ename, eng] of [['chromium', chromium], ['webkit', webkit]]) {
    const b = await eng.launch(); const m = world(); const res = []; const errs = [];
    const ok = (c, msg) => { res.push((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
    m.db.profiles.find(p => p.user_id === A).pronoun = 'he';
    for (const mv of m.db.movies) mv.added_by = A;
    m.db.movies.find(x => x.tmdb_id === 976893).added_by = B;          // Perfect Days, her pick (124 min)
    m.db.reviews.push({ tmdb_id: 843, user_id: B, user_name: 'Lina', stars: 3, review: 'Pretty, but slow.', updated_at: t(3) },
      { tmdb_id: 19913, user_id: A, user_name: 'Sakr', stars: 3.5, review: null, updated_at: t(2) },
      { tmdb_id: 19913, user_id: B, user_name: 'Lina', stars: 3.5, review: null, updated_at: t(2) });

    const pa = await m.page(b, A, { viewport: { width: 390, height: 844 } });
    pa.on('pageerror', e => errs.push(e.message));
    await pa.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(800);
    ok(await pa.$$eval('.sections a', as => as.length === 6 && as[4].dataset.sec === 'map' && as[5].dataset.sec === 'us' && as[5].textContent.trim() === 'Elkanaba'), 'six tabs: Map, then Elkanaba last');
    ok(await pa.$('.ticket.fresh') === null && await pa.$('.sections a.fresh') === null, 'first open: nothing counts as new');

    // she does things while he is away
    const pb = await m.page(b, B, { viewport: { width: 390, height: 844 } });
    pb.on('pageerror', e => errs.push('B: ' + e.message));
    await pb.goto(BASE + '#/film/843', { waitUntil: 'networkidle' }); await wait(800);
    await pb.click(`.review[data-ru="${A}"] [data-reply]`); await wait(200);
    await pb.fill(`.review[data-ru="${A}"] .reply-in input`, 'Enta bta3 slow cinema'); await pb.keyboard.press('Enter'); await wait(900);
    m.db.notes[1].updated_by = B; m.db.notes[1].updated_by_name = 'Lina'; m.db.notes[1].updated_at = new Date().toISOString();

    await pa.reload({ waitUntil: 'networkidle' }); await wait(900);
    ok(await pa.$('a.ticket.fresh[href="#/film/843"]') !== null, 'the film she replied on has a dot');
    ok(await pa.$$eval('a.ticket.fresh', x => x.length) === 1, 'only that one');
    ok(await pa.$eval('a.ticket.fresh h3', e => e.textContent.includes('new from Lina')), 'screen readers hear who it is from');
    ok(await pa.$('.sections a[data-sec="film"].fresh') !== null, 'Films tab has a dot');
    ok(await pa.$('.sections a[data-sec="notes"].fresh') !== null, 'Notebook tab has a dot (she edited a page)');
    ok(await pa.$('.sections a[data-sec="show"].fresh') === null, 'Shows tab does not');
    ok(await pa.$('#tabs .tab.on .fresh-dot') !== null, 'the Watched tab shows a dot too');
    await pa.screenshot({ path: shots + ename + '-dots.png' });
    await pa.click('a.ticket.fresh[href="#/film/843"]'); await wait(900);
    ok(await pa.$eval(`.review[data-ru="${A}"] .thread`, e => !!e.querySelector('.new-tag')), 'her reply says New on the page');
    await pa.evaluate(() => document.querySelector('.thread').scrollIntoView({ block: 'center' })); await wait(200);
    await pa.screenshot({ path: shots + ename + '-newtag.png' });
    ok(await pa.$('.sections a[data-sec="film"].fresh') === null, 'opening it clears the Films dot');
    await pa.goBack(); await wait(800);
    ok(await pa.$('a.ticket.fresh') === null, 'and the card dot');
    await pa.goto(BASE + '#/notes', { waitUntil: 'networkidle' }); await wait(600);
    ok(await pa.$('.note-card.fresh') !== null, 'her page has a dot in the notebook');
    await pa.screenshot({ path: shots + ename + '-notes.png' });
    await pa.click('.note-card.fresh'); await wait(700);
    await pa.goto(BASE + '#/notes', { waitUntil: 'networkidle' }); await wait(600);
    ok(await pa.$('.note-card.fresh') === null && await pa.$('.sections a[data-sec="notes"].fresh') === null, 'reading it clears it');
    await pa.reload({ waitUntil: 'networkidle' }); await wait(800);
    ok(await pa.$('.sections a.fresh') === null, 'still clear after a reload');

    // who added it
    await pa.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(600);
    { const nn = await pa.$$eval('a.ticket .stub-no .seal.mini', x => x.length), all = await pa.$$eval('a.ticket', x => x.length) + '/' + await pa.evaluate(() => location.hash); ok(nn === 4, 'every Watched card shows who added it: ' + nn + ' of ' + all); }
    await pa.goto(BASE + '#/film/976893', { waitUntil: 'networkidle' }); await wait(700);
    ok(await pa.$eval('.film .stub-row .added', e => e.textContent.trim() === 'Added by Lina' && !!e.querySelector('.seal.face img[src*=clementine]')), 'her pick says Added by Lina, with her face');
    await pa.screenshot({ path: shots + ename + '-addedby.png' });
    await pa.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(600);
    await pa.screenshot({ path: shots + ename + '-cards.png' });
    // Us
    await pa.click('.sections a[data-sec="us"]'); await wait(800);
    ok(await pa.$('#view-us:not([hidden]) .spin') !== null, 'Us opens');
    ok(await pa.$eval('.searchbox', e => e.hidden), 'no search on Us');
    ok(await pa.$eval('.sections a[data-sec="us"]', e => e.classList.contains('on')), 'Us tab is on');
    ok(await pa.$eval('#stage', e => !e.classList.contains('off') && e.dataset.art === 'sofa'), 'the two of us sit on the sofa on Elkanaba');
    ok((await pa.title()).startsWith('Elkanaba'), 'page title');
    ok(await pa.$eval('.spin-n', e => e.textContent.trim() === '2 on the watchlist'), 'two films to spin');
    await pa.screenshot({ path: shots + ename + '-us.png' });
    await pa.click('#spin-go'); await wait(250);
    ok(await pa.$('.spin-slot') !== null, 'it spins');
    await wait(3200);
    const pick1 = await pa.$eval('.spin-pick a.ticket', e => e.getAttribute('href')).catch(() => null);
    ok(/^#\/film\/(976893|4935)$/.test(pick1 || ''), 'it lands on a watchlist film: ' + pick1);
    await pa.screenshot({ path: shots + ename + '-pick.png' });
    await pa.click('#spin-go'); await wait(3500);
    const pick2 = await pa.$eval('.spin-pick a.ticket', e => e.getAttribute('href')).catch(() => null);
    ok(pick2 && pick2 !== pick1, 'spin again never repeats');
    await pa.click('[data-who="them"]'); await wait(300);
    ok(await pa.$eval('[data-who="them"]', e => e.textContent.includes('Lina')), 'her picks, by name');
    ok(await pa.$eval('.spin-n', e => e.textContent.trim() === '1 on the watchlist'), 'her picks: one');
    await pa.click('[data-who="any"]'); await wait(200);
    await pa.click('[data-len="short"]'); await wait(200);
    await pa.click('#spin-go'); await wait(400);
    ok(await pa.$eval('.spin-pick a.ticket', e => e.getAttribute('href')) === '#/film/4935', 'under 2 h: Howl (119 min), no animation for one');
    await pa.click('[data-len="any"]'); await wait(200);
    await pa.click('[data-from="show"]'); await wait(300);
    ok(await pa.$('[data-len]') === null, 'no length for shows');
    ok(await pa.$eval('.spin-n', e => e.textContent.trim() === '1 on the watchlist'), 'one show on the watchlist');
    await pa.click('[data-who="me"]'); await wait(200);
    ok(await pa.$('#view-us .empty') !== null, 'no fit: says so');

    // where we disagree
    const n = await pa.$eval('.match-n b', e => Number(e.textContent));
    // pairs: Past Lives 4.5/4, Mood 5/3, 500 Days 3.5/3.5, Fleabag 4/5 → mean .875 → 81
    ok(n === 81, 'taste match 81%: ' + n);
    ok(await pa.$eval('.match-t p', e => e.textContent.includes('From 4 things we both rated')), 'counts four');
    ok(await pa.$eval('.match-t p', e => /Sakr rates 0.5★ higher on average/.test(e.textContent)), 'softer critic: ' + await pa.$eval('.match-t p', e => e.textContent));
    const gaps = await pa.$$eval('.pair', xs => xs.map(x => x.querySelector('.t').textContent + '|' + x.querySelector('.pair-gap').textContent));
    ok(gaps.length === 2 && gaps[0].startsWith('In the Mood for Love|2') && gaps[1].startsWith('Fleabag|1'), 'biggest gaps: ' + gaps.join(', '));
    ok(await pa.$$eval('.same-c', x => x.length) === 1, 'one perfect match');
    await pa.evaluate(() => document.querySelector('.taste').scrollIntoView()); await wait(200);
    await pa.screenshot({ path: shots + ename + '-taste.png' });
    await pa.emulateMedia({ colorScheme: 'dark' }); await wait(300);
    await pa.screenshot({ path: shots + ename + '-taste-dark.png' });
    await pa.emulateMedia({ colorScheme: 'light' });
    await pa.click('.pair'); await wait(700);
    ok(await pa.evaluate(() => location.hash) === '#/film/843', 'a gap opens its film');
    await pa.goBack(); await wait(700);
    ok(await pa.evaluate(() => location.hash) === '#/us', 'back to Us');
    // profile from Us, and back
    await pa.click('#btn-me'); await wait(600);
    await pa.click('#view-profile [data-back]'); await wait(600);
    ok(await pa.evaluate(() => location.hash) === '#/us', 'profile back lands on Us');
    // a fresh account with nothing shared yet
    await pa.setViewportSize({ width: 320, height: 640 }); await wait(300);
    await pa.screenshot({ path: shots + ename + '-us-320.png' });
    ok(await pa.$$eval('.sections a', as => as.every(a => a.scrollWidth <= a.clientWidth + 1)), 'five tabs fit at 320');
    ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
    console.log(ename); res.forEach(x => { if (x.startsWith('FAIL') || process.env.V) console.log(x); });
    await b.close();
  }
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
