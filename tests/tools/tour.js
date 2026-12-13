// Phone screenshots of each new feature, for showing the user what was built.
const fs = require('fs');
const { chromium } = require('playwright'); const { world, A, B } = require('../lib/world'); const { BASE, FIXTURES, OUT, TMDB_KEY } = require('../lib/paths');
const wait = ms => new Promise(r => setTimeout(r, ms));
const out = OUT + '/tour/'; fs.mkdirSync(out, { recursive: true });
const t = (d, h = 18) => new Date(Date.UTC(2026, 11, d, h)).toISOString();
(async () => {
  const b = await chromium.launch();
  const m = world();
  // the partner is Noor in these pictures
  for (const tb of Object.values(m.db)) if (Array.isArray(tb)) for (const r of tb) for (const k of ['user_name', 'name', 'updated_by_name']) if (r[k] === 'Lina') r[k] = 'Noor';
  m.db.profiles.find(p => p.user_id === A).pronoun = 'he';
  m.db.profiles.find(p => p.user_id === B).pronoun = 'she';
  for (const x of [...m.db.movies, ...m.db.shows, ...m.db.books]) x.added_by = A;
  for (const id of [4935, 843]) { const x = m.db.movies.find(y => y.tmdb_id === id); x.added_by = B; x.created_at = t(8); }
  m.db.reviews.find(r => r.user_id === B && r.tmdb_id === 666277).updated_at = t(8);
  // reactions and replies on Past Lives
  m.db.review_reactions.push(
    { kind: 'film', item_id: '666277', review_user: A, user_id: B, emoji: '❤️', created_at: t(8, 19) },
    { kind: 'film', item_id: '666277', review_user: B, user_id: A, emoji: '😭', created_at: t(8, 20) });
  m.db.review_replies.push(
    { id: 'r1', kind: 'film', item_id: '666277', review_user: A, user_id: B, user_name: 'Noor', body: 'The bar scene got me too', created_at: t(8, 19) },
    { id: 'r2', kind: 'film', item_id: '666277', review_user: B, user_id: A, user_name: 'Sakr', body: 'Same, that last shot', created_at: t(8, 20) });
  // notes for her
  m.db.greetings.push({ id: 'g1', author: A, body: 'Good morning. Movie tonight?', created_at: t(9) });
  // a memory with a photo
  m.files.set('stubs/film/666277/p.jpg', { type: 'image/jpeg', bytes: fs.readFileSync(FIXTURES + '/photo.jpg'), by: A });
  m.db.memories.push({ kind: 'film', item_id: '666277', how: 'cinema', note: 'First film we saw at the cinema together.', photo: 'film/666277/p.jpg', updated_by: A, updated_at: t(3) });
  m.db.memories.push({ kind: 'film', item_id: '843', how: 'call', note: 'Watched it on a call, you fell asleep.', photo: null, updated_by: B, updated_at: t(2) });
  // shows: she is two episodes ahead and wrote a review from there
  m.db.show_progress.push({ user_id: B, tmdb_id: 1396, season: 2, episode: 7, updated_at: t(8) });
  m.db.show_reviews.push({ tmdb_id: 1396, user_id: B, user_name: 'Noor', stars: 5, review: 'The desert episode is insane', season: 2, episode: 7, updated_at: t(8) });

  const shot = async (p, name) => { await wait(300); await p.screenshot({ path: out + name + '.png' }); console.log('shot', name); };
  const closeGreet = async p => { if (await p.$('.greet')) { await p.mouse.click(200, 400); await wait(600); } };
  const center = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); if (e) e.scrollIntoView({ block: 'center' }); }, sel);

  // 1. Noor opens the app: the greeting
  const pb = await m.page(b, B);
  await pb.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(1500);
  await shot(pb, '01-greeting');

  // Sakr's phone, with "last looked" set to 1 December so her recent things show as new
  const pa = await m.page(b, A);
  await pa.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(800);
  await pa.evaluate(([uid, base]) => localStorage.setItem('2222.seen', JSON.stringify({ uid, base, at: {} })), [A, Date.parse(t(1))]);
  await pa.reload({ waitUntil: 'networkidle' }); await wait(1000); await closeGreet(pa);
  await shot(pa, '02-home-new-dots');

  await pa.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(1200);
  await shot(pa, '03-film-added-by');
  await center(pa, `.review[data-ru="${B}"]`); await shot(pa, '04-reactions-replies');
  await center(pa, '.memory, .mem, #m-add'); await shot(pa, '05-memory');

  await pa.goto(BASE + '#/show/1396', { waitUntil: 'networkidle' }); await wait(1200);
  await center(pa, '.ahead'); await shot(pa, '06-spoiler');

  await pa.goto(BASE + '#/us', { waitUntil: 'networkidle' }); await wait(1200);
  await shot(pa, '07-us-top');
  await center(pa, '.match, .taste, .pairs'); await shot(pa, '08-us-disagree');
  await center(pa, '.tl'); await shot(pa, '09-us-memories');
  await center(pa, '#spin-go'); await pa.click('#spin-go'); await wait(3500); await center(pa, '.spin'); await shot(pa, '10-roulette');
  if (await pa.$('#wrap-go')) { await pa.click('#wrap-go'); await wait(700); await shot(pa, '11-wrapped'); await pa.mouse.click(330, 420); await wait(500); await shot(pa, '12-wrapped-2'); await pa.keyboard.press('Escape'); }

  await pa.goto(BASE + '#/profile', { waitUntil: 'networkidle' }); await wait(1000);
  await center(pa, '.notes-for'); await shot(pa, '13-notes-for-noor');

  const errs = [...pa.errors, ...pb.errors]; if (errs.length) console.log('ERRORS', errs);
  await b.close();
})();
