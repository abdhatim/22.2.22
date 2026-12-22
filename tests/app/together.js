// Both of you at once: two phones make random changes to the same things at the same moments (the same notebook page,
// the same films, the same show), then both catch up. Nothing either one typed may be lost, and both phones and the server
// must end up showing the same thing.   node tests/app/together.js [chromium|webkit] [seeds] [rounds]
const { chromium, webkit } = require('playwright'); const { world, A, B } = require('../lib/world'); const { BASE } = require('../lib/paths');
const wait = ms => new Promise(r => setTimeout(r, ms));
const [onlyEngine, SEEDS = '3', ROUNDS = '24'] = process.argv.slice(2).filter(Boolean);
const rng = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const NOTE = 'bc3b399f-019b-434b-849c-2286a7f193c1';
const FILMS = [666277, 843, 120467, 976893, 4935, 19913];

(async () => {
  let fails = 0;
  for (const [ename, eng] of [['chromium', chromium], ['webkit', webkit]]) {
    if (onlyEngine && onlyEngine !== 'all' && onlyEngine !== ename) continue;
    const b = await eng.launch(); const res = [];
    const ok = (c, msg) => { res.push((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; return c; };
    for (let seed = 1; seed <= Number(SEEDS); seed++) {
      const R = rng(seed * 104729 + (ename === 'webkit' ? 3 : 0)), pick = a => a[Math.floor(R() * a.length)];
      const m = world();
      const phones = [];
      for (const [who, tag] of [[A, 'S'], [B, 'L']]) {
        const p = await m.page(b, who, { viewport: { width: 390, height: 844 }, ctx: { hasTouch: true } });
        await p.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(700);
        if (await p.$('.greet')) { await p.mouse.click(10, 10); await wait(400); }
        phones.push({ p, tag, typed: [], n: 0 });
      }
      const go = async (p, h) => { if (await p.evaluate(() => location.hash) !== h) { await p.evaluate(x => { location.hash = x; }, h); await wait(500); } };
      const op = async ph => {
        const { p } = ph, r = R(), log = [];
        try {
          if (r < 0.35) {   // type a word of your own at the end of the page
            await go(p, '#/note/' + NOTE);
            const w = `${ph.tag}${++ph.n}`; ph.typed.push(w);
            await p.click('.note-page textarea'); await p.keyboard.press('Control+End').catch(() => {}); await p.keyboard.press('Meta+ArrowDown').catch(() => {});
            await p.keyboard.type(' ' + w, { delay: 5 }); log.push('type ' + w);
          } else if (r < 0.5) {   // tick or untick a box on the same page
            await go(p, '#/note/' + NOTE);
            const n = await p.$$eval('.box input', l => l.length); if (n) { await p.click(`.c-item:nth-child(${1 + Math.floor(R() * n)}) .box input, li:nth-child(${1 + Math.floor(R() * n)}) .box input`).catch(() => {}); log.push('tick'); }
          } else if (r < 0.7) {   // move a film between Watched and Watchlist
            const f = pick(FILMS); await go(p, '#/film/' + f);
            const s = pick(['watched', 'watchlist']); await p.click(`[data-status="${s}"]`).catch(() => {}); log.push(`film ${f} ${s}`);
          } else if (r < 0.85) {   // one more episode
            await go(p, '#/show/1396'); await p.click('#s-next').catch(() => {}); log.push('+1');
          } else {   // leave, and come back to the app (it catches up)
            await go(p, '#/'); await p.evaluate(() => window.dispatchEvent(new Event('focus'))); log.push('catch up');
          }
        } catch (e) { log.push('(' + e.message.split('\n')[0].slice(0, 60) + ')'); }
        return log.join(' ');
      };
      const steps = [];
      for (let i = 0; i < Number(ROUNDS); i++) {
        const done = await Promise.all(phones.map(op));
        steps.push(done.join('  |  '));
        await wait(100 + Math.floor(R() * 900));
      }
      /* both put the phone down: typing is saved, both come back to the app and catch up */
      for (const { p } of phones) { await p.evaluate(() => document.activeElement && document.activeElement.blur()); }
      await wait(2500);
      for (const { p } of phones) { await go(p, '#/'); await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); }); }
      await wait(2500);
      for (const { p } of phones) { await p.reload({ waitUntil: 'networkidle' }); await wait(1000); if (await p.$('.greet')) { await p.mouse.click(10, 10); await wait(400); } }

      const server = m.db.notes.find(n => n.id === NOTE);
      const lost = phones.flatMap(ph => ph.typed).filter(w => !new RegExp(`(^|\\s)${w}(\\s|$)`).test(server.body || ''));
      ok(!lost.length, `seed ${seed}: every word typed on either phone is on the server (lost: ${lost.join(' ') || 'none'})`);
      const seen = [];
      for (const { p } of phones) {
        await go(p, '#/note/' + NOTE); await wait(400);
        const text = await p.$eval('.note-page textarea', t => t.value);
        const boxes = await p.$$eval('.box input', l => l.map(x => x.checked));
        await go(p, '#/show/1396'); await wait(300);
        const prog = (await p.$eval('#view-film', e => e.innerText)).match(/S\d+ E\d+/)?.[0];
        await go(p, '#/'); await wait(300);
        const tabs = await p.$$eval('#tabs .tab', l => l.map(t => t.dataset.tab + ':' + ((t.querySelector('sup') || {}).textContent || '')));
        seen.push({ text, boxes, prog, tabs });
      }
      const show = m.db.shows.find(r => r.tmdb_id === 1396);
      const serverTabs = seen[0].tabs.map(t => t.split(':')[0] + ':' + m.db.movies.filter(r => r.status === t.split(':')[0]).length);
      ok(JSON.stringify(seen[0]) === JSON.stringify(seen[1]), `seed ${seed}: both phones show the same page, ticks, episode and shelves`);
      ok(seen[0].prog === `S${show.season} E${show.episode}`, `seed ${seed}: the episode matches the server (${seen[0].prog} / S${show.season} E${show.episode})`);
      ok(JSON.stringify(seen[0].tabs) === JSON.stringify(serverTabs), `seed ${seed}: the shelves match the server (${seen[0].tabs} / ${serverTabs})`);
      ok(server.body.includes(seen[0].text.trim().slice(0, 40)), `seed ${seed}: the page on the phones is the page on the server`);
      const errs = phones.flatMap(ph => ph.p.errors);
      if (!ok(!errs.length, `seed ${seed}: no page errors ${errs.join(' | ')}`) || lost.length) res.push('      steps:\n        ' + steps.join('\n        '));
      for (const { p } of phones) await p.ctx.close();
    }
    /* one phone writes on the page with no connection while the other writes on it online; then the first comes back */
    for (const [name, tick] of [['written apart', false], ['written apart, with a tick', true]]) {
      const m = world(); const ps = [];
      for (const who of [A, B]) {
        const p = await m.page(b, who); await p.goto(BASE + '#/note/' + NOTE, { waitUntil: 'networkidle' }); await wait(700);
        if (await p.$('.greet')) { await p.mouse.click(10, 10); await wait(400); }
        ps.push(p);
      }
      const [pa, pb] = ps; let aOff = false;
      await pa.route('**/*', r => aOff ? r.abort('internetdisconnected') : r.fallback());
      const typeEnd = async (p, w) => { await p.click('.note-page textarea'); await p.evaluate(() => { const t = document.querySelector('.note-page textarea'); t.setSelectionRange(t.value.length, t.value.length); }); await p.keyboard.type(' ' + w, { delay: 5 }); };
      const queued = w => pa.waitForFunction(w => (localStorage.getItem('2222.outbox') || '').includes(w), w, { timeout: 30000 }).then(() => true, () => false);
      aOff = true; await pa.ctx.setOffline(true);
      await typeEnd(pa, 'Soff1'); ok(await queued('Soff1'), `${name}: with no connection the page waits on the phone`);
      if (tick) { await pa.click('.box input'); await wait(400); }
      await typeEnd(pa, 'Soff2'); await queued('Soff2');
      await typeEnd(pb, 'Lon1'); await wait(1500);
      await pb.evaluate(() => document.activeElement && document.activeElement.blur()); await wait(1200);
      const ticked = m.db.notes.find(n => n.id === NOTE).body;
      aOff = false; await pa.ctx.setOffline(false); await pa.evaluate(() => window.dispatchEvent(new Event('online'))); await wait(2500);
      await pa.evaluate(() => document.activeElement && document.activeElement.blur()); await wait(1500);
      const body = m.db.notes.find(n => n.id === NOTE).body;
      const lost = ['Soff1', 'Soff2', 'Lon1'].filter(w => !body.includes(w));
      ok(!lost.length, `${name}: every word from both phones is on the server (lost: ${lost.join(' ') || 'none'})`);
      if (tick) ok(body !== ticked && /\[x\]|\[ \]/.test(body) && body.split('\n').filter(l => /^\[x\]/.test(l)).length !== ticked.split('\n').filter(l => /^\[x\]/.test(l)).length, `${name}: the tick made offline is on the server`);
      for (const p of ps) { await p.reload({ waitUntil: 'networkidle' }); await wait(900); if (await p.$('.greet')) { await p.mouse.click(10, 10); await wait(400); } }
      const texts = []; for (const p of ps) texts.push(await p.$eval('.note-page textarea', t => t.value));
      ok(texts[0] === texts[1] && body.includes(texts[0].trim()), `${name}: both phones show the page as saved`);
      const errs = ps.flatMap(p => p.errors); ok(!errs.length, `${name}: no page errors ${errs.join(' | ')}`);
      for (const p of ps) await p.ctx.close();
    }
    /* the app closed mid-word, before the save could go out; she wrote on the page meanwhile; then the app opens again */
    {
      const m = world(); const ps = [];
      for (const who of [A, B]) {
        const p = await m.page(b, who); await p.goto(BASE + '#/note/' + NOTE, { waitUntil: 'networkidle' }); await wait(700);
        if (await p.$('.greet')) { await p.mouse.click(10, 10); await wait(400); }
        ps.push(p);
      }
      const [pa, pb] = ps;
      const typeEnd = async (p, w) => { await p.click('.note-page textarea'); await p.evaluate(() => { const t = document.querySelector('.note-page textarea'); t.setSelectionRange(t.value.length, t.value.length); }); await p.keyboard.type(' ' + w, { delay: 5 }); };
      await typeEnd(pb, 'Lmid'); await pb.evaluate(() => document.activeElement.blur()); await wait(1200);
      await typeEnd(pa, 'Sclosed');
      /* hold every answer to this phone, so nothing it sends now can finish before it is closed */
      const hold = () => {}; await pa.route('**/rest/v1/**', hold);
      await pa.evaluate(() => window.dispatchEvent(new Event('pagehide')));
      await wait(300); await pa.unroute('**/rest/v1/**', hold);
      const again = pa; await again.reload({ waitUntil: 'networkidle' }); await wait(2500);
      const body = m.db.notes.find(n => n.id === NOTE).body;
      const lost = ['Lmid', 'Sclosed'].filter(w => !body.includes(w));
      ok(!lost.length, `closed mid-word: the words reach the server when it opens again (lost: ${lost.join(' ') || 'none'})`);
      ok(!again.errors.length && !pb.errors.length, `closed mid-word: no page errors ${[...again.errors, ...pb.errors].join(' | ')}`);
      for (const p of ps) await p.ctx.close();
    }
    console.log('--', ename); console.log(res.join('\n'));
    await b.close();
  }
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
