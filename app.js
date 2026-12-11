/* 22.2.22 — a shared diary for two: films, shows, books and a shared notebook. No build step, no framework.
   Words: English for everything you find your way by (sections, buttons, settings, errors);
   Franco-Egyptian for the moments: search, empty shelves, the little confirmations, the review prompt. */
(() => {
const C = window.CONFIG || {};
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* text whose direction we can't know (an Arabic title, a name) is isolated, so it never scrambles the line around it */
const bdi = s => `<bdi>${esc(s)}</bdi>`;
const IMG = 'https://image.tmdb.org/t/p/';
const OL = 'https://openlibrary.org';
const OL_FIELDS = 'key,title,author_name,first_publish_year,cover_i,number_of_pages_median,subject';
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const nowISO = () => new Date().toISOString();
const uuid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
const MODE_KEY = '2222.mode';
const tabKey = k => k === 'film' ? '2222.tab' : '2222.tab.' + k;

function localGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function localSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } }

/* ---------- the three shelves ---------- */
const KINDS = {
  film: {
    list: '#/', table: 'movies', rtable: 'reviews', key: 'tmdb_id', num: true, dateCol: 'watched_on',
    statuses: ['watched', 'watchlist'], done: 'watched', adds: ['watched', 'watchlist'],
    tab: { watched: 'Watched', watchlist: 'Watchlist' },
    name: 'Films', search: 'hanetfarag 3ala eh?', one: 'film', many: 'films', what: 'films',
    doneOn: 'Watched on', sortDone: 'Date seen', example: 'Crash (2004)', sample: 'Interstellar&#10;Parasite (2019)&#10;The Notebook',
    empty: {
      watched: ['Lesa ma etfaragnash 3ala 7aga', 'Our first ticket goes here.'],
      watchlist: ['El list fadya', 'For our next movie night.'],
    },
  },
  show: {
    list: '#/shows', table: 'shows', rtable: 'show_reviews', key: 'tmdb_id', num: true, dateCol: 'finished_on',
    statuses: ['watching', 'watched', 'watchlist'], done: 'watched', adds: ['watching', 'watchlist'],
    tab: { watching: 'Watching', watched: 'Watched', watchlist: 'Watchlist' },
    name: 'Shows', search: 'hanetfarag 3ala mosalsal eh?', one: 'show', many: 'shows', what: 'shows',
    doneOn: 'Finished on', sortDone: 'Date finished', example: 'The Office (2005)', sample: 'Breaking Bad&#10;The Office (2005)&#10;Fleabag',
    empty: {
      watching: ['Mafeesh mosalsal dlwa2ty', 'Whatever we start next lives here.'],
      watched: ['Lesa ma 5alasnash 7aga', 'The ones we see through to the end.'],
      watchlist: ['El list fadya', 'Shows we want to start one day.'],
    },
  },
  book: {
    list: '#/books', table: 'books', rtable: 'book_reviews', key: 'book_id', num: false, dateCol: 'finished_on',
    statuses: ['reading', 'read', 'toread'], done: 'read', adds: ['reading', 'toread'],
    tab: { reading: 'Reading', read: 'Read', toread: 'To read' },
    name: 'Books', search: 'hane2ra eh?', one: 'book', many: 'books', what: 'books',
    doneOn: 'Finished on', sortDone: 'Date finished', example: 'Normal People (2018)', sample: 'Normal People&#10;The Secret History (1992)&#10;Palace Walk',
    empty: {
      reading: ['Ma7adesh bye2ra 7aga', 'Whatever we pick up next lives here.'],
      read: ['Lesa ma 2arenash 7aga', 'Once we have both finished one, it moves here.'],
      toread: ['El raff fady', 'Books we want to get to.'],
    },
  },
};
const SETUP = '<strong>One more step</strong>Shows, books and the notebook need one more step: open Supabase, go to SQL Editor, paste <b>supabase-v2.sql</b> from the repo and press Run. Then refresh this page.';

const state = {
  items: { film: new Map(), show: new Map(), book: new Map() },
  revs: { film: [], show: [], book: [] },
  ticket: { film: new Map(), show: new Map(), book: new Map() },
  notes: new Map(), people: new Map(), missing: new Set(),
  tab: Object.fromEntries(Object.entries(KINDS).map(([k, K]) => [k, K.statuses.includes(localGet(tabKey(k))) ? localGet(tabKey(k)) : K.statuses[0]])),
  sort: 'recent', filter: '', noteFilter: '', section: 'film', chromeFor: null,
  me: null, user: null, store: null,
  route: null, navigated: false, scroll: {}, editing: false, dirty: false,
};

/* ---------- the other one of you ---------- */
/* the other person: whoever else has a name, most recently active first */
function partner() {
  let best = null;
  for (const [id, p] of state.people) if (id !== state.me.id && p.name && (!best || (p.seen || '') > (best.seen || ''))) best = { id, ...p };
  return best;
}

/* ---------- appearance ---------- */
const darkQuery = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
function modePref() { return localGet(MODE_KEY) || 'auto'; }
function applyMode() {
  const pref = modePref();
  const dark = pref === 'evening' || (pref === 'auto' && darkQuery && darkQuery.matches);
  document.documentElement.dataset.mode = dark ? 'evening' : 'matinee';
  $('meta[name="theme-color"]').setAttribute('content', dark ? '#140D0E' : '#F2ECE1');
}
if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener('change', () => { if (modePref() === 'auto') applyMode(); });

/* ---------- outside data: TMDB (films, shows) and Open Library (books) ---------- */
async function tmdb(path, params = {}) {
  if (!C.TMDB_KEY) throw new Error('Add your TMDB key to config.js first (see README).');
  const u = new URL('https://api.themoviedb.org/3' + path);
  u.searchParams.set('api_key', C.TMDB_KEY);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const r = await fetch(u);
  if (!r.ok) throw new Error('TMDB error ' + r.status);
  return r.json();
}
async function ol(path) {
  const r = await fetch(OL + path);
  if (!r.ok) throw new Error('Open Library error ' + r.status);
  return r.json();
}
/* Open Library subjects are library headings ("Man-woman relationships", "Courtesans"); keep only real genres, in a set order */
const GENRES = ['Fantasy', 'Science fiction', 'Mystery', 'Thriller', 'Crime', 'Horror', 'Romance', 'Historical fiction', 'Literary fiction',
  'Young adult', 'Graphic novels', 'Poetry', 'Short stories', 'Classics', 'Humor', 'Adventure', 'Drama', 'Biography', 'Memoir',
  'Essays', 'History', 'Philosophy', 'Psychology', 'Science', 'Politics', 'Travel', 'Religion', 'Self-help', 'Fiction'];
const GENRE_ALIAS = { 'science-fiction': 'Science fiction', 'sci-fi': 'Science fiction', 'love stories': 'Romance', 'romance fiction': 'Romance',
  'detective and mystery stories': 'Mystery', 'mystery fiction': 'Mystery', 'suspense fiction': 'Thriller', 'thrillers': 'Thriller', 'horror fiction': 'Horror',
  'fantasy fiction': 'Fantasy', 'historical novels': 'Historical fiction', 'autobiography': 'Memoir', 'biographies': 'Biography', 'comics': 'Graphic novels',
  'graphic novel': 'Graphic novels', 'humorous stories': 'Humor', 'humour': 'Humor', 'classic literature': 'Classics', 'juvenile fiction': 'Young adult',
  'young adult fiction': 'Young adult', 'fiction, general': 'Fiction', 'novel': 'Fiction', 'novels': 'Fiction' };
function bookGenres(list) {
  const found = new Set();
  for (const raw of list || []) {
    const x = String(raw).toLowerCase().trim();
    const hit = GENRE_ALIAS[x] || GENRES.find(g => g.toLowerCase() === x);
    if (hit) found.add(hit);
  }
  const out = GENRES.filter(g => found.has(g));
  /* "Fiction" only when nothing more specific is there */
  return (out.length > 1 ? out.filter(g => g !== 'Fiction') : out).slice(0, 3);
}
const coverUrl = (id, size) => id ? `https://covers.openlibrary.org/b/id/${id}-${size}.jpg` : '';

const SEARCH = {
  async film(q, year) {
    const d = await tmdb('/search/movie', { query: q, include_adult: 'false', ...(year ? { year } : {}) });
    return (d.results || []).map(r => ({ id: String(r.id), title: r.title, year: (r.release_date || '').slice(0, 4), thumb: r.poster_path ? IMG + 'w92' + r.poster_path : '', sub: r.overview }));
  },
  async show(q, year) {
    const d = await tmdb('/search/tv', { query: q, include_adult: 'false', ...(year ? { first_air_date_year: year } : {}) });
    return (d.results || []).map(r => ({ id: String(r.id), title: r.name, year: (r.first_air_date || '').slice(0, 4), thumb: r.poster_path ? IMG + 'w92' + r.poster_path : '', sub: r.overview }));
  },
  async book(q, year) {
    const d = await ol(`/search.json?q=${encodeURIComponent(q)}&fields=${OL_FIELDS}&limit=10`);
    const rs = (d.docs || []).filter(x => x.key).map(x => ({
      id: x.key.replace('/works/', ''), title: x.title, year: String(x.first_publish_year || ''),
      thumb: coverUrl(x.cover_i, 'M'), sub: (x.author_name || []).slice(0, 2).join(', '), doc: x,
    }));
    if (year) rs.sort((a, b) => (b.year === year) - (a.year === year));
    return rs;
  },
};

