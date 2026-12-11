/* 22.2.22 — a shared diary for two: films, shows, books and a kashkool of notes. No build step, no framework.
   Words: Franco-Egyptian where it makes the app feel like ours, English where a precise word matters (settings, errors).
   Lines that talk to one of you come in he/she forms; "we" lines need none. */
(() => {
const C = window.CONFIG || {};
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
    tab: { watched: 'Etfaragna', watchlist: 'Hanetfarag' },
    name: 'Aflam', search: 'hanetfarag 3ala eh?', one: 'film', many: 'aflam', the: 'el film', what: 'films',
    doneOn: 'Etfaragna yom', sortDone: 'Date seen', example: 'Crash (2004)', sample: 'Interstellar&#10;Parasite (2019)&#10;The Notebook',
    empty: {
      watched: ['Lessa ma etfaragnash 3ala 7aga', 'Dawwaro fo2 3ala film, aw hato el list men el Notes.'],
      watchlist: ['El list fadya', 'Dawwaro fo2 3ala film w 7otooh hena.'],
    },
  },
  show: {
    list: '#/shows', table: 'shows', rtable: 'show_reviews', key: 'tmdb_id', num: true, dateCol: 'finished_on',
    statuses: ['watching', 'watched', 'watchlist'], done: 'watched', adds: ['watching', 'watchlist'],
    tab: { watching: 'Bnetfarag', watched: '5alasnah', watchlist: 'Hanetfarag' },
    name: 'Mosalsalat', search: 'hanetfarag 3ala mosalsal eh?', one: 'mosalsal', many: 'mosalsalat', the: 'el mosalsal', what: 'shows',
    doneOn: '5alasnah yom', sortDone: 'Date finished', example: 'The Office (2005)', sample: 'Breaking Bad&#10;The Office (2005)&#10;Fleabag',
    empty: {
      watching: ['Mafeesh mosalsal shaghal', 'Dawwaro fo2 3ala mosalsal w ebda2o.'],
      watched: ['Lessa ma 5alasnash 7aga', 'Awel ma ne5alas mosalsal hayzhar hena.'],
      watchlist: ['El list fadya', 'Dawwaro fo2 3ala mosalsal w 7otooh hena.'],
    },
  },
  book: {
    list: '#/books', table: 'books', rtable: 'book_reviews', key: 'book_id', num: false, dateCol: 'finished_on',
    statuses: ['reading', 'read', 'toread'], done: 'read', adds: ['reading', 'toread'],
    tab: { reading: 'Bne2ra', read: '2areenah', toread: 'Hane2rah' },
    name: 'Kotob', search: 'hane2ra eh?', one: 'ketab', many: 'kotob', the: 'el ketab', what: 'books',
    doneOn: '2areenah yom', sortDone: 'Date finished', example: 'Normal People (2018)', sample: 'Normal People&#10;The Secret History (1992)&#10;Palace Walk',
    empty: {
      reading: ['Ma7adesh bye2ra 7aga', 'Dawwaro fo2 3ala ketab w ebda2o.'],
      read: ['Lessa ma 2arenash 7aga', 'Awel ma ne5alas ketab hayzhar hena.'],
      toread: ['El raff fady', 'Dawwaro fo2 3ala ketab w 7otooh hena.'],
    },
  },
};
const SETUP = '<strong>Khatwa wa7da kaman</strong>Mosalsalat, kotob and the kashkool need one more step: open Supabase, go to SQL Editor, paste <b>supabase-v2.sql</b> from the repo and press Run. Then refresh this page.';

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

