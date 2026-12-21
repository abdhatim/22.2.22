// The fixes from the code review: Undo keeps a review's replies, spoilers hide replies, bookmark moves are not news,
// a slow greeting is still shown, signing out stops notifications, another account's old phone address, overlays share one lock.
const { chromium, webkit } = require('playwright'); const { world, A, B } = require('../lib/world'); const { BASE, FIXTURES, ROOT, TMDB_KEY, shots: shotsDir } = require('../lib/paths');
const wait = ms => new Promise(r => setTimeout(r, ms));
const shots = shotsDir('fixes');
const KEY = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
const t = (d, h = 18) => new Date(Date.UTC(2026, 11, d, h)).toISOString();
/* a push service whose first address is one the other account left on this phone */
const FAKE = `(() => {
  let permission = 'granted', sub = null, n = 0;
  window.Notification = function () {}; Object.defineProperty(Notification, 'permission', { get: () => permission });
  Notification.requestPermission = async () => permission;
  window.PushManager = function () {};
  const pm = {
    getSubscription: async () => sub,
    subscribe: async () => { const ep = n++ === 0 ? 'https://push.example/taken' : 'https://push.example/new' + n; sub = { endpoint: ep, toJSON() { return { endpoint: ep, keys: { p256dh: 'P', auth: 'A' } }; }, unsubscribe: async () => { sub = null; return true; } }; return sub; },
  };
  Object.defineProperty(navigator, 'serviceWorker', { value: { addEventListener() {}, register: async () => ({}), getRegistration: async () => ({ pushManager: pm }) }, configurable: true });
})();`;
(async () => {
  let fails = 0;
  for (const [ename, eng] of [['chromium', chromium], ['webkit', webkit]]) {
    const b = await eng.launch(); const res = [];
    const ok = (c, msg) => { res.push((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
    const skipGreet = async p => { if (await p.$('.greet')) { await p.mouse.click(10, 10); await wait(500); } };

    // ---- 1. deleting my review, then Undo: the server never lost it, so her reply under it stays
    {
      const m = world();
      m.db.review_replies.push({ id: 'h1', kind: 'film', item_id: '666277', review_user: A, user_id: B, user_name: 'Lina', body: 'Agreed', created_at: t(5) });
      const p = await m.page(b, A); await p.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(1000); await skipGreet(p);
      await p.click('#r-del'); await wait(500);
      ok(await p.$(`.review[data-ru="${A}"] #r-del`) === null, 'review: gone from the screen');
      ok(m.db.reviews.some(r => r.user_id === A && r.tmdb_id === 666277), 'review: still on the server during Undo');
      await p.click('.toast-act'); await wait(500);
      ok(await p.$('#r-del') !== null && await p.$eval(`.review[data-ru="${A}"]`, e => e.textContent.includes('Agreed')), 'review: Undo brings it back with her reply');
      await p.click('#r-del'); await wait(7300);
      ok(!m.db.reviews.some(r => r.user_id === A && r.tmdb_id === 666277), 'review: without Undo, deleted after the window');
      // closing the app mid-Undo still deletes (the outbox keeps it)
      m.db.review_replies.push({ id: 'mine1', kind: 'film', item_id: '666277', review_user: B, user_id: A, user_name: 'Sakr', body: 'Mine', created_at: t(6) });
      await p.reload({ waitUntil: 'networkidle' }); await wait(1000); await skipGreet(p);
      ok(await p.$('.review.sealed [data-unreply]') === null && await p.$('[data-unreply="mine1"]') === null, 'with my review gone, hers lies face down again, replies and all');
      await p.click('[data-peek]'); await wait(300);
      await p.click('[data-unreply="mine1"]'); await wait(300);
      await p.evaluate(() => window.dispatchEvent(new Event('pagehide'))); await wait(1200);
      ok(!m.db.review_replies.some(x => x.id === 'mine1'), 'leaving the app mid-Undo sends the delete');
      ok(p.errors.length === 0, 'review: no page errors ' + p.errors.join(' | '));
      await p.ctx.close();
    }

    // ---- 2. spoilers hide the replies under them
    {
      const m = world();
      m.db.show_progress.push({ user_id: B, tmdb_id: 1396, season: 2, episode: 7, updated_at: t(8) });
      m.db.show_reviews.push({ tmdb_id: 1396, user_id: B, user_name: 'Lina', stars: 5, review: 'The desert episode', season: 2, episode: 7, updated_at: t(8) });
      m.db.review_replies.push({ id: 's1', kind: 'show', item_id: '1396', review_user: B, user_id: B, user_name: 'Lina', body: 'the twins!!', created_at: t(8, 19) });
      /* I have rated it too, so hers is not face down (blind ratings) */
      m.db.show_reviews.push({ tmdb_id: 1396, user_id: A, user_name: 'Sakr', stars: 4, review: null, updated_at: t(7) });
      const p = await m.page(b, A); await p.goto(BASE + '#/show/1396', { waitUntil: 'networkidle' }); await wait(1000); await skipGreet(p);
      const her = `.review[data-ru="${B}"]`;
      ok(!(await p.$eval(her, e => e.textContent.includes('twins'))), 'spoiler: her reply is hidden with the review');
      await p.click(`${her} .spoil-btn`); await wait(400);
      ok(await p.$eval(her, e => e.textContent.includes('twins') && e.textContent.includes('desert')), 'spoiler: Show reveals both');
      // stars only, but a reply that may spoil
      m.db.show_reviews.find(r => r.user_id === B && r.tmdb_id === 1396).review = null;
      await p.reload({ waitUntil: 'networkidle' }); await wait(1000); await skipGreet(p);
      ok(await p.$(`${her} .spoil-replies`) !== null && !(await p.$eval(her, e => e.textContent.includes('twins'))), 'spoiler: stars only, replies hidden behind a button');
      await p.click(`${her} .spoil-replies`); await wait(400);
      ok(await p.$eval(her, e => e.textContent.includes('twins')), 'spoiler: and the button shows them');
      ok(p.errors.length === 0, 'spoiler: no page errors ' + p.errors.join(' | '));
      await p.ctx.close();
    }

    // ---- 3. her bookmark moving is not news; her words changing is
    {
      const m = world();
      const p = await m.page(b, A); await p.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(800);
      await p.evaluate(([uid, base]) => localStorage.setItem('2222.seen', JSON.stringify({ uid, base, at: {} })), [A, Date.parse(t(1))]);
      const br = m.db.book_reviews.find(r => r.user_id === B);
      br.page = 80; br.review = null; br.stars = null; br.updated_at = new Date().toISOString();
      await p.goto(BASE + '#/books', { waitUntil: 'networkidle' }); await p.reload({ waitUntil: 'networkidle' }); await wait(1000); await skipGreet(p);
      ok(await p.$(`a.ticket[href*="${br.book_id}"] .fresh-dot`) === null, 'book: a bookmark alone is not new');
      br.review = 'Halfway and I love it'; br.updated_at = new Date().toISOString();
      await p.reload({ waitUntil: 'networkidle' }); await wait(1000);
      ok(await p.$(`a.ticket[href*="${br.book_id}"] .fresh-dot`) !== null, 'book: her new words are');
      await p.goto(BASE + '#/book/' + br.book_id, { waitUntil: 'networkidle' }); await wait(900);
      ok(await p.$eval(`.review[data-ru="${B}"]`, e => !!e.querySelector('.new-tag') && e.classList.contains('sealed')), 'book: and get the New tag, even face down');
      await p.goto(BASE + '#/books', { waitUntil: 'networkidle' }); await wait(600);
      br.page = 120; br.updated_at = new Date(Date.now() + 1000).toISOString();
      await p.reload({ waitUntil: 'networkidle' }); await wait(1000);
      ok(await p.$(`a.ticket[href*="${br.book_id}"] .fresh-dot`) === null, 'book: after looking, her next bookmark move is not new');
      await p.goto(BASE + '#/book/' + br.book_id, { waitUntil: 'networkidle' }); await wait(900);
      ok(await p.$eval(`.review[data-ru="${B}"]`, e => !e.querySelector('.new-tag')), 'book: and her review has no New tag');
      ok(p.errors.length === 0, 'book: no page errors ' + p.errors.join(' | '));
      await p.ctx.close();
    }

    // ---- 4. a slow greeting is still shown
    {
      const m = world();
      m.db.greetings.push({ id: 'g1', author: A, body: 'Slow but here', created_at: t(9) });
      const p = await m.page(b, B);
      await p.route('**/rpc/pick_greeting', async r => { await wait(6500); r.fallback(); });
      await p.goto(BASE + '#/', { waitUntil: 'networkidle' }).catch(() => {}); await wait(8500);
      ok(await p.$eval('.greet-note', e => e.textContent === 'Slow but here').catch(() => false), 'greeting: shown even after 6.5 s');
      await p.ctx.close();
    }

    // ---- 5. notifications: another account's old address, and signing out
    {
      const m = world();
      m.db.push_subscriptions.push({ endpoint: 'https://push.example/taken', user_id: B, p256dh: 'x', auth: 'y' });
      const p = await m.page(b, A, { push: KEY }); await p.addInitScript(FAKE);
      await p.goto(BASE + '#/profile', { waitUntil: 'networkidle' }); await wait(900); await skipGreet(p);
      await p.click('#push-btn'); await wait(1200);
      const mine = m.db.push_subscriptions.filter(x => x.user_id === A);
      ok(mine.length === 1 && mine[0].endpoint.startsWith('https://push.example/new'), 'push: an address taken by the other account gets a fresh one: ' + JSON.stringify(mine));
      ok(await p.$eval('#push-state', e => e.textContent === 'On for this phone.'), 'push: and it is on');
      await p.click('#pf-out'); await wait(1500);
      ok(!m.db.push_subscriptions.some(x => x.user_id === A), 'push: signing out forgets this phone');
      ok(m.db.push_subscriptions.some(x => x.user_id === B), 'push: the other account is untouched');
      await p.ctx.close();
    }

    // ---- 6. overlays share one lock: closing one leaves the page still while another is open
    {
      const m = world(); for (const mv of m.db.movies) mv.added_by = A;
      const p = await m.page(b, A); await p.goto(BASE + '#/us', { waitUntil: 'networkidle' }); await wait(900); await skipGreet(p);
      await p.click('#wrap-go'); await wait(500);
      const still = () => p.evaluate(() => getComputedStyle(document.body).overflow === 'hidden');
      ok(await still(), 'lock: wrapped holds the page still');
      await p.keyboard.press('Escape'); await wait(400);
      ok(!(await still()), 'lock: closing the last overlay frees the page');
      ok(p.errors.length === 0, 'lock: no page errors ' + p.errors.join(' | '));
      await p.ctx.close();
    }
    // ---- 7. back by an iPhone edge swipe: the phone draws its own slide, so the app adds none (it flickered: the page changed twice)
    {
      const m = world();
      const p = await m.page(b, A); await p.goto(BASE + '#/film', { waitUntil: 'networkidle' }); await wait(900); await skipGreet(p);
      /* counts the app's own page changes: a view transition, or the view rising in */
      await p.evaluate(() => {
        window.anims = 0;
        if (document.startViewTransition) { const vt = document.startViewTransition.bind(document); document.startViewTransition = f => { window.anims++; return vt(f); }; }
        new MutationObserver(ms => { for (const x of ms) if (x.target.classList.contains('enter')) window.anims++; }).observe(document.querySelector('main') || document.body, { attributes: true, attributeFilter: ['class'], subtree: true });
      });
      await p.evaluate(() => { document.querySelector('#grid a.ticket img').dataset.kept = '1'; });
      await p.click('#grid a.ticket'); await p.waitForSelector('#view-film:not([hidden])'); await wait(700);
      const swipe = (cancel = true) => p.evaluate(cancel => {
        const fire = (type, x) => { const e = new Event(type, { bubbles: true }); Object.defineProperty(e, 'touches', { value: type === 'touchstart' || type === 'touchmove' ? [{ clientX: x, clientY: 400 }] : [] }); document.body.dispatchEvent(e); };
        fire('touchstart', 6); fire('touchmove', 40); fire('touchmove', 120); fire(cancel ? 'touchcancel' : 'touchend', 120);
      }, cancel);
      await p.evaluate(() => { window.anims = 0; });
      await swipe(); await p.evaluate(() => history.back());
      await p.waitForSelector('#view-list:not([hidden])'); await wait(700);
      ok(await p.evaluate(() => window.anims) === 0, 'swipe back: the list is just there, no second page change: ' + await p.evaluate(() => window.anims));
      ok(await p.$$eval('#grid a.ticket', x => x.length) > 0, 'swipe back: the films show');
      ok(await p.$eval('#grid a.ticket img', e => e.dataset.kept === '1' && e.classList.contains('ok')), 'swipe back: the same cards, posters already showing (no blink)');
      // the app's own back button still animates
      await p.click('#grid a.ticket'); await p.waitForSelector('#view-film:not([hidden])'); await wait(2000);
      await p.evaluate(() => { window.anims = 0; });
      await p.click('#view-film [data-back]'); await p.waitForSelector('#view-list:not([hidden])'); await wait(700);
      ok(await p.evaluate(() => window.anims) > 0, 'the back button still has its page change');
      ok(p.errors.length === 0, 'swipe: no page errors ' + p.errors.join(' | '));
      await p.ctx.close();
    }
    // ---- 8. typing on a phone: the bottom bar steps aside while the keyboard is up (iPhone made it ride up and down with the page)
    {
      const m = world();
      const p = await m.page(b, A, { viewport: { width: 390, height: 844 } }); await p.goto(BASE + '#/film', { waitUntil: 'networkidle' }); await wait(900); await skipGreet(p);
      const bar = () => p.$eval('.sections', e => getComputedStyle(e).display !== 'none');
      ok(await bar(), 'typing: the bar is there');
      await p.focus('#q'); await wait(150);
      ok(!(await bar()), 'typing: searching hides the bar');
      await p.evaluate(() => document.activeElement.blur()); await wait(200);
      ok(await bar(), 'typing: done, the bar is back');
      await p.goto(BASE + '#/notes', { waitUntil: 'networkidle' }); await wait(500);
      await p.click('[data-act="note"]'); await p.waitForSelector('#view-note:not([hidden]) textarea, #view-note:not([hidden]) [contenteditable]'); await wait(300);
      await p.focus('#view-note textarea, #view-note [contenteditable]').catch(() => {}); await wait(150);
      ok(!(await bar()), 'typing: writing a note hides it too');
      ok(p.errors.length === 0, 'typing: no page errors ' + p.errors.join(' | '));
      await p.ctx.close();
      const d = await m.page(b, A, { viewport: { width: 1280, height: 900 } }); await d.goto(BASE + '#/film', { waitUntil: 'networkidle' }); await wait(700); await skipGreet(d);
      await d.focus('#q'); await wait(150);
      ok(await d.$eval('.sections', e => getComputedStyle(e).display !== 'none'), 'typing on a computer: the sections stay');
      await d.ctx.close();
    }
    // ---- 9. touch: hover looks only where there is a mouse (on iPhone they stuck after a tap), every control answers a press,
    //          a long press selects no button text, and a sheet at its end does not drag the page
    {
      const m = world();
      const p = await m.page(b, A, { viewport: { width: 390, height: 844 }, ctx: { hasTouch: true } }); await p.goto(BASE + '#/film', { waitUntil: 'networkidle' }); await wait(900); await skipGreet(p);
      const css = await p.evaluate(() => {
        const bare = [], active = new Set();
        const walk = (rules, media) => { for (const r of rules) {
          if (r.cssRules && r.media) walk(r.cssRules, media.concat(r.media.mediaText));
          else if (r.selectorText) {
            if (r.selectorText.includes(':hover') && !media.some(t => /hover:\s*hover|reduced-motion/.test(t))) bare.push(r.selectorText);
            for (const s of r.selectorText.split(',')) if (s.includes(':active')) active.add(s.trim().replace(/:active/g, ''));
          } } };
        for (const sh of document.styleSheets) { try { walk(sh.cssRules, []); } catch (e) {} }
        return { bare, active: [...active] };
      });
      ok(css.bare.length === 0, 'touch: every hover look waits for a mouse ' + css.bare.join(' | '));
      const want = ['.text-btn', '.back', '.tab', '.sections a', '.icon-act', 'button.react-chip', '.sheet .x', '.pl-card .x', '.c-del', '.q-clear', '.map-me', '.faces button', '.mem-add', '.sugg', '.pl-row', '.res.mine', '.primary', 'a.ticket', '.note-card'];
      const missing = want.filter(s => !css.active.includes(s));
      ok(missing.length === 0, 'touch: every kind of control has a pressed look ' + missing.join(', '));
      // a real press: the tab dims under the finger and comes back after
      const tab = await (await p.$('.tab:not(.on)')).boundingBox();
      await p.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2); await p.mouse.down(); await wait(120);
      const down = await p.$eval('.tab:not(.on)', e => +getComputedStyle(e).opacity);
      await p.mouse.move(5, 5); await p.mouse.up(); await wait(350);
      const up = await p.$eval('.tab:not(.on)', e => +getComputedStyle(e).opacity);
      ok(down < .9 && up === 1, `touch: a pressed tab dims and comes back (${down} then ${up})`);
      const sel = await p.evaluate(() => { const s = getComputedStyle(document.querySelector('button')); return s.webkitUserSelect || s.userSelect; });
      ok(sel === 'none', 'touch: a long press on a button selects no text (' + sel + ')');
      const ob = await p.evaluate(() => { const o = document.createElement('div'); o.className = 'overlay'; document.body.append(o); const v = getComputedStyle(o).overscrollBehaviorY; o.remove(); return v; });
      ok(ob === 'contain', 'touch: a sheet at its end does not drag the page (' + ob + ')');
      // switching sections in the bottom bar or tabs on a shelf: the page swaps in place, no page-wide fade that blanks the masthead and the bar
      await p.evaluate(() => { window.__vt = 0; if (document.startViewTransition) { const f = document.startViewTransition.bind(document); document.startViewTransition = cb => { window.__vt++; return f(cb); }; } });
      await p.click('.sections a[data-sec="show"]'); await wait(80);
      const sw = await p.evaluate(() => ({ vt: window.__vt, swap: document.querySelector('#grid').classList.contains('swap'), deal: document.querySelector('#grid').classList.contains('animate') }));
      ok(sw.vt === 0 && sw.swap && !sw.deal, `switch: a section switch swaps in place, with no page fade (${JSON.stringify(sw)})`);
      await p.click('.sections a[data-sec="notes"]'); await wait(80); await p.click('.sections a[data-sec="film"]'); await wait(80);
      ok(await p.evaluate(() => window.__vt) === 0, 'switch: and so does every other section');
      await p.click('.tab:not(.on)'); await wait(60);
      ok(await p.$eval('#grid', g => g.classList.contains('swap') && !g.classList.contains('animate')), 'switch: a shelf tab swaps in place too');
      await p.click('#grid a.ticket'); await wait(600);
      ok(await p.evaluate(() => !document.startViewTransition || window.__vt === 1), 'switch: opening a film still plays the page change');
      ok(p.errors.length === 0, 'touch: no page errors ' + p.errors.join(' | '));
      await p.ctx.close();
    }
    // ---- 10. phone search: a touch outside closes the results, the backdrop closes a sheet, and with the keyboard up the results end above it
    {
      const m = world();
      const p = await m.page(b, A, { viewport: { width: 390, height: 844 }, ctx: { hasTouch: true, isMobile: b.browserType().name() === 'chromium' } });
      await p.goto(BASE + '#/film', { waitUntil: 'networkidle' }); await wait(900); await skipGreet(p);
      await p.focus('#q'); await p.keyboard.type('past'); await p.waitForSelector('#results .res.mine'); await wait(200);
      await p.dispatchEvent('#grid', 'pointerdown');
      ok(await p.$eval('#results', r => r.hidden), 'phone: a touch outside the search closes its results');
      await p.keyboard.press('Backspace'); await p.keyboard.type('t'); await p.waitForSelector('#results:not([hidden])'); await wait(100);
      const fit = await p.evaluate(() => ({ coarse: matchMedia('(pointer: coarse)').matches, kb: document.documentElement.classList.contains('kb'), max: document.querySelector('#results').style.maxHeight }));
      if (fit.coarse) {
        ok(fit.kb && fit.max, 'phone: typing sizes the results to the screen ' + JSON.stringify(fit));
        await p.setViewportSize({ width: 390, height: 480 }); await wait(250);   // the keyboard takes the bottom of the screen
        const r = await p.$eval('#results', x => ({ bottom: Math.round(x.getBoundingClientRect().bottom), vv: Math.round(visualViewport.height) }));
        ok(r.bottom <= r.vv, `phone: with the keyboard up, the results end above it (${r.bottom} <= ${r.vv})`);
        await p.setViewportSize({ width: 390, height: 844 }); await wait(150);
      } else ok(b.browserType().name() === 'webkit', 'phone: a touch phone reports a coarse pointer');
      await p.$eval('#q', q => q.blur()); await wait(120);
      ok(await p.$eval('#results', x => !x.style.maxHeight), 'phone: without the keyboard the results keep their own height');
      await p.click('#btn-import'); await p.waitForSelector('#modal:not([hidden])'); await wait(300);
      await p.mouse.click(4, 4); await wait(400);
      ok(await p.$eval('#modal', x => x.hidden), 'phone: a tap on the backdrop closes the sheet');
      ok(p.errors.length === 0, 'phone: no page errors ' + p.errors.join(' | '));
      await p.ctx.close();
    }
    // the drawings come alive: a tap or a hold steps them forward, big over the page, and both use what they hold (one scene per page)
    {
      const m = world();
      const d = await m.page(b, A, { viewport: { width: 1280, height: 900 } }); await d.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(700); await skipGreet(d);
      /* is anything running on this piece of the big copy, or inside it */
      const moving = sel => d.evaluate(s => { const e = document.querySelector('.act .couple ' + s); return !!e && [e, ...e.querySelectorAll('*')].some(x => x.getAnimations().some(a => a.playState === 'running')); }, sel);
      /* what the scene is: how many animations, on which pieces */
      const scene = () => d.evaluate(() => { const a = document.querySelector('.act'); if (!a) return null; const as = a.getAnimations({ subtree: true });
        return { n: as.length, on: [...new Set(as.map(x => x.effect.target && (x.effect.target.getAttribute('class') || '').split(' ').filter(c => c.startsWith('p-') || c === 'who').join(' ')).filter(Boolean))].sort().join(',') }; });
      /* the outer arms stretch with the reach, never to a stub or a rubber band */
      const reach = () => d.evaluate(() => [...document.querySelectorAll('.act .p-arm-him, .act .p-arm-her')].flatMap(e => e.getAnimations().flatMap(a => a.effect.getKeyframes().map(k => +((k.transform || '').match(/scaleX\(([\d.]+)\)/) || [0, 1])[1]))));
      const tapAt = async (fx, hold) => {
        const r = await (await d.$('#stage .couple')).boundingBox();
        await d.mouse.move(r.x + r.width * fx, r.y + r.height * .55); await d.mouse.down(); await wait(hold ? 650 : 60); await d.mouse.up();
        await wait(hold ? 450 : 700);   // past the step forward (480 ms)
      };
      const offStage = () => d.waitForFunction(() => !document.querySelector('.act') && getComputedStyle(document.querySelector('#stage .couple')).visibility === 'visible', null, { timeout: 8000 }).then(() => true, () => false);
      const LIMBS = ['arm-him', 'arm-her', 'hand-him', 'hand-her'];
      const SECTIONS = [
        ['#/', 'beret', ['beret-body-him', 'beret-body-her', 'beret-him', 'beret-her'], '.p-beret-him', '.p-beret-her'],
        ['#/shows', 'shows', ['body-him', 'body-her', ...LIMBS, 'remote', 'jar', 'pickle', 'pickle-b1', 'pickle-b2'], '.p-remote', '.grp-pickle'],
        ['#/books', 'glasses', ['body-him', 'body-her', ...LIMBS, 'glasses-him', 'glasses-her'], '.p-glasses-him', '.p-glasses-her'],
        ['#/notes', 'notes', ['body-him', 'body-her', ...LIMBS, 'notepad', 'pencil'], '.p-notepad', '.p-pencil'],
        ['#/map', 'travel', ['body-him', 'body-her', ...LIMBS, 'binoculars', 'camera'], '.p-binoculars', '.p-camera'],
        ['#/us', 'sofa', ['sofa-back', 'body-him', 'body-her', ...LIMBS, 'sofa-front'], '.who.him', '.who.her'],
      ];
      for (const [hash, art, parts, him, her] of SECTIONS) {
        await d.goto(BASE + hash, { waitUntil: 'networkidle' }); await wait(700);
        ok(await d.$eval('#stage .couple', (c, ps) => c.dataset.dressed === c.closest('[data-art]').dataset.art && ps.every(p => c.querySelector('.p-' + p)), parts)
          && await d.$eval('#mast-art .couple', c => c.dataset.dressed === c.closest('[data-art]').dataset.art), `${art}: the drawing is made of its pieces, on the stage and in the header`);
        const urls = await d.$eval('#stage .couple', c => [...c.querySelectorAll('.pt')].flatMap(e => [getComputedStyle(e).getPropertyValue('--pd'), getComputedStyle(e).getPropertyValue('--pn')]).map(v => (v.match(/url\(["']?([^"')]+)/) || [])[1]).filter(Boolean));
        const bad = [];
        for (const u of new Set(urls)) { const st = await d.evaluate(async x => (await fetch(x)).status, u); if (st !== 200) bad.push(u + ' ' + st); }
        ok(urls.length >= parts.length && !bad.length, `${art}: every piece's picture loads ${bad.join(', ')}`);
        const r0 = await (await d.$('#stage .couple')).boundingBox();
        await tapAt(.3);
        const big = await d.evaluate(() => { const c = document.querySelector('.act .couple'); return c && { art: c.dataset.dressed, w: c.getBoundingClientRect().width, hidden: getComputedStyle(document.querySelector('#stage .couple')).visibility === 'hidden' }; });
        ok(big && big.art === art && big.w > r0.width * 1.3 && big.hidden, `${art}: a tap steps them forward, bigger (${big && Math.round(big.w)} px from ${Math.round(r0.width)}), while the small one waits hidden`);
        ok(await moving(him) && await moving(her) && await moving('.who.him') && await moving('.who.her'), `${art}: a tap plays the whole scene: ${him} and ${her} both move`);
        if (art !== 'sofa') ok(await d.$('.act .fx-svg') !== null, `${art}: the scene brings out what they share`);
        const pics = await d.$$eval('.act image', l => [...new Set(l.map(e => e.getAttribute('href')))]), badPics = [];
        for (const u of pics) { const st = await d.evaluate(async x => (await fetch(x)).status, u); if (st !== 200) badPics.push(u + ' ' + st); }
        if (art !== 'sofa') ok(pics.length && !badPics.length, `${art}: the scene's drawings load (${pics.length}) ${badPics.join(', ')}`);
        const tap = await scene(), k = await reach();
        if (['shows', 'notes', 'travel'].includes(art)) ok(k.length && Math.min(...k) >= .7 && Math.max(...k) <= 1.6, `${art}: the arms reach without shrinking to a stub or stretching like rubber (${k.length ? Math.min(...k).toFixed(2) + '-' + Math.max(...k).toFixed(2) : 'none'})`);
        if (art === 'shows') ok(await d.evaluate(() => ['him', 'her'].every(w => document.querySelectorAll(`.act .who.${w} > .fx-glow.${w}`).length === 4)), 'shows: the TV light falls on each of them, inside their own body');
        await wait(art === 'sofa' ? 600 : 900);   // the sofa's hearts come half a second into the scene
        await d.screenshot({ path: shots + ename + `-alive-${art}.png` });
        ok(art === 'sofa' ? await d.$$eval('.hearts i', l => l.length) === 6 : (await d.$('.hearts')) === null, `${art}: ${art === 'sofa' ? 'six hearts on the sofa' : 'no hearts here'}`);
        if (art === 'sofa') ok(await d.$$eval('.hearts i img', l => l.length === 6 && l.every(e => /art\/scene\/heart-\d\.webp$/.test(e.src))) && await d.evaluate(async () => (await Promise.all([0, 1, 2, 3].map(i => fetch(`art/scene/heart-${i}.webp`)))).every(r => r.ok)), 'sofa: the hearts are her crayon hearts, and they load');
        ok(await offStage(), `${art}: then they step back into place`);
        if (art === 'sofa') await d.waitForFunction(() => !document.querySelector('.hearts'), null, { timeout: 5000 }).catch(() => {});
        await tapAt(.75, true);
        const hold = await scene();
        ok(hold && tap && hold.n === tap.n && hold.on === tap.on, `${art}: a hold plays exactly the same scene as a tap (${tap && tap.n} animations, ${hold && hold.n} on hold)`);
        ok(await offStage(), `${art}: and back again`);
      }
      ok(d.url().endsWith('#/us'), 'tapping never changed the page');
      // changing page while they act puts them straight back
      await tapAt(.3); await d.evaluate(() => { location.hash = '#/film'; }); await wait(500);
      ok(await d.evaluate(() => !document.querySelector('.act') && getComputedStyle(document.querySelector('#stage .couple')).visibility === 'visible'), 'leaving the page mid-scene ends it');
      // the profile's plain pair: a tap and a hold both give a little move and three hearts
      await d.goto(BASE + '#/profile', { waitUntil: 'networkidle' }); await wait(700);
      await d.waitForFunction(() => !document.querySelector('.hearts'), null, { timeout: 5000 }).catch(() => {});   // the sofa's last hearts fade first
      await d.click('.profile .couple'); await wait(250);
      ok(await d.$eval('.profile .couple', e => e.classList.contains('alive')) && await d.$$eval('.hearts i', l => l.length) === 3 && !(await d.$('.act')), 'profile: a tap, a little move and three hearts');
      await d.waitForFunction(() => !document.querySelector('.hearts'), null, { timeout: 5000 }).catch(() => {});
      const pp = await (await d.$('.profile .couple')).boundingBox();
      await d.mouse.move(pp.x + pp.width / 2, pp.y + pp.height / 2); await d.mouse.down(); await wait(650); await d.mouse.up(); await wait(150);
      ok(await d.$eval('.profile .couple', e => e.classList.contains('alive')) && await d.$$eval('.hearts i', l => l.length) === 3 && !(await d.$('.act')), 'profile: a hold does the same');
      await wait(2500);
      await d.ctx.close();
      // on a phone, the drawing in the header; with reduced motion, nothing moves but the sofa's hearts still show
      const ph = await m.page(b, A, { viewport: { width: 320, height: 700 } }); await ph.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(700); await skipGreet(ph);
      const pr = await (await ph.$('#mast-art .couple')).boundingBox();
      await ph.mouse.click(pr.x + pr.width * .3, pr.y + pr.height * .5); await wait(900);
      const pb = await ph.evaluate(() => { const c = document.querySelector('.act .couple'); if (!c) return null; const r = c.getBoundingClientRect(); return { w: r.width, l: r.left, r: r.right }; });
      ok(pb && pb.w > pr.width * 2 && pb.l >= 0 && pb.r <= 320, `on a phone, the drawing in the header steps forward too, inside the screen (${JSON.stringify(pb)})`);
      await ph.screenshot({ path: shots + ename + '-alive-phone.png' });
      await ph.waitForFunction(() => !document.querySelector('.act'), null, { timeout: 7000 }).catch(() => {});
      await ph.emulateMedia({ reducedMotion: 'reduce' });
      await ph.mouse.click(pr.x + pr.width * .7, pr.y + pr.height * .5); await wait(250);
      ok(!(await ph.$('.act')), 'with reduced motion: they keep still');
      await ph.goto(BASE + '#/us', { waitUntil: 'networkidle' }); await wait(700);
      const pu = await (await ph.$('#mast-art .couple')).boundingBox();
      await ph.mouse.click(pu.x + pu.width * .5, pu.y + pu.height * .5); await wait(250);
      ok(await ph.$$eval('.hearts i', l => l.length) === 4 && !(await ph.$('.act')), 'and on the sofa the hearts only fade in and out');
      const errs = [...d.errors, ...ph.errors];
      ok(!errs.length, 'no page errors ' + errs.join(' | '));
      await ph.ctx.close();
    }
    console.log('--', ename); console.log(res.join('\n'));
    await b.close();
  }
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