const DETAILS = {
  async film(id) {
    const d = await tmdb('/movie/' + id, { append_to_response: 'credits' });
    return {
      id: d.id, title: d.title, year: (d.release_date || '').slice(0, 4),
      poster: d.poster_path, backdrop: d.backdrop_path, runtime: d.runtime || null,
      genres: (d.genres || []).map(g => g.name),
      director: ((d.credits && d.credits.crew) || []).filter(x => x.job === 'Director').map(x => x.name),
      cast: ((d.credits && d.credits.cast) || []).slice(0, 6).map(c => c.name),
      overview: d.overview || '', tagline: d.tagline || '',
      tmdb_rating: d.vote_average ? Math.round(d.vote_average * 10) / 10 : null,
    };
  },
  async show(id) {
    const d = await tmdb('/tv/' + id, { append_to_response: 'credits' });
    const ended = d.status === 'Ended' || d.status === 'Canceled';
    return {
      id: d.id, title: d.name, year: (d.first_air_date || '').slice(0, 4),
      end_year: ended ? (d.last_air_date || '').slice(0, 4) : '',
      poster: d.poster_path, backdrop: d.backdrop_path,
      genres: (d.genres || []).map(g => g.name),
      creators: (d.created_by || []).map(x => x.name),
      network: ((d.networks || [])[0] || {}).name || '',
      cast: ((d.credits && d.credits.cast) || []).slice(0, 6).map(c => c.name),
      overview: d.overview || '', tagline: d.tagline || '',
      seasons: (d.seasons || []).filter(s => s.season_number > 0 && s.episode_count > 0).map(s => ({ n: s.season_number, eps: s.episode_count })),
      episodes: d.number_of_episodes || null,
      tmdb_rating: d.vote_average ? Math.round(d.vote_average * 10) / 10 : null,
      fetched: Date.now(),
    };
  },
  async book(id, doc) {
    const [w, s] = await Promise.all([
      ol(`/works/${encodeURIComponent(id)}.json`),
      doc ? null : ol(`/search.json?q=${encodeURIComponent('key:/works/' + id)}&fields=${OL_FIELDS}&limit=1`),
    ]);
    doc = doc || (s && s.docs && s.docs[0]) || {};
    let desc = typeof w.description === 'string' ? w.description : (w.description && w.description.value) || '';
    desc = desc.split(/\r?\n\s*(?:-{3,}|\*{3,})|\(\[source\]/i)[0].replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim();
    const subjects = bookGenres([...(w.subjects || []), ...(doc.subject || [])]);
    return {
      id, title: w.title || doc.title || 'Untitled', year: String(doc.first_publish_year || ''),
      authors: [...new Set(doc.author_name || [])].slice(0, 3), cover: (w.covers || []).find(c => c > 0) || doc.cover_i || null,
      pages: doc.number_of_pages_median || null, genres: subjects, overview: desc,
    };
  },
};

/* ---------- rows in, rows out ---------- */
const keyVal = (kind, id) => KINDS[kind].num ? Number(id) : String(id);
function fromRow(kind, r) {
  const K = KINDS[kind];
  return { kind, id: String(r[K.key]), status: r.status, details: r.details || {}, date: r[K.dateCol] || null,
    created_at: r.created_at || null, season: r.season ?? null, episode: r.episode ?? null };
}
function toRow(kind, it) {
  const K = KINDS[kind];
  const row = { [K.key]: keyVal(kind, it.id), status: it.status, details: it.details, [K.dateCol]: it.date || null };
  if (it.created_at) row.created_at = it.created_at;
  if (kind === 'show') { row.season = it.season; row.episode = it.episode; }
  return row;
}
function revFrom(kind, r) {
  return { id: String(r[KINDS[kind].key]), user_id: r.user_id, user_name: r.user_name, stars: r.stars == null ? null : Number(r.stars),
    review: r.review || null, page: r.page ?? null, finished: !!r.finished, updated_at: r.updated_at };
}
function revTo(kind, v) {
  const row = { [KINDS[kind].key]: keyVal(kind, v.id), user_id: v.user_id, user_name: v.user_name, stars: v.stars, review: v.review, updated_at: v.updated_at };
  if (kind === 'book') { row.page = v.page; row.finished = !!v.finished; }
  return row;
}

/* ---------- storage: browser-only fallback ---------- */
const LS = 'ourmovies.v1';
const CASCADE = { movies: ['reviews', 'tmdb_id'], shows: ['show_reviews', 'tmdb_id'], books: ['book_reviews', 'book_id'] };
const localStore = {
  kind: 'local',
  data: { movies: [], reviews: [], me_name: null },
  async init() {
    try { this.data = { ...this.data, ...(JSON.parse(localStorage.getItem(LS)) || {}) }; } catch (e) { /* first run */ }
    state.me = { id: 'me', name: this.data.me_name || 'You' };
  },
  persist() { try { localStorage.setItem(LS, JSON.stringify(this.data)); } catch (e) { /* storage blocked */ } },
  async select(table) { return (this.data[table] || []).map(r => ({ ...r })); },
  async upsert(table, row, keys) {
    const list = this.data[table] || (this.data[table] = []);
    const i = list.findIndex(x => keys.every(k => x[k] === row[k]));
    if (i < 0) list.push({ ...row }); else list[i] = { ...list[i], ...row };
    this.persist();
  },
  async remove(table, match) {
    const hit = x => Object.entries(match).every(([k, v]) => x[k] === v);
    this.data[table] = (this.data[table] || []).filter(x => !hit(x));
    const c = CASCADE[table];
    if (c) this.data[c[0]] = (this.data[c[0]] || []).filter(x => x[c[1]] !== match[c[1]]);
    this.persist();
  },
  async updateName(name) {
    this.data.me_name = name;
    for (const t of ['reviews', 'show_reviews', 'book_reviews']) (this.data[t] || []).forEach(r => { if (r.user_id === 'me') r.user_name = name; });
    this.persist();
  },
};

/* ---------- changes waiting for a connection ---------- */
const OUTBOX = '2222.outbox';
const netErr = e => navigator.onLine === false || (!(e && e.code) && /fetch|network|load failed|timed? ?out/i.test(String((e && e.message) || e || '')));
const outbox = {
  all() { try { return JSON.parse(localGet(OUTBOX)) || []; } catch (e) { return []; } },
  mine() { return state.me ? this.all().filter(w => w.uid === state.me.id) : []; },
  save(q) { if (q.length) localSet(OUTBOX, JSON.stringify(q)); else try { localStorage.removeItem(OUTBOX); } catch (e) { /* storage blocked */ } },
  push(w) { this.save([...this.all(), w]); },
  /* drops the oldest of ours: the one just sent */
  shift() { const q = this.all(), i = q.findIndex(w => w.uid === state.me.id); if (i >= 0) { q.splice(i, 1); this.save(q); } },
};
let flushing = null;
function flushOutbox() {
  if (!isCloud() || !outbox.mine().length) return Promise.resolve();
  if (!flushing) flushing = (async () => {
    let refused = 0, sent = 0;
    for (let w; (w = outbox.mine()[0]);) {
      try { await cloudStore.run(w); sent++; }
      catch (e) { if (netErr(e)) throw e; refused++; }
      outbox.shift();
    }
    const banner = $('#banner'), wasOff = banner.dataset.kind === 'offline';
    if (wasOff) { banner.hidden = true; delete banner.dataset.kind; }
    if (refused) toast(refused === 1 ? 'One change made offline could not be saved.' : `${refused} changes made offline could not be saved.`);
    else if (sent && wasOff) toast('Kollo et7afaz ✓');
  })().finally(() => { flushing = null; });
  return flushing;
}
/* what we show includes what is still waiting to go out */
function overlay(T) {
  const q = outbox.mine(); if (!q.length) return T;
  const out = { ...T };
  for (const w of q) {
    const rows = out[w.table]; if (!rows) continue;
    if (w.op === 'upsert') {
      const i = rows.findIndex(x => w.keys.every(k => x[k] === w.row[k]));
      out[w.table] = i < 0 ? [...rows, { ...w.row }] : rows.map((x, j) => j === i ? { ...x, ...w.row } : x);
    } else {
      const hit = x => Object.entries(w.match).every(([k, v]) => x[k] === v);
      out[w.table] = rows.filter(x => !hit(x));
      const c = CASCADE[w.table];
      if (c && out[c[0]]) out[c[0]] = out[c[0]].filter(x => x[c[1]] !== w.match[c[1]]);
    }
  }
  return out;
}

/* ---------- storage: Supabase (shared) ---------- */
let sb = null;
/* the other phone's changes arrive the moment they happen (needs supabase-v3.sql); the minute-by-minute check stays as a fallback */
let liveT = null, live = null;
function listen() {
  if (live || !sb || !sb.channel) return;
  live = sb.channel('everything').on('postgres_changes', { event: '*', schema: 'public' }, () => {
    clearTimeout(liveT);
    liveT = setTimeout(() => { if ($('#modal').hidden) refresh().catch(offline); }, 350);
  }).subscribe();
}
const cloudStore = {
  kind: 'cloud',
  async init() {
    sb = supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);
    /* the link from Forgot password signs you in; then it is time to pick a new one */
    sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') { state.recovery = true; if (state.route) recover(); } });
    const { data } = await sb.auth.getSession();
    if (!data.session) return false;
    this.setUser(data.session.user);
    return true;
  },
  setUser(u) {
    state.user = u;
    const md = u.user_metadata || {};
    state.me = { id: u.id, name: md.name || (u.email || 'me').split('@')[0] };
  },
  async select(table) {
    const { data, error } = await sb.from(table).select('*');
    if (error) throw error;
    return data;
  },
  upsert(table, row, keys) { return this.send({ op: 'upsert', table, row, keys }); },
  remove(table, match) { return this.send({ op: 'remove', table, match }); },
  async run(w) {
    const q = w.op === 'upsert' ? sb.from(w.table).upsert(w.row, { onConflict: w.keys.join(',') }) : sb.from(w.table).delete().match(w.match);
    const { error } = await q;
    if (error) throw error;
  },
  /* with no connection a change is kept on this phone and goes out, in order, once we are back */
  async send(w) {
    w = { ...w, uid: state.me.id };
    if (outbox.mine().length) {
      outbox.push(w);
      if ($('#banner').dataset.kind === 'offline') offline();
      flushOutbox().catch(offline);
      return;
    }
    try { await this.run(w); }
    catch (e) { if (!netErr(e)) throw e; outbox.push(w); offline(); }
  },
  async latestNote(id) {
    try {
      const { data, error } = await sb.from('notes').select('*').eq('id', id).maybeSingle();
      return error || !data ? null : { ...data, title: data.title || '', body: data.body || '' };
    } catch (e) { return null; }
  },
  async updateName(name) {
    const { data, error } = await sb.auth.updateUser({ data: { name } });
    if (error) throw error;
    state.user = data.user;
    for (const t of ['reviews', 'show_reviews', 'book_reviews']) {
      if (state.missing.has(t)) continue;
      const r = await sb.from(t).update({ user_name: name }).eq('user_id', state.me.id);
      if (r.error) throw r.error;
    }
    if (!state.missing.has('profiles')) await this.upsert('profiles', { user_id: state.me.id, name, updated_at: nowISO() }, ['user_id']);
  },
  async updateEmail(email) {
    const { data, error } = await sb.auth.updateUser({ email });
    if (error) throw error;
    state.user = data.user;
    return data.user.email === email ? 'done' : 'pending';
  },
  async updatePassword(password) {
    const { error } = await sb.auth.updateUser({ password });
    if (error) throw error;
  },
};

/* ---------- helpers ---------- */
/* an error, in words that say what happened */
function why(e) {
  if (netErr(e)) return 'no connection right now.';
  const code = (e && e.code) || '';
  if (code === '23503') return 'it was just removed from our list.';
  if (code === '42501') return 'that one is not yours to change.';
  return (e && e.message) || String(e);
}
let toastT;
function toast(msg, action) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button" class="toast-act">${esc(action.label)}</button>` : ''}`;
  if (action) $('.toast-act', t).onclick = () => { hideToast(); action.run(); };
  t.hidden = false; void t.offsetWidth; t.classList.add('in');
  clearTimeout(toastT); toastT = setTimeout(hideToast, action ? 6000 : 2600);
}
function hideToast() {
  const t = $('#toast'); t.classList.remove('in');
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 220);
}

