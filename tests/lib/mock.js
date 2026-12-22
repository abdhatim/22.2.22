// A stand-in Supabase: auth, REST, storage and realtime with the same row rules as supabase/migrations. In memory, shared by every page.
const fs = require('fs');
const URL_ = 'https://fake.supabase.co';
const { TMDB_KEY: KEY, BASE, OUT } = require('./paths');
const path = require('path');
const crypto = require('crypto');

/* posters and covers come from a cache on disk, fetched once with a time limit: a slow outside site never fails a test */
const IMG_CACHE = path.join(OUT, 'img-cache');
const IMG_HOSTS = /^https:\/\/(image\.tmdb\.org|covers\.openlibrary\.org)\//;
const FAKE_MAPS = fs.readFileSync(path.join(__dirname, 'fake-google-maps.js'), 'utf8');

async function image(route) {
  const url = route.request().url();
  const file = path.join(IMG_CACHE, crypto.createHash('sha1').update(url).digest('hex'));
  if (fs.existsSync(file)) return route.fulfill({ contentType: 'image/jpeg', body: fs.readFileSync(file) });
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (res.ok) {
      const body = Buffer.from(await res.arrayBuffer());
      fs.mkdirSync(IMG_CACHE, { recursive: true }); fs.writeFileSync(file + '.' + process.pid, body); fs.renameSync(file + '.' + process.pid, file);   // whole or not at all: suites run side by side
      return route.fulfill({ contentType: res.headers.get('content-type') || 'image/jpeg', body });
    }
  } catch (e) { /* too slow or offline: the app shows its no-cover look */ }
  return route.fulfill({ status: 404, body: '' });
}
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const SHARED = ['movies', 'shows', 'books', 'notes', 'memories', 'places'], OWN = ['reviews', 'show_reviews', 'book_reviews', 'profiles', 'review_reactions', 'review_replies', 'show_progress', 'greetings', 'push_subscriptions'];
const OWNER = { greetings: 'author' }, READ_OWN = ['greetings', 'push_subscriptions'];
const CASCADE = { movies: ['reviews', 'tmdb_id'], shows: ['show_reviews', 'tmdb_id'], books: ['book_reviews', 'book_id'] };
const V4 = ['review_reactions', 'review_replies', 'show_progress', 'greetings', 'memories'];
const PK = { movies: ['tmdb_id'], shows: ['tmdb_id'], books: ['book_id'], notes: ['id'], reviews: ['tmdb_id', 'user_id'], show_reviews: ['tmdb_id', 'user_id'], book_reviews: ['book_id', 'user_id'], profiles: ['user_id'], review_reactions: ['kind', 'item_id', 'review_user', 'user_id'], review_replies: ['id'], show_progress: ['user_id', 'tmdb_id'], greetings: ['id'], push_subscriptions: ['endpoint'], memories: ['kind', 'item_id'], places: ['id'] };

