// The Map tab: search and tap a place, save it with a date and a note, the other one sees it, edit, another visit,
// delete with Undo, a link straight to a place, no key, no connection, no table yet, dark mode, hostile text, small phones.
// Google Maps is the stand-in in tests/lib/fake-google-maps.js.
const { chromium, webkit } = require('playwright'); const { world, A, B } = require('../lib/world'); const { BASE, FIXTURES, shots: shotsDir } = require('../lib/paths');
const jpegSize = buf => { // width, height from the SOF marker
  for (let i = 2; i < buf.length;) { if (buf[i] !== 0xFF) return null; const mk = buf[i + 1], len = buf.readUInt16BE(i + 2); if (mk >= 0xC0 && mk <= 0xC2) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)]; i += 2 + len; }
  return null;
};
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
      ok(await pa.$eval('#stage', e => !e.classList.contains('off') && e.dataset.art === 'travel'), 'the two of them on top, with binoculars and a camera');
      ok(await pa.$('#map-canvas.fake-map') !== null, 'the map loads');
      const zoom = await pa.evaluate(() => {
        const g = new Event('gesturestart', { cancelable: true }); document.dispatchEvent(g);
        return { meta: document.querySelector('meta[name=viewport]').content, touch: getComputedStyle(document.documentElement).touchAction, pinch: g.defaultPrevented };
      });
      ok(/maximum-scale=1/.test(zoom.meta) && /user-scalable=no/.test(zoom.meta) && zoom.touch === 'pan-x pan-y' && zoom.pinch, 'the page never zooms: viewport, touch and the iPhone pinch ' + JSON.stringify(zoom));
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
      ok((await pa.textContent('#places-list')).includes('Café Riche') && (await pa.textContent('[data-pltab="been"]')).trim() === 'Been 1', 'the list below has it');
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

    // ---- want to go: saved without a date, grey pin, its own list, then "We went" moves it to Been
    {
      const m = world(); m.seedPlaces();
      m.db.places.push({ id: 'pl-w', place_id: 'gp-fish', name: 'Fish Garden', address: 'Zamalek, Cairo, Egypt', lat: 30.0606, lng: 31.2203, want: true, visited_on: null, note: 'The garden with the fish grotto', added_by: B, created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z' });
      const p = await open(m, A, '#/map');
      const tabs = () => p.$$eval('#pl-tabs button', x => x.map(e => e.textContent.trim()).join(' '));
      ok(await p.$eval('#map-q', e => e.placeholder === 'hane7tal eh?' && e.getAttribute('aria-label') === 'Search for a place'), 'the search says hane7tal eh?');
      ok(await tabs() === 'Been 3 Want to go 1', 'two lists, with counts: ' + await tabs());
      ok(await p.$$eval('.pin.saved', x => x.length) === 3 && await p.$$eval('.pin.want', x => x.length) === 1, 'its pin is there, in grey');
      ok(!(await p.textContent('#places-list')).includes('Fish Garden'), 'the Been list leaves it out');
      await p.evaluate(() => { const m = window.__maps.maps.at(-1); m.setCenter({ lat: 30.055, lng: 31.231 }); m.setZoom(13); }); await wait(200);
      await p.screenshot({ path: shots + ename + '-want-pins.png' });
      await p.click('[data-pltab="want"]'); await wait(200);
      ok(await p.$$eval('[data-place]', x => x.length) === 1 && await p.$('[data-place="pl-w"] .pl-d') === null && await p.$('[data-place="pl-w"] .pl-pair.want') !== null, 'Want to go lists it, with no date');
      await p.click('[data-place="pl-w"]'); await wait(400);
      const card = await p.textContent('#map-card');
      ok(card.includes('Want to go') && card.includes('fish grotto') && await p.$('[data-pl="went"]') && !(await p.$('[data-pl="again"]')), 'its card says Want to go, with We went instead of Another visit');
      ok(await p.$('.pin.want.on') !== null, 'its pin is picked out');
      await p.screenshot({ path: shots + ename + '-want-card.png' });

      // a new place from the Want to go list is a want to go; the date stays out of the way
      await tapPlace(p, 'gp-arabic'); await wait(500);
      ok(await p.$eval('[data-plkind="want"]', e => e.getAttribute('aria-pressed') === 'true') && await p.$eval('.pl-date-f', e => e.hidden), 'from Want to go, a new place starts as Want to go, with no date');
      await p.fill('#pl-note', 'Mint tea at night');
      await p.click('[data-plkind="been"]'); await wait(100);
      ok(await p.$eval('.pl-date-f', e => !e.hidden) && await p.inputValue('#pl-note') === 'Mint tea at night', 'Been brings the date back, and keeps the note');
      await p.click('[data-plkind="want"]'); await wait(100);
      // she adds a place while this form is open: the form keeps Want to go and the note
      m.db.places.push({ id: 'pl-z', place_id: 'gp-riche2', name: 'Groppi', address: 'Talaat Harb Square, Cairo', lat: 30.0489, lng: 31.2410, want: false, visited_on: '2026-12-10', note: null, added_by: B, created_at: '2026-12-10T10:00:00Z', updated_at: '2026-12-10T10:00:00Z' });
      await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await wait(900);
      ok(await tabs() === 'Been 4 Want to go 1' && await p.$eval('[data-plkind="want"]', e => e.getAttribute('aria-pressed') === 'true')
        && await p.inputValue('#pl-note') === 'Mint tea at night', 'her new place comes in, and the open form keeps Want to go and the note: ' + await tabs());
      await p.screenshot({ path: shots + ename + '-want-form.png' });
      await p.click('#pl-save'); await wait(600);
      const nw = m.db.places.find(x => x.place_id === 'gp-arabic');
      ok(nw && nw.want === true && nw.visited_on === null && nw.note === 'Mint tea at night', 'saved as want to go, with no date', JSON.stringify(nw));
      ok(await tabs() === 'Been 4 Want to go 2' && await p.$$eval('.pin.want', x => x.length) === 2, 'it joins the list and the map: ' + await tabs());

      // we went
      await p.click('[data-place="pl-w"]'); await wait(300);
      await p.click('[data-pl="went"]'); await wait(200);
      ok(await p.$eval('[data-plkind="been"]', e => e.getAttribute('aria-pressed') === 'true') && await p.evaluate(() => document.activeElement.id === 'pl-date'), 'We went asks for the date');
      await p.fill('#pl-date', '2026-12-05'); await p.click('#pl-save'); await wait(600);
      const went = m.db.places.find(x => x.id === 'pl-w');
      ok(went.want === false && went.visited_on === '2026-12-05' && m.db.places.length === 6, 'the same row moves to Been, with the date');
      ok(await tabs() === 'Been 5 Want to go 1' && await p.$eval('[data-pltab="been"]', e => e.classList.contains('on')), 'and the Been list opens: ' + await tabs());
      ok((await p.textContent('#map-card')).includes('5 December 2026') && await p.$$eval('.pin.want', x => x.length) === 1, 'the card shows the date and the pin is in colour');
      ok(!p.errors.length, 'want to go: no page errors ' + p.errors.join(' | '));
      await p.ctx.close();
    }
    // only places we want to go: the list opens on them, not on an empty Been
    {
      const m = world();
      m.db.places.push({ id: 'pl-w', place_id: 'gp-fish', name: 'Fish Garden', address: 'Zamalek, Cairo, Egypt', lat: 30.0606, lng: 31.2203, want: true, visited_on: null, note: null, added_by: B, created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z' });
      const p = await open(m, A, '#/map');
      ok(await p.$eval('[data-pltab="want"]', e => e.classList.contains('on')) && (await p.textContent('#places-list')).includes('Fish Garden'), 'with only want-to-go places, the list opens on Want to go');
      await p.click('[data-pltab="been"]'); await wait(200);
      await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await wait(600);
      ok(await p.$eval('[data-pltab="been"]', e => e.classList.contains('on')), 'but once you pick Been, it stays');
      await p.ctx.close();
    }

    // ---- a photo for each visit: a polaroid on the card, the other visits' stacked behind, a thumbnail in the list
    {
      const m = world(); m.seedPlaces();
      const pa = await open(m, A, '#/map');
      await pa.click('[data-place="pl-1"]'); await wait(500);
      ok(await pa.$('#map-card .pl-stack') === null, 'photo: a visit without one has no polaroid');
      await pa.click('[data-pl="edit"]'); await wait(300);
      ok(await pa.$('.pl-photo:not([hidden]) #pl-file') !== null, 'photo: editing a visit offers one');
      await pa.fill('#pl-note', 'Two teas, then a third.');
      await pa.setInputFiles('#pl-file', FIXTURES + '/photo.jpg'); await wait(1500);
      ok(await pa.$eval('.pl-photo .polaroid img', e => e.complete && e.naturalWidth > 0), 'photo: it previews in the form');
      ok(await pa.$eval('#pl-note', e => e.value) === 'Two teas, then a third.', 'photo: what was typed stays');
      await pa.click('[data-plkind="want"]'); await wait(150);
      ok(await pa.$eval('.pl-photo', e => e.hidden), 'photo: none for a place we only want to go to');
      await pa.click('[data-plkind="been"]'); await wait(150);
      await pa.click('#pl-save'); await wait(1500);
      const r1 = m.db.places.find(x => x.id === 'pl-1');
      ok(r1 && /^places\/pl-1\/[0-9a-f-]+\.jpg$/.test(r1.photo) && m.files.has('stubs/' + r1.photo) && r1.note === 'Two teas, then a third.', 'photo: saved with the visit, in the private folder ' + (r1 && r1.photo));
      const f1 = r1 && m.files.get('stubs/' + r1.photo), size = f1 && jpegSize(f1.bytes);
      ok(f1 && f1.type === 'image/jpeg' && size && Math.max(...size) === 1600, 'photo: shrunk to 1600 px ' + (size && size.join('x')));
      ok(await pa.$eval('#map-card .pl-stack .polaroid:not(.behind) img', e => e.complete && e.naturalWidth > 0), 'photo: the card shows it as a polaroid');
      ok(await pa.$eval('[data-place="pl-1"] .pl-pic img', e => e.complete && e.naturalWidth > 0), 'photo: and the list shows a little one');
      await pa.screenshot({ path: shots + ename + '-photo-card.png' });
      await pa.click('#map-card .pl-stack .polaroid:not(.behind) img'); await wait(400);
      ok(await pa.$eval('.photo-ov img', e => e.complete && e.naturalWidth > 0).catch(() => false), 'photo: a tap opens it big');
      await pa.keyboard.press('Escape'); await wait(400);
      ok(await pa.$('.photo-ov') === null, 'photo: Escape closes it');
      // she sees it, through a signed link
      const pb = await open(m, B, '#/map');
      await pb.click('[data-place="pl-1"]'); await wait(900);
      ok(await pb.$eval('#map-card .pl-stack img', e => e.complete && e.naturalWidth > 0 && e.src.includes('/object/sign/stubs/')).catch(() => false), 'photo: she sees it through a signed link');
      await pb.ctx.close();
      // the other visit gets one too (a see-through PNG, which turns white, not black): they stack
      await pa.click('[data-place="pl-2"]'); await wait(400); await pa.click('[data-pl="edit"]'); await wait(300);
      await pa.setInputFiles('#pl-file', FIXTURES + '/clear.png'); await wait(1500); await pa.click('#pl-save'); await wait(1500);
      const r2 = m.db.places.find(x => x.id === 'pl-2'), f2 = r2 && r2.photo && m.files.get('stubs/' + r2.photo);
      const corner = f2 ? await pa.evaluate(async src => { const im = new Image(); im.src = src; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
        const x = c.getContext('2d'); x.drawImage(im, 0, 0); const [r, g, b] = x.getImageData(3, 3, 1, 1).data; return `(${r}, ${g}, ${b})`; }, 'data:image/jpeg;base64,' + Buffer.from(f2.bytes).toString('base64')) : 'none';
      ok(/^\((2[4-5]\d), (2[4-5]\d), (2[4-5]\d)\)$/.test(corner), 'photo: a see-through PNG gets a white background ' + corner);
      await pa.click('[data-place="pl-1"]'); await wait(600);
      ok(await pa.$$eval('#map-card .pl-stack .polaroid.behind', x => x.length) === 1, 'photo: the other visit peeks out behind');
      await pa.screenshot({ path: shots + ename + '-photo-stack.png' });
      // a swipe flips to the other visit
      const when = () => pa.$eval('#map-card .pl-when', e => e.textContent);
      const before = await when();
      await pa.$eval('#map-card .pl-stack .polaroid:not(.behind) img', img => {
        const fire = (type, x) => { const e = new Event(type, { bubbles: true }); Object.defineProperty(e, type === 'touchstart' ? 'touches' : 'changedTouches', { value: [{ clientX: x, clientY: 10 }] }); img.dispatchEvent(e); };
        fire('touchstart', 200); fire('touchend', 110);
      }); await wait(500);
      ok(await when() !== before && await pa.$('.photo-ov') === null, `photo: a swipe flips to the other visit (${before} → ${await when()})`);
      // taking a photo off deletes it; changing your mind uploads nothing
      await pa.click('[data-pl="edit"]'); await wait(300); await pa.click('#pl-unphoto'); await wait(150); await pa.click('#pl-save'); await wait(1200);
      const gone = m.db.places.find(x => x.id === 'pl-2');
      ok(gone.photo === null && !m.files.has('stubs/' + r2.photo), 'photo: removing it deletes it');
      const n = m.files.size;
      await pa.click('[data-pl="edit"]'); await wait(300); await pa.setInputFiles('#pl-file', FIXTURES + '/photo.jpg'); await wait(1200); await pa.click('.pl-form .pl-acts [data-pl="cancel"]'); await wait(300);
      ok(m.files.size === n, 'photo: cancel uploads nothing');
      // storage down: says so, keeps the form
      await pa.click('[data-pl="edit"]'); await wait(300); await pa.setInputFiles('#pl-file', FIXTURES + '/photo.jpg'); await wait(1200);
      m.storageDown = true; await pa.click('#pl-save'); await wait(900); m.storageDown = false;
      ok(await pa.$('.pl-form') !== null && (await pa.textContent('#toast')).startsWith('Could not save'), 'photo: a failed upload keeps the form and says so');
      await pa.click('.pl-form .pl-acts [data-pl="cancel"]'); await wait(300);
      // the visit goes: its photo goes once Undo has passed
      await pa.click('[data-place="pl-1"]'); await wait(400); await pa.click('[data-pl="del"]'); await wait(1000);
      ok(m.files.has('stubs/' + r1.photo), 'photo: kept while Undo is still possible');
      await wait(7000);
      ok(!m.files.has('stubs/' + r1.photo) && !m.db.places.some(x => x.id === 'pl-1'), 'photo: deleted with the visit after that');
      ok(!pa.errors.length, 'photo: no page errors ' + pa.errors.join(' | '));
      await pa.ctx.close();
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
      if (w < 600) {
        const gap = await p.evaluate(() => {
          const pin = document.querySelector('.pin.on').getBoundingClientRect(), s = document.querySelector('.map-search').getBoundingClientRect(), c = document.querySelector('#map-card').getBoundingClientRect();
          return { pinTop: Math.round(pin.top), pinBottom: Math.round(pin.bottom), searchBottom: Math.round(s.bottom), cardTop: Math.round(c.top) };
        });
        ok(gap.pinTop >= gap.searchBottom && gap.pinBottom <= gap.cardTop, tag + ': the pin shows between the search box and the card ' + JSON.stringify(gap));
      }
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