/* our own confirm: a small ticket instead of the browser's grey box. Resolves true or false. */
function ask(title, line, ok = 'Remove') {
  return new Promise(resolve => {
    const ov = document.createElement('div');
    ov.className = 'overlay ask-ov';
    ov.innerHTML = `<div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="ask-t"${line ? ' aria-describedby="ask-l"' : ''}>
      <h2 id="ask-t">${esc(title)}</h2>${line ? `<p id="ask-l">${esc(line)}</p>` : ''}
      <div class="dialog-actions"><button type="button" class="secondary" data-a="no">Cancel</button><button type="button" class="primary danger" data-a="yes">${esc(ok)}</button></div></div>`;
    const before = document.activeElement;
    const done = v => {
      document.removeEventListener('keydown', key, true);
      ov.classList.add('out');
      setTimeout(() => ov.parentNode && ov.parentNode.removeChild(ov), 180);
      if (before && before.focus) before.focus({ preventScroll: true });
      resolve(v);
    };
    const key = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
      if (e.key === 'Tab') { const b = $$('button', ov); const i = b.indexOf(document.activeElement); e.preventDefault(); b[(i + (e.shiftKey ? b.length - 1 : 1)) % b.length].focus(); }
    };
    ov.onclick = e => { const a = e.target.closest('[data-a]'); if (a) done(a.dataset.a === 'yes'); else if (e.target === ov) done(false); };
    document.addEventListener('keydown', key, true);
    document.body.appendChild(ov);
    $('[data-a="yes"]', ov).focus();
  });
}
const hasWords = r => r.stars != null || !!r.review;
const revsFor = (kind, id) => state.revs[kind].filter(r => r.id === id);
const myRev = it => state.revs[it.kind].find(r => r.id === it.id && r.user_id === state.me.id);
const avgFor = (kind, id) => {
  const s = revsFor(kind, id).map(r => r.stars).filter(x => x != null);
  return s.length ? s.reduce((a, b) => a + b, 0) / s.length : null;
};
const fmtStars = v => (Math.round(v * 2) / 2).toFixed(1).replace(/\.0$/, '');
const starsEl = v => `<span class="stars" style="--v:${v == null ? 0 : (v / 5) * 100}%" ${v == null ? 'aria-hidden="true"' : `role="img" aria-label="${fmtStars(v)} out of 5"`}>★★★★★</span>`;
const fmtRuntime = m => !m ? '' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
const asDate = d => d && d.length === 10 ? new Date(d + 'T12:00:00') : new Date(d);
const fmtLong = d => d ? asDate(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
const fmtShort = d => d ? asDate(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const fmtWhen = d => {
  if (!d) return '';
  const t = asDate(d), sameDay = t.toDateString() === new Date().toDateString();
  const time = t.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return sameDay ? `today ${time}` : `${t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${time}`;
};
const initial = name => ([...String(name || '?').trim()][0] || '?').toUpperCase();
const isCloud = () => state.store && state.store.kind === 'cloud';
const blocked = table => isCloud() && state.missing.has(table);
const itemHref = it => `#/${it.kind}/${encodeURIComponent(it.id)}`;
const ticketLabel = it => 'No. ' + String(state.ticket[it.kind].get(it.id) || 0).padStart(3, '0');
const years = d => !d.year ? '' : d.end_year ? (d.end_year === d.year ? d.year : `${d.year}–${d.end_year}`) : `${d.year}–`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function art(kind, d, size) {
  if (kind === 'book') return coverUrl(d.cover, size === 'thumb' ? 'M' : 'L');
  return d.poster ? IMG + { thumb: 'w92', card: 'w342', page: 'w500' }[size] + d.poster : '';
}
/* the title sits underneath every poster, so a slow or missing image still reads like a cover.
   Images fade in once loaded; ones we have already shown appear at once, so a redraw never flickers. */
const seenImg = new Set();
function artBox(kind, d, size, alt = '') {
  const src = art(kind, d, size);
  const by = kind === 'book' && (d.authors || [])[0] ? `<small>${esc(d.authors[0])}</small>` : '';
  const lo = size === 'page' ? art(kind, d, 'card') : '';
  const under = lo && lo !== src && seenImg.has(lo) ? `<img class="ok" alt="" src="${esc(lo)}">` : '';
  return `<div class="art"><span class="ph-t">${esc(d.title)}${by}</span>${under}${src ? `<img ${size === 'card' ? 'loading="lazy" ' : ''}${seenImg.has(src) ? 'class="ok" ' : ''}alt="${esc(alt)}" src="${esc(src)}">` : ''}</div>`;
}
function pct(it, r) {
  if (!r) return null;
  if (r.finished) return 100;
  const pages = it.details.pages;
  return pages && r.page != null ? Math.min(100, Math.round((r.page / pages) * 100)) : null;
}

function computeTickets() {
  for (const kind of Object.keys(KINDS)) {
    const order = [...state.items[kind].values()].sort((a, b) =>
      String(a.created_at || '').localeCompare(String(b.created_at || '')) || a.id.localeCompare(b.id));
    state.ticket[kind] = new Map(order.map((m, i) => [m.id, i + 1]));
  }
}

/* ---------- loading ---------- */
const TABLES = ['movies', 'reviews', 'shows', 'show_reviews', 'books', 'book_reviews', 'notes', 'profiles'];
const isMissing = e => /PGRST205|42P01/.test((e && e.code) || '') || /does not exist|could not find the table/i.test((e && e.message) || '');
/* the last copy we saw is kept on the phone, so the app opens instantly (and offline) and then catches up */
const CACHE_KEY = '2222.cache';
function readCache() { try { const c = JSON.parse(localGet(CACHE_KEY)); return c && state.me && c.uid === state.me.id ? c : null; } catch (e) { return null; } }
function dropCache() { try { localStorage.removeItem(CACHE_KEY); } catch (e) { /* storage blocked */ } }
let refreshing = null;
function refresh() {
  if (!refreshing) refreshing = load().finally(() => { refreshing = null; });
  return refreshing;
}
async function load() {
  await flushOutbox();
  const got = await Promise.all(TABLES.map(t => state.store.select(t).then(rows => [t, rows || []], err => {
    if (t === 'movies' || t === 'reviews' || !isMissing(err)) throw err;
    return [t, null];
  })));
  const T = overlay(Object.fromEntries(got));
  const banner = $('#banner');
  if (banner.dataset.kind === 'offline') { banner.hidden = true; delete banner.dataset.kind; }
  const sig = JSON.stringify(T);
  if (sig === state.sig) return;
  state.sig = sig;
  apply(T);
  if (isCloud()) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ uid: state.me.id, T })); } catch (e) { /* full or blocked: fine */ }
    const mineP = (T.profiles || []).find(p => p.user_id === state.me.id);
    if (!state.missing.has('profiles') && (!mineP || mineP.name !== state.me.name)) {
      state.store.upsert('profiles', { user_id: state.me.id, name: state.me.name, updated_at: nowISO() }, ['user_id']).catch(() => {});
    }
  }
}
function apply(T) {
  state.missing = new Set(Object.entries(T).filter(([, rows]) => rows === null).map(([t]) => t));
  for (const [kind, K] of Object.entries(KINDS)) {
    state.items[kind] = new Map((T[K.table] || []).map(r => { const it = fromRow(kind, r); return [it.id, it]; }));
    state.revs[kind] = (T[K.rtable] || []).map(r => revFrom(kind, r));
  }
  const localOnly = [...state.notes.values()].filter(n => n.local);
  state.notes = new Map((T.notes || []).map(n => [n.id, { ...n, title: n.title || '', body: n.body || '' }]));
  for (const n of localOnly) if (!state.notes.has(n.id)) state.notes.set(n.id, n);

  state.people = new Map();
  const seen = (id, t) => { const p = state.people.get(id); if (p && t && t > (p.seen || '')) p.seen = t; };
  for (const kind of Object.keys(KINDS)) for (const r of state.revs[kind]) if (r.user_name && !state.people.has(r.user_id)) state.people.set(r.user_id, { name: r.user_name });
  for (const p of T.profiles || []) state.people.set(p.user_id, { name: p.name || (state.people.get(p.user_id) || {}).name || '', seen: p.updated_at || '', pronoun: p.pronoun || null });
  for (const kind of Object.keys(KINDS)) for (const r of state.revs[kind]) seen(r.user_id, r.updated_at);
  for (const n of state.notes.values()) seen(n.updated_by, n.updated_at);
  state.people.set(state.me.id, { ...(state.people.get(state.me.id) || {}), name: state.me.name });
  updateSeal();
  computeTickets();
  paint();
}
/* fresh data never yanks a field out from under you: pages you are typing on wait */
const typing = () => { const a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox' && a.closest('main')); };
function paint() {
  const r = state.route; if (!r) return;
  if (r.v === 'list') render();
  else if (r.v === 'item' && !state.dirty && !typing()) renderItem();
  else if (r.v === 'notes') renderNotes();
  else if (r.v === 'note' && ((!state.dirty && !typing()) || (!state.notes.has(r.id) && !noteDraft))) renderNote();
}
function skeleton() {
  $('#grid').innerHTML = Array.from({ length: 6 }, () => '<div class="ticket skel" aria-hidden="true"><div class="face-top"><div class="art"></div></div><div class="face-bottom"><i></i><i></i><i></i></div></div>').join('');
  $('#empty').hidden = true;
}

/* ---------- routing ---------- */
const VIEWS = { list: '#view-list', item: '#view-film', notes: '#view-notes', note: '#view-note', profile: '#view-profile' };
function parseRoute() {
  const [page, arg] = location.hash.replace(/^#\/?/, '').split('/');
  if (KINDS[page] && arg) return { v: 'item', kind: page, id: decodeURIComponent(arg) };
  if (page === 'note' && arg) return { v: 'note', id: decodeURIComponent(arg) };
  if (page === 'notes') return { v: 'notes' };
  if (page === 'profile') return { v: 'profile' };
  return { v: 'list', kind: page === 'shows' ? 'show' : page === 'books' ? 'book' : 'film' };
}
const scrollKey = r => r.v === 'notes' ? 'notes' : r.kind;
function route() {
  const prev = state.route, r = parseRoute();
  if (prev && (prev.v === 'list' || prev.v === 'notes')) state.scroll[scrollKey(prev)] = window.scrollY;
  if (prev && prev.v === 'note' && !(r.v === 'note' && r.id === prev.id)) leaveNote(prev.id);
  if (!prev || prev.v !== r.v || prev.id !== r.id || prev.kind !== r.kind) { state.editing = false; state.dirty = false; }
  const prevSection = state.section;
  state.route = r;
  if (r.kind) state.section = r.kind; else if (r.v === 'notes' || r.v === 'note') state.section = 'notes';
  chrome();
  const stage = $('#stage');
  stage.dataset.art = STAGE[state.section] || 'plain';
  stage.classList.toggle('off', !(r.v === 'list' || r.v === 'notes'));
  $('#results').hidden = true;
  for (const [v, sel] of Object.entries(VIEWS)) $(sel).hidden = v !== r.v;
  const returning = prev && (prev.v === 'item' || prev.v === 'note' || prev.v === 'profile') && prevSection === state.section;
  if (r.v === 'list') { render({ animate: !prev || prevSection !== state.section }); window.scrollTo(0, returning ? state.scroll[r.kind] || 0 : 0); }
  else if (r.v === 'notes') { renderNotes({ animate: !returning }); window.scrollTo(0, returning ? state.scroll.notes || 0 : 0); }
  else {
    if (r.v === 'item') renderItem(); else if (r.v === 'note') renderNote(); else renderProfile();
    window.scrollTo(0, 0);
  }
  document.title = pageTitle(r);
  /* the poster travels between the card and the page; elsewhere the page just rises in */
  if (r.v === 'item') setMorph($('#view-film .art'));
  else if (r.v === 'list' && prev && prev.v === 'item' && prev.kind === r.kind) setMorph($(`#grid a.ticket[href="${itemHref(prev)}"] .art`));
  else setMorph(null);
  if (prev && !state.vt && !(r.v === 'list' && !returning)) { const view = $(VIEWS[r.v]); view.classList.remove('enter'); void view.offsetWidth; view.classList.add('enter'); }
}
function pageTitle(r) {
  const brand = '22.2.22';
  if (r.v === 'list') return `${KINDS[r.kind].name} · ${brand}`;
  if (r.v === 'item') { const it = state.items[r.kind].get(r.id); return it ? `${it.details.title} · ${brand}` : brand; }
  if (r.v === 'notes') return `Notebook · ${brand}`;
  if (r.v === 'note') { const n = state.notes.get(r.id); return `${(n && n.title.trim()) || 'Untitled'} · ${brand}`; }
  return `Profile · ${brand}`;
}
function setMorph(el) {
  $$('.morph').forEach(x => { x.style.viewTransitionName = ''; x.classList.remove('morph'); });
  if (el) { el.style.viewTransitionName = 'poster'; el.classList.add('morph'); }
}
const calm = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
function navigate() {
  state.navigated = true;
  if (!document.startViewTransition || calm() || !state.route) { route(); return; }
  state.vt = true;
  const t = document.startViewTransition(() => route());
  /* a quicker second tap cancels the first animation; that is fine and not an error */
  t.ready.catch(() => {}); t.updateCallbackDone.catch(() => {});
  t.finished.catch(() => {}).then(() => { state.vt = false; });
}
function goBack() {
  if (state.navigated) { history.back(); return; }
  const r = state.route;
  location.hash = r.v === 'note' ? '#/notes' : r.kind ? KINDS[r.kind].list : state.section === 'notes' ? '#/notes' : KINDS[state.section].list;
}
const back = (text = '← Back to the list') => `<button class="back label" data-back>${text}</button>`;

/* the masthead follows the section you are in */
function chrome() {
  const sec = state.section, media = sec !== 'notes', away = state.route && state.route.v === 'profile';
  $$('.sections a').forEach(a => {
    const on = !away && a.dataset.sec === sec;
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const box = $('.searchbox');
  if (box.hidden !== away) { box.hidden = away; if (away) { $('#results').hidden = true; } }
  if (state.chromeFor === sec) return;
  state.chromeFor = sec;
  searchSeq++;
  const q = $('#q');
  q.value = ''; state.noteFilter = ''; $('#q-clear').hidden = true;
  q.placeholder = media ? KINDS[sec].search : 'benfakar f eh?';
  if (media) $('#sort option[value="watched"]').textContent = KINDS[sec].sortDone;
}

/* ---------- list ---------- */
const hay = it => { const d = it.details; return [d.title, d.year, ...(d.director || []), ...(d.cast || []), ...(d.genres || []), ...(d.creators || []), d.network, ...(d.authors || [])].filter(Boolean).join(' ').toLowerCase(); };
function render(opts = {}) {
  const kind = KINDS[state.section] ? state.section : 'film', K = KINDS[kind];
  const all = [...state.items[kind].values()];
  const tabs = $('#tabs');
  tabs.className = 'tabs' + (K.statuses.length > 2 ? ' three' : '');
  tabs.innerHTML = K.statuses.map(s => `<button class="tab${s === state.tab[kind] ? ' on' + (opts.tabMoved ? ' slid' : '') : ''}" data-tab="${s}" aria-pressed="${s === state.tab[kind]}">${esc(K.tab[s])}<sup>${all.filter(m => m.status === s).length}</sup></button>`).join('');
  $('#list-h').textContent = K.name;

  const f = state.filter.trim().toLowerCase();
  let list = all.filter(m => m.status === state.tab[kind]);
  if (f) list = list.filter(m => hay(m).includes(f));
  const by = {
    recent: (a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')),
    watched: (a, b) => String(b.date || '').localeCompare(String(a.date || '')),
    rating: (a, b) => (avgFor(kind, b.id) ?? -1) - (avgFor(kind, a.id) ?? -1),
    title: (a, b) => a.details.title.localeCompare(b.details.title),
    year: (a, b) => String(b.details.year).localeCompare(String(a.details.year)),
  }[state.sort];
  list.sort(by);

  const grid = $('#grid');
  grid.classList.remove('animate');
  if (opts.animate) { void grid.offsetWidth; grid.classList.add('animate'); }
  grid.innerHTML = list.map(ticketCard).join('');
  if (state.justAdded) { const c = $(`a.ticket[href="${itemHref(state.justAdded)}"]`, grid); if (c) c.classList.add('stamped'); state.justAdded = null; }

  const empty = $('#empty');
  empty.hidden = list.length > 0;
  if (list.length) return;
  if (blocked(K.table)) { empty.innerHTML = SETUP; return; }
  const [title, line] = K.empty[state.tab[kind]];
  empty.innerHTML = f
    ? `<strong>Mafeesh 7aga keda</strong>Nothing in this list matches “${esc(state.filter.trim())}”.`
    : `<strong>${esc(title)}</strong>${esc(line)}`;
}

const metaHtml = it => metaParts(it).map(bdi).join(' · ');
function metaParts(it) {
  const d = it.details;
  if (it.kind === 'show') return [years(d), (d.creators || [])[0] || d.network].filter(Boolean);
  if (it.kind === 'book') return [(d.authors || [])[0], d.year].filter(Boolean);
  return [d.year, (d.director || [])[0]].filter(Boolean);
}
function stubRight(it) {
  if (it.status === 'watchlist' || it.status === 'toread') return '<span class="waiting">Not yet</span>';
  if (it.kind === 'show' && it.status === 'watching') return `<span class="waiting">${it.season != null ? `S${it.season} · E${it.episode}` : 'Not started'}</span>`;
  if (it.kind === 'book' && it.status === 'reading') { const p = pct(it, myRev(it)); return p != null ? `<span class="waiting">${p}%</span>` : '<span></span>'; }
  const avg = avgFor(it.kind, it.id);
  return avg != null ? starsEl(avg) : '<span class="stars unrated" style="--v:0%" role="img" aria-label="No rating yet" title="No rating yet">★★★★★</span>';
}
function bookmarks(it) {
  const out = [];
  for (const r of revsFor('book', it.id)) {
    if (r.page == null && !r.finished) continue;
    const name = r.user_id === state.me.id ? state.me.name : r.user_name;
    out.push({ uid: r.user_id, name, p: pct(it, r) ?? 0 });
  }
  return out.sort((a, b) => (b.uid === state.me.id) - (a.uid === state.me.id));
}
function ticketCard(it, i) {
  const d = it.details;
  const marks = it.kind === 'book' && it.status === 'reading' ? bookmarks(it) : [];
  return `<a class="ticket k-${it.kind}" href="${itemHref(it)}" style="--i:${Math.min(i, 12)}">
    <div class="face-top">${artBox(it.kind, d, 'card')}</div>
    <div class="face-bottom">
      <div class="stub-row label"><span>${ticketLabel(it)}</span>${stubRight(it)}</div>
      <h3 class="title">${bdi(d.title)}</h3>
      <div class="meta">${metaHtml(it)}</div>
      ${marks.length ? `<div class="mini-marks">${marks.map(m => `<span class="mm" title="${esc(m.name)}: ${m.p}%"><b>${faceOf(m.uid) ? faceImg(faceOf(m.uid)) : esc(initial(m.name))}</b><i><s style="width:${m.p}%"></s></i></span>`).join('')}</div>` : ''}
    </div></a>`;
}

/* ---------- add / search ---------- */
let lastResults = new Map();
async function addItem(kind, id, status, doc) {
  const K = KINDS[kind];
  if (state.items[kind].has(id)) { location.hash = itemHref(state.items[kind].get(id)); return; }
  if (blocked(K.table)) { toast('Run supabase-v2.sql in Supabase first'); return; }
  toast('Adding…');
  try {
    const details = await DETAILS[kind](id, doc || (lastResults.get(id) || {}).doc);
    const it = { kind, id, status, details, date: status === K.done ? today() : null, created_at: nowISO(), season: null, episode: null };
    await state.store.upsert(K.table, toRow(kind, it), [K.key]);
    state.items[kind].set(id, it);
    computeTickets();
    followTab(kind, status);
    state.justAdded = it;
    if (state.route.v !== 'list' || state.section !== kind) location.hash = K.list; else render();
    toast(`${details.title} 3andena dlwa2ty`);
  } catch (e) { toast('Could not add: ' + why(e)); }
}

let searchT, searchSeq = 0;
function onSearch() {
  clearTimeout(searchT);
  const q = $('#q').value.trim();
  const box = $('#results');
  $('#q-clear').hidden = !$('#q').value;
  if (state.section === 'notes') {
    state.noteFilter = q;
    if (state.route.v !== 'notes') location.hash = '#/notes'; else renderNotes();
    return;
  }
  const kind = state.section, K = KINDS[kind];
  if (q.length < 2) { box.hidden = true; searchSeq++; return; }
  /* one box: what we already have shows at once, things to add arrive underneath */
  const ql = q.toLowerCase();
  const ours = [...state.items[kind].values()].filter(m => hay(m).includes(ql))
    .sort((a, b) => (b.details.title.toLowerCase().startsWith(ql)) - (a.details.title.toLowerCase().startsWith(ql))).slice(0, 4);
  const oursHtml = ours.length ? `<div class="res-h label">On our list</div>` + ours.map(m => {
    const thumb = art(kind, m.details, 'thumb');
    return `<div class="res mine" data-open="${esc(m.id)}" data-kind="${kind}" role="button">${thumb ? `<img alt="" src="${esc(thumb)}">` : '<div class="ph"></div>'}<div class="info"><div class="t">${bdi(m.details.title)}</div><div class="o">${metaHtml(m)}</div></div><span class="label where">${esc(K.tab[m.status])}</span></div>`;
  }).join('') : '';
  const seq = ++searchSeq;
  box.hidden = false; box.innerHTML = oursHtml + `<div class="res-h label">Add</div><div class="res-note loading">Searching</div>`;
  searchT = setTimeout(async () => {
    try {
      /* "crash (2004)" narrows to that year; a bare number stays part of the title (Blade Runner 2049) */
      const ym = q.match(/^(.*\S)\s*\(((?:18|19|20)\d\d)\)$/);
      const rs = (await SEARCH[kind](ym ? ym[1] : q, ym ? ym[2] : undefined)).filter(r => !ours.some(m => m.id === r.id)).slice(0, 8);
      if (seq !== searchSeq) return;
      lastResults = new Map(rs.map(r => [r.id, r]));
      const head = oursHtml + (oursHtml ? '<div class="res-h label">Add</div>' : '');
      if (!rs.length) { box.innerHTML = head + '<div class="res-note">Mala2nash 7aga. Maybe with the year, like crash (2004)?</div>'; return; }
      box.innerHTML = head + rs.map(r => {
        const img = r.thumb ? `<img alt="" src="${esc(r.thumb)}">` : '<div class="ph"></div>';
        const acts = state.items[kind].has(r.id)
          ? `<button class="secondary" data-open="${esc(r.id)}" data-kind="${kind}">3andena ✓</button>`
          : K.adds.map((s, i) => `<button class="${i ? 'secondary' : 'primary'}" data-add="${esc(r.id)}" data-kind="${kind}" data-st="${s}">+ ${esc(K.tab[s])}</button>`).join('');
        return `<div class="res" data-res="${esc(r.id)}">${img}<div class="info"><div class="t">${esc(r.title)}<span class="y">${esc(r.year)}</span></div><div class="o">${esc(r.sub)}</div></div><div class="acts">${acts}</div></div>`;
      }).join('');
    } catch (e) { if (seq === searchSeq) box.innerHTML = oursHtml + `<div class="res-note">${netErr(e) ? 'No connection, so no search right now. Your list still works.' : esc(e.message)}</div>`; }
  }, 300);
}

/* ---------- item page (film, show or book) ---------- */
function kicker(it) {
  const K = KINDS[it.kind], added = it.created_at ? ` since ${fmtLong(it.created_at)}` : '';
  if (it.status === 'watchlist' || it.status === 'toread') return 'On the list' + added;
  if (it.kind === 'film') return 'Watched together' + (it.date ? ` · ${fmtLong(it.date)}` : '');
  if (it.status === 'watching') return 'Watching' + (it.season != null ? ` · at S${it.season} E${it.episode}` : '');
  if (it.status === 'reading') return 'Reading';
  return K.tab[it.status] + (it.date ? ` · ${fmtLong(it.date)}` : '');
}
function outLinks(it) {
  const id = encodeURIComponent(it.id);
  const a = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text} <span aria-hidden="true">↗</span></a>`;
  if (it.kind === 'film') return a(`https://letterboxd.com/tmdb/${id}/`, 'Letterboxd') + a(`https://www.themoviedb.org/movie/${id}`, 'TMDB');
  if (it.kind === 'show') return a(`https://www.themoviedb.org/tv/${id}`, 'TMDB');
  return a(`https://openlibrary.org/works/${id}`, 'Open Library') + a(`https://www.goodreads.com/search?q=${encodeURIComponent(it.details.title + ' ' + ((it.details.authors || [])[0] || ''))}`, 'Goodreads');
}
function facts(it) {
  const d = it.details;
  if (it.kind === 'show') {
    const n = (d.seasons || []).length;
    const parts = [years(d) ? bdi(years(d)) : '', n ? plural(n, 'season', 'seasons') : '', d.episodes ? plural(d.episodes, 'episode', 'episodes') : '', d.network ? bdi(d.network) : ''].filter(Boolean);
    return parts.join(' · ') + ((d.creators || []).length ? `<br>Created by <b>${d.creators.map(bdi).join(', ')}</b>` : '');
  }
  if (it.kind === 'book') {
    return [(d.authors || []).length ? `by <b>${bdi(d.authors[0])}</b>` : '', d.year ? bdi(d.year) : '', d.pages ? `<bdi>${d.pages} pages</bdi>` : ''].filter(Boolean).join(' · ');
  }
  return [d.year ? bdi(d.year) : '', d.runtime ? bdi(fmtRuntime(d.runtime)) : '', (d.director || []).length ? `Directed by <b>${d.director.map(bdi).join(', ')}</b>` : ''].filter(Boolean).join(' · ');
}
function progressRow(it) {
  const seasons = (it.details.seasons || []).length ? it.details.seasons : [{ n: it.season || 1, eps: Math.max(30, it.episode || 0) }];
  const cur = seasons.find(s => s.n === it.season);
  const sOpts = `<option value="">—</option>` + seasons.map(s => `<option value="${s.n}"${s.n === it.season ? ' selected' : ''}>Season ${s.n}</option>`).join('');
  const eOpts = cur ? Array.from({ length: cur.eps }, (_, i) => `<option value="${i + 1}"${i + 1 === it.episode ? ' selected' : ''}>Episode ${i + 1}</option>`).join('') : '<option value="">—</option>';
  return `<div class="prog">
      <span class="label">Where we stopped</span>
      <div class="ep"><select id="s-season" class="sel" aria-label="Season">${sOpts}</select><select id="s-ep" class="sel" aria-label="Episode"${cur ? '' : ' disabled'}>${eOpts}</select></div>
      <button type="button" class="secondary" id="s-next">${it.season == null ? 'Start · Episode 1' : '+1 episode'}</button>
    </div>`;
}
function marksSection(it) {
  const mine = myRev(it) || {}, pages = it.details.pages, p = isCloud() ? partner() : null;
  const bar = v => `<div class="bar" aria-hidden="true"><i style="width:${v ?? 0}%"></i></div>`;
  /* everyone else with a bookmark, and the other one of you even before they start */
  const theirs = isCloud() ? revsFor('book', it.id).filter(r => r.user_id !== state.me.id && (r.page != null || r.finished)) : [];
  if (p && !theirs.some(r => r.user_id === p.id)) theirs.push({ user_id: p.id, user_name: p.name, page: null, finished: false });
  const other = theirs.map(r => {
    const raw = (state.people.get(r.user_id) || {}).name || r.user_name || 'Them', nm = bdi(raw);
    const line = r.page == null && !r.finished ? `${nm} hasn't started`
      : r.finished ? `${nm} finished ✓`
      : `${nm} is on page ${r.page}` + (pages ? ` of ${pages}` : '');
    return `<div class="mark">${sealHtml(r.user_id, raw)}<div class="mk"><div class="mk-line"><span>${line}</span></div>${bar(pct(it, r))}</div></div>`;
  }).join('');
  const meLine = mine.finished ? '<span>Finished ✓</span>'
    : `<label for="b-page">I'm on page</label><input id="b-page" type="number" inputmode="numeric" min="0"${pages ? ` max="${pages}"` : ''} value="${mine.page ?? ''}" placeholder="0">${pages ? `<span>of ${pages}</span>` : ''}`;
  return `<div class="section-h label">Where we are</div>
    <div class="marks">
      <div class="mark me">${sealHtml(state.me.id, state.me.name)}
        <div class="mk"><div class="mk-line">${meLine}</div>${bar(pct(it, mine))}</div>
        <button type="button" class="text-btn label" id="b-done">${mine.finished ? 'Not yet' : 'Finished'}</button></div>
      ${other}
    </div>`;
}
function renderItem() {
  const { kind, id } = state.route, K = KINDS[kind], el = $('#view-film');
  const it = state.items[kind].get(id);
  if (!it) {
    el.innerHTML = `${back()}<div class="empty">${blocked(K.table) ? SETUP : '<strong>Mesh 3andena</strong>It was removed, or the link is wrong.'}</div>`;
    return;
  }
  const d = it.details;
  const mine = myRev(it), others = revsFor(kind, id).filter(r => r.user_id !== state.me.id && hasWords(r));
  const genres = [...(kind === 'book' ? bookGenres(d.genres) : d.genres || []).map(g => `<span>${esc(g)}</span>`), d.tmdb_rating ? `<span>TMDB ${esc(d.tmdb_rating)}</span>` : ''].join('');
  const p = isCloud() ? partner() : null;
  const waiting = !isCloud() || others.length ? ''
    : `<article class="review placeholder"><p>${p ? `Mestanyeen ra2y ${bdi(p.name)}…` : 'No other review yet.'}</p></article>`;
  /* what we did with it comes first once we have started; before that, what it is about */
  const started = !['watchlist', 'toread'].includes(it.status);
  const long = (d.overview || '').length > 650;
  const about = `<section class="about">
      <div class="section-h label">About</div>
      ${d.tagline ? `<p class="tagline">“${esc(d.tagline)}”</p>` : ''}
      ${d.overview ? `<p class="overview${long ? ' long' : ''}" id="f-over" dir="auto">${esc(d.overview)}</p>${long ? '<button type="button" class="text-btn label more" id="f-more" aria-controls="f-over" aria-expanded="false">More ↓</button>' : ''}` : ''}
      ${(d.cast || []).length ? `<p class="cast">Starring <b>${d.cast.map(bdi).join(', ')}</b></p>` : ''}
      <p class="links label">${outLinks(it)}</p>
    </section>`;
  /* reviews open once we have started it (or if one was already written) */
  const reviewable = started || (mine && hasWords(mine)) || others.length || getDraft(it);
  /* bookmarks matter while a book is open; once it is Read, the reviews say the rest */
  const diary = `${kind === 'book' && it.status !== 'read' ? marksSection(it) : ''}
      ${reviewable ? `<div class="section-h label">${isCloud() ? 'Our reviews' : 'Your review'}</div>
      <div class="reviews">
        ${state.editing || getDraft(it) || !mine || !hasWords(mine) ? editorCard(it, mine) : reviewCard(it, mine, true)}
        ${others.map(r => reviewCard(it, r, false)).join('')}
        ${waiting}
      </div>` : ''}`;

  el.innerHTML = `${back()}
    <div class="film ${kind}">
      <div class="ticket">
        <div class="face-top">${artBox(kind, d, 'page', `${d.title} ${kind === 'book' ? 'cover' : 'poster'}`)}</div>
        <div class="face-bottom">
          <div class="stub-row label"><span>${ticketLabel(it)}</span></div>
          <div class="toggle label n${K.statuses.length}" role="group" aria-label="Status">
            ${K.statuses.map(s => `<button data-status="${s}" class="${it.status === s ? 'on' : ''}" aria-pressed="${it.status === s}">${esc(K.tab[s])}</button>`).join('')}
          </div>
          ${kind === 'show' && it.status === 'watching' ? progressRow(it) : ''}
          ${it.status === K.done ? `<label class="field-row" for="f-date"><span class="label">${esc(K.doneOn)}</span><input type="date" id="f-date" value="${esc(it.date || '')}" max="${today()}"></label>` : ''}
        </div>
      </div>
      <div class="film-main">
        <div class="label kicker">${esc(kicker(it))}</div>
        <h1>${bdi(d.title)}</h1>
        <p class="facts">${facts(it)}</p>
        ${genres ? `<div class="genres label">${genres}</div>` : ''}
        ${started ? diary + about : about + diary}
        <div class="page-end"><button class="text-btn label danger" id="f-del">Remove ${esc(K.one)} from our list</button></div>
      </div>
    </div>`;

  $$('[data-status]', el).forEach(b => b.onclick = () => setStatus(it, b.dataset.status));
  const date = $('#f-date', el);
  if (date) date.onchange = () => saveItem({ ...it, date: date.value || today() }, 'Et7afaz ✓');
  $('#f-del', el).onclick = () => removeItem(it);
  const more = $('#f-more', el);
  if (more) more.onclick = () => { $('#f-over').classList.remove('long'); more.remove(); };
  const edit = $('#r-edit', el);
  if (edit) edit.onclick = () => { state.editing = true; renderItem(); const t = $('#r-text'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); };
  const del = $('#r-del', el);
  if (del) del.onclick = () => deleteReview(it);
  if ($('#r-save', el)) wireEditor(it, mine);
  if (kind === 'show' && it.status === 'watching') wireProgress(it);
  if (kind === 'book' && it.status !== 'read') wireMarks(it);
  if (kind === 'show' && Date.now() - (d.fetched || 0) > 3 * 864e5) freshen(it);
}

/* shows that are still airing get new episodes: refresh their seasons now and then */
const freshening = new Set();
async function freshen(it) {
  if (freshening.has(it.id)) return;
  freshening.add(it.id);
  try {
    const details = await DETAILS.show(it.id);
    const cur = state.items.show.get(it.id); if (!cur) return;
    /* keep the title we saved: it may be the one we wrote ourselves, like an Arabic original */
    const next = { ...cur, details: { ...details, title: cur.details.title || details.title } };
    await state.store.upsert('shows', toRow('show', next), ['tmdb_id']);
    state.items.show.set(it.id, next);
    if (state.route.v === 'item' && state.route.id === it.id && !state.dirty) renderItem();
  } catch (e) { /* try again next time */ } finally { freshening.delete(it.id); }
}

function reviewCard(it, r, isMine) {
  const name = isMine ? state.me.name : (r.user_name || 'Them');
  const none = 'Stars only.';
  return `<article class="review">
    <header>${sealHtml(isMine ? state.me.id : r.user_id, name)}<span class="who">${bdi(name)}</span>${r.stars != null ? starsEl(r.stars) : ''}</header>
    ${r.review ? `<p dir="auto">${esc(r.review)}</p>` : `<p class="none">${esc(none)}</p>`}
    <footer class="label"><span>${esc(fmtShort(r.updated_at))}</span>${isMine ? '<span class="r-acts"><button class="text-btn label" id="r-edit">Edit</button><button class="text-btn label danger" id="r-del">Delete</button></span>' : ''}</footer>
  </article>`;
}
/* a half-written review is kept on this phone until it is saved or thrown away */
const draftKey = it => `2222.draft.${it.kind}.${it.id}`;
const getDraft = it => { try { return JSON.parse(localGet(draftKey(it))); } catch (e) { return null; } };
const setDraft = (it, v) => { try { if (v) localStorage.setItem(draftKey(it), JSON.stringify(v)); else localStorage.removeItem(draftKey(it)); } catch (e) { /* storage blocked */ } };
function editorCard(it, mine) {
  const has = mine && hasWords(mine), draft = getDraft(it);
  const text = draft ? draft.review || '' : (mine && mine.review) || '';
  return `<article class="review editing" id="my-review">
    <header>${sealHtml(state.me.id, state.me.name)}<span class="who">${bdi(state.me.name)}</span>${draft ? '<span class="label draft-tag">Draft</span>' : ''}</header>
    <div class="rate">
      <button type="button" class="rate-in" id="r-stars" role="slider" aria-label="Your rating, in half stars" aria-valuemin="0" aria-valuemax="5"></button>
      <span class="val label" id="r-val"></span>
    </div>
    <textarea id="r-text" dir="auto" placeholder="El ra2y bsara7a…">${esc(text)}</textarea>
    <div class="editor-actions">
      <button type="button" class="text-btn label" id="r-clear" hidden>Clear stars</button>
      <span>${has || draft ? `<button type="button" class="text-btn label" id="r-cancel">${draft ? 'Discard' : 'Cancel'}</button>&ensp;` : ''}<button type="button" class="primary" id="r-save">Save review</button></span>
    </div>
  </article>`;
}
function wireEditor(it, mine) {
  const draft = getDraft(it);
  let stars = draft ? draft.stars : mine ? mine.stars : null;
  const box = $('#r-stars'), text = $('#r-text');
  const draw = (shown = stars) => {
    box.innerHTML = starsEl(shown);
    box.setAttribute('aria-valuenow', stars ?? 0);
    box.setAttribute('aria-valuetext', stars == null ? 'Not rated' : fmtStars(stars) + ' stars');
    $('#r-val').textContent = shown == null ? 'Kam negma?' : fmtStars(shown) + ' / 5';
    $('#r-clear').hidden = stars == null;
  };
  const keep = () => { state.dirty = true; setDraft(it, { stars, review: text.value }); };
  const set = v => { stars = v; keep(); draw(); if (v != null) { box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop'); } };
  const at = e => { const r = box.firstElementChild.getBoundingClientRect(); return Math.max(0.5, Math.ceil((Math.min(Math.max(e.clientX - r.left, 0), r.width) / r.width) * 10) / 2); };
  draw();
  /* tap or drag along the stars; with a mouse, hovering previews */
  let dragging = false;
  box.onpointerdown = e => { dragging = true; box.setPointerCapture && box.setPointerCapture(e.pointerId); draw(at(e)); };
  box.onpointermove = e => { if (dragging || e.pointerType === 'mouse') draw(at(e)); };
  box.onpointerup = e => { if (!dragging) return; dragging = false; set(at(e)); };
  box.onpointercancel = () => { dragging = false; draw(); };
  box.onpointerleave = () => { if (!dragging) draw(); };
  box.onclick = e => { if (!e.clientX && !e.clientY) return; e.preventDefault(); };
  box.onkeydown = e => {
    const step = { ArrowRight: .5, ArrowUp: .5, ArrowLeft: -.5, ArrowDown: -.5 }[e.key];
    if (step) { e.preventDefault(); set(Math.min(5, Math.max(.5, (stars ?? 0) + step))); }
    if (e.key === 'Backspace' || e.key === 'Delete') set(null);
  };
  $('#r-clear').onclick = () => set(null);
  const grow = () => { text.style.height = 'auto'; text.style.height = Math.max(110, text.scrollHeight + 2) + 'px'; };
  grow();
  text.oninput = () => { grow(); keep(); };
  text.onkeydown = e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); $('#r-save').click(); } };
  const cancel = $('#r-cancel');
  if (cancel) cancel.onclick = () => { setDraft(it, null); state.editing = false; state.dirty = false; renderItem(); };
  $('#r-save').onclick = async () => {
    const btn = $('#r-save'); btn.disabled = true;
    try {
      const rev = await saveRev(it.kind, it.id, { stars, review: text.value.trim() || null });
      setDraft(it, null);
      state.editing = false; state.dirty = false;
      renderItem();
      toast(hasWords(rev) ? 'Et7afaz ✓' : 'Etmasa7');
    } catch (e) { toast('Could not save: ' + why(e)); btn.disabled = false; }
  };
}
async function deleteReview(it) {
  const mine = myRev(it); if (!mine) return;
  /* Undo puts it back exactly as it was, date included */
  const before = { stars: mine.stars, review: mine.review, updated_at: mine.updated_at };
  try {
    await saveRev(it.kind, it.id, { stars: null, review: null });
    state.editing = false; state.dirty = false;
    renderItem();
    toast('Etmasa7 el ra2y', { label: 'Undo', run: async () => {
      try { await saveRev(it.kind, it.id, before); if (state.route.v === 'item' && state.route.id === it.id) renderItem(); toast('Rege3 ✓'); }
      catch (e) { toast('Could not undo: ' + why(e)); }
    } });
  } catch (e) { toast('Could not delete: ' + why(e)); }
}
async function saveRev(kind, id, patch) {
  const K = KINDS[kind];
  const prev = state.revs[kind].find(r => r.id === id && r.user_id === state.me.id) || {};
  const rev = { stars: null, review: null, page: null, finished: false, ...prev, ...patch, id, user_id: state.me.id, user_name: state.me.name, updated_at: patch.updated_at || nowISO() };
  const empty = !hasWords(rev) && (kind !== 'book' || (rev.page == null && !rev.finished));
  if (empty) await state.store.remove(K.rtable, { [K.key]: keyVal(kind, id), user_id: state.me.id });
  else await state.store.upsert(K.rtable, revTo(kind, rev), [K.key, 'user_id']);
  state.revs[kind] = state.revs[kind].filter(r => !(r.id === id && r.user_id === state.me.id));
  if (!empty) state.revs[kind].push(rev);
  return rev;
}

function wireProgress(it) {
  const s = $('#s-season'), e = $('#s-ep');
  s.onchange = () => {
    const season = s.value === '' ? null : Number(s.value);
    saveItem({ ...state.items.show.get(it.id), season, episode: season == null ? null : 1 }, season == null ? 'Tamam, lesa ma bada2nash' : `Et7afaz · S${season} E1`);
  };
  e.onchange = () => {
    const cur = state.items.show.get(it.id);
    saveItem({ ...cur, episode: Number(e.value) }, `Et7afaz · S${cur.season} E${e.value}`);
  };
  $('#s-next').onclick = () => {
    const cur = state.items.show.get(it.id), nx = nextEp(cur);
    if (nx) saveItem({ ...cur, ...nx }, `7al2a kaman · S${nx.season} E${nx.episode}`);
    else saveItem({ ...cur, status: 'watched', date: today() }, '5alasnah el mosalsal!');
  };
}
function nextEp(it) {
  const seasons = it.details.seasons || [];
  if (!seasons.length) return { season: it.season || 1, episode: (it.episode || 0) + 1 };
  if (it.season == null) return { season: seasons[0].n, episode: 1 };
  const i = seasons.findIndex(s => s.n === it.season);
  if (i >= 0 && it.episode < seasons[i].eps) return { season: it.season, episode: (it.episode || 0) + 1 };
  const nx = seasons[i + 1];
  return nx ? { season: nx.n, episode: 1 } : null;
}

function wireMarks(it) {
  const input = $('#b-page'), done = $('#b-done');
  const pages = it.details.pages;
  if (input) {
    input.oninput = () => { state.dirty = true; };
    const commit = async () => {
      state.dirty = false;
      const raw = input.value.trim();
      const page = raw === '' ? null : Math.max(0, Math.round(Number(raw)) || 0);
      const mine = myRev(it) || {};
      if (page === (mine.page ?? null)) return;
      const finished = !!(pages && page != null && page >= pages);
      try {
        await saveRev('book', it.id, { page: pages && page != null ? Math.min(page, pages) : page, finished });
        if (page && state.items.book.get(it.id).status === 'toread') await setStatus(state.items.book.get(it.id), 'reading', true);
        const both = finished && await maybeFinishBook(it.id);
        renderItem();
        toast(page == null ? 'Etmasa7' : both ? '5alasnah!' : finished ? '5alast ✓' : `Et7afaz · safha ${page}`);
      } catch (e) { toast('Could not save: ' + why(e)); }
    };
    input.onchange = commit;
    input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } };
  }
  done.onclick = async () => {
    const mine = myRev(it) || {};
    try {
      let both = false;
      if (mine.finished) await saveRev('book', it.id, { finished: false, page: pages && mine.page >= pages ? null : mine.page });
      else {
        await saveRev('book', it.id, { finished: true, page: pages || mine.page });
        if (state.items.book.get(it.id).status === 'toread') await setStatus(state.items.book.get(it.id), 'reading', true);
        both = await maybeFinishBook(it.id);
      }
      state.dirty = false;
      renderItem();
      toast(mine.finished ? 'Tamam, lesa' : both ? '5alasnah!' : '5alast ✓');
    } catch (e) { toast('Could not save: ' + why(e)); }
  };
}
/* when everyone who has the book has finished it, it moves to Read by itself */
async function maybeFinishBook(id) {
  const it = state.items.book.get(id);
  if (!it || it.status === 'read') return false;
  const p = isCloud() ? partner() : null;
  const doneBy = uid => { const r = revsFor('book', id).find(x => x.user_id === uid); return r && r.finished; };
  const readers = revsFor('book', id).filter(r => r.page != null || r.finished).map(r => r.user_id);
  if (!doneBy(state.me.id) || (p && !doneBy(p.id)) || readers.some(u => !doneBy(u))) return false;
  await setStatus(it, 'read', true);
  return !!p;
}

/* when something changes shelf, the list follows it, so going back shows it where it now lives */
function followTab(kind, status) { state.tab[kind] = status; localSet(tabKey(kind), status); }
async function saveItem(next, msg) {
  const K = KINDS[next.kind];
  try {
    const before = state.items[next.kind].get(next.id);
    await state.store.upsert(K.table, toRow(next.kind, next), [K.key]);
    state.items[next.kind].set(next.id, next);
    if (!before || before.status !== next.status) followTab(next.kind, next.status);
    if (!state.dirty) renderItem();
    if (msg) toast(msg);
  } catch (e) { toast('Could not save: ' + why(e)); }
}
async function setStatus(it, status, quiet) {
  const K = KINDS[it.kind], cur = state.items[it.kind].get(it.id) || it;
  if (cur.status === status) return;
  const next = { ...cur, status, date: status === K.done ? (cur.date || today()) : null };
  if (quiet) {
    await state.store.upsert(K.table, toRow(it.kind, next), [K.key]);
    state.items[it.kind].set(it.id, next);
    followTab(it.kind, status);
    return;
  }
  await saveItem(next, `Etna2al l ${K.tab[status]}`);
}
async function removeItem(it) {
  const K = KINDS[it.kind];
  const extra = it.kind === 'book' ? 'Its reviews and bookmarks go too.' : 'Its reviews go too.';
  if (!(await ask(`Nesheel ${it.details.title}?`, extra))) return;
  try {
    await state.store.remove(K.table, { [K.key]: keyVal(it.kind, it.id) });
    state.items[it.kind].delete(it.id);
    state.revs[it.kind] = state.revs[it.kind].filter(r => r.id !== it.id);
    computeTickets();
    state.dirty = false;
    location.hash = K.list;
    toast(`Bye bye ${it.details.title}`);
  } catch (e) { toast('Could not remove: ' + why(e)); }
}

/* ---------- the notebook (shared notes) ---------- */
const preview = s => String(s || '').trim().slice(0, 280);
/* a page can end in a checklist. It is kept as plain lines, "[ ] milk" and "[x] eggs", so the text reads fine anywhere,
   and typing a line like that into the page turns it into a checklist item too */
const CHECK = /^\s*\[( |x)\]\s?(.*)$/i;
function splitNote(body) {
  const text = [], items = [];
  for (const line of String(body || '').split('\n')) { const m = line.match(CHECK); if (m) items.push({ done: m[1] !== ' ', text: m[2] }); else text.push(line); }
  return { text: items.length ? text.join('\n').replace(/\s+$/, '') : String(body || ''), items };
}
function joinNote(text, items) {
  if (!items.length) return text;
  const t = text.replace(/\s+$/, '');
  return (t ? t + '\n\n' : '') + items.map(i => `[${i.done ? 'x' : ' '}] ${i.text}`).join('\n');
}
function checksPreview(items) {
  if (!items.length) return '';
  const done = items.filter(i => i.done).length;
  const open = items.filter(i => !i.done).slice(0, 4);
  return `${open.length ? `<ul class="mini-checks">${open.map(i => `<li dir="auto">${esc(i.text || '…')}</li>`).join('')}</ul>` : ''}<p class="label c-count">${done} of ${items.length} done</p>`;
}
function editedLine(n) {
  if (!n.updated_at) return '';
  const who = n.updated_by === state.me.id ? 'you' : n.updated_by_name || 'them';
  return `Edited by ${who} · ${fmtWhen(n.updated_at)}`;
}
function renderNotes(opts = {}) {
  const el = $('#view-notes');
  if (blocked('notes')) { el.innerHTML = `<h1 class="sr-only">Notebook</h1><div class="empty">${SETUP}</div>`; return; }
  const f = state.noteFilter.trim().toLowerCase();
  const all = [...state.notes.values()].sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
  const list = f ? all.filter(n => (n.title + '\n' + n.body).toLowerCase().includes(f)) : all;
  el.innerHTML = `<div class="programme"><h1 class="shelf-h">Notebook<sup>${all.length}</sup></h1>
      <button type="button" class="primary" data-act="note">+ New page</button></div>
    ${list.length ? `<div class="notes${opts.animate ? ' animate' : ''}">${list.map((n, i) => { const sp = splitNote(n.body); return `<a class="note-card" href="#/note/${esc(n.id)}" style="--i:${Math.min(i, 12)}">
        <h3 dir="auto"${n.title.trim() ? '' : ' class="untitled"'}>${esc(n.title.trim() || 'Untitled')}</h3>
        ${sp.text.trim() ? `<p dir="auto">${esc(preview(sp.text))}</p>` : ''}${checksPreview(sp.items)}
        <footer class="label">${esc(n.updated_by === state.me.id ? state.me.name : n.updated_by_name || '')}${n.updated_at ? ' · ' + esc(fmtShort(n.updated_at)) : ''}</footer>
      </a>`; }).join('')}</div>`
    : `<div class="empty">${f ? `<strong>Mafeesh 7aga keda</strong>No page mentions “${esc(state.noteFilter.trim())}”.` : '<strong>El kashkool fady</strong>mostanqa3 el afkar'}</div>`}`;
}

let noteT = null, noteDraft = null, saving = Promise.resolve(), fresh = null;
/* what each open page looked like when you started typing, so a change from the other phone in the meantime is kept, not overwritten */
const noteBase = new Map();
const itemKey = i => i.text.trim().toLowerCase();
function mergeNote(base, mine, theirs) {
  /* base: the page as your screen last drew it. If the saved page still matches it, nobody else changed anything */
  if (!base || !theirs || (theirs.title === base.title && theirs.body === base.body)) return mine;
  const title = mine.title !== base.title ? mine.title : theirs.title;
  const B = splitNote(base.body), M = splitNote(mine.body), T = splitNote(theirs.body);
  const text = M.text !== B.text ? M.text : T.text;
  const same = (x, y) => x.length === y.length && x.every((a, i) => a.text === y[i].text && a.done === y[i].done);
  let items;
  if (same(M.items, B.items)) items = T.items;
  else if (same(T.items, B.items)) items = M.items;
  else {
    const bMap = new Map(B.items.map(i => [itemKey(i), i])), tMap = new Map(T.items.map(i => [itemKey(i), i]));
    items = [];
    for (const m of M.items) {
      const k = itemKey(m), b = bMap.get(k), t = tMap.get(k);
      if (b && !t && m.done === b.done) continue;                      /* they removed it and you had not touched it */
      items.push({ ...m, done: b && t && m.done === b.done && t.done !== b.done ? t.done : m.done });
    }
    for (const t of T.items) if (!bMap.has(itemKey(t)) && !M.items.some(m => itemKey(m) === itemKey(t))) items.push(t);
  }
  return { ...mine, title, body: joinNote(text, items) };
}
function renderNote() {
  const el = $('#view-note'), id = state.route.id, n = state.notes.get(id);
  if (!n) {
    el.innerHTML = `<div class="note-wrap">${back('← Back to the notebook')}<div class="empty">${blocked('notes') ? SETUP : '<strong>Mesh mawgooda</strong>It was deleted, or the link is wrong.'}</div></div>`;
    return;
  }
  noteBase.set(id, { title: n.title, body: n.body, updated_at: n.updated_at });
  state.noteStale = false;
  const sp = splitNote(n.body);
  el.innerHTML = `<div class="note-wrap">${back('← Back to the notebook')}
    <article class="note-page">
      <input id="n-title" class="n-title" dir="auto" placeholder="Title" maxlength="140" aria-label="Title" autocomplete="off">
      <textarea id="n-body" dir="auto" placeholder="Yalla nekteb…" aria-label="Note"></textarea>
      <ul class="checks" id="n-checks" aria-label="Checklist"></ul>
      <button type="button" class="text-btn label" id="n-add"></button>
    </article>
    <div class="note-foot"><span id="n-status" class="label" role="status">${esc(editedLine(n))}</span><button type="button" class="text-btn label danger" id="n-del">Delete page</button></div></div>`;
  const t = $('#n-title'), b = $('#n-body'), list = $('#n-checks'), add = $('#n-add');
  t.value = n.title; b.value = sp.text;
  const row = it => {
    const li = document.createElement('li');
    li.className = 'check' + (it.done ? ' done' : '');
    li.innerHTML = `<label class="box"><input type="checkbox" aria-label="Done"${it.done ? ' checked' : ''}><span aria-hidden="true"></span></label>
      <input type="text" class="c-text" dir="auto" aria-label="Item" autocomplete="off" maxlength="300">
      <button type="button" class="c-del" aria-label="Remove item">×</button>`;
    $('.c-text', li).value = it.text;
    return li;
  };
  sp.items.forEach(it => list.appendChild(row(it)));
  const items = () => $$('li', list).map(li => ({ done: $('input[type="checkbox"]', li).checked, text: $('.c-text', li).value }));
  const label = () => {
    const on = !!list.children.length;
    add.textContent = on ? '+ Add item' : '+ Checklist'; list.hidden = !on;
    list.parentNode.classList.toggle('has-checks', on);
  };
  label();
  if (fresh === id) { fresh = null; t.focus(); }
  const grow = () => { b.style.height = 'auto'; b.style.height = b.scrollHeight + 'px'; };
  grow();
  const onInput = () => {
    noteDraft = { id, title: t.value, body: joinNote(b.value, items()) };
    state.dirty = true;
    $('#n-status').textContent = 'Saving…';
    clearTimeout(noteT); noteT = setTimeout(flushNote, 700);
  };
  t.oninput = onInput;
  b.oninput = () => { grow(); onInput(); };
  b.onblur = () => {
    const typed = splitNote(b.value); if (!typed.items.length) return;
    b.value = typed.text; grow();
    typed.items.forEach(it => list.appendChild(row(it))); label(); onInput();
  };
  t.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); b.focus(); } };
  const insert = (after, text = '') => {
    const li = row({ done: false, text });
    list.insertBefore(li, after ? after.nextSibling : null);
    label(); $('.c-text', li).focus(); onInput();
  };
  const drop = li => {
    const prev = li.previousElementSibling;
    li.parentNode.removeChild(li); label(); onInput();
    const to = prev ? $('.c-text', prev) : b;
    to.focus(); to.setSelectionRange(to.value.length, to.value.length);
  };
  add.onclick = () => insert(list.lastElementChild);
  list.oninput = e => { if (e.target.classList.contains('c-text')) onInput(); };
  /* ticking saves at once, and does not wait for more typing */
  list.onchange = e => {
    if (e.target.type !== 'checkbox') return;
    e.target.closest('li').classList.toggle('done', e.target.checked);
    onInput(); flushNote();
  };
  list.onclick = e => { const x = e.target.closest('.c-del'); if (x) drop(x.closest('li')); };
  /* Enter starts the next item (or ends the list on an empty one); Backspace on an empty item removes it */
  list.onkeydown = e => {
    const f = e.target; if (!f.classList.contains('c-text')) return;
    const li = f.closest('li');
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      if (f.value.trim()) { const rest = f.value.slice(f.selectionEnd); f.value = f.value.slice(0, f.selectionStart); insert(li, rest); }
      else { li.parentNode.removeChild(li); label(); onInput(); add.focus(); }
    } else if (e.key === 'Backspace' && !f.value) { e.preventDefault(); drop(li); }
  };
  $('#n-del').onclick = async () => {
    if (!(await ask('Delete this page?', 'Neither of you will see it again.', 'Delete'))) return;
    clearTimeout(noteT); noteDraft = null;
    try {
      await state.store.remove('notes', { id });
      state.notes.delete(id); state.dirty = false;
      location.hash = '#/notes';
      toast('Etshalet');
    } catch (e) { toast('Could not remove: ' + why(e)); }
  };
}
function flushNote() {
  clearTimeout(noteT);
  const draft = noteDraft; if (!draft) return saving;
  noteDraft = null;
  const n0 = state.notes.get(draft.id); if (!n0) return saving;
  /* the page shows your words straight away; the save itself checks the latest copy first */
  state.notes.set(draft.id, { ...n0, title: draft.title, body: draft.body });
  saving = saving.then(async () => {
    const n = state.notes.get(draft.id); if (!n) return;
    /* read the page as it is saved now, so a change she made a moment ago is merged in, not overwritten */
    const theirs = (!n0.local && cloudStore.latestNote && isCloud() ? await cloudStore.latestNote(draft.id) : null) || n0;
    const merged = mergeNote(noteBase.get(draft.id), draft, theirs);
    const theirsKept = merged.title !== draft.title || merged.body !== draft.body;
    const next = { ...n, title: merged.title, body: merged.body, updated_by: state.me.id, updated_by_name: state.me.name, updated_at: nowISO() };
    delete next.local;
    await state.store.upsert('notes', next, ['id']);
    if (state.notes.has(draft.id)) state.notes.set(draft.id, noteDraft && noteDraft.id === draft.id ? { ...next, title: noteDraft.title, body: noteDraft.body } : next);
    /* the screen now matches what was saved, unless her change went in underneath it: then it stays the base until redrawn */
    if (!theirsKept) noteBase.set(draft.id, { title: next.title, body: next.body, updated_at: next.updated_at });
    const here = state.route.v === 'note' && state.route.id === draft.id;
    if (here && !noteDraft) {
      state.dirty = false; $('#n-status').textContent = editedLine(next);
      /* their change is in the saved page; show it as soon as you are not mid-word */
      if (theirsKept) { if (typing()) state.noteStale = true; else renderNote(); }
    }
  }).catch(e => {
    if (!noteDraft) noteDraft = draft;
    const here = state.route.v === 'note' && state.route.id === draft.id;
    if (here) $('#n-status').textContent = 'Not saved, trying again: ' + why(e);
    clearTimeout(noteT); noteT = setTimeout(flushNote, 4000);
  });
  return saving;
}
function leaveNote(id) {
  const cur = noteDraft && noteDraft.id === id ? noteDraft : state.notes.get(id);
  if (cur && !cur.title.trim() && !cur.body.trim()) {
    clearTimeout(noteT); noteDraft = null;
    const n = state.notes.get(id);
    state.notes.delete(id);
    if (!(n && n.local)) saving = saving.then(() => state.store.remove('notes', { id })).catch(() => {});
    return;
  }
  flushNote();
}
async function newNote() {
  if (blocked('notes')) { toast('Run supabase-v2.sql in Supabase first'); return; }
  /* kept on this phone until something is written, so a page opened by mistake leaves nothing behind */
  const n = { id: uuid(), title: '', body: '', updated_by: state.me.id, updated_by_name: state.me.name, created_at: nowISO(), updated_at: nowISO(), local: true };
  state.notes.set(n.id, n);
  fresh = n.id;
  location.hash = '#/note/' + n.id;
}

