// Layout of the new features in their busy states, at every phone width down to 320, both engines, light and dark.
// Rich data (long names, long replies, Arabic, photos, spoilers) and open menus, forms and overlays.
const fs = require('fs');
const { chromium, webkit } = require('playwright'); const { world, A, B } = require('../lib/world'); const { BASE, FIXTURES, ROOT, TMDB_KEY, shots: shotsDir } = require('../lib/paths');
const wait = ms => new Promise(r => setTimeout(r, ms));
const WIDTHS = (process.env.WIDTHS || '320,360,370,390,430,768,1280').split(',').map(Number);
const SHOTS = shotsDir('states');
const t = (d, h = 18) => new Date(Date.UTC(2026, 11, d, h)).toISOString();
const LONG = 'Abdelrahman Hamoelfager';

function richWorld() {
  const m = world();
  for (const tb of Object.values(m.db)) if (Array.isArray(tb)) for (const r of tb) for (const k of ['user_name', 'name', 'updated_by_name']) if (r[k] === 'Lina') r[k] = 'Noor'; else if (r[k] === 'Sakr') r[k] = LONG;
  m.db.profiles.find(p => p.user_id === A).pronoun = 'he';
  m.db.profiles.find(p => p.user_id === B).pronoun = 'she';
  for (const x of [...m.db.movies, ...m.db.shows, ...m.db.books]) x.added_by = A;
  for (const id of [4935, 843]) { const x = m.db.movies.find(y => y.tmdb_id === id); x.added_by = B; x.created_at = t(8); }
  const R = (item, ru, u, e, h) => ({ kind: 'film', item_id: item, review_user: ru, user_id: u, emoji: e, created_at: t(8, h) });
  m.db.review_reactions.push(R('666277', A, B, '👩‍❤️‍👨', 19), R('666277', B, A, '🇪🇬', 20));
  const long = 'This is a really long reply that keeps going and going so we can see how the thread wraps on a small phone, ' + 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  m.db.review_replies.push(
    { id: 'r1', kind: 'film', item_id: '666277', review_user: A, user_id: B, user_name: 'Noor', body: long, created_at: t(8, 19) },
    { id: 'r2', kind: 'film', item_id: '666277', review_user: A, user_id: A, user_name: LONG, body: 'مشهد البار كان حلو جدا 😭 and the ending', created_at: t(8, 20) },
    { id: 'r3', kind: 'film', item_id: '666277', review_user: B, user_id: A, user_name: LONG, body: 'Same', created_at: t(8, 21) });
  m.db.greetings.push({ id: 'g1', author: A, body: 'Good morning. ' + 'I hope today is kind to you and that the coffee is good and the tram is on time. '.repeat(4), created_at: t(9) });
  m.files.set('stubs/film/666277/p.jpg', { type: 'image/jpeg', bytes: fs.readFileSync(FIXTURES + '/photo.jpg'), by: A });
  m.db.memories.push({ kind: 'film', item_id: '666277', how: 'cinema', note: 'First film we saw at the cinema together. ' + 'We stayed for the credits and talked the whole way home. '.repeat(2), photo: 'film/666277/p.jpg', updated_by: A, updated_at: t(3) });
  m.db.memories.push({ kind: 'film', item_id: '843', how: 'call', note: 'Supercalifragilisticexpialidociousssssssssssssssssssss on a call', photo: null, updated_by: B, updated_at: t(2) });
  m.db.show_progress.push({ user_id: B, tmdb_id: 1396, season: 2, episode: 7, updated_at: t(8) });
  m.db.show_reviews.push({ tmdb_id: 1396, user_id: B, user_name: 'Noor', stars: 5, review: 'The desert episode is insane', season: 2, episode: 7, updated_at: t(8) });
  return m;
}

