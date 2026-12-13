// The notifications switch in the profile (browser push stood in for), and the service worker's push handling.
const { chromium, webkit } = require('playwright'); const { world, A, B } = require('../lib/world'); const { BASE, FIXTURES, ROOT, TMDB_KEY, shots: shotsDir } = require('../lib/paths');
const fs = require('fs'), vm = require('vm');
const wait = ms => new Promise(r => setTimeout(r, ms));
const KEY = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U'; // a 65-byte public key, base64url
// a stand-in for the phone's push service
const FAKE = ({ perm = 'default', grant = 'granted', reg = true, ios = false } = {}) => `(() => {
  let permission = '${perm}', sub = null;
  window.__push = { key: null };
  window.Notification = function () {}; Object.defineProperty(Notification, 'permission', { get: () => permission });
  Notification.requestPermission = async () => (permission = '${grant}');
  window.PushManager = function () {};
  const pm = {
    getSubscription: async () => sub,
    subscribe: async o => { window.__push.key = o.applicationServerKey.length; sub = { endpoint: 'https://push.example/' + Math.random().toString(36).slice(2), toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'P256', auth: 'AUTH' } }; }, unsubscribe: async () => { sub = null; return true; } }; return sub; },
  };
  const sw = navigator.serviceWorker || {};
  Object.defineProperty(navigator, 'serviceWorker', { value: { ...sw, addEventListener() {}, register: async () => ({}), getRegistration: async () => ${reg ? '({ pushManager: pm })' : 'undefined'} }, configurable: true });
  ${ios ? "Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15', configurable: true });" : ''}
})();`;
(async () => {
  let fails = 0; const res = [];
  const ok = (c, msg) => { res.push((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
  for (const [ename, eng] of [['chromium', chromium], ['webkit', webkit]]) {
    const b = await eng.launch(); const errs = []; const m = world();
    const page = async (opts, fake) => { const p = await m.page(b, A, opts); p.on('pageerror', e => errs.push(e.message)); if (fake) await p.addInitScript(fake); await p.goto(BASE + '#/profile', { waitUntil: 'networkidle' }); await wait(900); if (await p.$('.greet')) { await p.click('.greet'); await wait(400); } return p; };
    let p = await page({}, FAKE());
    ok(await p.$('.push-sec') === null, ename + ': no key in config.js: no Notifications section');
    await p.close();
    p = await page({ push: KEY }, FAKE());
    ok(await p.$eval('.push-sec .hint', e => e.textContent.includes('when Lina replies, reacts, reviews or adds something')), ename + ': the section says what it does, with her name');
    ok(await p.$eval('#push-state', e => e.textContent === 'Off.') && await p.$eval('#push-btn', e => e.textContent === 'Turn on' && !e.hidden), ename + ': off, with Turn on');
    await p.click('#push-btn'); await wait(700);
    const row = m.db.push_subscriptions.find(x => x.user_id === A);
    ok(row && row.endpoint.startsWith('https://push.example/') && row.p256dh === 'P256' && row.auth === 'AUTH', ename + ': turning on saves this phone: ' + JSON.stringify(row));
    ok(await p.evaluate(() => window.__push.key) === 65, ename + ': the public key is decoded right (65 bytes)');
    ok(await p.$eval('#push-state', e => e.textContent === 'On for this phone.') && await p.$eval('#push-btn', e => e.textContent === 'Turn off'), ename + ': now on, with Turn off');
    await p.screenshot({ path: shotsDir('push') + `${ename}-on.png` });
    await p.click('#push-btn'); await wait(700);
    ok(!m.db.push_subscriptions.some(x => x.user_id === A), ename + ': turning off removes it');
    ok(await p.$eval('#push-state', e => e.textContent === 'Off.'), ename + ': and says off');
    await p.close();
    // she can't read his phones
    const pb = await m.page(b, B); await pb.goto(BASE + '#/', { waitUntil: 'networkidle' });
    m.db.push_subscriptions.push({ endpoint: 'https://push.example/his', user_id: A, p256dh: 'x', auth: 'y' });
    const seen = await pb.evaluate(async () => { const r = await fetch('https://fake.supabase.co/rest/v1/push_subscriptions?select=*', { headers: { authorization: 'Bearer ' + JSON.parse(localStorage.getItem('sb-fake-auth-token')).access_token, apikey: 'anon' } }); return r.json(); });
    ok(Array.isArray(seen) && seen.length === 0, ename + ': the other one cannot read your phone list');
    m.db.push_subscriptions.length = 0; await pb.close();
    // she says no to the prompt
    p = await page({ push: KEY }, FAKE({ grant: 'denied' }));
    await p.click('#push-btn'); await wait(500);
    ok(await p.$eval('#push-state', e => e.textContent.startsWith('Notifications are blocked')) && await p.$eval('#push-btn', e => e.hidden), ename + ': saying no: explains, no button');
    ok(m.db.push_subscriptions.length === 0, ename + ': nothing saved');
    await p.close();
    // iPhone in Safari, not on the Home Screen yet
    p = await page({ push: KEY }, FAKE({ reg: false, ios: true }));
    ok(await p.$eval('#push-state', e => e.textContent.startsWith('On iPhone, add the app to your Home Screen first')), ename + ': iPhone in Safari: how to get there');
    await p.screenshot({ path: shotsDir('push') + `${ename}-ios.png` });
    await p.close();
    // the push_notifications migration not run yet

    p = await page({ push: KEY }, FAKE());
    m.db.push_subscriptions = null; // the table is missing
    await p.click('#push-btn'); await wait(700);
    ok(await p.$eval('#toast', e => e.textContent.includes('Apply the database migrations in Supabase first')), ename + ': without the SQL: says what to run: ' + await p.$eval('#toast', e => e.textContent));
    ok(await p.$eval('#push-state', e => e.textContent === 'Off.'), ename + ': and stays off (the phone is unsubscribed again)');
    m.db.push_subscriptions = [];
    await p.close();
    ok(errs.length === 0, ename + ': no page errors ' + errs.join(' | '));
    await b.close();
  }

  // the service worker: a push shows a notification; a tap opens the right page
  const handlers = {}, shown = [], posted = [], opened = []; let focused = 0;
  const client = { url: 'https://abdhatim.github.io/22.2.22/#/', postMessage: m => posted.push(m), focus: async () => { focused++; return client; } };
  const self = { addEventListener: (t, f) => (handlers[t] = f), skipWaiting() {}, registration: { scope: 'https://abdhatim.github.io/22.2.22/', showNotification: async (t, o) => shown.push([t, o]) },
    clients: { matchAll: async () => (self._open ? [client] : []), openWindow: async u => opened.push(u), claim() {} } };
  vm.runInNewContext(fs.readFileSync(ROOT + '/sw.js', 'utf8'), { self, caches: {}, location: { origin: 'https://abdhatim.github.io' }, URL, fetch: () => {} });
  const ev = data => { const w = []; return { data: data == null ? null : { json: () => JSON.parse(data), text: () => data }, waitUntil: p => w.push(p), done: () => Promise.all(w) }; };
  let e = ev(JSON.stringify({ title: '22.2.22', body: 'Noor replied on Past Lives: “hi”', url: './#/film/666277', tag: 'film:666277' })); handlers.push(e); await e.done();
  ok(shown.length === 1 && shown[0][1].body === 'Noor replied on Past Lives: “hi”' && shown[0][1].tag === 'film:666277' && shown[0][1].data.url === './#/film/666277', 'sw: a push shows the notification');
  e = ev('not json'); handlers.push(e); await e.done();
  ok(shown[1][0] === '22.2.22' && shown[1][1].body === 'not json', 'sw: a plain-text push still shows');
  e = ev(null); handlers.push(e); await e.done();
  ok(shown[2][0] === '22.2.22', 'sw: an empty push still shows something (browsers require it)');
  const click = url => { const w = []; let closed = false; return { notification: { data: { url }, close: () => (closed = true) }, waitUntil: p => w.push(p), done: () => Promise.all(w), closed: () => closed }; };
  self._open = true; let c = click('./#/film/666277'); handlers.notificationclick(c); await c.done();
  ok(c.closed() && posted[0] && posted[0].go === '#/film/666277' && focused === 1 && opened.length === 0, 'sw: a tap with the app open goes to the film');
  self._open = false; c = click('./#/show/1396'); handlers.notificationclick(c); await c.done();
  ok(opened[0] === 'https://abdhatim.github.io/22.2.22/#/show/1396', 'sw: a tap with the app closed opens it on the show: ' + opened[0]);

  res.forEach(x => { if (x.startsWith('FAIL') || process.env.V) console.log(x); });
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