/* ---------- profile page ---------- */
function renderProfile() {
  const el = $('#view-profile');
  const cloud = isCloud(), u = state.user;
  const count = (kind, ss) => [...state.items[kind].values()].filter(m => ss.includes(m.status)).length;
  const since = u && u.created_at ? new Date(u.created_at).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : null;
  const pending = u && u.new_email ? `Waiting for you to confirm ${u.new_email}. Check that inbox for the link.` : '';
  const pref = modePref();

  el.innerHTML = `
    <div class="profile">
      ${back()}
      <div class="couple" data-art="plain" role="img" aria-label="A lime and a clementine holding hands"></div>
      <div class="member">
        <div class="l">${sealHtml(state.me.id, state.me.name)}</div>
        <div class="r">
          <div class="label">Admit two · Member</div>
          <h1 class="name">${esc(state.me.name)}</h1>
          <div class="since">${since ? 'Member since ' + esc(since) : 'Saved in this browser only'}</div>
          <div class="stats label"><span><b>${count('film', ['watched'])}</b>Films</span><span><b>${count('show', ['watching', 'watched'])}</b>Shows</span><span><b>${count('book', ['reading', 'read'])}</b>Books</span></div>
        </div>
      </div>

      ${cloud && !state.missing.has('profiles') ? `
      <section class="form-section">
        <div class="section-h label">You are</div>
        <div class="faces" role="group" aria-label="You are">
          ${['lime', 'clementine'].map(f => `<button type="button" data-face="${f}" aria-pressed="${faceOf(state.me.id) === f}" class="${faceOf(state.me.id) === f ? 'on' : ''}">${faceImg(f)}<span class="label">${FACE_NAME[f]}</span></button>`).join('')}
        </div>
      </section>` : ''}

      <section class="form-section">
        <div class="section-h label">Appearance</div>
        <div class="seg label" role="group" aria-label="Appearance">
          <button type="button" data-mode="auto" aria-pressed="${pref === 'auto'}" class="${pref === 'auto' ? 'on' : ''}">Match phone</button>
          <button type="button" data-mode="matinee" aria-pressed="${pref === 'matinee'}" class="${pref === 'matinee' ? 'on' : ''}">Matinee</button>
          <button type="button" data-mode="evening" aria-pressed="${pref === 'evening'}" class="${pref === 'evening' ? 'on' : ''}">Evening show</button>
        </div>
      </section>

      <form class="form-section" id="pf-details" novalidate>
        <div class="section-h label">Your details</div>
        <label class="f" for="pf-name"><span class="label">Display name</span><input id="pf-name" maxlength="40" autocomplete="nickname"><span class="hint">Shown above your reviews.</span></label>
        ${cloud ? `<label class="f" for="pf-email"><span class="label">Email</span><input id="pf-email" type="email" autocomplete="email">${pending ? `<span class="hint">${esc(pending)}</span>` : ''}</label>` : ''}
        <div class="form-actions"><span class="form-msg" id="pf-details-msg" role="status"></span><button class="primary">Save details</button></div>
      </form>

      ${cloud ? `
      <form class="form-section" id="pf-pass" novalidate>
        <div class="section-h label">Password</div>
        <label class="f" for="pf-p1"><span class="label">New password</span><input id="pf-p1" type="password" autocomplete="new-password" placeholder="At least 6 characters"></label>
        <label class="f" for="pf-p2"><span class="label">Confirm new password</span><input id="pf-p2" type="password" autocomplete="new-password" placeholder="Type it again"></label>
        <div class="form-actions"><span class="form-msg" id="pf-pass-msg" role="status"></span><button class="primary">Change password</button></div>
      </form>
      <div class="signout-row"><span>Signed in as ${esc(u.email)}</span><button type="button" class="text-btn label" id="pf-out">Sign out</button></div>` : ''}
    </div>`;

  $('#pf-name').value = state.me.name;
  if (cloud) $('#pf-email').value = u.email || '';

  $$('[data-face]', el).forEach(b => b.onclick = async () => {
    const pronoun = b.dataset.face === 'lime' ? 'he' : 'she';
    const me = state.people.get(state.me.id) || {};
    if (me.pronoun === pronoun) return;
    const was = me.pronoun || null;
    state.people.set(state.me.id, { ...me, name: state.me.name, pronoun });
    updateSeal(); renderProfile();
    try { await state.store.upsert('profiles', { user_id: state.me.id, name: state.me.name, pronoun, updated_at: nowISO() }, ['user_id']); }
    catch (e) { state.people.set(state.me.id, { ...me, pronoun: was }); updateSeal(); renderProfile(); toast('Could not save: ' + why(e)); }
  });
  $$('[data-mode]', el).forEach(b => b.onclick = () => {
    localSet(MODE_KEY, b.dataset.mode); applyMode();
    $$('[data-mode]', el).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
  });

  const say = (id, text, err) => { const m = $(id); m.textContent = text; m.classList.toggle('err', !!err); };

  $('#pf-details').onsubmit = async e => {
    e.preventDefault();
    const btn = e.submitter || $('#pf-details .primary');
    const name = $('#pf-name').value.trim();
    const email = cloud ? $('#pf-email').value.trim() : null;
    if (!name) return say('#pf-details-msg', 'Your name cannot be empty.', true);
    if (cloud && !/^\S+@\S+\.\S+$/.test(email)) return say('#pf-details-msg', 'That email address does not look right.', true);
    btn.disabled = true; say('#pf-details-msg', 'Saving…');
    try {
      const notes = [];
      if (name !== state.me.name) {
        await state.store.updateName(name);
        state.me.name = name;
        state.people.set(state.me.id, { name });
        for (const kind of Object.keys(KINDS)) state.revs[kind].forEach(r => { if (r.user_id === state.me.id) r.user_name = name; });
        updateSeal();
        notes.push('Name saved.');
      }
      if (cloud && email !== u.email) {
        const res = await cloudStore.updateEmail(email);
        notes.push(res === 'done' ? 'Email updated.' : `We sent a confirmation link to ${email}. Your email changes once you click it.`);
      }
      renderProfile();
      say('#pf-details-msg', notes.join(' ') || 'Nothing to change.');
    } catch (err) { say('#pf-details-msg', authError(err), true); btn.disabled = false; }
  };

  if (!cloud) return;
  $('#pf-pass').onsubmit = async e => {
    e.preventDefault();
    const btn = e.submitter || $('#pf-pass .primary');
    const p1 = $('#pf-p1').value, p2 = $('#pf-p2').value;
    if (p1.length < 6) return say('#pf-pass-msg', 'Use at least 6 characters.', true);
    if (p1 !== p2) return say('#pf-pass-msg', 'The two passwords do not match.', true);
    btn.disabled = true; say('#pf-pass-msg', 'Saving…');
    try {
      await cloudStore.updatePassword(p1);
      $('#pf-p1').value = ''; $('#pf-p2').value = '';
      say('#pf-pass-msg', 'Password changed.');
      toast('Password changed');
    } catch (err) { say('#pf-pass-msg', authError(err), true); }
    btn.disabled = false;
  };
  $('#pf-out').onclick = async () => {
    const n = outbox.mine().length;
    if (n && !(await ask('Sign out?', `${n === 1 ? 'One change' : n + ' changes'} made offline ${n === 1 ? 'has' : 'have'} not synced yet and will be lost.`, 'Sign out'))) return;
    if (n) outbox.save(outbox.all().filter(w => w.uid !== state.me.id));
    dropCache(); await sb.auth.signOut(); location.hash = ''; location.reload(); };
}

