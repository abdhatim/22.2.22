// Memories (with a photo) and not watching ahead, in Chromium and WebKit, plus the app before those tables exist.
const { chromium, webkit } = require('playwright'); const { world, A, B } = require('../lib/world'); const { BASE, FIXTURES, ROOT, TMDB_KEY, shots: shotsDir } = require('../lib/paths');
const wait = ms => new Promise(r => setTimeout(r, ms));
const shots = shotsDir('stubs');
const PHOTO = FIXTURES + '/photo.jpg';
const jpegSize = buf => { // width, height from the SOF marker
  for (let i = 2; i < buf.length;) { if (buf[i] !== 0xFF) return null; const mk = buf[i + 1], len = buf.readUInt16BE(i + 2); if (mk >= 0xC0 && mk <= 0xC2) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)]; i += 2 + len; }
  return null;
};
(async () => {
  let fails = 0;
  for (const [ename, eng] of [['chromium', chromium], ['webkit', webkit]]) {
    const b = await eng.launch(); const m = world(); const res = []; const errs = [];
    const ok = (c, msg) => { res.push((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
    m.db.profiles.find(p => p.user_id === A).pronoun = 'he';
    const pa = await m.page(b, A); pa.on('pageerror', e => errs.push(e.message));
    const pb = await m.page(b, B); pb.on('pageerror', e => errs.push('B: ' + e.message));

    // ---- a stub on Past Lives
    await pa.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(800);
    ok(await pa.$('#m-add') !== null, 'a watched film offers a ticket stub');
    await pa.goto(BASE + '#/film/976893', { waitUntil: 'networkidle' }); await wait(600);
    ok(await pa.$('#m-add') === null, 'a watchlist film does not');
    await pa.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(700);
    await pa.click('#m-add'); await wait(300);
    ok(await pa.$('#m-form') !== null, 'the form opens');
    await pa.fill('#m-note', 'You cried at the bar scene. I did too.');
    await pa.click('[data-how="cinema"]'); await wait(200);
    ok(await pa.$eval('#m-note', e => e.value).then(v => v.startsWith('You cried')), 'typing survives picking How');
    ok(await pa.$('#m-place') === null, 'no Where field');
    await pa.fill('#m-note', 'You cried at the bar scene. I did too.');
    await pa.setInputFiles('#m-file', PHOTO); await wait(1500);
    ok(await pa.$eval('.mem-photo .polaroid img', e => e.complete && e.naturalWidth > 0), 'the photo previews');
    ok(await pa.$eval('#m-note', e => e.value).then(v => v.startsWith('You cried')), 'the note survives the preview');
    await pa.evaluate(() => document.querySelector('#m-form').scrollIntoView({ block: 'center' })); await wait(150);
    await pa.screenshot({ path: shots + ename + '-form.png' });
    await pa.click('#m-save'); await wait(1200);
    const row = m.db.memories.find(x => x.kind === 'film' && x.item_id === '666277');
    ok(row && row.place == null && row.how === 'cinema' && row.note.startsWith('You cried') && row.updated_by === A, 'the stub is saved: ' + JSON.stringify(row && { ...row, photo: !!row.photo }));
    ok(row && /^film\/666277\/[0-9a-f-]+\.jpg$/.test(row.photo) && m.files.has('stubs/' + row.photo), 'the photo is in the stubs bucket');
    const f = row && m.files.get('stubs/' + row.photo), size = f && jpegSize(f.bytes);
    ok(f && f.type === 'image/jpeg' && size && Math.max(...size) === 1600 && size[0] / size[1] === 4 / 3, 'shrunk to 1600px, same shape: ' + (size && size.join('x')) + ' ' + (f && f.bytes.length) + ' bytes');
    ok(await pa.$eval('.mem .polaroid img', e => e.complete && e.naturalWidth > 0), 'the polaroid shows');
    ok(await pa.$eval('.mem', e => !e.textContent.includes('Where') && e.textContent.includes('You cried') && e.textContent.includes('Cinema') && e.textContent.includes('Added by Sakr')), 'the card reads right');
    await pa.evaluate(() => document.querySelector('.mem').scrollIntoView({ block: 'center' })); await wait(300);
    await pa.screenshot({ path: shots + ename + '-card.png' });
    await pa.emulateMedia({ colorScheme: 'dark' }); await wait(300);
    await pa.screenshot({ path: shots + ename + '-card-dark.png' });
    await pa.emulateMedia({ colorScheme: 'light' });

    // she sees it, from a signed link, and it counts as new for her
    await pb.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(800);
    await pb.evaluate(() => { const s = JSON.parse(localStorage.getItem('2222.seen')); s.base = 1; localStorage.setItem('2222.seen', JSON.stringify(s)); });
    await pb.reload({ waitUntil: 'networkidle' }); await wait(800);
    ok(await pb.$('a.ticket.fresh[href="#/film/666277"]') !== null, 'her Past Lives card has a dot');
    await pb.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(1200);
    ok(await pb.$eval('.mem .polaroid img', e => e.complete && e.naturalWidth > 0 && e.src.includes('/object/sign/stubs/')), 'she sees the photo through a signed link');
    // she edits: a new place, and takes the photo off
    await pb.click('#m-edit'); await wait(300);
    ok(await pb.$eval('#m-note', e => e.value.startsWith('You cried')) && await pb.$eval('[data-how="cinema"]', e => e.getAttribute('aria-pressed') === 'true'), 'the form starts from what is there');
    await pb.fill('#m-note', 'We both cried.'); await pb.click('#m-unphoto'); await wait(200);
    await pb.click('#m-save'); await wait(900);
    const row2 = m.db.memories.find(x => x.item_id === '666277');
    ok(row2.note === 'We both cried.' && row2.how === 'cinema' && row2.photo === null && row2.updated_by === B, 'her change is saved');
    ok(!m.files.has('stubs/' + row.photo), 'the old photo is deleted from the bucket');
    ok(await pb.$eval('.mem', e => e.textContent.includes('Added by Lina') && !e.querySelector('.polaroid')), 'and the card follows');
    // a new photo again, then cancel leaves it as it was
    await pb.click('#m-edit'); await wait(200); await pb.setInputFiles('#m-file', PHOTO); await wait(1200); await pb.click('#m-cancel'); await wait(300);
    ok(m.db.memories.find(x => x.item_id === '666277').photo === null && m.files.size === 0, 'cancel uploads nothing');
    // Us: the timeline
    await pb.goto(BASE + '#/us', { waitUntil: 'networkidle' }); await wait(800);
    ok(await pb.$$eval('.tl li', x => x.length) === 1 && await pb.$eval('.tl', e => e.textContent.includes('Past Lives') && e.textContent.includes('Cinema') && e.textContent.includes('We both cried.')), 'the stub is on Us');
    await pb.evaluate(() => document.querySelector('.stubs').scrollIntoView()); await wait(200);
    await pb.screenshot({ path: shots + ename + '-timeline.png' });
    // delete
    await pb.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(700);
    await pb.click('#m-edit'); await wait(200); await pb.click('#m-del'); await wait(300);
    ok(await pb.$('.ask-ov') !== null, 'delete asks first');
    await pb.click('.ask-ov [data-a="yes"]'); await wait(700);
    ok(!m.db.memories.some(x => x.item_id === '666277') && await pb.$('#m-add') !== null, 'deleted');

    // a photo, then the film goes: the photo goes too
    await pa.goto(BASE + '#/film/843', { waitUntil: 'networkidle' }); await wait(700);
    await pa.click('#m-add'); await wait(200); await pa.setInputFiles('#m-file', PHOTO); await wait(1200); await pa.click('#m-save'); await wait(1000);
    ok(m.files.size === 1, 'a photo-only stub saves');
    await pa.click('#f-del'); await wait(300); await pa.click('.ask-ov [data-a="yes"]'); await wait(900);
    ok(m.files.size === 0, 'removing the film removes its photo');

    // storage down: says so, keeps the form
    await pa.goto(BASE + '#/film/19913', { waitUntil: 'networkidle' }); await wait(700);
    await pa.click('#m-add'); await wait(200); await pa.fill('#m-note', 'Home');
    await pa.setInputFiles('#m-file', PHOTO); await wait(1200);
    m.storageDown = true; await pa.click('#m-save'); await wait(900); m.storageDown = false;
    ok(await pa.$('#m-form') !== null && await pa.$eval('#m-note', e => e.value) === 'Home', 'a failed upload keeps the form');
    ok(await pa.$eval('#toast', e => e.textContent.startsWith('Could not save')), 'and says so: ' + await pa.$eval('#toast', e => e.textContent));
    ok(!m.db.memories.some(x => x.item_id === '19913'), 'nothing half-saved');

    // ---- shows: watching ahead (shared place is S2 E5)
    await pb.goto(BASE + '#/show/1396', { waitUntil: 'networkidle' }); await wait(800);
    ok(await pb.$eval('#s-next', e => e.textContent.trim() === '+1 together'), '+1 together');
    await pb.click('#s-alone'); await wait(500); await pb.click('#s-alone'); await wait(500);
    const pr = m.db.show_progress.find(x => x.user_id === B);
    ok(pr && pr.season === 2 && pr.episode === 7, 'two alone: S2 E7 for her only: ' + JSON.stringify(pr));
    ok(m.db.shows.find(x => x.tmdb_id === 1396).episode === 5, 'the shared place stays at E5');
    ok(await pb.$eval('.ahead', e => e.textContent.includes("You're 2 episodes ahead (S2 E7)")), 'she is told she is ahead');
    await pb.evaluate(() => document.querySelector('.film > .ticket').scrollIntoView()); await wait(150);
    await pb.screenshot({ path: shots + ename + '-ahead.png' });
    // undo puts it back to E6
    await pb.click('#s-alone'); await wait(400); await pb.click('.toast-act'); await wait(600);
    ok(m.db.show_progress.find(x => x.user_id === B).episode === 7, 'undo goes back one');
    // she writes a review from S2 E7
    await pb.click('#r-stars', { position: { x: 10, y: 8 } }).catch(() => {});
    await pb.fill('#r-text', 'Jesse in the desert episode is insane'); await pb.click('#r-save'); await wait(700);
    const rv = m.db.show_reviews.find(x => x.user_id === B && x.tmdb_id === 1396);
    ok(rv && rv.season === 2 && rv.episode === 7, 'her review remembers S2 E7: ' + JSON.stringify(rv && [rv.season, rv.episode]));

    await pa.goto(BASE + '#/show/1396', { waitUntil: 'networkidle' }); await pa.reload({ waitUntil: 'networkidle' }); await wait(900);
    ok(await pa.$eval('.ahead', e => e.textContent.includes('Lina is 2 episodes ahead (S2 E7)')), 'he is told she is ahead');
    ok(await pa.$(`.review[data-ru="${B}"] .spoiler`) !== null, 'her review is blurred for him');
    ok(await pa.$eval(`.review[data-ru="${B}"] .spoil-btn`, e => e.textContent.includes('Spoiler (S2 E7)')), 'and says where it was written');
    await pa.evaluate(s => document.querySelector(s).scrollIntoView({ block: 'center' }), `.review[data-ru="${B}"]`); await wait(150);
    await pa.screenshot({ path: shots + ename + '-spoiler.png' });
    await pa.click(`.review[data-ru="${B}"] .spoil-btn`); await wait(300);
    ok(await pa.$(`.review[data-ru="${B}"] .spoiler`) === null && await pa.$eval(`.review[data-ru="${B}"] p`, e => e.textContent.includes('desert')), 'read anyway shows it');
    await pa.reload({ waitUntil: 'networkidle' }); await wait(900);
    await pa.click('#s-next'); await wait(500); await pa.click('#s-next'); await wait(700);
    ok(m.db.shows.find(x => x.tmdb_id === 1396).episode === 7, 'two together: S2 E7');
    ok(await pa.$('.ahead') === null && await pa.$(`.review[data-ru="${B}"] .spoiler`) === null, 'caught up: no warning, no blur');
    ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
    console.log(ename); res.forEach(x => { if (x.startsWith('FAIL') || process.env.V) console.log(x); });
    await b.close();
  }

  // ---- without the reactions and memories migration: no stubs, no alone, show reviews still save
  {
    const b = await chromium.launch(); const m = world(); m.noV4 = true; const res = [];
    const ok = (c, msg) => { res.push((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
    const pa = await m.page(b, A); const errs = []; pa.on('pageerror', e => errs.push(e.message));
    await pa.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(800);
    ok(await pa.$('#m-add') === null && await pa.$('.mem') === null, 'no stub section');
    await pa.goto(BASE + '#/show/1396', { waitUntil: 'networkidle' }); await wait(800);
    ok(await pa.$('#s-alone') === null && await pa.$eval('#s-next', e => e.textContent.trim() === '+1 episode'), 'plain progress');
    await pa.fill('#r-text', 'Still saves'); await pa.click('#r-save'); await wait(700);
    ok(m.db.show_reviews.some(x => x.user_id === A && x.tmdb_id === 1396 && x.review === 'Still saves'), 'a show review saves without the new columns');
    await pa.goto(BASE + '#/us', { waitUntil: 'networkidle' }); await wait(700);
    ok(await pa.$('.stubs') === null, 'no stubs on Us');
    ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
    console.log('no v4'); res.forEach(x => { if (x.startsWith('FAIL') || process.env.V) console.log(x); });
    await b.close();
  }
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