const probe = () => {
  const W = innerWidth, H = innerHeight, out = [];
  if (document.scrollingElement.scrollWidth > W + 1) out.push(`page is ${document.scrollingElement.scrollWidth}px wide`);
  const scope = document.querySelectorAll('main:not([hidden]) *, .wrap *, .greet *, .photo-ov *, .react-pick *, .masthead *, .sections *, #toast *');
  for (const el of scope) {
    if (el.closest('[hidden],.results,.sr-only,[aria-hidden="true"],.perforation,.w-strip,.spin-reel')) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    if (r.right > W + 1 || r.left < -1) { out.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} spills ${Math.round(r.left)}..${Math.round(r.right)} of ${W}`); if (out.length > 4) break; }
  }
  for (const el of document.querySelectorAll('main:not([hidden]) button, .wrap button, .label, .react-chip, .reply-b, .mem-note, .greet-note, .w-big, .w-kick')) {
    if (el.closest('[hidden]')) continue;
    const cs = getComputedStyle(el);
    if ((cs.overflow === 'hidden' || cs.overflowX === 'hidden') && cs.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 1) out.push(`clipped: "${el.textContent.trim().slice(0, 30)}"`);
    if (cs.overflowY === 'hidden' && !cs.webkitLineClamp && el.scrollHeight > el.clientHeight + 2 && el.clientHeight > 0 && !el.matches('.w-stage')) out.push(`cut at the bottom: "${el.textContent.trim().slice(0, 30)}"`);
  }
  /* overlays: their content fits the screen or can scroll */
  for (const ov of document.querySelectorAll('.wrap .w-slide, .greet-card, .greet .greet-note, .photo-ov img')) {
    const r = ov.getBoundingClientRect();
    if (r.top < -1 || r.bottom > H + 1) { const sc = ov.closest('[style*="overflow"], .greet, .wrap'); out.push(`${ov.className || ov.tagName} runs off screen ${Math.round(r.top)}..${Math.round(r.bottom)} of ${H}`); }
  }
  /* the picker sits on screen */
  const pk = document.querySelector('.react-pick'); if (pk) { const r = pk.getBoundingClientRect(); if (r.left < 0 || r.right > W || r.top < 0) out.push(`picker off screen ${Math.round(r.left)},${Math.round(r.top)}..${Math.round(r.right)}`); }
  /* two touch targets do not overlap */
  const btns = [...document.querySelectorAll('main:not([hidden]) .review button, .react-pick button, .reply-in button')].filter(b => b.offsetParent);
  for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
    const a = btns[i].getBoundingClientRect(), c = btns[j].getBoundingClientRect();
    if (btns[i].contains(btns[j]) || btns[j].contains(btns[i])) continue;
    if (!!btns[i].closest('.react-pick') !== !!btns[j].closest('.react-pick')) continue; /* the picker floats over the card */
    if (a.left < c.right - 2 && c.left < a.right - 2 && a.top < c.bottom - 2 && c.top < a.bottom - 2) { out.push(`buttons overlap: "${btns[i].textContent.trim().slice(0, 12)}" / "${btns[j].textContent.trim().slice(0, 12)}"`); break; }
  }
  return [...new Set(out)];
};

(async () => {
  let runs = 0, bad = 0; const errs = [];
  for (const [ename, eng] of [['chromium', chromium], ['webkit', webkit]].filter(([n]) => !process.argv[2] || n === process.argv[2])) {   // node states.js webkit: one browser
    const b = await eng.launch();
    for (const dark of [false, true]) for (const w of WIDTHS) {
      const H = w < 700 ? 760 : 900, tag = `${ename} ${w}${dark ? ' dark' : ''}`;
      const m = richWorld();
      const check = async (p, name) => {
        await wait(250); const issues = await p.evaluate(probe); runs++;
        if (issues.length) { bad++; console.log(`${tag} ${name}: ${issues.join(' | ')}`); }
        if (!dark && (w === 320 || w === 370) && ename === 'webkit' || process.env.ALLSHOTS) await p.screenshot({ path: `${SHOTS}${ename}-${w}${dark ? '-dark' : ''}-${name}.png` });
      };
      // her side: the long greeting
      const pb = await m.page(b, B, { viewport: { width: w, height: H }, mode: dark ? 'evening' : 'matinee' });
      await pb.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(1500);
      if (await pb.$('.greet')) await check(pb, 'greeting'); else console.log(tag, 'no greeting shown');
      errs.push(...pb.errors.map(e => `${tag} B: ${e}`)); await pb.ctx.close();

      const p = await m.page(b, A, { viewport: { width: w, height: H }, mode: dark ? 'evening' : 'matinee', push: 'BE6apdUt8Yl6xs_J4YtZJ_gbTFfFKGjLZ1dW5x6HNoC3' });
      await p.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(800);
      await p.evaluate(([uid, base]) => localStorage.setItem('2222.seen', JSON.stringify({ uid, base, at: {} })), [A, Date.parse(t(1))]);
      await p.reload({ waitUntil: 'networkidle' }); await wait(900);
      if (await p.$('.greet')) { await p.mouse.click(10, 10); await wait(600); }
      await check(p, 'home-new');

      await p.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(1100);
      await check(p, 'film');
      const her = `.review[data-ru="${B}"]`, mine = `.review[data-ru="${A}"]`;
      await p.evaluate(s => document.querySelector(s).scrollIntoView({ block: 'center' }), mine); await check(p, 'thread');
      await p.evaluate(s => document.querySelector(s).scrollIntoView({ block: 'center' }), her);
      await p.click(`${her} [data-react]`); await wait(300); await check(p, 'picker');
      await p.click(`${her} [data-more]`); await wait(250); await check(p, 'any-emoji');
      await p.keyboard.press('Escape'); await wait(200);
      await p.click(`${her} [data-reply]`); await wait(300); await p.fill(`${her} .reply-in input`, 'x'.repeat(120)); await check(p, 'reply-form');
      await p.evaluate(() => document.activeElement.blur());
      const mem = await p.$('.mem-b, .mem-photo, .polaroid');
      if (mem) { await mem.scrollIntoViewIfNeeded(); await check(p, 'memory'); }
      const img = await p.$('.polaroid img'); if (img) { await img.click(); await wait(500); if (await p.$('.photo-ov')) { await check(p, 'photo-view'); await p.keyboard.press('Escape'); await wait(300); } }
      const edit = await p.$('#m-edit'); if (edit) { await edit.click(); await wait(300); if (await p.$('#m-form')) { await p.evaluate(() => document.querySelector('#m-form').scrollIntoView({ block: 'center' })); await check(p, 'memory-form'); } }

      await p.goto(BASE + '#/show/1396', { waitUntil: 'networkidle' }); await wait(1000);
      await p.evaluate(() => { const e = document.querySelector('.ahead'); if (e) e.scrollIntoView({ block: 'center' }); }); await check(p, 'show-ahead');
      await p.evaluate(() => { const e = document.querySelector('.spoil-btn'); if (e) e.scrollIntoView({ block: 'center' }); }); await check(p, 'spoiler');

      await p.goto(BASE + '#/us', { waitUntil: 'networkidle' }); await wait(1000);
      await check(p, 'us');
      for (const sel of ['.match, .taste', '.tl']) { await p.evaluate(s => { const e = document.querySelector(s); if (e) e.scrollIntoView({ block: 'center' }); }, sel); await check(p, 'us-' + sel.slice(1, 6)); }
      await p.evaluate(() => document.querySelector('#spin-go').scrollIntoView({ block: 'center' })); await p.click('#spin-go'); await wait(3600); await check(p, 'roulette');
      if (await p.$('#wrap-go')) {
        await p.click('#wrap-go'); await wait(600);
        const n = await p.$$eval('.w-bar i', x => x.length);
        for (let k = 0; k < n; k++) { await check(p, 'wrapped-' + k); await p.keyboard.press('ArrowRight'); await wait(350); }
        await p.keyboard.press('Escape'); await wait(400);
      }
      await p.goto(BASE + '#/profile', { waitUntil: 'networkidle' }); await wait(900);
      await p.evaluate(() => { const e = document.querySelector('.notes-for'); if (e) e.scrollIntoView({ block: 'center' }); }); await check(p, 'notes-for');
      await p.evaluate(() => { const e = document.querySelector('.push-row'); if (e) e.scrollIntoView({ block: 'center' }); }); await check(p, 'push');
      errs.push(...p.errors.map(e => `${tag}: ${e}`));
      await p.ctx.close();
    }
    await b.close();
  }
  if (errs.length) console.log('ERRORS\n' + [...new Set(errs)].join('\n'));
  console.log(`states: ${runs} checks, ${bad} with problems, ${errs.length} page errors`);
  process.exit(bad || errs.length ? 1 : 0);
})();