/* ---------- our faces: she drew us, a lime (him) and a clementine (her) ---------- */
const FACE = { he: 'lime', she: 'clementine' };
const FACE_NAME = { lime: 'The lime', clementine: 'The clementine' };
/* whoever hasn't picked yet is the one the other didn't pick */
function faceOf(uid) {
  if (!isCloud()) return null;
  const own = (state.people.get(uid) || {}).pronoun;
  if (own) return FACE[own];
  const taken = new Set([...state.people.entries()].filter(([id, p]) => id !== uid && p.pronoun).map(([, p]) => p.pronoun));
  return taken.size === 1 ? FACE[taken.has('he') ? 'she' : 'he'] : null;
}
const faceImg = f => `<img src="art/${f}.webp" alt="" draggable="false">`;
const sealHtml = (uid, name) => { const f = faceOf(uid); return `<span class="seal${f ? ' face' : ''}" aria-hidden="true">${f ? faceImg(f) : esc(initial(name))}</span>`; };
/* each section's pair of them, standing on the perforation */
const STAGE = { film: 'beret', show: 'shows', book: 'glasses', notes: 'notes' };
function updateSeal() {
  const b = $('#btn-me'), f = state.me && faceOf(state.me.id);
  b.innerHTML = f ? faceImg(f) : esc(initial(state.me && state.me.name));
  b.classList.toggle('face', !!f);
}