function createMock() {
  const users = new Map();      // id -> { id, email, password, name, created_at }
  const db = Object.fromEntries([...SHARED, ...OWN].map(t => [t, []]));
  const m = { db, users, down: false, slow: 0, refuse: null, log: [], URL: URL_, files: new Map() };

  m.addUser = (id, email, name, password = 'secret123') => { users.set(id, { id, email, password, name, created_at: '2026-02-22T10:00:00Z' }); return id; };
  const userJson = u => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, user_metadata: { name: u.name }, created_at: u.created_at, ...(u.new_email ? { new_email: u.new_email } : {}) });
  const tokenFor = u => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, role: 'authenticated', exp: 4102444800, email: u.email })}.sig`;
  m.session = id => { const u = users.get(id); return { access_token: tokenFor(u), token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r-' + id, user: userJson(u) }; };
  const subOf = req => { const a = req.headers()['authorization'] || ''; try { return JSON.parse(Buffer.from(a.split(' ')[1].split('.')[1], 'base64url')).sub; } catch (e) { return null; } };

  // seed shaped like the app's browser-only store; 'me' becomes `me`, partner reviews added separately
  m.seed = (seed, me) => {
    for (const t of Object.keys(db)) db[t] = (seed[t] || []).map(r => {
      const x = JSON.parse(JSON.stringify(r));
      if (x.user_id === 'me') { x.user_id = me; x.user_name = users.get(me).name; }
      if (x.updated_by === 'me') { x.updated_by = me; x.updated_by_name = users.get(me).name; }
      return x;
    });
  };

  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
  const json = (route, status, body) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: body == null ? '' : JSON.stringify(body) });
  const parseFilters = u => [...u.searchParams].filter(([k]) => !['select', 'on_conflict', 'columns', 'order', 'limit'].includes(k)).map(([k, v]) => {
    if (v.startsWith('eq.')) return x => String(x[k]) === v.slice(3);
    if (v.startsWith('in.(')) { const set = v.slice(4, -1).split(','); return x => set.includes(String(x[k])); }
    if (v === 'is.null') return x => x[k] == null;
    if (v === 'not.is.null') return x => x[k] != null;
    return () => true;
  });

  async function handle(route) {
    const req = route.request(), u = new URL(req.url()), method = req.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (m.down) return route.abort('internetdisconnected');
    if (m.hang) return new Promise(() => {});   // the connection is up, but nothing ever comes back
    if (m.slow) await new Promise(r => setTimeout(r, m.slow));
    if (m.busy && method !== 'GET' && !u.pathname.startsWith('/auth/')) return json(route, 503, { message: 'upstream connect error or disconnect/reset before headers' });   // up, but refusing writes for a moment
    const path = u.pathname;
    let body = null; try { body = req.postData() ? JSON.parse(req.postData()) : null; } catch (e) { /* none */ }
    m.log.push(`${method} ${path}${u.search}`);

    // ---- auth
    if (path === '/auth/v1/token' && u.searchParams.get('grant_type') === 'refresh_token') {   // renewing a saved sign-in
      const id = String(body.refresh_token || '').replace(/^r-/, '');
      if (m.revoked || !users.has(id)) return json(route, 400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' });
      return json(route, 200, m.session(id));
    }
    if (path === '/auth/v1/token') {
      const usr = [...users.values()].find(x => x.email === (body.email || '').toLowerCase());
      if (!usr || usr.password !== body.password) return json(route, 400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      return json(route, 200, m.session(usr.id));
    }
    if (path === '/auth/v1/signup') {
      if ([...users.values()].some(x => x.email === body.email.toLowerCase())) return json(route, 422, { code: 422, error_code: 'user_already_exists', msg: 'User already registered' });
      if ((body.password || '').length < 6) return json(route, 422, { code: 422, error_code: 'weak_password', msg: 'Password should be at least 6 characters.' });
      const id = require('crypto').randomUUID();
      m.addUser(id, body.email.toLowerCase(), (body.data || {}).name || '', body.password);
      return json(route, 200, m.session(id));
    }
    if (path === '/auth/v1/user') {
      const usr = users.get(subOf(req)); if (!usr) return json(route, 401, { msg: 'invalid JWT' });
      if (method === 'PUT') {
        if (body.data && body.data.name != null) usr.name = body.data.name;
        if (body.password) usr.password = body.password;
        if (body.email) usr.new_email = body.email;
      }
      return json(route, 200, userJson(usr));
    }
    if (path === '/auth/v1/logout') return route.fulfill({ status: 204, headers: cors });
    if (path === '/auth/v1/recover') { m.recovered = body.email; return json(route, 200, {}); }
    // ---- storage: the private 'stubs' bucket
    if (path.startsWith('/storage/v1/')) {
      const rest = decodeURIComponent(path.slice('/storage/v1/'.length)), who = subOf(req);
      if (method === 'GET' && rest.startsWith('object/sign/')) {
        const f = m.files.get(rest.slice('object/sign/'.length));
        if (!f || u.searchParams.get('token') !== 'ok') return route.fulfill({ status: 400, headers: cors, body: '' });
        return route.fulfill({ status: 200, headers: { ...cors, 'content-type': f.type }, body: f.bytes });
      }
      if (!who || !users.has(who)) return json(route, 400, { statusCode: '403', error: 'Unauthorized', message: 'invalid JWT' });
      if (m.noV4) return json(route, 400, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' });
      if (m.storageDown) return json(route, 500, { statusCode: '500', error: 'internal', message: 'Storage is unavailable' });
      if (method === 'POST' && rest.startsWith('object/sign/')) {
        const key = rest.slice('object/sign/'.length);
        if (!m.files.has(key)) return json(route, 400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
        return json(route, 200, { signedURL: `/object/sign/${key}?token=ok` });
      }
      if (method === 'POST' && rest.startsWith('object/stubs/')) {
        const key = rest.slice('object/'.length);
        if (m.files.has(key)) return json(route, 400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
        m.files.set(key, { type: req.headers()['content-type'], bytes: req.postDataBuffer(), by: who });
        return json(route, 200, { Key: key, Id: key });
      }
      if (method === 'DELETE' && rest === 'object/stubs') {
        const gone = ((body && body.prefixes) || []).filter(x => m.files.delete('stubs/' + x));
        return json(route, 200, gone.map(name => ({ name })));
      }
      return json(route, 400, { statusCode: '400', error: 'bad', message: 'unknown storage call ' + method + ' ' + rest });
    }
    if (!path.startsWith('/rest/v1/')) return route.abort();

    // ---- functions
    if (path === '/rest/v1/rpc/pick_greeting') {
      const sub = subOf(req); if (!sub || !users.has(sub)) return json(route, 401, { code: 'PGRST301', message: 'JWT invalid' });
      if (m.noV4) return json(route, 404, { code: 'PGRST202', message: 'Could not find the function public.pick_greeting' });
      const pool = db.greetings.filter(g => g.author !== sub && !g.shown_at).sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));   /* each note once, oldest first */
      if (!pool.length) return json(route, 200, []);
      pool[0].shown_at = new Date().toISOString();
      return json(route, 200, [{ body: pool[0].body, author: pool[0].author }]);
    }

    // ---- REST with row rules
    const sub = subOf(req); if (!sub || !users.has(sub)) return json(route, 401, { code: 'PGRST301', message: 'JWT invalid' });
    const table = path.split('/').pop(), rows = m.noV4 && V4.includes(table) ? null : db[table];
    if (!rows) return json(route, 404, { code: 'PGRST205', message: `Could not find the table 'public.${table}' in the schema cache` });
    const own = OWN.includes(table), oc = OWNER[table] || 'user_id', mineOnly = x => !own || x[oc] === sub;
    if (m.refuse === table && method !== 'GET') return json(route, 403, { code: '42501', message: `new row violates row-level security policy for table "${table}"` });
    if (method === 'GET' || method === 'HEAD') { const f = parseFilters(u); return json(route, 200, rows.filter(x => f.every(g => g(x)) && (!READ_OWN.includes(table) || x[oc] === sub))); }
    if (method === 'POST') {
      const keys = (u.searchParams.get('on_conflict') || PK[table].join(',')).split(',');
      if (m.noV4 && table === 'show_reviews' && [].concat(body).some(r => 'season' in r || 'episode' in r)) return json(route, 400, { code: 'PGRST204', message: "Could not find the 'season' column of 'show_reviews' in the schema cache" });
      for (const row of [].concat(body)) {
        if (own && (row[oc] === undefined ? (row[oc] = sub) : row[oc]) !== sub) return json(route, 403, { code: '42501', message: `new row violates row-level security policy for table "${table}"` });
        const i = rows.findIndex(x => keys.every(k => String(x[k]) === String(row[k])));
        if (i >= 0 && !mineOnly(rows[i])) return json(route, 403, { code: '42501', message: 'row-level security' });
        if (i < 0) rows.push({ created_at: new Date().toISOString(), ...(table === 'review_replies' && !row.id ? { id: require('crypto').randomUUID() } : {}), ...(table === 'notes' || SHARED.includes(table) ? { added_by: sub } : {}), ...row });
        else rows[i] = { ...rows[i], ...row };
      }
      return json(route, 201, null);
    }
    if (method === 'PATCH') {
      const f = parseFilters(u), hit = rows.filter(x => f.every(g => g(x)) && mineOnly(x));
      hit.forEach(x => Object.assign(x, body));
      return json(route, 200, hit);
    }
    if (method === 'DELETE') {
      const f = parseFilters(u), gone = rows.filter(x => f.every(g => g(x)) && mineOnly(x));
      db[table] = rows.filter(x => !gone.includes(x));
      const c = CASCADE[table]; if (c) for (const g of gone) db[c[0]] = db[c[0]].filter(x => String(x[c[1]]) !== String(g[c[1]]));
      return json(route, 200, gone);
    }
    return json(route, 405, null);
  }

  m.handle = handle;   // for tests/tools/sim.js, which serves the stand-in over plain http
  // a page signed in as `id` (or signed out when id is null)
  m.page = async (browser, id, opts = {}) => {
    const ctx = await browser.newContext({ viewport: opts.viewport || { width: 390, height: 844 }, deviceScaleFactor: opts.dpr || 1, colorScheme: opts.dark ? 'dark' : 'light', reducedMotion: opts.reduced ? 'reduce' : 'no-preference', ...(opts.ctx || {}) });
    const p = await ctx.newPage();
    p.errors = []; p.on('pageerror', e => { if (!p.url().startsWith('about:')) p.errors.push(e.message); });   /* not the blank page before the app: our start script can't reach storage there */
    p.on('console', msg => { if (msg.type() === 'error' && !/websocket|realtime|ERR_INTERNET_DISCONNECTED|Failed to load resource|ERR_FAILED/i.test(msg.text())) p.errors.push('console: ' + msg.text()); });
    await p.route('**/config.js*', r => r.fulfill({ contentType: 'application/javascript', body: `window.CONFIG={TMDB_KEY:"${KEY}",SUPABASE_URL:"${URL_}",SUPABASE_ANON_KEY:"anon"${opts.push ? `,PUSH_KEY:"${opts.push}"` : ''}${opts.maps === false ? '' : ',MAPS_KEY:"test-key"'}${opts.config || ''}};` }));
    await p.route(URL_ + '/**', handle);
    await p.route(IMG_HOSTS, image);
    /* Google Maps: the stand-in, unless a test wants it down (opts.mapsDown) */
    await p.route(/^https:\/\/maps\.googleapis\.com\//, r => opts.mapsDown ? r.abort() : r.fulfill({ contentType: 'text/javascript', body: FAKE_MAPS }));
    await p.route('https://fake.storage.supabase.co/**', r => { m.log.push('STORAGE-HOST ' + r.request().url()); return handle(r); });
    await p.routeWebSocket(/realtime/, ws => { /* swallow: no live server here */ });
    if (id) await p.addInitScript(([s, mode]) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('sb-fake-auth-token', s); if (mode) localStorage.setItem('2222.mode', mode); sessionStorage.setItem('seeded', '1'); } }, [JSON.stringify(m.session(id)), opts.mode || '']);
    p.ctx = ctx;
    return p;
  };
  return m;
}
module.exports = { createMock, BASE };
