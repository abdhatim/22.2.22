// A weak connection: a server that never answers must not freeze the app, and the app must still open from what the phone kept.
// 1. Supabase hangs: requests give up (NET_MS), the app says it can't reach the server, and catches up once it answers again.
// 2. The offline helper (sw.js), as on the live site: with a connection that is up but never answers, the app still opens
//    from the kept copy within a few seconds, and fully offline at once. Chromium: Playwright runs service workers there.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium, webkit } = require('playwright');
const { world, A, B } = require('../lib/world');
const { BASE, ROOT } = require('../lib/paths');
const wait = ms => new Promise(r => setTimeout(r, ms));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
const skipGreet = async p => { if (await p.$('.greet')) { await p.mouse.click(10, 10); await wait(450); } };

(async () => {
  let fails = 0;
  for (const [ename, eng] of [['chromium', chromium], ['webkit', webkit]]) {
    const b = await eng.launch(); const res = [];
    const ok = (c, msg) => { res.push((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };

    // ---- 1. Supabase stops answering, then comes back
    {
      const m = world();
      const p = await m.page(b, A, { config: ',NET_MS:1500' });
      await p.goto(BASE + '#/film', { waitUntil: 'networkidle' }); await wait(700); await skipGreet(p);
      const films = await p.$$eval('#grid .ticket', x => x.length);
      ok(films > 0, 'the films show');
      m.hang = true;
      await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await wait(2600);
      ok(await p.$eval('#banner', e => !e.hidden && e.textContent.startsWith('Could not reach the server')), 'a server that never answers: the app says so ' + await p.textContent('#banner'));
      ok(await p.$$eval('#grid .ticket', x => x.length) === films, 'and the films stay on screen');
      // saving while it hangs: kept on the phone, then sent once it answers
      await p.goto(BASE + '#/map', { waitUntil: 'commit' }); await p.waitForSelector('#map-q'); await wait(600);
      await p.fill('#map-q', 'riche'); await wait(500); await p.keyboard.press('Enter'); await wait(500);
      await p.fill('#pl-note', 'saved on a bad connection'); await p.click('#pl-save');
      await p.waitForFunction(() => document.querySelector('#toast') && /Saved/.test(document.querySelector('#toast').textContent), null, { timeout: 5000 }).catch(() => {});
      ok((await p.textContent('#toast')).includes('Saved') && (await p.textContent('#places-list')).includes('Café Riche'), 'a place saved while the server hangs shows at once');
      ok(!m.db.places.some(x => x.note === 'saved on a bad connection'), 'and waits on the phone');
      m.hang = false;
      m.db.movies.push({ tmdb_id: 603, status: 'watched', details: { title: 'The Matrix', year: '1999', poster: null }, added_by: B, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
      await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await wait(1500);
      await p.evaluate(() => window.dispatchEvent(new Event('online'))); await wait(1500);
      ok(m.db.places.some(x => x.note === 'saved on a bad connection'), 'when it answers again, the place reaches the server');
      await p.goto(BASE + '#/film', { waitUntil: 'commit' }); await p.waitForSelector('#grid .ticket'); await wait(400);
      ok(await p.$eval('#banner', e => e.hidden), 'when it answers again, the message goes');
      ok((await p.textContent('#grid')).includes('The Matrix'), 'and her new film comes in: nothing stayed stuck');
      ok(!p.errors.length, 'no page errors ' + p.errors.join(' | '));
      await p.ctx.close();
    }

    // ---- opening hours later (the saved sign-in has run out) with no connection: the app opens at once, not on the sign-in screen
    {
      const m = world();
      const p = await m.page(b, A, { config: ',NET_MS:3000' });
      await p.goto(BASE + '#/film', { waitUntil: 'networkidle' }); await wait(700); await skipGreet(p);
      const expire = () => p.evaluate(() => { const k = Object.keys(localStorage).find(k => k.endsWith('-auth-token')); const s = JSON.parse(localStorage.getItem(k)); s.expires_at = Math.floor(Date.now() / 1000) - 3600; localStorage.setItem(k, JSON.stringify(s)); });
      await expire(); m.down = true;
      let t0 = Date.now();
      await p.reload({ waitUntil: 'commit' });
      const shown = await p.waitForSelector('#grid .ticket', { timeout: 8000 }).then(() => true, () => false);
      ok(shown && Date.now() - t0 < 3000, `sign-in run out, no connection: the films show at once (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
      await wait(4000);
      ok(await p.$eval('#auth', e => e.hidden), 'and it never asks to sign in again');
      m.down = false;
      m.db.movies.push({ tmdb_id: 604, status: 'watched', details: { title: 'The Matrix Reloaded', year: '2003', poster: null }, added_by: B, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
      await p.evaluate(() => window.dispatchEvent(new Event('online'))); await wait(2500);
      ok((await p.textContent('#grid')).includes('The Matrix Reloaded') && await p.$eval('#banner', e => e.hidden), 'back online: the sign-in renews by itself and her new film comes in');
      await p.reload({ waitUntil: 'networkidle' }); await wait(600);
      ok(await p.$eval('#auth', e => e.hidden) && await p.$$eval('#grid .ticket', x => x.length) > 0, 'and it is still signed in after a reload');
      // a sign-in that was taken away (not just out of date) goes back to the sign-in screen
      await expire(); m.revoked = true;
      await p.reload({ waitUntil: 'commit' });
      ok(await p.waitForSelector('#auth:not([hidden])', { timeout: 8000 }).then(() => true, () => false), 'a sign-in that was taken away: back to the sign-in screen');
      m.revoked = false;
      await p.ctx.close();
    }

    // ---- pull to refresh, in the app on the home screen: the latest from the server without a reload, or a reload into a new version
    {
      const m = world();
      const p = await m.page(b, A);
      await p.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true, configurable: true }));
      await p.goto(BASE + '#/film', { waitUntil: 'networkidle' }); await wait(700); await skipGreet(p);
      /* a finger: touchstart, ten moves down by `dist`, touchend; says whether the page was held still */
      const pull = (dist, x = 200, y = 300) => p.evaluate(([dist, x, y]) => {
        const t = document.elementFromPoint(x, y);
        const fire = (type, cy) => { const e = new Event(type, { bubbles: true, cancelable: true }); Object.defineProperty(e, 'touches', { value: type === 'touchend' ? [] : [{ clientX: x, clientY: cy }] }); t.dispatchEvent(e); return e.defaultPrevented; };
        fire('touchstart', y); let held = false;
        for (let i = 1; i <= 10; i++) held = fire('touchmove', y + dist * i / 10) || held;
        fire('touchend', y + dist); return held;
      }, [dist, x, y]);
      const matrix = () => m.db.movies.push({ tmdb_id: 603, status: 'watched', details: { title: 'The Matrix', year: '1999', poster: null }, added_by: B, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
      await p.evaluate(() => { window.stayed = true; });
      matrix();
      ok(!(await pull(80)), 'a pull never holds the page: it scrolls (and bounces) as it always does');
      await wait(900);
      ok(!(await p.textContent('#grid')).includes('The Matrix'), 'a short pull does nothing');
      await pull(260);
      ok(await p.$eval('.pull', e => e.classList.contains('spin')), 'a long pull: the arrow spins');
      await p.waitForFunction(() => document.querySelector('#grid').textContent.includes('The Matrix'), null, { timeout: 5000 }).catch(() => {});
      ok((await p.textContent('#grid')).includes('The Matrix'), 'and her new film comes in');
      await wait(700);
      ok(await p.evaluate(() => window.stayed === true), 'without reloading the page');
      await p.waitForFunction(() => getComputedStyle(document.querySelector('.pull')).opacity === '0', null, { timeout: 3000 }).catch(() => {});
      const gone = await p.$eval('.pull', e => [e.className, getComputedStyle(e).opacity, e.style.transform].join(' '));
      ok(/^pull glide 0 /.test(gone), 'and the arrow goes away ' + gone);
      // letting go: the circle stays where it is (it used to jump 16 px right, from another style's margin)
      const xs = await p.evaluate(async () => {
        const t = document.elementFromPoint(200, 300);
        const fire = (type, cy) => { const e = new Event(type, { bubbles: true }); Object.defineProperty(e, 'touches', { value: type === 'touchend' ? [] : [{ clientX: 200, clientY: cy }] }); t.dispatchEvent(e); };
        const x = () => Math.round(document.querySelector('.pull').getBoundingClientRect().x);
        fire('touchstart', 300); for (let i = 1; i <= 20; i++) fire('touchmove', 300 + 13 * i);
        const out = [x()]; fire('touchend', 560);
        for (const ms of [0, 60, 200]) { await new Promise(r => setTimeout(r, ms)); out.push(x()); }
        return out;
      });
      ok(new Set(xs).size === 1, 'letting go: the circle does not move sideways ' + xs);
      await p.waitForFunction(() => !document.querySelector('.pull').classList.contains('spin'), null, { timeout: 5000 }).catch(() => {});
      // scrolled down, or on the map, a pull is the page's own
      await p.evaluate(() => { document.body.style.minHeight = '3000px'; scrollTo(0, 400); });
      await pull(260); await wait(100);
      ok(!(await p.$eval('.pull', e => e.classList.contains('spin'))), 'scrolled down: a pull is an ordinary scroll');
      await p.evaluate(() => { document.body.style.minHeight = ''; scrollTo(0, 0); });
      await p.goto(BASE + '#/map', { waitUntil: 'commit' }); await p.waitForSelector('.map-box'); await wait(600);
      const box = await p.$eval('.map-box', e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
      await pull(260, box[0], box[1]); await wait(100);
      ok(!(await p.$eval('.pull', e => e.classList.contains('spin'))), 'on the map, a drag moves the map');
      // a new version is out: the pull reloads into it
      await p.goto(BASE + '#/film', { waitUntil: 'commit' }); await p.waitForSelector('#grid .ticket'); await wait(400);
      await p.route(u => /\/(index\.html)?$/.test(new URL(u).pathname), async r => {
        if (r.request().resourceType() !== 'fetch') return r.continue();
        const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace(/app\.js\?v=[\w.-]+/, 'app.js?v=next') });
      });
      const reloaded = p.waitForEvent('framenavigated', { timeout: 6000 }).then(() => true, () => false);
      await pull(260);
      ok(await reloaded, 'a new version is out: the pull reloads the page into it');
      await p.waitForSelector('#grid .ticket'); await wait(300);
      ok(await p.evaluate(() => window.stayed === undefined), 'a fresh page');
      ok(!p.errors.length, 'no page errors ' + p.errors.join(' | '));
      await p.ctx.close();
      // in a browser tab the browser has its own pull to refresh
      const q = await world().page(b, A);
      await q.goto(BASE + '#/film', { waitUntil: 'networkidle' }); await wait(700); await skipGreet(q);
      ok(!(await q.evaluate(() => { const t = document.elementFromPoint(200, 300); const fire = (type, cy) => { const e = new Event(type, { bubbles: true, cancelable: true }); Object.defineProperty(e, 'touches', { value: [{ clientX: 200, clientY: cy }] }); t.dispatchEvent(e); return e.defaultPrevented; }; fire('touchstart', 300); let h = false; for (let i = 1; i <= 10; i++) h = fire('touchmove', 300 + 26 * i) || h; return h; })) && !(await q.$('.pull')), 'in a browser tab: left to the browser');
      await q.ctx.close();
    }

    // ---- 2. the offline helper, with a connection that is up but never answers
    if (ename === 'chromium') {
      let hang = false;
      const held = [];   // asked while hanging: answered when the connection comes back, so they don't hold the browser's few connections forever
      const send = (req, res) => {
        let f = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (f.endsWith('/')) f += 'index.html';
        const file = path.join(ROOT, f);
        if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
        fs.readFile(file, (err, buf) => { if (err) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(buf); });
      };
      const server = http.createServer((req, res) => { if (hang) held.push([req, res]); else send(req, res); });
      await new Promise(r => server.listen(0, '127.0.0.1', r));
      const base = `http://127.0.0.1:${server.address().port}/`;
      const m = world();
      const p = await m.page(b, A);
      await p.goto(base + '#/film', { waitUntil: 'networkidle' }); await wait(700); await skipGreet(p);
      const cfg = await p.evaluate(() => JSON.stringify(window.CONFIG));
      await p.ctx.route('**/config.js*', r => r.fulfill({ contentType: 'application/javascript', body: 'window.CONFIG=' + cfg + ';' }));   // the helper fetches it itself
      await p.evaluate(async () => { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; });   // as on the live site (https)
      await p.reload({ waitUntil: 'networkidle' }); await p.waitForSelector('#grid .ticket'); await wait(800);
      ok(await p.evaluate(() => !!navigator.serviceWorker.controller), 'the offline helper looks after the page');

      hang = true;
      let t0 = Date.now();
      await p.reload({ waitUntil: 'commit', timeout: 15000 }).catch(() => {});
      const shown = await p.waitForSelector('#grid .ticket', { timeout: 10000 }).then(() => true, () => false);
      const took = Date.now() - t0;
      ok(shown && took < 6000, `a connection that never answers: the app still opens from the kept copy (${(took / 1000).toFixed(1)} s)`);
      hang = false; held.splice(0).forEach(([q, r]) => send(q, r));

      await p.ctx.setOffline(true);
      t0 = Date.now();
      await p.reload({ waitUntil: 'commit', timeout: 15000 }).catch(() => {});
      const off = await p.waitForSelector('#grid .ticket', { timeout: 10000 }).then(() => true, () => false);
      ok(off && Date.now() - t0 < 3000, `fully offline: it opens at once (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
      await p.ctx.setOffline(false);

      // a new version of a file is fetched, not served from the old copy; the old copy is dropped
      const kept = await p.evaluate(async () => (await (await caches.open('2222-shell-v1')).keys()).map(k => new URL(k.url)).filter(u => u.pathname.endsWith('/app.js')).map(u => u.search));
      ok(kept.length === 2 && kept.includes('') && kept.some(s => /^\?v=\d+$/.test(s)), 'it keeps one versioned app.js, plus the plain one for emergencies: ' + JSON.stringify(kept));
      const next = await p.evaluate(async () => { const r = await fetch('app.js?v=99999'); return r.ok; });
      await wait(500);   // the copy is written just after the answer
      const after = await p.evaluate(async () => (await (await caches.open('2222-shell-v1')).keys()).map(k => new URL(k.url)).filter(u => u.pathname.endsWith('/app.js')).map(u => u.search));
      ok(next && after.includes('?v=99999') && after.length === 2, 'a new version is fetched and replaces the old one: ' + JSON.stringify(after));
      ok(!p.errors.filter(e => !/Failed to fetch|ERR_/i.test(e)).length, 'no page errors ' + p.errors.join(' | '));
      await p.ctx.close();
      server.close();
    }

    console.log(ename); res.forEach(x => { if (x.startsWith('FAIL') || process.env.V) console.log(x); });
    await b.close();
  }
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