/* ---------- bulk import from the Notes app ---------- */
function openImport(kind) {
  const K = KINDS[kind];
  if (blocked(K.table)) { toast('Run supabase-v2.sql in Supabase first'); return; }
  $('#sheet').innerHTML = `<button class="x" data-close aria-label="Close">✕</button>
    <div class="imp"><h2>Import from Notes</h2>
    <p class="hint">Our ${K.what}, straight from Notes, one per line. A year in brackets helps when a title is ambiguous, like ${esc(K.example)}. Bullets, ticks and numbers are fine.</p>
    <textarea id="i-text" dir="auto" placeholder="${K.sample}"></textarea>
    <div class="row"><button class="primary" id="i-find">Find matches</button><span id="i-prog" class="prog"></span></div>
    <div id="i-rows"></div>
    <div class="row" id="i-foot" hidden>
      <label class="foot-label" for="i-status"><span class="label">Add as</span><select id="i-status">${K.statuses.map(s => `<option value="${s}">${esc(K.tab[s])}</option>`).join('')}</select></label>
      <span class="sp"></span><button class="primary" id="i-add">Add selected</button></div></div>`;
  $('#modal').hidden = false; document.body.style.overflow = 'hidden';

  let rows = [];
  $('#i-find').onclick = async () => {
    const lines = $('#i-text').value.split('\n')
      .map(l => l.replace(/^\s*(?:[-*•◦▪✓✔☐☑]|\d+[.)]|\[[ xX]?\])\s*/, '').trim()).filter(Boolean).slice(0, 300);
    if (!lines.length) return;
    $('#i-find').disabled = true; rows = [];
    let done = 0, i = 0;
    const work = async () => {
      while (i < lines.length) {
        const idx = i++, line = lines[idx];
        const ym = line.match(/\((\d{4})\)\s*$/);
        const title = line.replace(/\(\d{4}\)\s*$/, '').trim();
        try { rows[idx] = { line, results: (await SEARCH[kind](title, ym && ym[1])).slice(0, 5), pick: 0 }; }
        catch (e) { rows[idx] = { line, results: [], pick: -1, err: e.message }; }
        if (!rows[idx].results.length) rows[idx].pick = -1;
        $('#i-prog').textContent = `Matching ${++done} of ${lines.length}…`;
      }
    };
    await Promise.all([work(), work(), work()]);
    $('#i-prog').textContent = `${lines.length} matched. Check the picks, then add.`;
    $('#i-find').disabled = false;
    drawRows();
  };
  const drawRows = () => {
    $('#i-rows').innerHTML = rows.map((r, n) => {
      const sel = r.results[r.pick];
      const have = sel && state.items[kind].has(sel.id);
      const img = sel && sel.thumb ? `<img alt="" src="${esc(sel.thumb)}">` : '<div class="ph"></div>';
      const opts = r.results.map((x, k) => `<option value="${k}" ${k === r.pick ? 'selected' : ''}>${esc(x.title)}${kind === 'book' && x.sub ? ' — ' + esc(x.sub) : ''} (${esc(x.year)})</option>`).join('')
        + `<option value="-1" ${r.pick === -1 ? 'selected' : ''}>Skip this one</option>`;
      return `<div class="mrow">${img}<div class="info"><span class="line">${esc(r.line)}${have ? ' · already on your list' : ''}${r.err ? ' · ' + esc(r.err) : ''}</span>
        <select data-row="${n}" aria-label="Match for ${esc(r.line)}">${opts}</select></div></div>`;
    }).join('');
    $('#i-foot').hidden = !rows.length;
  };
  $('#i-rows').onchange = e => {
    const n = e.target.dataset.row; if (n == null) return;
    rows[n].pick = Number(e.target.value); drawRows();
  };
  $('#i-add').onclick = async () => {
    const status = $('#i-status').value;
    const todo = rows.filter(r => r.pick >= 0 && r.results[r.pick] && !state.items[kind].has(r.results[r.pick].id));
    if (!todo.length) { toast('Kollo 3andena already'); return; }
    $('#i-add').disabled = true; let n = 0, fail = 0;
    for (const r of todo) {
      const pick = r.results[r.pick];
      if (state.items[kind].has(pick.id)) continue;
      $('#i-prog').textContent = `Adding ${++n} of ${todo.length}…`;
      try {
        const details = await DETAILS[kind](pick.id, pick.doc);
        const it = { kind, id: pick.id, status, details, date: null, created_at: new Date(Date.now() + n).toISOString(), season: null, episode: null };
        await state.store.upsert(K.table, toRow(kind, it), [K.key]); state.items[kind].set(pick.id, it);
      } catch (e) { fail++; }
    }
    computeTickets();
    followTab(kind, status);
    closeModal();
    if (state.route.v !== 'list' || state.section !== kind) location.hash = K.list; else render({ animate: true });
    toast(`Zawedna ${plural(n - fail, K.one, K.many)}` + (fail ? ` (${fail} failed)` : ''));
  };
}
function closeModal() {
  const m = $('#modal'); if (m.hidden || m.classList.contains('out')) return;
  m.classList.add('out'); document.body.style.overflow = '';
  setTimeout(() => { m.hidden = true; m.classList.remove('out'); }, calm() ? 0 : 200);
}