/* ---------- he / she ---------- */
const gx = (p, he, she, other = he) => p === 'he' ? he : p === 'she' ? she : other;
const pronounOf = id => id === state.me.id ? state.me.pronoun : (state.people.get(id) || {}).pronoun;
function partner() {
  for (const [id, p] of state.people) if (id !== state.me.id && p.name) return { id, ...p };
  return null;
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
    const subjects = (w.subjects || doc.subject || []).filter(x => !/[:=]/.test(x) && x.length < 28).slice(0, 3).map(x => x[0].toUpperCase() + x.slice(1));
    return {
      id, title: w.title || doc.title || 'Untitled', year: String(doc.first_publish_year || ''),
      authors: (doc.author_name || []).slice(0, 3), cover: (w.covers || []).find(c => c > 0) || doc.cover_i || null,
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
  data: { movies: [], reviews: [], me_name: null, me_pronoun: null },
  async init() {
    try { this.data = { ...this.data, ...(JSON.parse(localStorage.getItem(LS)) || {}) }; } catch (e) { /* first run */ }
    state.me = { id: 'me', name: this.data.me_name || 'You', pronoun: this.data.me_pronoun || null };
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
  async setPronoun(p) { this.data.me_pronoun = p; this.persist(); },
};

/* ---------- storage: Supabase (shared) ---------- */
let sb = null;
const cloudStore = {
  kind: 'cloud',
  async init() {
    sb = supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);
    const { data } = await sb.auth.getSession();
    if (!data.session) return false;
    this.setUser(data.session.user);
    return true;
  },
  setUser(u) {
    state.user = u;
    const md = u.user_metadata || {};
    state.me = { id: u.id, name: md.name || (u.email || 'me').split('@')[0], pronoun: md.pronoun || null };
  },
  async select(table) {
    const { data, error } = await sb.from(table).select('*');
    if (error) throw error;
    return data;
  },
  async upsert(table, row, keys) {
    const { error } = await sb.from(table).upsert(row, { onConflict: keys.join(',') });
    if (error) throw error;
  },
  async remove(table, match) {
    const { error } = await sb.from(table).delete().match(match);
    if (error) throw error;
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
    if (!state.missing.has('profiles')) await this.upsert('profiles', { user_id: state.me.id, name, pronoun: state.me.pronoun, updated_at: nowISO() }, ['user_id']);
  },
  async setPronoun(p) {
    const { data, error } = await sb.auth.updateUser({ data: { pronoun: p } });
    if (error) throw error;
    state.user = data.user;
    if (!state.missing.has('profiles')) await this.upsert('profiles', { user_id: state.me.id, name: state.me.name, pronoun: p, updated_at: nowISO() }, ['user_id']);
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
let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 2600);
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
  return sameDay ? `enaharda ${time}` : `${t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${time}`;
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
/* the title sits underneath every poster, so a slow or missing image still reads like a cover */
function artBox(kind, d, size, alt = '') {
  const src = art(kind, d, size);
  const by = kind === 'book' && (d.authors || [])[0] ? `<small>${esc(d.authors[0])}</small>` : '';
  return `<div class="art"><span class="ph-t">${esc(d.title)}${by}</span>${src ? `<img ${size === 'card' ? 'loading="lazy" ' : ''}alt="${esc(alt)}" src="${esc(src)}">` : ''}</div>`;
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
async function refresh() {
  const got = await Promise.all(TABLES.map(t => state.store.select(t).then(rows => [t, rows || []], err => {
    if (t === 'movies' || t === 'reviews' || !isMissing(err)) throw err;
    return [t, null];
  })));
  const T = Object.fromEntries(got);
  state.missing = new Set(got.filter(([, rows]) => rows === null).map(([t]) => t));
  for (const [kind, K] of Object.entries(KINDS)) {
    state.items[kind] = new Map((T[K.table] || []).map(r => { const it = fromRow(kind, r); return [it.id, it]; }));
    state.revs[kind] = (T[K.rtable] || []).map(r => revFrom(kind, r));
  }
  state.notes = new Map((T.notes || []).map(n => [n.id, { ...n, title: n.title || '', body: n.body || '' }]));

  state.people = new Map();
  for (const kind of Object.keys(KINDS)) for (const r of state.revs[kind]) if (r.user_name && !state.people.has(r.user_id)) state.people.set(r.user_id, { name: r.user_name, pronoun: null });
  for (const p of T.profiles || []) state.people.set(p.user_id, { name: p.name || (state.people.get(p.user_id) || {}).name || '', pronoun: p.pronoun || null });
  const mineP = (T.profiles || []).find(p => p.user_id === state.me.id);
  if (!state.me.pronoun && mineP && mineP.pronoun) state.me.pronoun = mineP.pronoun;
  state.people.set(state.me.id, { name: state.me.name, pronoun: state.me.pronoun });
  if (isCloud() && !state.missing.has('profiles') && (!mineP || mineP.name !== state.me.name || (mineP.pronoun || null) !== (state.me.pronoun || null))) {
    state.store.upsert('profiles', { user_id: state.me.id, name: state.me.name, pronoun: state.me.pronoun, updated_at: nowISO() }, ['user_id']).catch(() => {});
  }
  computeTickets();
  paint();
}
function paint() {
  const r = state.route; if (!r) return;
  updateAsk();
  if (r.v === 'list') render();
  else if (r.v === 'item' && !state.dirty) renderItem();
  else if (r.v === 'notes') renderNotes();
  else if (r.v === 'note' && !state.dirty) renderNote();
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
  updateAsk();
  $('#results').hidden = true;
  for (const [v, sel] of Object.entries(VIEWS)) $(sel).hidden = v !== r.v;
  const returning = prev && (prev.v === 'item' || prev.v === 'note' || prev.v === 'profile') && prevSection === state.section;
  if (r.v === 'list') { render({ animate: !prev || prevSection !== state.section }); window.scrollTo(0, returning ? state.scroll[r.kind] || 0 : 0); }
  else if (r.v === 'notes') { renderNotes(); window.scrollTo(0, returning ? state.scroll.notes || 0 : 0); }
  else {
    if (r.v === 'item') renderItem(); else if (r.v === 'note') renderNote(); else renderProfile();
    window.scrollTo(0, 0);
  }
}
function goBack() {
  if (state.navigated) { history.back(); return; }
  const r = state.route;
  location.hash = r.v === 'note' ? '#/notes' : r.kind ? KINDS[r.kind].list : state.section === 'notes' ? '#/notes' : KINDS[state.section].list;
}
const back = (text = '← El list') => `<button class="back label" data-back>${text}</button>`;

/* the masthead follows the section you are in */
function chrome() {
  const sec = state.section, media = sec !== 'notes';
  $$('.sections a').forEach(a => {
    const on = a.dataset.sec === sec;
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  if (state.chromeFor === sec) return;
  state.chromeFor = sec;
  searchSeq++;
  const q = $('#q');
  q.value = ''; state.noteFilter = '';
  q.placeholder = media ? KINDS[sec].search : 'Bendawar fel kashkool…';
  $('#btn-import').classList.toggle('ghost', !media);
  $('#btn-import').tabIndex = media ? 0 : -1;
  $('#btn-import').setAttribute('aria-hidden', String(!media));
  state.filter = ''; $('#filter').value = '';
  if (media) $('#sort option[value="watched"]').textContent = KINDS[sec].sortDone;
}

/* ---------- pronoun ask (once) ---------- */
function updateAsk() {
  const box = $('#ask');
  const show = state.me && !state.me.pronoun && state.route && state.route.v !== 'profile';
  box.hidden = !show;
  if (show && !box.innerHTML) box.innerHTML = `<span class="q">Nkalmak walla nkalmek?</span>
    <button type="button" class="secondary" data-pron="he">Nkalmak · he</button>
    <button type="button" class="secondary" data-pron="she">Nkalmek · she</button>`;
}
async function setPronoun(p) {
  try {
    await state.store.setPronoun(p);
    state.me.pronoun = p;
    state.people.set(state.me.id, { name: state.me.name, pronoun: p });
    updateAsk();
    toast(gx(p, 'Tamam, hankalmak keda', 'Tamam, hankalmek keda'));
    if (state.route.v === 'profile') renderProfile(); else paint();
  } catch (e) { toast('Could not save: ' + (e.message || e)); }
}

/* ---------- list ---------- */
const hay = it => { const d = it.details; return [d.title, d.year, ...(d.director || []), ...(d.cast || []), ...(d.genres || []), ...(d.creators || []), d.network, ...(d.authors || [])].filter(Boolean).join(' ').toLowerCase(); };
function render(opts = {}) {
  const kind = KINDS[state.section] ? state.section : 'film', K = KINDS[kind];
  const all = [...state.items[kind].values()];
  const tabs = $('#tabs');
  tabs.className = 'tabs' + (K.statuses.length > 2 ? ' three' : '');
  tabs.innerHTML = K.statuses.map(s => `<button class="tab${s === state.tab[kind] ? ' on' : ''}" data-tab="${s}" aria-pressed="${s === state.tab[kind]}">${esc(K.tab[s])}<sup>${all.filter(m => m.status === s).length}</sup></button>`).join('');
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

  const empty = $('#empty');
  empty.hidden = list.length > 0;
  if (list.length) return;
  if (blocked(K.table)) { empty.innerHTML = SETUP; return; }
  const [title, line] = K.empty[state.tab[kind]];
  empty.innerHTML = f
    ? `<strong>Mafeesh 7aga keda</strong>Mafeesh 7aga hena feha “${esc(state.filter.trim())}”.`
    : `<strong>${esc(title)}</strong>${esc(line)}`;
}

function metaLine(it) {
  const d = it.details;
  if (it.kind === 'show') return [years(d), (d.creators || [])[0] || d.network].filter(Boolean).join(' · ');
  if (it.kind === 'book') return [(d.authors || [])[0], d.year].filter(Boolean).join(' · ');
  return [d.year, (d.director || [])[0]].filter(Boolean).join(' · ');
}
function stubRight(it) {
  if (it.status === 'watchlist' || it.status === 'toread') return '<span class="waiting">Lessa</span>';
  if (it.kind === 'show' && it.status === 'watching') return `<span class="waiting">${it.season != null ? `S${it.season} · E${it.episode}` : 'Lessa'}</span>`;
  if (it.kind === 'book' && it.status === 'reading') { const p = pct(it, myRev(it)); return p != null ? `<span class="waiting">${p}%</span>` : '<span></span>'; }
  const avg = avgFor(it.kind, it.id);
  return avg != null ? starsEl(avg) : '<span>Bala negoom</span>';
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
      <h3 class="title">${esc(d.title)}</h3>
      <div class="meta">${esc(metaLine(it))}</div>
      ${marks.length ? `<div class="mini-marks">${marks.map(m => `<span class="mm" title="${esc(m.name)}: ${m.p}%"><b>${esc(initial(m.name))}</b><i><s style="width:${m.p}%"></s></i></span>`).join('')}</div>` : ''}
    </div></a>`;
}

/* ---------- add / search ---------- */
let lastResults = new Map();
async function addItem(kind, id, status, doc) {
  const K = KINDS[kind];
  if (state.items[kind].has(id)) { location.hash = itemHref(state.items[kind].get(id)); return; }
  if (blocked(K.table)) { toast('Run supabase-v2.sql in Supabase first'); return; }
  toast('Sanya…');
  try {
    const details = await DETAILS[kind](id, doc || (lastResults.get(id) || {}).doc);
    const it = { kind, id, status, details, date: status === K.done ? today() : null, created_at: nowISO(), season: null, episode: null };
    await state.store.upsert(K.table, toRow(kind, it), [K.key]);
    state.items[kind].set(id, it);
    computeTickets();
    followTab(kind, status);
    if (state.route.v !== 'list' || state.section !== kind) location.hash = K.list; else render();
    toast(`${details.title} 3andena dlwa2ty`);
  } catch (e) { toast('Could not add: ' + (e.message || e)); }
}

let searchT, searchSeq = 0;
function onSearch() {
  clearTimeout(searchT);
  const q = $('#q').value.trim();
  const box = $('#results');
  if (state.section === 'notes') {
    state.noteFilter = q;
    if (state.route.v !== 'notes') location.hash = '#/notes'; else renderNotes();
    return;
  }
  const kind = state.section, K = KINDS[kind];
  if (q.length < 2) { box.hidden = true; searchSeq++; return; }
  searchT = setTimeout(async () => {
    const seq = ++searchSeq;
    box.hidden = false; box.innerHTML = '<div class="res-note">Bendawar…</div>';
    try {
      const rs = (await SEARCH[kind](q)).slice(0, 8);
      if (seq !== searchSeq) return;
      lastResults = new Map(rs.map(r => [r.id, r]));
      if (!rs.length) { box.innerHTML = '<div class="res-note">Mala2nash 7aga. Garrabo spelling tany, aw zawdo el sana.</div>'; return; }
      box.innerHTML = rs.map(r => {
        const img = r.thumb ? `<img alt="" src="${esc(r.thumb)}">` : '<div class="ph"></div>';
        const acts = state.items[kind].has(r.id)
          ? `<button class="secondary" data-open="${esc(r.id)}" data-kind="${kind}">3andena ✓</button>`
          : K.adds.map((s, i) => `<button class="${i ? 'secondary' : 'primary'}" data-add="${esc(r.id)}" data-kind="${kind}" data-st="${s}">+ ${esc(K.tab[s])}</button>`).join('');
        return `<div class="res">${img}<div class="info"><div class="t">${esc(r.title)}<span class="y">${esc(r.year)}</span></div><div class="o">${esc(r.sub)}</div></div><div class="acts">${acts}</div></div>`;
      }).join('');
    } catch (e) { if (seq === searchSeq) box.innerHTML = `<div class="res-note">${esc(e.message)}</div>`; }
  }, 300);
}

/* ---------- item page (film, show or book) ---------- */
function kicker(it) {
  const K = KINDS[it.kind], added = it.created_at ? ` men ${fmtLong(it.created_at)}` : '';
  if (it.status === 'watchlist') return '3al list' + added;
  if (it.status === 'toread') return '3al raff' + added;
  if (it.kind === 'film') return 'Etfaragna 3aleh sawa' + (it.date ? ` · ${fmtLong(it.date)}` : '');
  if (it.status === 'watching') return 'Bnetfarag 3aleh' + (it.season != null ? ` · wa2fen 3and S${it.season} E${it.episode}` : '');
  if (it.status === 'reading') return 'Bne2rah';
  return K.tab[it.status] + (it.date ? ` · ${fmtLong(it.date)}` : '');
}
function facts(it) {
  const d = it.details;
  if (it.kind === 'show') {
    const n = (d.seasons || []).length;
    const parts = [esc(years(d)), n ? plural(n, 'season', 'seasons') : '', d.episodes ? plural(d.episodes, 'episode', 'episodes') : '', esc(d.network)].filter(Boolean);
    return parts.join(' · ') + ((d.creators || []).length ? `<br>Created by <b>${esc(d.creators.join(', '))}</b>` : '');
  }
  if (it.kind === 'book') {
    return [(d.authors || []).length ? `by <b>${esc(d.authors[0])}</b>` : '', esc(d.year), d.pages ? `${d.pages} pages` : ''].filter(Boolean).join(' · ');
  }
  return [esc(d.year), esc(fmtRuntime(d.runtime)), (d.director || []).length ? `Directed by <b>${esc(d.director.join(', '))}</b>` : ''].filter(Boolean).join(' · ');
}
function progressRow(it) {
  const seasons = (it.details.seasons || []).length ? it.details.seasons : [{ n: it.season || 1, eps: Math.max(30, it.episode || 0) }];
  const cur = seasons.find(s => s.n === it.season);
  const sOpts = `<option value="">—</option>` + seasons.map(s => `<option value="${s.n}"${s.n === it.season ? ' selected' : ''}>Mawsem ${s.n}</option>`).join('');
  const eOpts = cur ? Array.from({ length: cur.eps }, (_, i) => `<option value="${i + 1}"${i + 1 === it.episode ? ' selected' : ''}>7al2a ${i + 1}</option>`).join('') : '<option value="">—</option>';
  return `<div class="prog">
      <span class="label">Wa2fen 3and</span>
      <div class="ep"><select id="s-season" class="sel" aria-label="Mawsem (season)">${sOpts}</select><select id="s-ep" class="sel" aria-label="7al2a (episode)"${cur ? '' : ' disabled'}>${eOpts}</select></div>
      <button type="button" class="secondary" id="s-next">${it.season == null ? 'Bada2na · 7al2a 1' : '+1 7al2a'}</button>
    </div>`;
}
function marksSection(it) {
  const mine = myRev(it) || {}, pages = it.details.pages, p = isCloud() ? partner() : null;
  const bar = v => `<div class="bar" aria-hidden="true"><i style="width:${v ?? 0}%"></i></div>`;
  const theirs = p ? revsFor('book', it.id).find(r => r.user_id === p.id) : null;
  let other = '';
  if (p) {
    const pr = p.pronoun, nm = esc(p.name);
    const line = !theirs || (theirs.page == null && !theirs.finished) ? gx(pr, `${nm} lessa ma bada2sh`, `${nm} lessa ma bada2etsh`)
      : theirs.finished ? gx(pr, `${nm} 5alaso ✓`, `${nm} 5alaseto ✓`)
      : gx(pr, `${nm} wesel l safha ${theirs.page}`, `${nm} weslet l safha ${theirs.page}`) + (pages ? ` men ${pages}` : '');
    other = `<div class="mark"><span class="seal" aria-hidden="true">${esc(initial(p.name))}</span><div class="mk"><div class="mk-line">${line}</div>${bar(pct(it, theirs))}</div></div>`;
  }
  const meLine = mine.finished ? '<span>5alasto ✓</span>'
    : `<label for="b-page">Wselt l safha</label><input id="b-page" type="number" inputmode="numeric" min="0"${pages ? ` max="${pages}"` : ''} value="${mine.page ?? ''}" placeholder="0">${pages ? `<span>men ${pages}</span>` : ''}`;
  return `<div class="section-h label">Wa2fen fen</div>
    <div class="marks">
      <div class="mark me"><span class="seal" aria-hidden="true">${esc(initial(state.me.name))}</span>
        <div class="mk"><div class="mk-line">${meLine}</div>${bar(pct(it, mine))}</div>
        <button type="button" class="text-btn label" id="b-done">${mine.finished ? 'Ta3deel' : '5alasto'}</button></div>
      ${other}
    </div>`;
}
function renderItem() {
  const { kind, id } = state.route, K = KINDS[kind], el = $('#view-film');
  const it = state.items[kind].get(id);
  if (!it) {
    el.innerHTML = `${back()}<div class="empty">${blocked(K.table) ? SETUP : '<strong>Mesh 3andena</strong>Etshal, aw el link ghalat.'}</div>`;
    return;
  }
  const d = it.details;
  const mine = myRev(it), others = revsFor(kind, id).filter(r => r.user_id !== state.me.id && hasWords(r));
  const genres = [...(d.genres || []).map(g => `<span>${esc(g)}</span>`), d.tmdb_rating ? `<span>TMDB ${esc(d.tmdb_rating)}</span>` : ''].join('');
  const p = isCloud() ? partner() : null;
  const waiting = !isCloud() || others.length ? ''
    : `<article class="review placeholder"><p>${p ? esc(gx(p.pronoun, `${p.name} lessa ma2alsh ra2yo`, `${p.name} lessa ma2aletsh ra2yaha`, `Mestanyeen ra2y ${p.name}`)) : 'Lessa mafeesh ra2y tany.'}</p></article>`;

  el.innerHTML = `${back()}
    <div class="film ${kind}">
      <div class="ticket">
        <div class="face-top">${artBox(kind, d, 'page', `${d.title} ${kind === 'book' ? 'cover' : 'poster'}`)}</div>
        <div class="face-bottom">
          <div class="toggle label n${K.statuses.length}" role="group" aria-label="Status">
            ${K.statuses.map(s => `<button data-status="${s}" class="${it.status === s ? 'on' : ''}" aria-pressed="${it.status === s}">${esc(K.tab[s])}</button>`).join('')}
          </div>
          ${kind === 'show' && it.status === 'watching' ? progressRow(it) : ''}
          ${it.status === K.done ? `<label class="field-row" for="f-date"><span class="label">${esc(K.doneOn)}</span><input type="date" id="f-date" value="${esc(it.date || '')}" max="${today()}"></label>` : ''}
          <div class="field-row"><span class="label">Tazkara</span><span class="v">${ticketLabel(it)}</span></div>
          <button class="text-btn label danger remove" id="f-del">Nesheel ${esc(K.the)}</button>
        </div>
      </div>
      <div class="film-main">
        <div class="label kicker">${esc(kicker(it))}</div>
        <h1>${esc(d.title)}</h1>
        <p class="facts">${facts(it)}</p>
        ${d.tagline ? `<p class="tagline">“${esc(d.tagline)}”</p>` : ''}
        ${genres ? `<div class="genres label">${genres}</div>` : ''}
        ${d.overview ? `<p class="overview${d.overview.length > 650 ? ' long' : ''}" id="f-over">${esc(d.overview)}</p>${d.overview.length > 650 ? '<button type="button" class="text-btn label more" id="f-more" aria-controls="f-over" aria-expanded="false">Kaman ↓</button>' : ''}` : ''}
        ${(d.cast || []).length ? `<p class="cast">Starring <b>${esc(d.cast.join(', '))}</b></p>` : ''}
        ${kind === 'book' ? marksSection(it) : ''}
        <div class="section-h label">${isCloud() ? 'Ra2yna' : 'Ra2yi'}</div>
        <div class="reviews">
          ${state.editing || !mine || !hasWords(mine) ? editorCard(it, mine) : reviewCard(it, mine, true)}
          ${others.map(r => reviewCard(it, r, false)).join('')}
          ${waiting}
        </div>
      </div>
    </div>`;

  $$('[data-status]', el).forEach(b => b.onclick = () => setStatus(it, b.dataset.status));
  const date = $('#f-date', el);
  if (date) date.onchange = () => saveItem({ ...it, date: date.value || today() }, 'Et7afaz');
  $('#f-del', el).onclick = () => removeItem(it);
  const more = $('#f-more', el);
  if (more) more.onclick = () => { $('#f-over').classList.remove('long'); more.remove(); };
  const edit = $('#r-edit', el);
  if (edit) edit.onclick = () => { state.editing = true; renderItem(); $('#r-text').focus(); };
  if ($('#r-save', el)) wireEditor(it, mine);
  if (kind === 'show' && it.status === 'watching') wireProgress(it);
  if (kind === 'book') wireMarks(it);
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
    const next = { ...cur, details };
    await state.store.upsert('shows', toRow('show', next), ['tmdb_id']);
    state.items.show.set(it.id, next);
    if (state.route.v === 'item' && state.route.id === it.id && !state.dirty) renderItem();
  } catch (e) { /* try again next time */ } finally { freshening.delete(it.id); }
}

function reviewCard(it, r, isMine) {
  const name = isMine ? state.me.name : (r.user_name || 'Them');
  const none = isMine ? 'Ekteft bel negoom.' : gx(pronounOf(r.user_id), 'Ektafa bel negoom.', 'Ektafet bel negoom.', 'Negoom bas.');
  return `<article class="review">
    <header><span class="seal" aria-hidden="true">${esc(initial(name))}</span><span class="who">${esc(name)}</span>${r.stars != null ? starsEl(r.stars) : ''}</header>
    ${r.review ? `<p>${esc(r.review)}</p>` : `<p class="none">${esc(none)}</p>`}
    <footer class="label"><span>${esc(fmtShort(r.updated_at))}</span>${isMine ? '<button class="text-btn label" id="r-edit">Ta3deel</button>' : ''}</footer>
  </article>`;
}
function editorCard(it, mine) {
  const has = mine && hasWords(mine);
  return `<article class="review" id="my-review">
    <header><span class="seal" aria-hidden="true">${esc(initial(state.me.name))}</span><span class="who">${esc(state.me.name)}</span></header>
    <div class="rate">
      <button type="button" class="rate-in" id="r-stars" role="slider" aria-label="Your rating, in half stars" aria-valuemin="0" aria-valuemax="5"></button>
      <span class="val label" id="r-val"></span>
    </div>
    <textarea id="r-text" placeholder="${esc(gx(state.me.pronoun, '2ool ra2yak bsara7a…', '2ooly ra2yek bsara7a…', 'Bsara7a…'))}">${esc((mine && mine.review) || '')}</textarea>
    <div class="editor-actions">
      <button type="button" class="text-btn label" id="r-clear">Men gheir negoom</button>
      <span>${has ? '<button type="button" class="text-btn label" id="r-cancel">Balash</button>&ensp;' : ''}<button type="button" class="primary" id="r-save">Tamam</button></span>
    </div>
  </article>`;
}
function wireEditor(it, mine) {
  let stars = mine ? mine.stars : null;
  const box = $('#r-stars');
  const draw = () => {
    box.innerHTML = starsEl(stars);
    box.setAttribute('aria-valuenow', stars ?? 0);
    box.setAttribute('aria-valuetext', stars == null ? 'Not rated' : fmtStars(stars) + ' stars');
    $('#r-val').textContent = stars == null ? 'Kam negma?' : fmtStars(stars) + ' / 5';
  };
  draw();
  box.onclick = e => {
    const r = box.firstElementChild.getBoundingClientRect();
    if (!e.clientX && !e.clientY) return;
    const x = Math.min(Math.max(e.clientX - r.left, 0), r.width);
    stars = Math.max(0.5, Math.ceil((x / r.width) * 10) / 2);
    state.dirty = true; draw();
  };
  box.onkeydown = e => {
    const step = { ArrowRight: .5, ArrowUp: .5, ArrowLeft: -.5, ArrowDown: -.5 }[e.key];
    if (step) { e.preventDefault(); stars = Math.min(5, Math.max(.5, (stars ?? 0) + step)); state.dirty = true; draw(); }
    if (e.key === 'Backspace' || e.key === 'Delete') { stars = null; state.dirty = true; draw(); }
  };
  $('#r-clear').onclick = () => { stars = null; state.dirty = true; draw(); };
  $('#r-text').oninput = () => { state.dirty = true; };
  const cancel = $('#r-cancel');
  if (cancel) cancel.onclick = () => { state.editing = false; state.dirty = false; renderItem(); };
  $('#r-save').onclick = async () => {
    const btn = $('#r-save'); btn.disabled = true;
    try {
      const rev = await saveRev(it.kind, it.id, { stars, review: $('#r-text').value.trim() || null });
      state.editing = false; state.dirty = false;
      renderItem();
      toast(hasWords(rev) ? 'Et7afaz' : 'Etmasa7');
    } catch (e) { toast('Could not save: ' + (e.message || e)); btn.disabled = false; }
  };
}
async function saveRev(kind, id, patch) {
  const K = KINDS[kind];
  const prev = state.revs[kind].find(r => r.id === id && r.user_id === state.me.id) || {};
  const rev = { stars: null, review: null, page: null, finished: false, ...prev, ...patch, id, user_id: state.me.id, user_name: state.me.name, updated_at: nowISO() };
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
    saveItem({ ...state.items.show.get(it.id), season, episode: season == null ? null : 1 }, season == null ? 'Lessa ma bada2nash' : `Wa2fen 3and S${season} · E1`);
  };
  e.onchange = () => {
    const cur = state.items.show.get(it.id);
    saveItem({ ...cur, episode: Number(e.value) }, `Wa2fen 3and S${cur.season} · E${e.value}`);
  };
  $('#s-next').onclick = () => {
    const cur = state.items.show.get(it.id), nx = nextEp(cur);
    if (nx) saveItem({ ...cur, ...nx }, `Wa2fen 3and S${nx.season} · E${nx.episode}`);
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
        if (finished) await maybeFinishBook(it.id);
        renderItem();
        toast(page == null ? 'Etmasa7' : finished ? '5alasto ✓' : `Et7afaz · safha ${page}`);
      } catch (e) { toast('Could not save: ' + (e.message || e)); }
    };
    input.onchange = commit;
    input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } };
  }
  done.onclick = async () => {
    const mine = myRev(it) || {};
    try {
      if (mine.finished) await saveRev('book', it.id, { finished: false, page: pages && mine.page >= pages ? null : mine.page });
      else {
        await saveRev('book', it.id, { finished: true, page: pages || mine.page });
        if (state.items.book.get(it.id).status === 'toread') await setStatus(state.items.book.get(it.id), 'reading', true);
        await maybeFinishBook(it.id);
      }
      state.dirty = false;
      renderItem();
      toast(mine.finished ? 'Tamam' : '5alasto ✓');
    } catch (e) { toast('Could not save: ' + (e.message || e)); }
  };
}
/* when everyone who has the book has finished it, it moves to 2areenah by itself */
async function maybeFinishBook(id) {
  const it = state.items.book.get(id);
  if (!it || it.status === 'read') return;
  const p = isCloud() ? partner() : null;
  const doneBy = uid => { const r = revsFor('book', id).find(x => x.user_id === uid); return r && r.finished; };
  if (doneBy(state.me.id) && (!p || doneBy(p.id))) await setStatus(it, 'read', true);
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
  } catch (e) { toast('Could not save: ' + (e.message || e)); }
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
  const extra = it.kind === 'book' ? 'Ra2yna w el bookmarks hayetmes7o ma3ah.' : 'Ra2yna 3aleh hayetmese7 ma3ah.';
  if (!confirm(`Nesheel ${it.details.title}? ${extra}`)) return;
  try {
    await state.store.remove(K.table, { [K.key]: keyVal(it.kind, it.id) });
    state.items[it.kind].delete(it.id);
    state.revs[it.kind] = state.revs[it.kind].filter(r => r.id !== it.id);
    computeTickets();
    state.dirty = false;
    location.hash = K.list;
    toast('Etshal');
  } catch (e) { toast('Could not remove: ' + (e.message || e)); }
}

/* ---------- the kashkool (shared notes) ---------- */
const preview = s => String(s || '').trim().slice(0, 280);
function editedLine(n) {
  if (!n.updated_at) return '';
  if (n.updated_by === state.me.id) return `3adelt feha · ${fmtWhen(n.updated_at)}`;
  const name = n.updated_by_name || 'Them';
  return `${gx(pronounOf(n.updated_by), `${name} 3adel feha`, `${name} 3adelet feha`)} · ${fmtWhen(n.updated_at)}`;
}
function renderNotes() {
  const el = $('#view-notes');
  if (blocked('notes')) { el.innerHTML = `<h1 class="sr-only">Kashkool</h1><div class="empty">${SETUP}</div>`; return; }
  const f = state.noteFilter.trim().toLowerCase();
  const all = [...state.notes.values()].sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
  const list = f ? all.filter(n => (n.title + '\n' + n.body).toLowerCase().includes(f)) : all;
  el.innerHTML = `<h1 class="sr-only">Kashkool</h1>
    <div class="programme"><div class="tabs"><span class="tab on">Kashkool<sup>${all.length}</sup></span></div>
      <button type="button" class="primary" data-act="note">+ Wara2a gdeeda</button></div>
    ${list.length ? `<div class="notes">${list.map((n, i) => `<a class="note-card" href="#/note/${esc(n.id)}" style="--i:${Math.min(i, 12)}">
        <h3${n.title.trim() ? '' : ' class="untitled"'}>${esc(n.title.trim() || 'Men gheir 3enwan')}</h3>
        <p>${esc(preview(n.body))}</p>
        <footer class="label">${esc(n.updated_by === state.me.id ? state.me.name : n.updated_by_name || '')}${n.updated_at ? ' · ' + esc(fmtShort(n.updated_at)) : ''}</footer>
      </a>`).join('')}</div>`
    : `<div class="empty">${f ? `<strong>Mafeesh 7aga keda</strong>Mafeesh wara2a feha “${esc(state.noteFilter.trim())}”.` : '<strong>El kashkool fady</strong>Lists, plans, gift ideas, anything. Yalla nekteb 7aga.'}</div>`}`;
}

let noteT = null, noteDraft = null, saving = Promise.resolve(), fresh = null;
function renderNote() {
  const el = $('#view-note'), id = state.route.id, n = state.notes.get(id);
  if (!n) {
    el.innerHTML = `<div class="note-wrap">${back('← El kashkool')}<div class="empty">${blocked('notes') ? SETUP : '<strong>Mesh mawgooda</strong>El wara2a di etshalet, aw el link ghalat.'}</div></div>`;
    return;
  }
  el.innerHTML = `<div class="note-wrap">${back('← El kashkool')}
    <article class="note-page">
      <input id="n-title" class="n-title" placeholder="3enwan" maxlength="140" aria-label="Title" autocomplete="off">
      <textarea id="n-body" placeholder="Yalla nekteb…" aria-label="Note"></textarea>
    </article>
    <div class="note-foot"><span id="n-status" class="label" role="status">${esc(editedLine(n))}</span><button type="button" class="text-btn label danger" id="n-del">Nesheel el wara2a</button></div></div>`;
  const t = $('#n-title'), b = $('#n-body');
  t.value = n.title; b.value = n.body;
  if (fresh === id) { fresh = null; t.focus(); }
  const grow = () => { b.style.height = 'auto'; b.style.height = b.scrollHeight + 'px'; };
  grow();
  const onInput = () => {
    noteDraft = { id, title: t.value, body: b.value };
    state.dirty = true;
    $('#n-status').textContent = 'Bnekteb…';
    clearTimeout(noteT); noteT = setTimeout(flushNote, 700);
  };
  t.oninput = onInput;
  b.oninput = () => { grow(); onInput(); };
  t.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); b.focus(); } };
  $('#n-del').onclick = async () => {
    if (!confirm('Nesheel el wara2a di?')) return;
    clearTimeout(noteT); noteDraft = null;
    try {
      await state.store.remove('notes', { id });
      state.notes.delete(id); state.dirty = false;
      location.hash = '#/notes';
      toast('Etshalet');
    } catch (e) { toast('Could not remove: ' + (e.message || e)); }
  };
}
function flushNote() {
  clearTimeout(noteT);
  const draft = noteDraft; if (!draft) return saving;
  noteDraft = null;
  const n = state.notes.get(draft.id); if (!n) return saving;
  const next = { ...n, title: draft.title, body: draft.body, updated_by: state.me.id, updated_by_name: state.me.name, updated_at: nowISO() };
  state.notes.set(draft.id, next);
  saving = saving.then(() => state.store.upsert('notes', next, ['id'])).then(() => {
    const here = state.route.v === 'note' && state.route.id === draft.id;
    if (here && !noteDraft) { state.dirty = false; $('#n-status').textContent = editedLine(next); }
  }, e => {
    if (!noteDraft) noteDraft = draft;
    const here = state.route.v === 'note' && state.route.id === draft.id;
    if (here) $('#n-status').textContent = 'Ma et7afazetsh, hanjarrab tany: ' + (e.message || e);
    clearTimeout(noteT); noteT = setTimeout(flushNote, 4000);
  });
  return saving;
}
function leaveNote(id) {
  const cur = noteDraft && noteDraft.id === id ? noteDraft : state.notes.get(id);
  if (cur && !cur.title.trim() && !cur.body.trim()) {
    clearTimeout(noteT); noteDraft = null;
    state.notes.delete(id);
    saving = saving.then(() => state.store.remove('notes', { id })).catch(() => {});
    return;
  }
  flushNote();
}
async function newNote() {
  if (blocked('notes')) { toast('Run supabase-v2.sql in Supabase first'); return; }
  const n = { id: uuid(), title: '', body: '', updated_by: state.me.id, updated_by_name: state.me.name, created_at: nowISO(), updated_at: nowISO() };
  try { await state.store.upsert('notes', n, ['id']); } catch (e) { toast('Could not create: ' + (e.message || e)); return; }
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
  const pref = modePref(), pr = state.me.pronoun;

  el.innerHTML = `
    <div class="profile">
      ${back()}
      <div class="member">
        <div class="l"><span class="seal" aria-hidden="true">${esc(initial(state.me.name))}</span></div>
        <div class="r">
          <div class="label">Admit two · Member</div>
          <h1 class="name">${esc(state.me.name)}</h1>
          <div class="since">${since ? 'Member since ' + esc(since) : 'Saved in this browser only'}</div>
          <div class="stats label"><span><b>${count('film', ['watched'])}</b>Aflam</span><span><b>${count('show', ['watching', 'watched'])}</b>Mosalsalat</span><span><b>${count('book', ['reading', 'read'])}</b>Kotob</span></div>
        </div>
      </div>

      <section class="form-section">
        <div class="section-h label">Appearance</div>
        <div class="seg label" role="group" aria-label="Appearance">
          <button type="button" data-mode="auto" aria-pressed="${pref === 'auto'}" class="${pref === 'auto' ? 'on' : ''}">Match phone</button>
          <button type="button" data-mode="matinee" aria-pressed="${pref === 'matinee'}" class="${pref === 'matinee' ? 'on' : ''}">Matinee</button>
          <button type="button" data-mode="evening" aria-pressed="${pref === 'evening'}" class="${pref === 'evening' ? 'on' : ''}">Evening show</button>
        </div>
      </section>

      <section class="form-section">
        <div class="section-h label">Nkalmak walla nkalmek?</div>
        <div class="seg label" role="group" aria-label="Address me as">
          <button type="button" data-pron="he" aria-pressed="${pr === 'he'}" class="${pr === 'he' ? 'on' : ''}">He · enta</button>
          <button type="button" data-pron="she" aria-pressed="${pr === 'she'}" class="${pr === 'she' ? 'on' : ''}">She · enti</button>
        </div>
        <span class="hint">Used for the Franco lines, on both your phones.</span>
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
        state.people.set(state.me.id, { name, pronoun: state.me.pronoun });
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
    } catch (err) { say('#pf-details-msg', err.message || String(err), true); btn.disabled = false; }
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
    } catch (err) { say('#pf-pass-msg', err.message || String(err), true); }
    btn.disabled = false;
  };
  $('#pf-out').onclick = async () => { await sb.auth.signOut(); location.hash = ''; location.reload(); };
}

function updateSeal() { $('#btn-me').textContent = initial(state.me && state.me.name); }

/* ---------- bulk import from the Notes app ---------- */
function openImport(kind) {
  const K = KINDS[kind];
  if (blocked(K.table)) { toast('Run supabase-v2.sql in Supabase first'); return; }
  $('#sheet').innerHTML = `<button class="x" data-close aria-label="Close">✕</button>
    <div class="imp"><h2>Men el Notes</h2>
    <p class="hint">Paste ${K.what} from your Notes, one per line. If a title is ambiguous, add the year in brackets, like ${esc(K.example)}. Bullets, ticks and numbers are ignored.</p>
    <textarea id="i-text" placeholder="${K.sample}"></textarea>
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
    if (!todo.length) { toast('Mafeesh 7aga gdeeda'); return; }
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
function closeModal() { $('#modal').hidden = true; document.body.style.overflow = ''; }

/* ---------- sign in (shared mode only) ---------- */
function showAuth() {
  return new Promise(resolve => {
    const box = $('#auth'); box.hidden = false;
    let signup = false;
    const draw = (msg = '') => {
      const email = $('#a-email') ? $('#a-email').value : '';
      box.innerHTML = `<form class="auth" novalidate>
        <div class="face-top"><span class="label admit">Admit two</span><span class="num">22.2.22</span>
          <span class="sub">${signup ? 'Make your ticket. One account each.' : 'Our diary of films, shows and books.'}</span></div>
        <div class="face-bottom">
          ${signup ? '<label class="f" for="a-name"><span class="label">Your name</span><input id="a-name" autocomplete="nickname" maxlength="40" placeholder="Shown on your reviews"></label>' : ''}
          <label class="f" for="a-email"><span class="label">Email</span><input id="a-email" type="email" autocomplete="email"></label>
          <label class="f" for="a-pass"><span class="label">Password</span><input id="a-pass" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" placeholder="${signup ? 'At least 6 characters' : ''}"></label>
          <div class="msg" role="alert">${esc(msg)}</div>
          <button class="primary">${signup ? 'Create account' : 'Sign in'}</button>
          <div class="sw">${signup ? 'Already have an account? <button type="button" id="a-sw">Sign in</button>' : 'First time here? <button type="button" id="a-sw">Create an account</button>'}</div>
        </div></form>`;
      $('#a-email').value = email;
      $('#a-sw').onclick = () => { signup = !signup; draw(); };
      $('.auth').onsubmit = async e => {
        e.preventDefault();
        const email = $('#a-email').value.trim(), password = $('#a-pass').value;
        if (signup && !$('#a-name').value.trim()) return draw('Add your name so your reviews show who wrote them.');
        if (!email || !password) return draw('Enter your email and password.');
        const btn = $('.auth .primary'); btn.disabled = true;
        const res = signup
          ? await sb.auth.signUp({ email, password, options: { data: { name: $('#a-name').value.trim() } } })
          : await sb.auth.signInWithPassword({ email, password });
        if (res.error) return draw(res.error.message);
        if (!res.data.session) return draw('Account created. Confirm it from the email we sent, then sign in.');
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
  $('#q').addEventListener('focus', () => { if (state.section !== 'notes' && $('#results').innerHTML && $('#q').value.trim().length > 1) $('#results').hidden = false; });
  document.addEventListener('click', e => {
    if (!e.target.closest('.searchbox')) $('#results').hidden = true;
    const add = e.target.closest('[data-add]');
    if (add) { addItem(add.dataset.kind, add.dataset.add, add.dataset.st); $('#results').hidden = true; $('#q').value = ''; return; }
    const open = e.target.closest('[data-open]');
    if (open) { $('#results').hidden = true; $('#q').value = ''; location.hash = `#/${open.dataset.kind}/${encodeURIComponent(open.dataset.open)}`; return; }
    if (e.target.closest('[data-back]')) { goBack(); return; }
    const tab = e.target.closest('#tabs [data-tab]');
    if (tab) {
      const kind = state.section;
      if (state.tab[kind] !== tab.dataset.tab) { state.tab[kind] = tab.dataset.tab; localSet(tabKey(kind), tab.dataset.tab); render({ animate: true }); }
      return;
    }
    const pron = e.target.closest('[data-pron]');
    if (pron) { setPronoun(pron.dataset.pron); return; }
    if (e.target.closest('[data-act="note"]')) { newNote(); return; }
    if (e.target.closest('[data-close]') || e.target.id === 'modal') closeModal();
  });
  document.addEventListener('error', e => { const t = e.target; if (t && t.tagName === 'IMG' && t.closest('.art')) t.remove(); }, true);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!$('#modal').hidden) closeModal(); else $('#results').hidden = true;
  });
  $('#filter').oninput = e => { state.filter = e.target.value; render(); };
  $('#sort').onchange = e => { state.sort = e.target.value; render(); };
  $('#btn-import').onclick = () => { if (state.section !== 'notes') openImport(state.section); };
  window.addEventListener('hashchange', () => { state.navigated = true; route(); });
  window.addEventListener('focus', () => { if (isCloud() && $('#modal').hidden) refresh().catch(() => {}); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushNote(); });
  window.addEventListener('pagehide', () => flushNote());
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
    await refresh();
  } catch (e) {
    banner.hidden = false; banner.textContent = 'Something went wrong loading your list: ' + (e.message || e);
  }
  route();
}
boot();
})();
