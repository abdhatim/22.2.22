// A monkey on a phone: random taps, typing, scrolling, back and forward, turning the phone, the network dropping and the server
// busy, for many steps from many seeds, in both engines. After every step the app must still hold:
//   no page errors; one page showing; the page never left frozen with nothing open over it; nothing pushes it sideways;
//   an open sheet has something in it. At the end of each seed, after a reload, the shelves agree with the server.
//   node tests/app/monkey.js [chromium|webkit] [seeds] [steps]
const { chromium, webkit } = require('playwright'); const { world, A, B } = require('../lib/world'); const { BASE, shots: shotsDir } = require('../lib/paths');
const wait = ms => new Promise(r => setTimeout(r, ms));
const shots = shotsDir('monkey');
const [onlyEngine, SEEDS = '6', STEPS = '220'] = process.argv.slice(2).filter(Boolean);

/* a small seeded random, so a failure can be played again with the same seed */
const rng = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const TEXTS = ['Hi', 'شكرا جدا', 'Laaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '<img src=x onerror="window.__pwned=1">',
  '😂🎬❤️', 'crash (2004)', '  ', 'line one\nline two', '100% & "quotes"', 'past', 'normal', 'a'.repeat(300)];

(async () => {
  let fails = 0;
  for (const [ename, eng] of [['chromium', chromium], ['webkit', webkit]]) {
    if (onlyEngine && onlyEngine !== 'all' && onlyEngine !== ename) continue;
    const b = await eng.launch(); const res = [];
    const ok = (c, msg) => { res.push((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; return c; };
    for (let seed = 1; seed <= Number(SEEDS); seed++) {
      const R = rng(seed * 7919 + (ename === 'webkit' ? 1 : 0)), pick = a => a[Math.floor(R() * a.length)];
      const m = world(); m.seedPlaces();
      const p = await m.page(b, A, { viewport: { width: 390, height: 844 }, ctx: { hasTouch: true } });
      p.on('popup', pop => pop.close().catch(() => {}));
      p.on('dialog', d => d.dismiss().catch(() => {}));
      await p.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(800);
      const log = []; let broke = null;
      for (let step = 0; step < Number(STEPS) && !broke; step++) {
        const r = R(); let act = '';
        try {
          if (r < 0.55) {
            /* tap something that can be tapped and is on screen; never sign out, never leave the app */
            const n = await p.evaluate(() => {
              const sel = 'a[href^="#"], button, [role="button"], input[type="checkbox"], .rate-in, summary, .note-card, .pin, .couple, .greet, .wrap, .photo-ov, .ask-ov, .overlay';
              const all = [...document.querySelectorAll(sel)].filter(e => {
                if (e.closest('[hidden]') || e.matches('#pf-out, [type="file"], a[target="_blank"]') || e.disabled) return false;
                const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
              });
              window.__cands = all; return all.length;
            });
            if (!n) { act = 'tap: nothing'; }
            else {
              const i = Math.floor(R() * n);
              const d = await p.evaluate(i => { const e = window.__cands[i]; const r = e.getBoundingClientRect();
                return { x: Math.min(innerWidth - 2, Math.max(2, r.left + r.width / 2)), y: Math.min(innerHeight - 2, Math.max(2, r.top + r.height / 2)),
                  what: (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ').slice(0, 2).join('.') : '')) + ' "' + (e.textContent || '').trim().slice(0, 24) + '"' }; }, i);
              act = 'tap ' + d.what; await p.mouse.click(d.x, d.y);
            }
          } else if (r < 0.70) {
            const t = pick(TEXTS);
            const n = await p.evaluate(() => { const all = [...document.querySelectorAll('input:not([type=checkbox]):not([type=file]):not([type=date]):not([type=range]), textarea')].filter(e => !e.closest('[hidden]') && !e.disabled && e.getBoundingClientRect().width > 0 && !/password|email/.test(e.type)); window.__fields = all; return all.length; });
            if (!n) act = 'type: no field';
            else { const i = Math.floor(R() * n); act = 'type ' + JSON.stringify(t.slice(0, 16)) + ' into field ' + i;
              await p.evaluate(i => window.__fields[i].focus(), i); await p.keyboard.type(t.slice(0, 80), { delay: 0 });
              if (R() < 0.3) { act += ' + Enter'; await p.keyboard.press('Enter'); } }
          } else if (r < 0.78) { const dy = Math.round((R() - 0.3) * 1600); act = 'scroll ' + dy; await p.mouse.wheel(0, dy); }
          else if (r < 0.83) { act = 'back'; await p.goBack({ timeout: 3000 }).catch(() => {}); if (!p.url().startsWith(BASE)) { act += ' (left the app, came back)'; await p.goto(BASE + '#/'); } }
          else if (r < 0.85) { act = 'forward'; await p.goForward({ timeout: 3000 }).catch(() => {}); }
          else if (r < 0.88) { act = 'Escape'; await p.keyboard.press('Escape'); }
          else if (r < 0.91) { const v = pick([[390, 844], [320, 640], [844, 390], [768, 1024]]); act = 'turn ' + v.join('x'); await p.setViewportSize({ width: v[0], height: v[1] }); }
          else if (r < 0.94) { const s = pick(['down', 'busy', 'slow', 'fine', 'fine']); act = 'network ' + s; m.down = s === 'down'; m.busy = s === 'busy'; m.slow = s === 'slow' ? 1500 : 0; if (s === 'fine') await p.evaluate(() => window.dispatchEvent(new Event('online'))); }
          else if (r < 0.96) { act = 'come back to the app'; await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); }); }
          else if (r < 0.98) { const h = pick(['#/', '#/shows', '#/books', '#/notes', '#/us', '#/map', '#/profile', '#/film/843', '#/show/1396', '#/book/OL20150260W', '#/note/bc3b399f-019b-434b-849c-2286a7f193c1']); act = 'link ' + h; await p.evaluate(x => { location.hash = x; }, h); }
          else { act = 'reload'; await p.reload({ waitUntil: 'domcontentloaded' }); await wait(600); }
        } catch (e) { act += ' (playwright: ' + e.message.split('\n')[0].slice(0, 80) + ')'; }
        log.push(step + ' ' + act);
        await wait(140 + Math.floor(R() * 220));
        /* the app must still hold */
        const st = await p.evaluate(() => {
          const vis = e => e && !e.hidden && !e.closest('[hidden]') && getComputedStyle(e).display !== 'none';
          const overlay = vis(document.querySelector('#modal')) || !!document.querySelector('.greet, .wrap, .photo-ov, .ask-ov') || vis(document.querySelector('#auth'));
          return { views: [...document.querySelectorAll('.view')].filter(v => !v.hidden).map(v => v.id), overlay,
            still: document.documentElement.classList.contains('still'), wide: document.documentElement.scrollWidth - innerWidth,
            modalEmpty: vis(document.querySelector('#modal')) && !document.querySelector('#modal .sheet').textContent.trim(),
            pwned: !!window.__pwned, auth: vis(document.querySelector('#auth')) };
        }).catch(e => ({ crashed: e.message }));
        const why = st.crashed ? 'page gone: ' + st.crashed
          : p.errors.length ? 'page error: ' + p.errors.join(' | ')
          : st.pwned ? 'typed text ran as code'
          : st.auth ? 'signed out by itself'
          : !st.overlay && st.views.length !== 1 ? 'pages showing: ' + JSON.stringify(st.views)
          : st.still && !st.overlay ? 'page frozen with nothing open over it'
          : st.wide > 1 ? 'pushed sideways by ' + st.wide + 'px'
          : st.modalEmpty ? 'an empty sheet is open' : null;
        if (why) broke = { why, step };
      }
      if (broke) {
        await p.screenshot({ path: `${shots}${ename}-seed${seed}.png` }).catch(() => {});
        ok(false, `seed ${seed}: ${broke.why}\n      last steps:\n        ${log.slice(-12).join('\n        ')}`);
      } else {
        /* the shelves and the server agree once everything has gone out */
        m.down = false; m.busy = false; m.slow = 0;
        await p.evaluate(() => window.dispatchEvent(new Event('online'))); await wait(2500);
        await p.goto(BASE + '#/', { waitUntil: 'networkidle' }); await p.reload({ waitUntil: 'networkidle' }); await wait(1200);
        if (await p.$('.greet')) { await p.mouse.click(10, 10); await wait(500); }
        const waiting = await p.evaluate(() => (JSON.parse(localStorage.getItem('2222.outbox') || '[]')).length);
        const ui = await p.evaluate(() => [...document.querySelectorAll('#tabs .tab')].map(t => Number((t.querySelector('sup') || {}).textContent || NaN)));
        const tabs = await p.$$eval('#tabs .tab', l => l.map(t => t.dataset.tab));
        const server = tabs.map(t => m.db.movies.filter(r => r.status === t).length);
        ok(waiting === 0 && JSON.stringify(ui) === JSON.stringify(server), `seed ${seed}: ${Number(STEPS)} steps held; after a reload the films agree with the server (screen ${ui}, server ${server}, waiting ${waiting})`);
      }
      await p.ctx.close();
    }
    console.log('--', ename); console.log(res.join('\n'));
    await b.close();
  }
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