/* ---------- sign in (shared mode only) ---------- */
/* Supabase's own wording, said plainly */
function authError(e) {
  const m = String((e && e.message) || e || '');
  if (/invalid login credentials/i.test(m)) return 'Wrong email or password.';
  if (/already registered|already exists/i.test(m)) return 'There is already an account with this email. Sign in instead.';
  if (/signups? not allowed|signup.*disabled/i.test(m)) return 'New accounts are closed. Ask the other one of you to open sign-ups in Supabase.';
  if (/password should be at least|weak password/i.test(m)) return 'Use a password of at least 6 characters.';
  if (/email not confirmed/i.test(m)) return 'Confirm your email first: the link is in your inbox.';
  if (/rate limit|too many/i.test(m)) return 'Too many tries. Wait a minute, then try again.';
  if (/unable to validate email|invalid.*email/i.test(m)) return 'That email address does not look right.';
  if (netErr(e)) return 'No connection. Check your internet, then try again.';
  return m;
}
function showAuth() {
  return new Promise(resolve => {
    const box = $('#auth'); box.hidden = false;
    let signup = false;
    const draw = (msg = '', ok = false) => {
      /* what you typed stays put; only a wrong password is cleared so you can try again */
      const keep = { email: $('#a-email') ? $('#a-email').value : '', name: $('#a-name') ? $('#a-name').value : '', pass: $('#a-pass') && !/^Wrong email/.test(msg) ? $('#a-pass').value : '' };
      box.innerHTML = `<form class="auth" novalidate>
        <div class="face-top"><div class="couple" data-art="plain" role="img" aria-label="A lime and a clementine holding hands"></div><span class="label admit">Admit two</span><span class="num">22.2.22</span>
          <span class="sub">${signup ? 'Make your ticket. One account each.' : 'Our diary of films, shows and books.'}</span></div>
        <div class="face-bottom">
          ${signup ? '<label class="f" for="a-name"><span class="label">Your name</span><input id="a-name" autocomplete="nickname" maxlength="40" placeholder="Shown on your reviews"></label>' : ''}
          <label class="f" for="a-email"><span class="label">Email</span><input id="a-email" type="email" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false"></label>
          <label class="f" for="a-pass"><span class="label">Password</span><input id="a-pass" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" placeholder="${signup ? 'At least 6 characters' : ''}"></label>
          ${signup ? '' : '<div class="forgot-row"><button type="button" class="text-btn label" id="a-forgot">Forgot password?</button></div>'}
          <div class="msg${ok ? ' ok' : ''}" role="alert">${esc(msg)}</div>
          <button class="primary">${signup ? 'Create account' : 'Sign in'}</button>
          <div class="sw">${signup ? 'Already have an account? <button type="button" id="a-sw">Sign in</button>' : 'First time here? <button type="button" id="a-sw">Create an account</button>'}</div>
        </div></form>`;
      $('#a-email').value = keep.email;
      if ($('#a-name')) $('#a-name').value = keep.name;
      $('#a-pass').value = keep.pass;
      $('#a-sw').onclick = () => { signup = !signup; draw(); };
      const forgot = $('#a-forgot');
      if (forgot) forgot.onclick = async () => {
        const email = $('#a-email').value.trim();
        if (!/^\S+@\S+\.\S+$/.test(email)) { draw('Type your email above first, then tap Forgot password.'); $('#a-email').focus(); return; }
        forgot.disabled = true;
        let error = null;
        try { ({ error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname })); } catch (err) { error = err; }
        if (error) return draw(authError(error));
        draw(`If there is an account for ${email}, a link to pick a new password is on its way. Open it on this phone.`, true);
      };
      $('.auth').onsubmit = async e => {
        e.preventDefault();
        const email = $('#a-email').value.trim(), password = $('#a-pass').value;
        if (signup && !$('#a-name').value.trim()) return draw('Add your name so your reviews show who wrote them.');
        if (!email || !password) return draw('Enter your email and password.');
        const btn = $('.auth .primary'); btn.disabled = true;
        let res;
        try {
          res = signup
            ? await sb.auth.signUp({ email, password, options: { data: { name: $('#a-name').value.trim() } } })
            : await sb.auth.signInWithPassword({ email, password });
        } catch (err) { return draw(authError(err)); }
        if (res.error) return draw(authError(res.error));
        if (!res.data.session) return draw('Account created. Confirm it from the email we sent, then sign in.', true);
        cloudStore.setUser(res.data.session.user);
        box.hidden = true; resolve();
      };
    };
    draw();
  });
}

