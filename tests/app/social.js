// Reactions, likes and replies on reviews, and the greeting: both of you, in Chromium and WebKit.
const { chromium, webkit } = require('playwright'); const { world, A, B } = require('../lib/world'); const { BASE, FIXTURES, ROOT, TMDB_KEY, shots: shotsDir } = require('../lib/paths');
const wait = ms => new Promise(r => setTimeout(r, ms));
const shots = shotsDir('social');
(async () => {
  let fails = 0;
  for (const [ename, eng] of [['chromium', chromium], ['webkit', webkit]]) {
    const b = await eng.launch(); const m = world(); const res = [];
    m.db.profiles.find(p => p.user_id === A).pronoun = 'he';
    const ok = (c, t) => { res.push((c ? 'ok   ' : 'FAIL ') + t); if (!c) fails++; };
    const pb = await m.page(b, B, { viewport: { width: 390, height: 844 } });
    await pb.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(900);
    const sakrCard = `.review[data-ru="${A}"]`;
    ok(await pb.$(`${sakrCard} [data-like]`) !== null, 'she can like my review');
    ok(await pb.$(`.review[data-ru="${B}"] [data-like]`) === null, 'she cannot like her own');

    // double-tap for a heart
    await pb.$eval(sakrCard, e => e.scrollIntoView({ block: 'center' })); await wait(200);
    const box = await (await pb.$(`${sakrCard} p`)).boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await pb.mouse.click(x, y); await wait(120); await pb.mouse.click(x, y); await wait(500);
    let r = m.db.review_reactions.find(q => q.user_id === B && q.review_user === A);
    ok(r && r.emoji === '❤️' && r.kind === 'film' && r.item_id === '666277', 'double-tap saves a heart: ' + JSON.stringify(r && r.emoji));
    ok(await pb.$eval(`${sakrCard} [data-like]`, e => e.getAttribute('aria-pressed') === 'true'), 'the like reads as on');
    ok(await pb.$(`${sakrCard} .react-chip.mine`) !== null, 'her heart shows under my review');

    // pick another
    await pb.click(`${sakrCard} [data-react]`); await wait(250);
    ok(await pb.$('.react-pick') !== null, 'the picker opens');
    await pb.screenshot({ path: shots + ename + '-picker.png' });
    await pb.click('.react-pick [data-emoji="😂"]'); await wait(400);
    r = m.db.review_reactions.filter(q => q.user_id === B && q.review_user === A);
    ok(r.length === 1 && r[0].emoji === '😂', 'picking 😂 replaces the heart (one each)');
    ok(await pb.$('.react-pick') === null, 'the picker closes');

    // reply
    await pb.click(`${sakrCard} [data-reply]`); await wait(250);
    await pb.fill(`${sakrCard} .reply-in input`, 'Enta 3ayat aslan 😭'); await pb.keyboard.press('Enter'); await wait(500);
    const rp = m.db.review_replies.find(q => q.user_id === B);
    ok(rp && rp.body === 'Enta 3ayat aslan 😭' && rp.review_user === A && rp.user_name === 'Lina', 'her reply is saved');
    ok(await pb.$eval(`${sakrCard} .thread`, e => e.textContent.includes('Enta 3ayat aslan')), 'and shows in the thread');

    // he sees it, reacts back, and replies on his own review
    const pa = await m.page(b, A, { viewport: { width: 390, height: 844 } });
    await pa.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(900);
    ok(await pa.$eval(`${sakrCard} .reacts`, e => e.textContent.includes('😂')), 'I see her 😂 on my review');
    ok(await pa.$eval(`${sakrCard} .thread`, e => e.textContent.includes('Lina') && e.textContent.includes('Enta 3ayat aslan')), 'I see her reply, with her name');
    ok(await pa.$(`${sakrCard} .react-chip.mine`) === null, 'her reaction is not mine to take back');
    await pa.click(`.review[data-ru="${B}"] [data-like]`); await wait(400);
    ok(m.db.review_reactions.some(q => q.user_id === A && q.review_user === B && q.emoji === '❤️'), 'the like button saves a heart too');
    await pa.click(`${sakrCard} [data-reply]`); await wait(200);
    await pa.fill(`${sakrCard} .reply-in input`, 'Mesh ana elly 3ayat'); await pa.click(`${sakrCard} .reply-in button`); await wait(500);
    ok(m.db.review_replies.filter(q => q.review_user === A).length === 2, 'I can reply under my own review');
    await pa.screenshot({ path: shots + ename + '-thread.png', fullPage: false });
    await pa.evaluate(s => document.querySelector(s).scrollIntoView({ block: 'center' }), sakrCard); await wait(200);
    await pa.screenshot({ path: shots + ename + '-thread.png' });

    // take back and delete
    await pa.click(`.review[data-ru="${B}"] [data-like]`); await wait(400);
    ok(!m.db.review_reactions.some(q => q.user_id === A), 'tapping the heart again takes it back');
    const mineReply = m.db.review_replies.find(q => q.user_id === A);
    await pa.click(`[data-unreply="${mineReply.id}"]`); await wait(400);
    ok(await pa.$(`[data-unreply="${mineReply.id}"]`) === null, 'I can delete my reply');
    ok(await pa.$(`[data-unreply="${rp.id}"]`) === null, 'but not hers');
    await pa.click('.toast-act'); await wait(400);
    ok(m.db.review_replies.some(q => q.id === mineReply.id) && await pa.$(`[data-unreply="${mineReply.id}"]`) !== null, 'Undo brings my reply back (the server never lost it)');
    await pa.click(`[data-unreply="${mineReply.id}"]`); await wait(1500);
    ok(m.db.review_replies.some(q => q.id === mineReply.id), 'during the Undo window the server still has it');
    await pa.evaluate(() => window.dispatchEvent(new Event('focus'))); await wait(900);
    ok(await pa.$(`[data-unreply="${mineReply.id}"]`) === null, 'and a refresh does not bring it back on screen');
    await wait(5500);
    ok(!m.db.review_replies.some(q => q.id === mineReply.id), 'after the window the server deletes it');
    m.db.review_replies.push(mineReply);

    // dark theme look
    const pd = await m.page(b, A, { viewport: { width: 390, height: 844 }, mode: 'evening' });
    await pd.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(900);
    await pd.evaluate(s => document.querySelector(s).scrollIntoView({ block: 'center' }), sakrCard); await wait(200);
    await pd.screenshot({ path: shots + ename + '-thread-dark.png' });

    // notes for her, and the greeting
    await pa.goto(BASE + '#/profile', { waitUntil: 'networkidle' }); await wait(700);
    ok(await pa.$eval('.notes-for .section-h', e => e.textContent.includes('Lina')), 'my profile has notes for Lina');
    ok(await pa.$eval('.notes-for .hint', e => e.textContent.includes('she opens')), 'and calls her she');
    await pa.fill('#gn-text', 'Sabah el 5eer ya clementina 🍊'); await pa.click('#gn-form .primary'); await wait(500);
    ok(m.db.greetings.length === 1 && m.db.greetings[0].author === A, 'the note is saved as mine');
    await pa.fill('#gn-text', 'Second one'); await pa.click('#gn-form .primary'); await wait(500);
    ok(await pa.$$eval('.gn-list li', l => l.length) === 2, 'both notes are listed');
    await pa.evaluate(() => document.querySelector('.notes-for').scrollIntoView({ block: 'center' })); await wait(200);
    await pa.screenshot({ path: shots + ename + '-notes.png' });

    const pb2 = await m.page(b, B, { viewport: { width: 390, height: 844 } });
    await pb2.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(1400);
    ok(await pb2.$('.greet') !== null, 'she is greeted when she opens the app');
    const note = await pb2.$eval('.greet-note', e => e.textContent).catch(() => '');
    ok(note === 'Sabah el 5eer ya clementina 🍊', 'with my oldest note first: ' + note);
    ok(await pb2.$eval('.greet-from', e => e.textContent.includes('Sakr')), 'signed from me');
    ok(await pb2.$eval('.greet-face img', e => e.src.endsWith('clementine.webp')), 'with her clementine');
    await pb2.screenshot({ path: shots + ename + '-greet.png' });
    ok(await pb2.$('.notes-for') === null || !(await pb2.$eval('#view-profile', e => e.textContent.includes('Sabah el 5eer'))), 'she cannot see my list');
    ok(!(await pb2.evaluate(() => JSON.stringify(localStorage)).then(t => t.includes('Second one') && t.includes('Sabah el 5eer'))), 'her phone never holds both notes');
    await pb2.mouse.click(200, 400); await wait(600);
    ok(await pb2.$('.greet') === null, 'a tap lets her in');
    // the next open shows the other note
    const pb3 = await m.page(b, B, { viewport: { width: 390, height: 844 }, mode: 'evening' });
    await pb3.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(1400);
    const note2 = await pb3.$eval('.greet-note', e => e.textContent).catch(() => '');
    ok(note2 === 'Second one', 'next time, the other note: ' + note2);
    await pb3.screenshot({ path: shots + ename + '-greet-dark.png' });
    // each note once: when she has seen them all, no note, not an old one again
    const pb4 = await m.page(b, B, { viewport: { width: 390, height: 844 } });
    await pb4.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(1400);
    ok(await pb4.$('.greet') === null, 'after that, no note: each one shows once');
    await pb4.ctx.close();
    await pa.goto(BASE + '#/profile', { waitUntil: 'networkidle' }); await pa.reload({ waitUntil: 'networkidle' }); await wait(900);
    ok(await pa.$$eval('.gn-f', l => l.every(x => x.textContent.includes('Seen'))), 'my list says both were shown');
    // I am not greeted (she wrote me nothing)
    const pa2 = await m.page(b, A, { viewport: { width: 390, height: 844 } });
    await pa2.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(1400);
    ok(await pa2.$('.greet') === null, 'no notes for me, no greeting for me');

    // blind ratings: her stars and words stay face down until I rate it too
    const m3 = world();
    m3.db.reviews.find(q => q.tmdb_id === 843 && q.user_id === A).review = 'The bus scene. That is all.';
    const pv = await m3.page(b, A, { viewport: { width: 320, height: 700 } });
    await pv.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(900);
    const stub = 'a.ticket[href$="/120467"]';
    ok(await pv.$eval(stub, e => !!e.querySelector('.stars.unrated') && !e.querySelector('[aria-label$="out of 5"]')), 'blind: the list does not show her stars before I rate it');
    ok(await pv.$eval('a.ticket[href$="/666277"]', e => !!e.querySelector('[aria-label="4.3 out of 5"], [aria-label="4.5 out of 5"], [aria-label="4 out of 5"]')), 'once we both rated, the list shows our stars');
    await pv.goto(BASE + '#/film/120467', { waitUntil: 'networkidle' }); await wait(900);
    const herCard = `.review[data-ru="${B}"]`;
    ok(await pv.$(`${herCard}.sealed`) !== null, 'blind: her review lies face down');
    ok(await pv.$eval(herCard, e => e.textContent.includes('Hidden until you rate it.') && !e.querySelector('[aria-label$="out of 5"]') && !e.querySelector('[data-like], [data-reply]')), 'no stars, no reactions, no replies on it');
    await pv.$eval(herCard, e => e.scrollIntoView({ block: 'center' })); await wait(200);
    await pv.screenshot({ path: shots + ename + '-blind.png' });
    ok(await pv.$eval(herCard, e => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= innerWidth), 'the hidden card fits at 320 px');
    await pv.focus('#r-stars'); for (let i = 0; i < 8; i++) await pv.keyboard.press('ArrowRight');
    await pv.click('#r-save'); await wait(700);
    ok(m3.db.reviews.some(q => q.tmdb_id === 120467 && q.user_id === A && q.stars === 4), 'I rate it 4');
    ok(await pv.$(`${herCard}.unveil:not(.sealed) [aria-label="5 out of 5"]`) !== null, 'and hers turns over: 5 stars');
    await wait(700);
    await pv.screenshot({ path: shots + ename + '-blind-open.png' });
    await pv.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(700);
    ok(await pv.$eval(stub, e => !!e.querySelector('[aria-label="4.5 out of 5"]')), 'and the list shows our stars now');
    // her side: my words on a film she has not rated, and she looks anyway
    const pw = await m3.page(b, B, { viewport: { width: 390, height: 844 }, mode: 'evening' });
    await pw.goto(BASE + '#/film/843', { waitUntil: 'networkidle' }); await wait(900);
    ok(await pw.$eval(`.review[data-ru="${A}"]`, e => e.classList.contains('sealed') && !e.textContent.includes('bus scene')), 'blind for her too: my words are not on the page');
    await pw.$eval(`.review[data-ru="${A}"]`, e => e.scrollIntoView({ block: 'center' })); await wait(200);
    await pw.screenshot({ path: shots + ename + '-blind-dark.png' });
    await pw.click('[data-peek]'); await wait(400);
    ok(await pw.$eval(`.review[data-ru="${A}"]`, e => !e.classList.contains('sealed') && e.textContent.includes('bus scene') && !!e.querySelector('[aria-label="5 out of 5"]')), 'Show anyway turns it over without rating');
    ok(!m3.db.reviews.some(q => q.tmdb_id === 843 && q.user_id === B), 'and saves nothing');
    const pn = await m3.page(b, A, { viewport: { width: 390, height: 844 } });
    await pn.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(900);
    ok(await pn.$(`${herCard}.sealed`) === null && await pn.$(`${herCard} [aria-label="4 out of 5"]`) !== null, 'where I already rated, hers shows as before');

    // before the reactions migration has run: nothing new shows, nothing breaks
    const m2 = world(); m2.noV4 = true;
    const po = await m2.page(b, B, { viewport: { width: 390, height: 844 } });
    await po.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(1200);
    ok(await po.$('[data-like], [data-reply], .greet') === null, 'without the new tables: no buttons, no greeting');
    await po.goto(BASE + '#/profile', { waitUntil: 'networkidle' }); await wait(500);
    ok(await po.$('.notes-for') === null, 'and no notes section');

    const errs = [pa, pb, pb2, pb3, pa2, pd, po, pv, pw, pn].flatMap(p => p.errors);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    console.log(ename); res.forEach(l => console.log(l));
    await b.close();
  }
  console.log(fails ? `${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
