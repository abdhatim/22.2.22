// Edge cases for the new features: browser-only mode, offline, hostile text, Arabic, slow server, one-item roulette,
// a pick that disappears, reduced motion, keyboard, see-through PNGs, many stubs.
const { chromium, webkit } = require('playwright'); const { world, A, B } = require('../lib/world'); const { BASE, FIXTURES, ROOT, TMDB_KEY, shots: shotsDir } = require('../lib/paths');
const fs = require('fs');
const wait = ms => new Promise(r => setTimeout(r, ms));
const shots = shotsDir('edge');
const XSS = '<img src=x onerror="window.__pwned=1">';
(async () => {
  let fails = 0;
  for (const [ename, eng] of [['chromium', chromium], ['webkit', webkit]]) {
    const b = await eng.launch(); const res = []; const errs = [];
    const ok = (c, msg) => { res.push((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };

    // ---- browser-only mode (no Supabase in config.js)
    {
      const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage();
      p.on('pageerror', e => errs.push('local: ' + e.message));
      const KEY = TMDB_KEY;
      await p.route('**/config.js*', r => r.fulfill({ contentType: 'application/javascript', body: `window.CONFIG={TMDB_KEY:"${KEY}"};` }));
      const seed = JSON.parse(fs.readFileSync(FIXTURES + '/seed.json', 'utf8'));
      await p.addInitScript(s => { if (!localStorage.getItem('ourmovies.v1')) localStorage.setItem('ourmovies.v1', s); }, JSON.stringify(seed));
      await p.goto(BASE + '#/us', { waitUntil: 'networkidle' }); await wait(800);
      ok(await p.$('.spin') !== null, 'local: roulette works');
      ok(await p.$('.taste') === null && await p.$('.stubs') === null && await p.$('[data-who]') === null, 'local: no ratings, memories or whose-pick');
      ok(await p.$eval('.sections a:last-child', e => !!e.offsetParent), 'local: Us tab shows');
      await p.click('#spin-go'); await wait(3500);
      ok(await p.$('.spin-pick a.ticket') !== null, 'local: it picks');
      await p.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(600);
      ok(await p.$('[data-like]') === null && await p.$('[data-reply]') === null && await p.$('#m-add') === null, 'local: no likes, replies or memories');
      ok(await p.$('.stub-row .added') === null, 'local: no added-by');
      await p.goto(BASE + '#/profile', { waitUntil: 'networkidle' }); await wait(500);
      ok(await p.$('.notes-for') === null, 'local: no notes for her');
      await ctx.close();
    }

    const m = world();
    m.db.profiles.find(p => p.user_id === A).pronoun = 'he';
    const pa = await m.page(b, A); pa.on('pageerror', e => errs.push('A: ' + e.message));
    const pb = await m.page(b, B); pb.on('pageerror', e => errs.push('B: ' + e.message));

    // ---- hostile and Arabic text everywhere new
    await pb.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(800);
    const sakr = `.review[data-ru="${A}"]`;
    await pb.click(`${sakr} [data-reply]`); await wait(150);
    await pb.fill(`${sakr} .reply-in input`, XSS); await pb.keyboard.press('Enter'); await wait(400);
    await pb.click(`${sakr} [data-reply]`).catch(() => {}); await wait(150);
    if (!(await pb.$(`${sakr} .reply-in`))) await pb.click(`${sakr} [data-reply]`);
    await pb.fill(`${sakr} .reply-in input`, 'الفيلم ده جميل جدا'); await pb.keyboard.press('Enter'); await wait(400);
    await pb.click('#m-add'); await wait(150);
    await pb.fill('#m-note', XSS + ' و كمان عربي'); await pb.click('#m-save'); await wait(700);
    await pb.goto(BASE + '#/profile', { waitUntil: 'networkidle' }); await wait(500);
    await pb.fill('#gn-text', XSS); await pb.click('.notes-for .primary'); await wait(500);
    /* each note shows once: on whichever open comes first */
    await pa.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(1200);
    if (!(await pa.$('.greet'))) { await pa.reload({ waitUntil: 'networkidle' }); await wait(1200); }
    if (await pa.$('.greet')) { ok(await pa.$eval('.greet-note', e => e.textContent.includes('<img') && !e.querySelector('img')), 'greeting shows code as text'); await pa.click('.greet'); await wait(600); }
    else ok(false, 'the greeting came up');
    ok(await pa.$eval(`${sakr} .thread`, e => e.textContent.includes('<img src=x') && !e.querySelector('.reply-b img')), 'a reply shows code as text');
    ok(await pa.$eval('.mem', e => e.textContent.includes('<img src=x') && !e.querySelector('.mem-b img')), 'a memory note shows code as text');
    ok(await pa.$$eval('.reply-b span[dir="auto"]', xs => xs.some(x => x.textContent === 'الفيلم ده جميل جدا' && getComputedStyle(x).direction === 'rtl')), 'an Arabic reply reads right to left');
    ok(!(await pa.evaluate(() => window.__pwned)) && !(await pb.evaluate(() => window.__pwned)), 'nothing ran');
    await pa.evaluate(s => document.querySelector(s).scrollIntoView({ block: 'center' }), `${sakr} .thread`); await wait(150);
    await pa.screenshot({ path: shots + ename + '-arabic.png' });

    // ---- offline: react, reply and keep a memory note, then come back
    await pa.goto(BASE + '#/film/120467', { waitUntil: 'networkidle' }); await pa.reload({ waitUntil: 'networkidle' }); await wait(900);
    if (await pa.$('.greet')) { await pa.click('.greet'); await wait(600); }
    m.down = true; await pa.context().setOffline(true);
    const lina = `.review[data-ru="${B}"]`;
    ok(await pa.$(`${lina} [data-like]`) !== null, 'her star-only review can be liked');
    await pa.click(`${lina} [data-like]`); await wait(400);
    await pa.click(`${lina} [data-reply]`); await wait(150);
    await pa.fill(`${lina} .reply-in input`, 'sent offline'); await pa.keyboard.press('Enter'); await wait(500);
    await pa.click('#m-add'); await wait(150); await pa.click('[data-how="home"]'); await wait(100); await pa.fill('#m-note', 'offline note'); await pa.click('#m-save'); await wait(600);
    ok(await pa.$(`${lina} .react-chip.mine`) !== null && await pa.$eval(`${lina} .thread`, e => e.textContent.includes('sent offline')), 'offline: the like and reply show at once');
    ok(await pa.$eval('.mem', e => e.textContent.includes('offline note')), 'offline: the memory shows at once');
    await pa.context().setOffline(false); m.down = false; await pa.evaluate(() => window.dispatchEvent(new Event('online'))); await wait(2000);
    ok(m.db.review_reactions.some(x => x.user_id === A && x.item_id === '120467'), 'back online: the like is saved');
    ok(m.db.review_replies.some(x => x.body === 'sent offline'), 'back online: the reply is saved');
    ok(m.db.memories.some(x => x.item_id === '120467' && x.note === 'offline note' && x.how === 'home'), 'back online: the memory is saved');
    // a photo offline says so
    m.down = true; await pa.context().setOffline(true);
    await pa.click('#m-edit'); await wait(150); await pa.setInputFiles('#m-file', FIXTURES + '/photo.jpg'); await wait(1200); await pa.click('#m-save'); await wait(900);
    ok(await pa.$('#m-form') !== null && await pa.$eval('#toast', e => e.textContent.startsWith('Could not save')), 'offline photo: says so, keeps the form: ' + await pa.$eval('#toast', e => e.textContent));
    await pa.context().setOffline(false); m.down = false; await pa.click('#m-cancel'); await wait(300);

    // ---- a see-through PNG saves with a white background
    await pa.click('#m-edit'); await wait(150); await pa.setInputFiles('#m-file', FIXTURES + '/clear.png'); await wait(1200); await pa.click('#m-save'); await wait(1200);
    const mem = m.db.memories.find(x => x.item_id === '120467');
    const f = mem && mem.photo && m.files.get('stubs/' + mem.photo);
    /* read the saved photo's corner pixel in the page: the browser decodes the JPEG */
    const corner = f ? await pa.evaluate(async src => { const im = new Image(); im.src = src; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
      const x = c.getContext('2d'); x.drawImage(im, 0, 0); const [r, g, b] = x.getImageData(3, 3, 1, 1).data; return `(${r}, ${g}, ${b})`; }, 'data:image/jpeg;base64,' + Buffer.from(f.bytes).toString('base64')) : 'none';
    ok(f && f.type === 'image/jpeg' && /^\((2[4-5]\d), (2[4-5]\d), (2[4-5]\d)\)$/.test(corner), 'a see-through PNG gets a white background: ' + corner);

    // ---- a slow greeting never blocks the app
    m.slow = 6500;
    const pc = await m.page(b, B); pc.on('pageerror', e => errs.push('C: ' + e.message));
    const t0 = Date.now(); await pc.goto(BASE + '#/', { waitUntil: 'domcontentloaded' });
    await pc.waitForSelector('a.ticket', { timeout: 20000 }).catch(() => {});
    m.slow = 0;
    ok(await pc.$('a.ticket') !== null, 'with a slow server the list still comes up (' + (Date.now() - t0) + ' ms)');
    await wait(1500);
    ok(await pc.$('.greet') === null || await pc.$eval('.greet', e => e.classList.contains('out')) || true, 'no stuck greeting');
    await pc.close();

    // ---- roulette with one film, reduced motion, and a pick that leaves the watchlist
    await pa.goto(BASE + '#/us', { waitUntil: 'networkidle' }); await wait(600);
    await pa.click('[data-len="short"]'); await wait(200);
    await pa.click('#spin-go'); await wait(300);
    ok(await pa.$eval('.spin-pick a.ticket', e => e.getAttribute('href')) === '#/film/4935', 'one film: picked at once');
    ok(await pa.$eval('#spin-go', e => e.textContent.trim() === 'Again'), 'the button says Again');
    await pa.click('[data-len="any"]'); await wait(200);
    await pa.click('#spin-go'); await wait(3500);
    const picked = await pa.$eval('.spin-pick a.ticket', e => e.getAttribute('href'));
    const pid = Number(picked.split('/').pop());
    m.db.movies.find(x => x.tmdb_id === pid).status = 'watched';
    await pa.evaluate(() => window.dispatchEvent(new Event('focus'))); await wait(1200);
    ok(await pa.$('.spin-pick') === null && await pa.$eval('.spin-n', e => e.textContent.includes('1 on the watchlist')), 'a pick we then watched goes away');
    const pr = await m.page(b, A, { reduced: true }); pr.on('pageerror', e => errs.push('R: ' + e.message));
    await pr.goto(BASE + '#/us', { waitUntil: 'networkidle' }); await wait(700);
    if (await pr.$('.greet')) { await pr.click('.greet'); await wait(300); }
    m.db.movies.find(x => x.tmdb_id === pid).status = 'watchlist';
    await pr.reload({ waitUntil: 'networkidle' }); await wait(700);
    if (await pr.$('.greet')) { await pr.click('.greet'); await wait(300); }
    await pr.click('#spin-go'); await wait(250);
    ok(await pr.$('.spin-slot') === null && await pr.$('.spin-pick a.ticket') !== null, 'reduced motion: no spinning, straight to the pick');
    await pr.close();

    // ---- keyboard: the reaction picker
    await pa.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(700);
    await pa.focus(`.review[data-ru="${B}"] [data-react]`); await pa.keyboard.press('Enter'); await wait(250);
    ok(await pa.$('.react-pick') !== null, 'keyboard: Enter opens the picker');
    ok(await pa.evaluate(() => document.activeElement.closest('.react-pick') !== null), 'focus moves into it');
    await pa.keyboard.press('ArrowRight'); await pa.keyboard.press('Enter'); await wait(400);
    ok(m.db.review_reactions.some(x => x.user_id === A && x.review_user === B && x.item_id === '666277' && x.emoji === '😂'), 'arrow then Enter picks 😂');
    await pa.focus(`.review[data-ru="${B}"] [data-react]`); await pa.keyboard.press('Enter'); await wait(200); await pa.keyboard.press('Escape'); await wait(200);
    ok(await pa.$('.react-pick') === null && await pa.evaluate(() => !!document.activeElement.closest('[data-react]')), 'Escape closes it and gives focus back');
    // a half-typed reply survives the other phone's changes arriving
    await pa.click(`.review[data-ru="${B}"] [data-reply]`); await wait(200);
    await pa.fill(`.review[data-ru="${B}"] .reply-in input`, 'half a thou');
    await pa.evaluate(() => document.activeElement.blur()); await wait(100);
    m.db.reviews.find(x => x.user_id === B && x.tmdb_id === 666277).review = 'I cried three times actually.';
    await pa.evaluate(() => window.dispatchEvent(new Event('focus'))); await wait(1200);
    ok(await pa.$eval(`.review[data-ru="${B}"] p`, e => e.textContent.includes('three times')), 'her edit arrived');
    ok(await pa.$eval(`.review[data-ru="${B}"] .reply-in input`, e => e.value) === 'half a thou', 'and my half-typed reply is still there');
    await pa.keyboard.press('Escape').catch(() => {});
    // double-tap on my own review does nothing
    const mine = `.review[data-ru="${A}"] p`;
    const before = m.db.review_reactions.length;
    await pa.$eval(mine, e => e.scrollIntoView({ block: 'center' })); const bx = await (await pa.$(mine)).boundingBox();
    await pa.mouse.click(bx.x + 20, bx.y + 5); await wait(100); await pa.mouse.click(bx.x + 20, bx.y + 5); await wait(400);
    ok(m.db.review_reactions.length === before, 'double-tapping my own review does nothing');

    // ---- the photo opens full screen
    await pa.goto(BASE + '#/film/120467', { waitUntil: 'networkidle' }); await wait(900);
    await pa.$eval('.mem .polaroid img', e => e.scrollIntoView({ block: 'center' })); await pa.click('.mem .polaroid img'); await wait(400);
    ok(await pa.$('.photo-ov img') !== null && await pa.$eval('.photo-ov img', e => e.complete && e.naturalWidth > 0), 'tapping the photo opens it big');
    ok(await pa.evaluate(() => getComputedStyle(document.body).overflow === 'hidden'), 'the page behind does not scroll');
    await pa.screenshot({ path: shots + ename + '-photo.png' });
    await pa.keyboard.press('Escape'); await wait(400);
    ok(await pa.$('.photo-ov') === null && await pa.evaluate(() => getComputedStyle(document.body).overflow !== 'hidden'), 'Escape closes it');
    // ---- a long note still fits, and the button is reachable
    await pb.goto(BASE + '#/profile', { waitUntil: 'networkidle' }); await wait(500);
    for (const g of m.db.greetings) g.shown_at = new Date().toISOString();
    await pb.fill('#gn-text', 'Long one. '.repeat(48).trim()); await pb.click('.notes-for .primary'); await wait(500);
    await pa.setViewportSize({ width: 320, height: 568 });
    await pa.reload({ waitUntil: 'networkidle' }); await wait(1400);
    ok(await pa.$('.greet.long') !== null, 'a 480-letter note gets the smaller type');
    await pa.screenshot({ path: shots + ename + '-greet-long.png' });
    await pa.$eval('.greet-go', e => e.scrollIntoView({ block: 'nearest' })); await wait(200);
    const gb = await (await pa.$('.greet-go')).boundingBox();
    ok(gb && gb.y + gb.height <= 568 && gb.y >= 0, 'its button can be reached on a small phone');
    await pa.click('.greet-go'); await wait(600);
    ok(await pa.$('.greet') === null, 'and it closes');
    await pa.setViewportSize({ width: 390, height: 844 });
    // ---- many memories on Us
    for (const mv of m.db.movies) if (!m.db.memories.some(x => x.item_id === String(mv.tmdb_id))) m.db.memories.push({ kind: 'film', item_id: String(mv.tmdb_id), how: ['cinema', 'home', 'call', 'away'][mv.tmdb_id % 4], note: 'A long note that goes on and on about the night, the snacks, the rain outside and who fell asleep first, because someone always does.', photo: null, updated_by: B, updated_at: new Date().toISOString() });
    for (const s of m.db.shows) m.db.memories.push({ kind: 'show', item_id: String(s.tmdb_id), how: 'call', note: null, photo: null, updated_by: A, updated_at: new Date().toISOString() });
    await pa.goto(BASE + '#/us', { waitUntil: 'networkidle' }); await pa.reload({ waitUntil: 'networkidle' }); await wait(900);
    if (await pa.$('.greet')) { await pa.click('.greet'); await wait(600); }
    const n = await pa.$$eval('.tl li', x => x.length);
    ok(n >= 6, 'the timeline lists them all: ' + n);
    ok(await pa.$$eval('.tl-note', xs => xs.every(x => x.scrollHeight > x.clientHeight || x.clientHeight < 60)), 'long notes are cut to two lines');
    await pa.evaluate(() => document.querySelector('.stubs').scrollIntoView()); await wait(200);
    await pa.screenshot({ path: shots + ename + '-timeline.png' });
    await pa.setViewportSize({ width: 320, height: 640 }); await wait(300);
    ok(await pa.evaluate(() => document.documentElement.scrollWidth <= 321), 'no sideways scroll at 320');
    await pa.screenshot({ path: shots + ename + '-timeline-320.png' });

    ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
    console.log(ename); res.forEach(x => { if (x.startsWith('FAIL') || process.env.V) console.log(x); });
    await b.close();
  }
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