/* ---------- boot ---------- */
function wire() {
  $('#q').addEventListener('input', onSearch);
  /* arrows walk the results, Enter takes the first action of the highlighted one, Escape clears */
  $('#q').addEventListener('keydown', e => {
    const box = $('#results'), rows = box.hidden ? [] : $$('.res', box);
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && rows.length) {
      e.preventDefault();
      const i = rows.findIndex(x => x.classList.contains('active'));
      const n = e.key === 'ArrowDown' ? (i + 1) % rows.length : (i <= 0 ? rows.length - 1 : i - 1);
      rows.forEach((x, k) => x.classList.toggle('active', k === n));
      rows[n].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      const row = rows.find(x => x.classList.contains('active')) || (rows.length === 1 ? rows[0] : null);
      if (row) { e.preventDefault(); (row.matches('[data-open]') ? row : $('button', row)).click(); }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if ($('#q').value) { $('#q').value = ''; onSearch(); } else $('#q').blur();
      box.hidden = true;
    }
  });
  $('#q-clear').onclick = () => { $('#q').value = ''; onSearch(); $('#results').hidden = true; $('#q').focus(); };
  document.addEventListener('load', e => { const t = e.target; if (t && t.tagName === 'IMG' && t.closest('.art')) { t.classList.add('ok'); seenImg.add(t.getAttribute('src')); } }, true);
  $('#q').addEventListener('focus', () => { if (state.section !== 'notes' && $('#results').innerHTML && $('#q').value.trim().length > 1) $('#results').hidden = false; });
  document.addEventListener('click', e => {
    if (!e.target.closest('.searchbox')) $('#results').hidden = true;
    const add = e.target.closest('[data-add]');
    if (add) { addItem(add.dataset.kind, add.dataset.add, add.dataset.st); $('#results').hidden = true; $('#q').value = ''; $('#q-clear').hidden = true; return; }
    const card = e.target.closest('a.ticket');
    if (card && !e.metaKey && !e.ctrlKey && !e.shiftKey) setMorph($('.art', card));
    const open = e.target.closest('[data-open]');
    if (open) { $('#results').hidden = true; $('#q').value = ''; $('#q-clear').hidden = true; location.hash = `#/${open.dataset.kind}/${encodeURIComponent(open.dataset.open)}`; return; }
    if (e.target.closest('[data-back]')) { goBack(); return; }
    const tab = e.target.closest('#tabs [data-tab]');
    if (tab) {
      const kind = state.section;
      if (state.tab[kind] !== tab.dataset.tab) { state.tab[kind] = tab.dataset.tab; localSet(tabKey(kind), tab.dataset.tab); render({ animate: true, tabMoved: true }); }
      return;
    }
    if (e.target.closest('[data-act="note"]')) { newNote(); return; }
    if (e.target.closest('[data-close]') || e.target.id === 'modal') closeModal();
  });
  document.addEventListener('error', e => { const t = e.target; if (t && t.tagName === 'IMG' && t.closest('.art')) t.remove(); }, true);
  document.addEventListener('keydown', e => {
    const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
    if (e.key === '/' && !inField && !e.metaKey && !e.ctrlKey && $('#modal').hidden && !$('.ask-ov') && !$('.searchbox').hidden) { e.preventDefault(); $('#q').focus(); return; }
    if (e.key !== 'Escape') return;
    if (!$('#modal').hidden) closeModal(); else $('#results').hidden = true;
  });
  $('#sort').onchange = e => { state.sort = e.target.value; render(); };
  $('#btn-import').onclick = () => { if (KINDS[state.section]) openImport(state.section); };
  window.addEventListener('hashchange', navigate);
  /* catch up with the other phone: when you come back to the app, when the connection returns, and every minute while it is open */
  const catchUp = () => { if (isCloud() && $('#modal').hidden && !document.hidden) refresh().catch(offline); };
  window.addEventListener('focus', catchUp);
  window.addEventListener('online', catchUp);
  setInterval(catchUp, 60000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushNote(); else catchUp(); });
  window.addEventListener('pagehide', () => flushNote());
  document.addEventListener('focusout', () => setTimeout(() => {
    if (state.noteStale && state.route && state.route.v === 'note' && !noteDraft && !typing()) renderNote();
  }, 60));
}

async function boot() {
  applyMode();
  wire();
  const banner = $('#banner');
  const useCloud = C.SUPABASE_URL && C.SUPABASE_ANON_KEY && window.supabase;
  try {
    if (useCloud) {
      state.store = cloudStore;
      if (!(await cloudStore.init())) await showAuth();
    } else {
      state.store = localStore; await localStore.init();
      banner.hidden = false;
      banner.textContent = 'Saving in this browser only. Add your Supabase details to config.js to share the list between your phones.';
    }
    if (!C.TMDB_KEY) { banner.hidden = false; banner.textContent = 'Film and show search is off: add your free TMDB key to config.js (see README).'; }
    updateSeal();
    const cached = isCloud() ? readCache() : null;
    if (isCloud()) listen();
    if (cached) { const T = overlay(cached.T); state.sig = JSON.stringify(T); apply(T); route(); }
    else skeleton();
    await refresh();
  } catch (e) {
    if (state.route) offline(e);
    else { banner.hidden = false; banner.textContent = netErr(e) ? 'Could not reach the server. Check your connection, then open the app again.' : 'Something went wrong loading your list: ' + (e.message || e); }
  }
  if (!state.route) route();
  if (state.recovery) recover();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
function recover() {
  state.recovery = false;
  location.hash = '#/profile';
  setTimeout(() => { const f = $('#pf-p1'); if (f) { f.scrollIntoView({ block: 'center' }); f.focus(); } toast('Pick a new password below'); }, 350);
}
function offline() {
  const banner = $('#banner');
  banner.dataset.kind = 'offline'; banner.hidden = false;
  const n = outbox.mine().length;
  const waiting = n ? ` ${n === 1 ? 'One change is' : n + ' changes are'} saved on this phone and will sync when you are back.` : ' Anything you change is kept on this phone and syncs when you are back.';
  banner.textContent = (navigator.onLine === false ? 'Offline.' : 'Could not reach the server.') + waiting;
}
boot();
})();
