// The Map tab: search and tap a place, save it with a date and a note, the other one sees it, edit, another visit,
// delete with Undo, a link straight to a place, no key, no connection, no table yet, dark mode, hostile text, small phones.
// Google Maps is the stand-in in tests/lib/fake-google-maps.js.
const { chromium, webkit } = require('playwright'); const { world, A, B } = require('../lib/world'); const { BASE, shots: shotsDir } = require('../lib/paths');
const wait = ms => new Promise(r => setTimeout(r, ms));
const shots = shotsDir('map');
/* tap a place on the map, as you would in Google Maps: bring it into view first */
const tapPlace = async (p, id) => { await p.evaluate(id => { const m = window.__maps.maps.at(-1); m.setCenter(m.pois.find(x => x.d.dataset.poi === id).p); }, id); await p.click(`.fake-poi[data-poi="${id}"]`); };
const skipGreet = async p => { if (await p.$('.greet')) { await p.mouse.click(10, 10); await wait(450); } };
(async () => {
  let fails = 0;
  for (const [ename, eng] of [['chromium', chromium], ['webkit', webkit]]) {
    const b = await eng.launch(); const res = [];
    const ok = (c, msg) => { res.push((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
    const open = async (m, who, hash, opts) => { const p = await m.page(b, who, opts); await p.goto(BASE + hash, { waitUntil: 'networkidle' }); await wait(700); await skipGreet(p); return p; };

    // ---- empty map, then add a place by search
    {
      const m = world();
      const pa = await open(m, A, '#/map');
      ok(await pa.$eval('[data-sec="map"]', e => e.classList.contains('on') && e.getAttribute('aria-current') === 'page'), 'the Map tab is current');
      ok(await pa.$eval('.searchbox', e => e.hidden), 'the masthead search makes way for the map’s own');
      ok(await pa.$eval('#stage', e => e.classList.contains('off')), 'no drawing above the map');
      ok(await pa.$('#map-canvas.fake-map') !== null, 'the map loads');
      ok(await pa.evaluate(() => window.__maps.options.mapId === 'DEMO_MAP_ID' && window.__maps.options.colorScheme === 'LIGHT'), 'light map, with a map id for the pins');
      ok((await pa.textContent('#places-list')).includes('No places yet'), 'empty: says how to add one');
      ok(await pa.title() === 'Map · 22.2.22', 'page title');
      await pa.fill('#map-q', 'ri'); await wait(500);
      ok(await pa.$$eval('[data-sugg]', x => x.length) >= 1, 'typing shows Google’s suggestions');
      ok(await pa.$eval('#map-q', e => e.getAttribute('aria-expanded') === 'true'), 'the search box says its list is open');
      await pa.fill('#map-q', 'riche'); await wait(500);
      await pa.keyboard.press('ArrowDown'); await pa.keyboard.press('Enter'); await wait(500);
      ok(await pa.$('#map-sugg[hidden]') !== null && await pa.$eval('#map-q', e => e.value === ''), 'Enter picks it and clears the search');
      ok(await pa.$eval('#pl-name', e => e.value === 'Café Riche') && (await pa.textContent('#map-card')).includes('17 Talaat Harb'), 'the card offers the place, with its address');
      ok(await pa.$eval('#pl-date', e => e.value === new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)), 'the date starts as today');
      ok(await pa.$('.pin.new') !== null, 'a gold pin waits where it will go');
      await pa.screenshot({ path: shots + ename + '-new.png' });
      await pa.fill('#pl-note', 'Two teas, then a third.');
      await pa.fill('#pl-date', '2026-02-22');
      await pa.click('#pl-save'); await wait(700);
      const row = m.db.places[0];
      ok(row && row.place_id === 'gp-riche' && row.name === 'Café Riche' && row.visited_on === '2026-02-22' && row.note === 'Two teas, then a third.'
        && Math.abs(row.lat - 30.0503) < 1e-6 && row.added_by === A, 'saved with Google’s id, the spot, the date, the note and who');
      ok(await pa.$$eval('.pin.saved', x => x.length) === 1 && await pa.$('.pin.new') === null, 'the pin is on the map');
      ok((await pa.textContent('#map-card')).includes('22 February 2026') && (await pa.textContent('#map-card')).includes('Two teas'), 'the card shows the date and note');
      ok(await pa.$eval('.pl-card a', e => e.href.includes('query_place_id=gp-riche') && e.target === '_blank'), 'Open in Google Maps goes to the same place');
      ok((await pa.textContent('#places-list')).includes('Café Riche') && (await pa.textContent('#places-n')).includes('1 visit'), 'the list below has it');
      await pa.screenshot({ path: shots + ename + '-saved.png' });

      // ---- she sees it
      const pb = await open(m, B, '#/map');
      ok(await pb.$$eval('.pin.saved', x => x.length) === 1, 'she sees the pin');
      await pb.click('[data-place]'); await wait(400);
      ok((await pb.textContent('#map-card')).includes('Added by Sakr'), 'and who added it');

      // ---- tapping a place on the map
      await pa.click('[data-pl="close"]'); await wait(200);
      ok(await pa.$('#map-card[hidden]') !== null, 'close hides the card');
      await tapPlace(pa, 'gp-fish'); await wait(500);
      ok(await pa.$eval('#pl-name', e => e.value === 'Fish Garden'), 'tapping a place on the map offers it');
      await pa.click('.pl-acts [data-pl="cancel"]'); await wait(200);
      ok(m.db.places.length === 1 && await pa.$('.pin.new') === null && await pa.$('#map-card[hidden]') !== null, 'Cancel adds nothing');
      await tapPlace(pa, 'gp-riche'); await wait(500);
      ok(await pa.$('#pl-name') === null && (await pa.textContent('#map-card')).includes('Two teas'), 'a place we already have opens our card, not a new one');

      // ---- edit, another visit
      await pa.click('[data-pl="edit"]'); await wait(200);
      ok(await pa.evaluate(() => document.activeElement.id === 'pl-note'), 'Edit goes to the note');
      await pa.fill('#pl-note', 'Mint tea.'); await pa.click('#pl-save'); await wait(600);
      ok(m.db.places.length === 1 && m.db.places[0].note === 'Mint tea.', 'Edit saves over the same visit');
      await pa.click('[data-pl="again"]'); await wait(200);
      await pa.fill('#pl-date', '2026-06-01'); await pa.click('#pl-save'); await wait(600);
      ok(m.db.places.length === 2 && m.db.places.every(x => x.place_id === 'gp-riche'), 'Another visit adds a second row for the same place');
      ok(await pa.$$eval('.pin.saved', x => x.length) === 1, 'two visits share one pin');
      ok((await pa.textContent('.pl-more')).includes('22 Feb 2026'), 'the card lists the other visit');
      ok(await pa.$('#pl-name') === null, 'saving shows the card, not the form');

      // ---- empty name and missing date are refused
      await pa.click('[data-pl="edit"]'); await wait(200);
      await pa.fill('#pl-name', '   '); await pa.click('#pl-save'); await wait(300);
      ok((await pa.textContent('#toast')).includes('Give the place a name') && m.db.places.every(x => x.name === 'Café Riche'), 'a blank name is refused');
      await pa.click('.pl-acts [data-pl="cancel"]'); await wait(200);

      // ---- delete, Undo, delete
      await pa.click('[data-pl="del"]'); await wait(300);
      ok(await pa.$$eval('[data-place]', x => x.length) === 1 && m.db.places.length === 2, 'Delete takes it off at once; the server waits out Undo');
      await pa.click('.toast-act'); await wait(400);
      ok(await pa.$$eval('[data-place]', x => x.length) === 2, 'Undo puts it back');
      await pa.click('[data-place]'); await wait(300);
      await pa.click('[data-pl="del"]'); await wait(7500);
      ok(m.db.places.length === 1, 'without Undo it is deleted on the server');
      ok(!pa.errors.length && !pb.errors.length, 'no page errors ' + pa.errors.concat(pb.errors).join(' | '));
      await pa.ctx.close(); await pb.ctx.close();
    }

    // ---- seeded places: fit, a link to one, years, keyboard, dark, small phones
    for (const [w, h, dark] of [[390, 844, false], [320, 640, false], [370, 760, true], [1280, 860, false]]) {
      const m = world(); m.seedPlaces();
      const p = await open(m, A, '#/map', { viewport: { width: w, height: h }, dark });
      const tag = `${w}${dark ? '-dark' : ''}`;
      ok(await p.$$eval('.pin.saved', x => x.length) === 2, tag + ': three visits, two pins');
      ok(await p.evaluate(() => window.__maps.maps[0].fitted === 3), tag + ': the map fits all the places');
      ok(await p.$$eval('.places-y', x => x.map(e => e.textContent).join()) === '2026,2025', tag + ': the list is grouped by year, newest first');
      if (dark) ok(await p.evaluate(() => window.__maps.options.colorScheme === 'DARK'), tag + ': a dark map in the evening theme');
      await p.click('[data-place="pl-3"]'); await wait(500);
      const card = await p.$eval('#map-card', e => { const r = e.getBoundingClientRect(), m = document.querySelector('.map-box').getBoundingClientRect(); return [r.left >= m.left - 1, r.right <= m.right + 1, r.bottom <= m.bottom + 1, r.top >= m.top - 1]; });
      ok(card.every(Boolean), tag + ': the card sits inside the map ' + card);
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), tag + ': no sideways scroll');
      const navOk = await p.$$eval('.sections a', xs => xs.every(a => a.scrollWidth <= a.clientWidth + 1));
      ok(navOk, tag + ': six tabs fit the bar');
      await p.screenshot({ path: shots + `${ename}-${tag}.png` });
      await p.keyboard.press('Escape'); await wait(200);
      if (w === 390) {
        ok(await p.$('#map-card[hidden]') !== null, tag + ': Escape closes the card');
        await p.goto(BASE + '#/map/pl-1', { waitUntil: 'networkidle' }); await wait(700);
        ok((await p.textContent('#map-card')).includes('Where it started') && await p.$('.pin.on') !== null, tag + ': a link to a place opens it (as a notification does)');
        ok(await p.evaluate(() => window.__maps.maps.at(-1).zoom >= 15), tag + ': and zooms in on it');
        await p.goto(BASE + '#/us', { waitUntil: 'networkidle' }); await wait(300);
        await p.goto(BASE + '#/map', { waitUntil: 'networkidle' }); await wait(500);
      }
      ok(!p.errors.length, tag + ': no page errors ' + p.errors.join(' | '));
      await p.ctx.close();
    }

    // ---- what she types is shown as text, never run; Arabic reads right to left
    {
      const m = world(); m.seedPlaces();
      m.db.places.push({ id: 'pl-x', place_id: null, name: '<img src=x onerror="window.__pwned=1">', address: null, lat: 30, lng: 31, visited_on: '2026-03-01', note: 'قعدنا هنا لحد الفجر', added_by: B, created_at: '2026-03-01T10:00:00Z', updated_at: '2026-03-01T10:00:00Z' });
      const p = await open(m, A, '#/map');
      await p.click('[data-place="pl-x"]'); await wait(400);
      ok(!(await p.evaluate(() => window.__pwned)) && (await p.textContent('#map-card')).includes('<img'), 'a hostile name is shown as text');
      ok(await p.$eval('.pl-note', e => getComputedStyle(e).direction === 'rtl'), 'an Arabic note reads right to left');
      await p.fill('#map-q', 'الفيشاوي'); await wait(500);
      ok((await p.textContent('#map-sugg')).includes('مقهى الفيشاوي'), 'Arabic search works');
      await p.fill('#map-q', 'zzzz'); await wait(500);
      ok((await p.textContent('#map-sugg')).includes('Nothing found'), 'no matches says so');
      await p.ctx.close();
    }

    // ---- no key, no connection, no table
    {
      const m = world(); m.seedPlaces();
      const p = await open(m, A, '#/map', { maps: false });
      ok((await p.textContent('#map-msg')).includes('needs a Google Maps key') && await p.$$eval('[data-place]', x => x.length) === 3, 'no key: says so, and the list still works');
      await p.ctx.close();
      const q = await open(m, A, '#/map', { mapsDown: true });
      ok((await q.textContent('#map-msg')).includes('needs a connection') && await q.$$eval('[data-place]', x => x.length) === 3, 'map unreachable: says so, and the list still works');
      await q.click('[data-place="pl-3"]'); await wait(300);
      ok((await q.textContent('#map-card')).includes('Tiergarten'), 'and places still open');
      await q.fill('#map-q', 'riche'); await wait(600);
      ok((await q.textContent('#map-sugg')).includes('needs a connection'), 'search says it needs a connection');
      await q.screenshot({ path: shots + ename + '-offline.png' });
      ok(!q.errors.length, 'no page errors offline ' + q.errors.join(' | '));
      await q.ctx.close();
      const n = world();
      const r = await n.page(b, A); await r.route('**/rest/v1/places*', x => x.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST205', message: "Could not find the table 'public.places' in the schema cache" }) }));
      await r.goto(BASE + '#/map', { waitUntil: 'networkidle' }); await wait(700); await skipGreet(r);
      ok((await r.textContent('#view-map')).includes('needs the places table') && !r.errors.length, 'before the migration: says what to do, nothing breaks');
      await r.goto(BASE + '#/', { waitUntil: 'networkidle' }); await wait(500);
      ok(await r.$$eval('#grid .ticket', x => x.length) > 0, 'and the rest of the app works');
      await r.ctx.close();
    }
    console.log(ename); res.forEach(x => { if (x.startsWith('FAIL') || process.env.V) console.log(x); });
    await b.close();
  }
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
