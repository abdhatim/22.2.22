// The two of us as a lime and a clementine: picking a face, seals on reviews, and each page's drawing.
const { chromium, webkit } = require('playwright'); const { world, A, B } = require('../lib/world'); const { BASE, FIXTURES, ROOT, TMDB_KEY, shots: shotsDir } = require('../lib/paths');
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let fails = 0;
  for (const eng of [chromium, webkit]) {
    const b = await eng.launch(); const m = world(); const res = [];
    const ok = (c, t) => { res.push((c ? 'ok   ' : 'FAIL ') + t); if (!c) fails++; };
    const pa = await m.page(b, A, { viewport: { width: 390, height: 844 } });
    await pa.goto(BASE + '#/profile', { waitUntil: 'networkidle' }); await wait(800);
    ok(await pa.$eval('#btn-me', e => e.textContent.trim() === 'S' && !e.querySelector('img')), 'before picking, the seal shows the initial');
    ok(await pa.$eval('.searchbox', e => e.hidden && getComputedStyle(e).display === 'none'), 'no search on the profile');
    await pa.keyboard.press('/'); ok(await pa.evaluate(() => document.activeElement.id !== 'q'), 'the / key does not reach the hidden search');
    await pa.click('[data-face="lime"]'); await wait(600);
    ok(await pa.$eval('#btn-me img', e => e.src.endsWith('art/lime.webp')), 'picking the lime puts it in my seal at once');
    ok(await pa.$eval('[data-face="lime"]', e => e.getAttribute('aria-pressed') === 'true'), 'the lime button reads as chosen');
    ok(m.db.profiles.find(p => p.user_id === A).pronoun === 'he', 'it is saved to my profile');
    const pb = await m.page(b, B, { viewport: { width: 390, height: 844 } });
    await pb.goto(BASE + '#/film/666277', { waitUntil: 'networkidle' }); await wait(900);
    const seals = await pb.$$eval('.review .seal img', xs => xs.map(x => x.src.split('/').pop()));
    ok(seals.includes('lime.webp') && seals.includes('clementine.webp'), 'she sees my lime on my review, and is the clementine without picking: ' + seals);
    ok(await pb.$eval('#btn-me img', e => e.src.endsWith('clementine.webp')), 'her own seal is the clementine');
    await pa.click('[data-face="clementine"]'); await wait(600);
    ok(m.db.profiles.find(p => p.user_id === A).pronoun === 'she', 'switching is saved too');
    await pa.goto(BASE + '#/books', { waitUntil: 'networkidle' }); await wait(500);
    ok(await pa.$eval('#stage', e => e.dataset.art === 'glasses' && !e.classList.contains('off')), 'books stage wears glasses');
    ok(await pa.$eval('.searchbox', e => !e.hidden), 'search is back on the lists');
    await pa.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(500);
    ok(await pa.$eval('#stage', e => e.dataset.art === 'beret'), 'films stage wears berets');
    await pa.goto(BASE + '#/shows', { waitUntil: 'networkidle' }); await wait(500);
    ok(await pa.$eval('#stage', e => e.dataset.art === 'shows'), 'shows stage holds the remote');
    await pa.goto(BASE + '#/book/OL20150260W', { waitUntil: 'networkidle' }); await wait(500);
    ok(await pa.$eval('#stage', e => e.classList.contains('off')), 'item pages have no stage');
    await pa.goto(BASE + '#/notes', { waitUntil: 'networkidle' }); await wait(500);
    ok(await pa.$eval('#stage', e => e.dataset.art === 'notes' && !e.classList.contains('off')), 'notebook stage holds the notepad');
    // the same two of them on every tab: one frame for every drawing (art/source/frame.py), drawn in the same place at the same size
    const fs = require('fs'), path = require('path');
    const dims = fs.readdirSync(path.join(ROOT, 'art')).filter(f => /^couple-.*\.webp$/.test(f) && f !== 'couple-sofa.webp').map(f => {
      const x = fs.readFileSync(path.join(ROOT, 'art', f));   /* VP8X header: width-1 and height-1, 24 bits each */
      return x.toString('ascii', 12, 16) === 'VP8X' ? `${x.readUIntLE(24, 3) + 1}x${x.readUIntLE(27, 3) + 1}` : f + ' is not VP8X';
    });
    ok(new Set(dims).size === 1, 'every drawing is on one frame: ' + [...new Set(dims)]);
    const [fw, fh] = dims[0].split('x').map(Number);
    for (const [vw, vh, sel] of [[390, 844, '#mast-art .couple'], [1280, 900, '#stage .couple']]) {
      await pa.setViewportSize({ width: vw, height: vh });
      const boxes = [];
      for (const hash of ['#/', '#/shows', '#/books', '#/notes', '#/map', '#/us']) {
        await pa.goto(BASE + hash, { waitUntil: 'networkidle' }); await wait(400);
        boxes.push(await pa.$eval(sel, e => {
          const r = e.getBoundingClientRect(), s = getComputedStyle(e);
          return s.display === 'none' ? 'hidden' : [r.left, r.top, r.width, r.height].map(Math.round).join(',') + ' ' + s.backgroundSize + ' ' + s.backgroundPosition;
        }));
      }
      ok(new Set(boxes).size === 1 && boxes[0] !== 'hidden', `at ${vw} px the pair is the same size in the same place on every tab: ${[...new Set(boxes)].join(' | ')}`);
      const ratio = await pa.$eval(sel, e => { const r = e.getBoundingClientRect(); return r.width / r.height; });
      ok(vw < 640 || Math.abs(ratio - fw / fh) < .02, `and the box is the frame's shape (${ratio.toFixed(3)} vs ${(fw / fh).toFixed(3)})`);
    }
    // Elkanaba: the sofa is the one picture that reaches past the frame; the two of them on it are where they are everywhere else
    for (const [vw, vh, sel] of [[390, 844, '#mast-art .couple'], [1280, 900, '#stage .couple']]) {
      await pa.setViewportSize({ width: vw, height: vh });
      await pa.goto(BASE + '#/us', { waitUntil: 'networkidle' }); await wait(400);
      const g = await pa.$eval(sel, e => {
        const r = e.getBoundingClientRect(), own = getComputedStyle(e).backgroundImage;
        const box = q => { const x = e.querySelector(q); if (!x) return {}; const b = x.getBoundingClientRect(); return { img: getComputedStyle(x).backgroundImage, left: (b.left - r.left) / r.width, width: b.width / r.width, height: b.height / r.height }; };
        return { own, back: box('.p-sofa-back'), him: box('.p-body-him'), her: box('.p-body-her'), front: box('.p-sofa-front') };
      });
      ok(g.own === 'none' && /sofa-back\.webp/.test(g.back.img) && /sofa-front\.webp/.test(g.front.img) && /body-him\.webp/.test(g.him.img) && /body-her\.webp/.test(g.her.img),
        `at ${vw} px Elkanaba shows the sofa, cut round the two of them (${JSON.stringify([g.back.img, g.him.img, g.her.img, g.front.img].map(x => (x || '').slice(-22)))})`);
      ok([g.back, g.front].every(s => Math.abs(s.left + .13203) < .002 && Math.abs(s.width - 1.25603) < .002 && Math.abs(s.height - 1.05947) < .002)
        && [g.him, g.her].every(s => Math.abs(s.left) < .002 && Math.abs(s.width - 1) < .002), `and it sits on the frame the way sofa.py drew it, with them where they always stand: ${JSON.stringify(g)}`);
    }
    await pa.evaluate(() => document.documentElement.dataset.mode = 'evening');
    ok(await pa.$eval('#stage .couple', e => ['him', 'her'].every(w => /body-[a-z]+\.webp/.test(getComputedStyle(e.querySelector('.p-body-' + w)).backgroundImage) && !/night/.test(getComputedStyle(e.querySelector('.p-body-' + w)).backgroundImage)) && getComputedStyle(e).backgroundImage === 'none'), 'at night they keep the day picture on the sofa (black hands on the white sofa)');
    await pa.setViewportSize({ width: 390, height: 844 });
    ok(!pa.errors.length && !pb.errors.length, 'no page errors ' + pa.errors.concat(pb.errors));
    console.log(eng.name()); console.log(res.join('\n'));
    await b.close();
  }
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
