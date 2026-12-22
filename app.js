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
/* a full phone drops the copy of the list kept for a quick start (it comes back from the server) to make room for what matters */
function localSet(k, v) {
  try { localStorage.setItem(k, v); return true; }
  catch (e) { if (k === '2222.cache') return false; try { localStorage.removeItem('2222.cache'); localStorage.setItem(k, v); return true; } catch (e2) { return false; } }
}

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
const SETUP = '<strong>One more step</strong>Apply the database migrations in Supabase first, then refresh this page.';

const state = {
  items: { film: new Map(), show: new Map(), book: new Map() },
  revs: { film: [], show: [], book: [] },
  ticket: { film: new Map(), show: new Map(), book: new Map() },
  notes: new Map(), people: new Map(), missing: new Set(), reacts: [], replies: [], replyOpen: null, greetings: [], news: new Map(), pageSeen: null, mems: new Map(), prog: new Map(), memEdit: null, memDraft: null, places: new Map(),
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
  if (state.route && state.route.v === 'map') startMap();   /* the map's colours follow */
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
    created_at: r.created_at || null, season: r.season ?? null, episode: r.episode ?? null, added_by: r.added_by || null };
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
    review: r.review || null, page: r.page ?? null, finished: !!r.finished, updated_at: r.updated_at, season: r.season ?? null, episode: r.episode ?? null };
}
function revTo(kind, v) {
  const row = { [KINDS[kind].key]: keyVal(kind, v.id), user_id: v.user_id, user_name: v.user_name, stars: v.stars, review: v.review, updated_at: v.updated_at };
  if (kind === 'book') { row.page = v.page; row.finished = !!v.finished; }
  if (kind === 'show' && progOn()) { row.season = v.season ?? null; row.episode = v.episode ?? null; }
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
/* if the phone has no room left, the queue is held in memory until it is sent */
let heldQueue = null;
const outbox = {
  all() { if (heldQueue) return heldQueue.slice(); try { return JSON.parse(localGet(OUTBOX)) || []; } catch (e) { return []; } },
  mine() { return state.me ? this.all().filter(w => w.uid === state.me.id) : []; },
  save(q) {
    heldQueue = null;
    if (!q.length) try { localStorage.removeItem(OUTBOX); } catch (e) { /* storage blocked */ }
    else if (!localSet(OUTBOX, JSON.stringify(q))) heldQueue = q.slice();
  },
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
      try { if (!(await sendQueuedNote(w))) await cloudStore.run(w); sent++; }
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
/* a page written offline goes out merged with the page as it is saved now, so words she wrote meanwhile stay.
   true once it is saved; false to send it as it is (a page that is gone, or not a page) */
async function sendQueuedNote(w) {
  if (w.table !== 'notes' || w.op !== 'upsert' || !w.base) return false;
  for (let tries = 0; tries < 3; tries++) {
    const latest = await cloudStore.latestNote(w.row.id); if (!latest) return false;
    const m = mergeNote(w.base, w.row, latest);
    if (await cloudStore.saveNoteIf({ ...w.row, title: m.title, body: m.body }, latest.updated_at)) return true;
  }
  return false;
}
/* ---------- deletes that wait out their Undo ---------- */
/* the server hears about a delete only once Undo is gone, so Undo just puts it back on screen:
   nothing to rebuild (the database clears a review's reactions and replies with it) and no second notification */
const HOLD_MS = 6500; /* a little longer than the Undo toast */
const held = new Map();
function hold(w, after) {
  const id = uuid();
  held.set(id, { w, after, timer: setTimeout(() => sendHeld(id), HOLD_MS) });
  return id;
}
/* Undo: true if the write had not gone out yet */
function unhold(id) {
  const h = held.get(id); if (!h) return false;
  clearTimeout(h.timer); held.delete(id); return true;
}
function sendHeld(id) {
  const h = held.get(id); if (!h) return Promise.resolve();
  clearTimeout(h.timer); held.delete(id);
  const { w, after } = h;
  return (w.op === 'upsert' ? state.store.upsert(w.table, w.row, w.keys) : state.store.remove(w.table, w.match))
    .then(() => { if (after) after(); })
    .catch(e => { toast('Could not delete: ' + why(e)); refresh().catch(offline); });
}
const sendAllHeld = () => Promise.all([...held.keys()].map(sendHeld));
/* closing the app mid-Undo: the write goes in the outbox, which survives the page */
function stashHeld() {
  if (!held.size) return;
  if (!isCloud()) { sendAllHeld(); return; }
  for (const [id, h] of held) { clearTimeout(h.timer); held.delete(id); outbox.push({ ...h.w, uid: state.me.id }); }
  flushOutbox().catch(() => {});
}
window.addEventListener('pagehide', stashHeld);
document.addEventListener('visibilitychange', () => { if (document.hidden) stashHeld(); });

/* what we show includes what is still waiting to go out */
function overlay(T) {
  const q = [...outbox.mine(), ...[...held.values()].map(h => h.w)]; if (!q.length) return T;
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
/* the other phone's changes arrive the moment they happen (needs the live_sync migration); the minute-by-minute check stays as a fallback */
let liveT = null, live = null;
function listen() {
  if (live || !sb || !sb.channel) return;
  live = sb.channel('everything').on('postgres_changes', { event: '*', schema: 'public' }, () => {
    clearTimeout(liveT);
    liveT = setTimeout(() => { if ($('#modal').hidden) refresh().catch(offline); }, 350);
  }).subscribe();
}
/* a request that hangs (one bar, café Wi-Fi that never answers) gives up, so the app says it can't reach the server,
   keeps changes on the phone and tries again later, instead of waiting forever. Photos get longer. */
const NET_MS = C.NET_MS || 15000;
const patient = (url, opts = {}) => {
  if (opts.signal || !window.AbortController) return fetch(url, opts);
  /* an AbortError, so supabase-js does not retry it (the app tries again itself: every minute, on focus, when back online);
     "timed out" in its message, so the app knows it is the network (netErr) and keeps changes for later */
  const c = new AbortController(), t = setTimeout(() => c.abort(new DOMException('Request timed out', 'AbortError')), /\/storage\/v1\//.test(String(url)) ? NET_MS * 4 : NET_MS);
  return fetch(url, { ...opts, signal: c.signal }).finally(() => clearTimeout(t));
};
const keptSession = () => {
  try {
    const s = JSON.parse(localStorage.getItem(`sb-${new URL(C.SUPABASE_URL).hostname.split('.')[0]}-auth-token`));   /* supabase-js's own key */
    return s && s.refresh_token && s.user && s.user.id ? s : null;
  } catch (e) { return null; }
};
/* where the sign-in is kept: on the phone when there is room, and in memory as well, so a full phone doesn't sign you out */
const authStore = (() => {
  const memo = new Map();
  return {
    getItem: k => memo.has(k) ? memo.get(k) : localGet(k),
    /* an old sign-in left behind would be refused next time, so it goes if the new one can't be kept */
    setItem: (k, v) => { memo.set(k, v); if (!localSet(k, v)) try { localStorage.removeItem(k); } catch (e) { /* storage blocked */ } },
    removeItem: k => { memo.delete(k); try { localStorage.removeItem(k); } catch (e) { /* storage blocked */ } },
  };
})();
const cloudStore = {
  kind: 'cloud',
  async init() {
    sb = supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, { global: { fetch: patient }, auth: { storage: authStore } });
    /* the link from Forgot password signs you in; then it is time to pick a new one */
    sb.auth.onAuthStateChange(ev => {
      if (ev === 'PASSWORD_RECOVERY') { state.recovery = true; if (state.route) recover(); }
      /* the saved sign-in was refused when renewed (not just unreachable): sign in again */
      if (ev === 'SIGNED_OUT' && state.user && !state.signingOut) { dropCache(); location.reload(); }
    });
    /* the saved sign-in, straight from the phone: the app opens at once, even when it has run out and there is no
       connection to renew it. supabase-js renews it in the background, and every request waits for that. */
    const kept = keptSession();
    if (kept) { this.setUser(kept.user); sb.auth.getSession().catch(() => {}); return true; }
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
  upsert(table, row, keys, more) { return this.send({ op: 'upsert', table, row, keys, ...more }); },
  remove(table, match) { return this.send({ op: 'remove', table, match }); },
  async run(w) {
    const q = w.op === 'upsert' ? sb.from(w.table).upsert(w.row, { onConflict: w.keys.join(',') }) : sb.from(w.table).delete().match(w.match);
    const { error, status } = await q;
    /* the server busy or down for a moment (5xx, too many requests, a sign-in being renewed) is not a no:
       the change stays on this phone and goes out on the next try, like with no connection */
    if (error && (status >= 500 || status === 429 || status === 408 || status === 401)) throw new Error(`network: the server could not take it just now (${status})`);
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
  /* saves a page only if nobody saved it since it was read (its updated_at then): true when saved, false when someone was first */
  async saveNoteIf(row, seen) {
    const { data, error, status } = await sb.from('notes').update(row).eq('id', row.id).eq('updated_at', seen).select('id');
    if (error && (status >= 500 || status === 429 || status === 408 || status === 401)) throw new Error(`network: the server could not take it just now (${status})`);
    if (error) throw error;
    return !!(data && data.length);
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
    let over = false;
    const done = v => {
      if (over) return; over = true;
      document.removeEventListener('keydown', key, true);
      window.removeEventListener('hashchange', away);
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
    /* leaving the page (the phone's back swipe) answers Cancel: it never stays behind, asking about a page you left */
    const away = () => done(false);
    document.addEventListener('keydown', key, true);
    window.addEventListener('hashchange', away);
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
/* blind ratings: their stars and words stay hidden until I have rated it too (or chose to look) */
const peeked = new Set();
const blind = it => isCloud() && !peeked.has(`${it.kind}:${it.id}`) && !(myRev(it) && hasWords(myRev(it)))
  && revsFor(it.kind, it.id).some(r => r.user_id !== state.me.id && hasWords(r));
const seenAvg = it => blind(it) ? null : avgFor(it.kind, it.id);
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
/* who put it on our list (shared mode: the database fills it in on every add) */
const addedBy = it => isCloud() && it.added_by ? it.added_by : null;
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
const TABLES = ['movies', 'reviews', 'shows', 'show_reviews', 'books', 'book_reviews', 'notes', 'profiles', 'review_reactions', 'review_replies', 'greetings', 'memories', 'show_progress', 'places'];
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
  state.greetings = (T.greetings || []).slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  state.reacts = (T.review_reactions || []).map(x => ({ ...x, item_id: String(x.item_id) }));
  state.replies = (T.review_replies || []).map(x => ({ ...x, item_id: String(x.item_id) })).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  state.mems = new Map((T.memories || []).map(x => [`${x.kind}:${x.item_id}`, { ...x, item_id: String(x.item_id) }]));
  state.prog = new Map((T.show_progress || []).map(x => [`${x.user_id}:${x.tmdb_id}`, x]));
  state.places = new Map((T.places || []).map(x => [x.id, { ...x, lat: Number(x.lat), lng: Number(x.lng) }]));
  const localOnly = [...state.notes.values()].filter(n => n.local);
  state.notes = new Map((T.notes || []).map(n => [n.id, { ...n, title: n.title || '', body: n.body || '' }]));
  for (const n of localOnly) if (!state.notes.has(n.id)) state.notes.set(n.id, n);

  state.people = new Map();
  const seen = (id, t) => { const p = state.people.get(id); if (p && t && t > (p.seen || '')) p.seen = t; };
  for (const kind of Object.keys(KINDS)) for (const r of state.revs[kind]) if (r.user_name && !state.people.has(r.user_id)) state.people.set(r.user_id, { name: r.user_name });
  for (const p of T.profiles || []) state.people.set(p.user_id, { name: p.name || (state.people.get(p.user_id) || {}).name || '', seen: p.updated_at || '', pronoun: p.pronoun || null });
  for (const kind of Object.keys(KINDS)) for (const r of state.revs[kind]) seen(r.user_id, r.updated_at);
  for (const n of state.notes.values()) seen(n.updated_by, n.updated_at);
  for (const x of state.replies) seen(x.user_id, x.created_at);
  state.people.set(state.me.id, { ...(state.people.get(state.me.id) || {}), name: state.me.name });
  updateSeal();
  computeTickets();
  computeNews();
  dots();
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
  else if (r.v === 'us' && !spin.busy) renderUs();
  else if (r.v === 'map') paintMap();
}
function skeleton() {
  $('#grid').innerHTML = Array.from({ length: 6 }, () => '<div class="ticket skel" aria-hidden="true"><div class="face-top"><div class="art"></div></div><div class="face-bottom"><i></i><i></i><i></i></div></div>').join('');
  $('#empty').hidden = true;
}

/* ---------- routing ---------- */
const VIEWS = { list: '#view-list', item: '#view-film', notes: '#view-notes', note: '#view-note', profile: '#view-profile', us: '#view-us', map: '#view-map' };
/* a link with a broken %-code (cut short when pasted) is read as it stands instead of stopping the app */
const unpct = x => { try { return decodeURIComponent(x); } catch (e) { return x; } };
function parseRoute() {
  const [page, arg] = location.hash.replace(/^#\/?/, '').split('/');
  if (KINDS[page] && arg) return { v: 'item', kind: page, id: unpct(arg) };
  if (page === 'note' && arg) return { v: 'note', id: unpct(arg) };
  if (page === 'notes') return { v: 'notes' };
  if (page === 'profile') return { v: 'profile' };
  if (page === 'us') return { v: 'us' };
  if (page === 'map') return arg ? { v: 'map', id: unpct(arg) } : { v: 'map' };
  return { v: 'list', kind: page === 'shows' ? 'show' : page === 'books' ? 'book' : 'film' };
}
const scrollKey = r => r.v === 'notes' ? 'notes' : r.kind;
function route() {
  const prev = state.route, r = parseRoute();
  if (prev && (prev.v === 'list' || prev.v === 'notes')) state.scroll[scrollKey(prev)] = window.scrollY;
  if (prev && prev.v === 'note' && !(r.v === 'note' && r.id === prev.id)) leaveNote(prev.id);
  if (!prev || prev.v !== r.v || prev.id !== r.id || prev.kind !== r.kind) {
    if (state.memDraft && state.memDraft.preview) URL.revokeObjectURL(state.memDraft.preview);
    state.editing = false; state.dirty = false; state.memEdit = null; state.memDraft = null;
  }
  const prevSection = state.section;
  state.route = r;
  if (r.kind) state.section = r.kind; else if (r.v === 'notes' || r.v === 'note') state.section = 'notes'; else if (r.v === 'us' || r.v === 'map') state.section = r.v;
  /* what was new on this page when you opened it stays marked while you are on it */
  if (r.v === 'item' || r.v === 'note') {
    const key = r.v === 'note' ? 'note:' + r.id : `${r.kind}:${r.id}`;
    if (!state.pageSeen || state.pageSeen.key !== key) state.pageSeen = { key, t: seenAt(key), sig: { ...((seenStore().sig || {})[key] || {}) } };
  }
  else state.pageSeen = null;
  chrome();
  const stage = $('#stage');
  stage.dataset.art = STAGE[state.section] || 'plain';
  stage.classList.toggle('off', !(r.v === 'list' || r.v === 'notes' || r.v === 'us' || r.v === 'map'));
  /* on a phone the same drawing sits in the masthead, between 22.2.22 and the seal (style.css shows one or the other) */
  const mast = $('#mast-art'); mast.dataset.art = stage.dataset.art; mast.hidden = stage.classList.contains('off');
  endAct(); dress($('.couple', stage), stage.dataset.art); dress($('.couple', mast), mast.dataset.art);
  $('#results').hidden = true;
  for (const [v, sel] of Object.entries(VIEWS)) $(sel).hidden = v !== r.v;
  const returning = prev && (prev.v === 'item' || prev.v === 'note' || prev.v === 'profile') && prevSection === state.section;
  if (r.v === 'list') { render(state.tabSwitch ? { swap: true } : { animate: !prev || prevSection !== state.section }); window.scrollTo(0, returning ? state.scroll[r.kind] || 0 : 0); }
  else if (r.v === 'notes') { renderNotes({ animate: !returning && !state.tabSwitch }); window.scrollTo(0, returning ? state.scroll.notes || 0 : 0); }
  else {
    if (r.v === 'item') renderItem(); else if (r.v === 'note') renderNote(); else if (r.v === 'us') renderUs(); else if (r.v === 'map') renderMap(); else renderProfile();
    window.scrollTo(0, 0);
  }
  document.title = pageTitle(r);
  /* the poster travels between the card and the page; elsewhere the page just rises in */
  if (r.v === 'item') setMorph($('#view-film .art'));
  else if (r.v === 'list' && prev && prev.v === 'item' && prev.kind === r.kind) setMorph($(`#grid a.ticket[href="${itemHref(prev)}"] .art`));
  else setMorph(null);
  if (prev && !state.vt && !state.still && !(r.v === 'list' && !returning)) { const view = $(VIEWS[r.v]); view.classList.remove('enter', 'swap'); void view.offsetWidth; view.classList.add(state.tabSwitch ? 'swap' : 'enter'); }
}
function pageTitle(r) {
  const brand = '22.2.22';
  if (r.v === 'list') return `${KINDS[r.kind].name} · ${brand}`;
  if (r.v === 'item') { const it = state.items[r.kind].get(r.id); return it ? `${it.details.title} · ${brand}` : brand; }
  if (r.v === 'notes') return `Notebook · ${brand}`;
  if (r.v === 'note') { const n = state.notes.get(r.id); return `${(n && n.title.trim()) || 'Untitled'} · ${brand}`; }
  if (r.v === 'us') return `Elkanaba · ${brand}`;
  if (r.v === 'map') return `Map · ${brand}`;
  return `Profile · ${brand}`;
}
function setMorph(el) {
  $$('.morph').forEach(x => { x.style.viewTransitionName = ''; x.classList.remove('morph'); });
  if (el) { el.style.viewTransitionName = 'poster'; el.classList.add('morph'); }
}
const calm = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
/* an iPhone edge swipe (back or forward) draws its own slide; ours on top of it would play the page change twice */
let swipedAt = 0;
function watchEdgeSwipe() {
  let x0 = null;
  document.addEventListener('touchstart', e => { const x = e.touches[0].clientX; x0 = e.touches.length === 1 && (x < 28 || x > innerWidth - 28) ? x : null; }, { passive: true });
  document.addEventListener('touchmove', e => { if (x0 != null && Math.abs(e.touches[0].clientX - x0) > 20) swipedAt = Date.now(); }, { passive: true });
  /* the system takes the swipe over and cancels the page's touch */
  document.addEventListener('touchcancel', () => { if (x0 != null) swipedAt = Date.now(); x0 = null; }, { passive: true });
  document.addEventListener('touchend', () => { x0 = null; }, { passive: true });
}
/* the sections in the bottom bar are tabs: switching between them swaps the page in place, with the masthead and the bar held still */
const TOP = ['list', 'notes', 'us', 'map'];
const isTabSwitch = (a, b) => !!a && TOP.includes(a.v) && TOP.includes(b.v) && !(a.v === 'map' && a.id) && !(b.v === 'map' && b.id);
function navigate() {
  state.navigated = true;
  /* going back (the phone's back swipe) or following a link closes an open sheet, so it never covers the next page */
  closeModal();
  if (Date.now() - swipedAt < 1500) { swipedAt = 0; state.still = true; route(); state.still = false; return; }
  if (isTabSwitch(state.route, parseRoute())) { state.tabSwitch = true; try { route(); } finally { state.tabSwitch = false; } return; }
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
  location.hash = r.v === 'note' ? '#/notes' : r.kind ? KINDS[r.kind].list : KINDS[state.section] ? KINDS[state.section].list : '#/' + state.section;
}
const back = (text = '← Back to the list') => `<button class="back label" data-back>${text}</button>`;

/* the masthead follows the section you are in */
function chrome() {
  const sec = state.section, media = !!KINDS[sec], v = state.route && state.route.v, away = v === 'profile' || v === 'us' || v === 'map';
  $$('.sections a').forEach(a => {
    const on = v !== 'profile' && a.dataset.sec === sec;
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const box = $('.searchbox');
  if (box.hidden !== away) { box.hidden = away; if (away) { $('#results').hidden = true; } }
  if (state.chromeFor === sec) return;
  state.chromeFor = sec;
  searchSeq++; $('#results').innerHTML = '';
  const q = $('#q');
  q.value = ''; state.noteFilter = ''; $('#q-clear').hidden = true;
  q.placeholder = media ? KINDS[sec].search : 'benfakar f eh?';
  if (media) $('#sort option[value="watched"]').textContent = KINDS[sec].sortDone;
}

/* ---------- list ---------- */
const hay = it => { const d = it.details; return [d.title, d.year, ...(d.director || []), ...(d.cast || []), ...(d.genres || []), ...(d.creators || []), d.network, ...(d.authors || [])].filter(Boolean).join(' ').toLowerCase(); };
let gridSig = null;
function render(opts = {}) {
  const kind = KINDS[state.section] ? state.section : 'film', K = KINDS[kind];
  const all = [...state.items[kind].values()];
  const tabs = $('#tabs');
  tabs.className = 'tabs' + (K.statuses.length > 2 ? ' three' : '');
  tabs.innerHTML = K.statuses.map(s => `<button class="tab${s === state.tab[kind] ? ' on' + (opts.tabMoved ? ' slid' : '') : ''}" data-tab="${s}" aria-pressed="${s === state.tab[kind]}">${esc(K.tab[s])}<sup>${all.filter(m => m.status === s).length}</sup>${all.some(m => m.status === s && itemNew(m)) ? '<i class="fresh-dot" aria-hidden="true"></i><span class="sr-only">, something new</span>' : ''}</button>`).join('');
  $('#list-h').textContent = K.name;

  const f = state.filter.trim().toLowerCase();
  let list = all.filter(m => m.status === state.tab[kind]);
  if (f) list = list.filter(m => hay(m).includes(f));
  const by = {
    recent: (a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')),
    watched: (a, b) => String(b.date || '').localeCompare(String(a.date || '')),
    rating: (a, b) => (seenAvg(b) ?? -1) - (seenAvg(a) ?? -1),
    title: (a, b) => a.details.title.localeCompare(b.details.title),
    year: (a, b) => String(b.details.year).localeCompare(String(a.details.year)),
  }[state.sort];
  list.sort(by);

  const grid = $('#grid');
  grid.classList.remove('animate', 'swap');
  /* the first time a shelf shows, its tickets deal out; switching tabs or sections only settles them in, the way an app's tabs do */
  if (opts.animate) { void grid.offsetWidth; grid.classList.add('animate'); }
  else if (opts.swap) { void grid.offsetWidth; grid.classList.add('swap'); }
  /* coming back to the same list: keep the cards as they are. New ones would blink while their posters decode again.
     (Whether a poster has loaded yet is not a change: the cards on screen already know.) */
  const html = list.map(ticketCard).join(''), sig = html.replace(/<img class="ok" alt="" src="[^"]*">/g, '').replace(/class="ok" /g, '');
  if (opts.animate || opts.swap || sig !== gridSig || grid.children.length !== list.length) { grid.innerHTML = html; gridSig = sig; }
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
  const avg = seenAvg(it);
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
  const fresh = itemNew(it);
  return `<a class="ticket k-${it.kind}${fresh ? ' fresh' : ''}" href="${itemHref(it)}" style="--i:${Math.min(i, 12)}">
    <div class="face-top">${artBox(it.kind, d, 'card')}${fresh ? '<i class="fresh-dot" aria-hidden="true"></i>' : ''}</div>
    <div class="face-bottom">
      <div class="stub-row label"><span class="stub-no">${addedBy(it) ? miniSeal(addedBy(it)) : ''}${ticketLabel(it)}</span>${stubRight(it)}</div>
      <h3 class="title">${bdi(d.title)}${fresh ? `<span class="sr-only">, new from ${esc(nameOf(newsBy(it)))}</span>` : ''}</h3>
      <div class="meta">${metaHtml(it)}</div>
      ${marks.length ? `<div class="mini-marks">${marks.map(m => `<span class="mm" title="${esc(m.name)}: ${m.p}%"><b>${faceOf(m.uid) ? faceImg(faceOf(m.uid)) : esc(initial(m.name))}</b><i><s style="width:${m.p}%"></s></i></span>`).join('')}</div>` : ''}
    </div></a>`;
}

/* ---------- add / search ---------- */
let lastResults = new Map();
async function addItem(kind, id, status, doc) {
  const K = KINDS[kind];
  if (state.items[kind].has(id)) { location.hash = itemHref(state.items[kind].get(id)); return; }
  if (blocked(K.table)) { toast('Apply the database migrations in Supabase first.'); return; }
  toast('Adding…');
  try {
    const details = await DETAILS[kind](id, doc || (lastResults.get(id) || {}).doc);
    const it = { kind, id, status, details, date: status === K.done ? today() : null, created_at: nowISO(), season: null, episode: null, added_by: state.me.id };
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
/* on a phone the keyboard covers the bottom of the screen without making the page shorter, so while it is up
   the results end where the keyboard begins, and the last ones can still be scrolled into view */
const touchy = matchMedia('(pointer: coarse)');
function fitResults() {
  const box = $('#results'), vv = window.visualViewport;
  if (!box) return;
  if (box.hidden || !vv || !touchy.matches || !document.documentElement.classList.contains('kb')) { box.style.maxHeight = ''; return; }
  box.style.maxHeight = Math.max(140, Math.floor(vv.offsetTop + vv.height - box.getBoundingClientRect().top - 10)) + 'px';
}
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
  if (q.length < 2) { box.hidden = true; box.innerHTML = ''; searchSeq++; return; }
  /* one box: what we already have shows at once, things to add arrive underneath */
  const ql = q.toLowerCase();
  const ours = [...state.items[kind].values()].filter(m => hay(m).includes(ql))
    .sort((a, b) => (b.details.title.toLowerCase().startsWith(ql)) - (a.details.title.toLowerCase().startsWith(ql))).slice(0, 4);
  const oursHtml = ours.length ? `<div class="res-h label">On our list</div>` + ours.map(m => {
    const thumb = art(kind, m.details, 'thumb');
    return `<div class="res mine" data-open="${esc(m.id)}" data-kind="${kind}" role="button">${thumb ? `<img alt="" src="${esc(thumb)}">` : '<div class="ph"></div>'}<div class="info"><div class="t">${bdi(m.details.title)}</div><div class="o">${metaHtml(m)}</div></div><span class="label where">${esc(K.tab[m.status])}</span></div>`;
  }).join('') : '';
  const seq = ++searchSeq;
  /* two parts: our own matches change at once; the rows to add stay on screen, dimmed, until the next answer replaces them,
     so typing a letter never empties the box, reloads the posters or makes it jump */
  let mine = $('.r-ours', box), adds = $('.r-add', box);
  if (!mine || !adds || box.dataset.kind !== kind) {
    box.innerHTML = '<div class="r-ours"></div><div class="r-add"></div>'; box.dataset.kind = kind;
    mine = $('.r-ours', box); adds = $('.r-add', box);
  }
  box.hidden = false; mine.innerHTML = oursHtml; fitResults();
  if ($('.res', adds)) adds.classList.add('wait');
  else adds.innerHTML = `<div class="res-h label">Add</div><div class="res-note loading">Searching</div>`;
  const put = html => { adds.classList.remove('wait'); adds.innerHTML = html; };
  searchT = setTimeout(async () => {
    try {
      /* "crash (2004)" narrows to that year; a bare number stays part of the title (Blade Runner 2049) */
      const ym = q.match(/^(.*\S)\s*\(((?:18|19|20)\d\d)\)$/);
      const rs = (await SEARCH[kind](ym ? ym[1] : q, ym ? ym[2] : undefined)).filter(r => !ours.some(m => m.id === r.id)).slice(0, 8);
      if (seq !== searchSeq) return;
      lastResults = new Map(rs.map(r => [r.id, r]));
      const head = '<div class="res-h label">Add</div>';
      if (!rs.length) { put((oursHtml ? head : '') + '<div class="res-note">Mala2nash 7aga. Maybe with the year, like crash (2004)?</div>'); return; }
      box.scrollTop = 0;
      put((oursHtml ? head : '') + rs.map(r => {
        const img = r.thumb ? `<img alt="" src="${esc(r.thumb)}">` : '<div class="ph"></div>';
        const acts = state.items[kind].has(r.id)
          ? `<button class="secondary" data-open="${esc(r.id)}" data-kind="${kind}">3andena ✓</button>`
          : K.adds.map((s, i) => `<button class="${i ? 'secondary' : 'primary'}" data-add="${esc(r.id)}" data-kind="${kind}" data-st="${s}">+ ${esc(K.tab[s])}</button>`).join('');
        return `<div class="res" data-res="${esc(r.id)}">${img}<div class="info"><div class="t">${esc(r.title)}<span class="y">${esc(r.year)}</span></div><div class="o">${esc(r.sub)}</div></div><div class="acts">${acts}</div></div>`;
      }).join(''));
    } catch (e) { if (seq === searchSeq) put(`<div class="res-note">${netErr(e) ? 'No connection, so no search right now. Your list still works.' : esc(e.message)}</div>`); }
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
      <button type="button" class="secondary" id="s-next">${it.season == null ? 'Start · Episode 1' : progOn() && partner() ? '+1 together' : '+1 episode'}</button>
      ${progOn() && partner() ? `${aheadLine(it)}<button type="button" class="text-btn label alone" id="s-alone">+1 just me</button>` : ''}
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
  const hidden = blind(it), key = `${kind}:${id}`;
  /* the moment I rate it, theirs turns over */
  const unveil = !hidden && state.blindWas === key;
  state.blindWas = hidden ? key : null;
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
        ${others.map(r => hidden ? sealedCard(r) : reviewCard(it, r, false, unveil)).join('')}
        ${waiting}
      </div>` : ''}
      ${started && memOn() ? memoryHtml(it) : ''}`;

  el.innerHTML = `${back()}
    <div class="film ${kind}">
      <div class="ticket">
        <div class="face-top">${artBox(kind, d, 'page', `${d.title} ${kind === 'book' ? 'cover' : 'poster'}`)}</div>
        <div class="face-bottom">
          <div class="stub-row label"><span>${ticketLabel(it)}</span>${addedBy(it) ? `<span class="added">${miniSeal(addedBy(it))}Added by ${bdi(nameOf(addedBy(it)))}</span>` : ''}</div>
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
  wireSocial(it, el);
  $$('[data-spoil]', el).forEach(b => b.onclick = () => { spoilOk.add(b.dataset.spoil); renderItem(); });
  $$('[data-peek]', el).forEach(b => b.onclick = () => { peeked.add(key); renderItem(); });
  if (started && memOn()) wireMemory(it, el);
  if (itemNew(it)) { markSeen(`${kind}:${id}`); dots(); }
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

function sealedCard(r) {
  const name = r.user_name || 'Them';
  return `<article class="review sealed" data-ru="${esc(r.user_id)}">
    <header>${sealHtml(r.user_id, name)}<span class="who">${bdi(name)}</span>${revFresh(r) ? NEW_TAG : ''}<span class="stars unrated" style="--v:0%" aria-hidden="true">★★★★★</span></header>
    <p class="none">Hidden until you rate it.</p>
    <footer class="label"><span></span><span class="r-acts"><button type="button" class="text-btn label" data-peek>Show anyway</button></span></footer>
  </article>`;
}
function reviewCard(it, r, isMine, unveil) {
  const name = isMine ? state.me.name : (r.user_name || 'Them');
  const none = 'Stars only.';
  const ru = isMine ? state.me.id : r.user_id;
  const likeable = !isMine && reactOn();
  const hide = spoils(it, r), spoilKey = esc(`${it.id}:${r.user_id}:${r.updated_at}`);
  const hiddenReplies = hide && !r.review && repliesOf(it, ru).length;
  return `<article class="review${likeable ? ' likeable' : ''}${unveil ? ' unveil' : ''}" data-ru="${esc(ru)}">
    <header>${sealHtml(ru, name)}<span class="who">${bdi(name)}</span>${!isMine && revFresh(r) ? NEW_TAG : ''}${r.stars != null ? starsEl(r.stars) : ''}</header>
    ${r.review && hide ? `<div class="spoiler"><p dir="auto" aria-hidden="true">${esc(r.review)}</p><button type="button" class="spoil-btn label" data-spoil="${spoilKey}">Spoiler (${SE(r)}) · Show</button></div>`
      : r.review ? `<p dir="auto">${esc(r.review)}</p>` : `<p class="none">${esc(none)}</p>`}
    ${reactChips(it, ru)}
    <footer class="label"><span>${esc(fmtShort(r.updated_at))}</span><span class="r-acts">${socialActs(it, ru, isMine)}${isMine ? '<button class="text-btn label" id="r-edit">Edit</button><button class="text-btn label danger" id="r-del">Delete</button>' : ''}</span></footer>
    ${hiddenReplies ? `<button type="button" class="spoil-btn label spoil-replies" data-spoil="${spoilKey}">Replies may spoil (${SE(r)}) · Show</button>` : ''}
    ${hide ? '' : threadHtml(it, ru)}
  </article>`;
}

/* ---------- reactions and replies, under a review ---------- */
/* one reaction each, like a message: double-tap their review for a heart, or pick another; the same again takes it back */
const REACTS = ['❤️', '😂', '😭', '😮', '🔥', '🍿'];
const reactOn = () => isCloud() && !state.missing.has('review_reactions');
const replyOn = () => isCloud() && !state.missing.has('review_replies');
const reactsOf = (it, ru) => state.reacts.filter(x => x.kind === it.kind && x.item_id === it.id && x.review_user === ru);
const repliesOf = (it, ru) => state.replies.filter(x => x.kind === it.kind && x.item_id === it.id && x.review_user === ru);
const myReact = (it, ru) => reactsOf(it, ru).find(x => x.user_id === state.me.id);
const nameOf = uid => uid === state.me.id ? state.me.name : ((state.people.get(uid) || {}).name || 'Them');
const miniSeal = uid => sealHtml(uid, nameOf(uid)).replace('class="seal', 'class="seal mini');
function reactChips(it, ru) {
  if (!reactOn()) return '';
  const list = reactsOf(it, ru); if (!list.length) return '';
  return `<div class="reacts">${list.map(x => x.user_id === state.me.id
    ? `<button type="button" class="react-chip mine" data-unreact aria-label="Your reaction, ${esc(x.emoji)}. Tap to take it back">${esc(x.emoji)}${miniSeal(x.user_id)}</button>`
    : `<span class="react-chip" role="img" aria-label="${esc(nameOf(x.user_id))} reacted ${esc(x.emoji)}">${esc(x.emoji)}${miniSeal(x.user_id)}</span>`).join('')}</div>`;
}
function socialActs(it, ru, isMine) {
  let out = '';
  if (!isMine && reactOn()) {
    const m = myReact(it, ru), liked = m && m.emoji === '❤️';
    out += `<button type="button" class="icon-act like${liked ? ' on' : ''}" data-like aria-pressed="${!!liked}" aria-label="Like">${liked ? '♥' : '♡'}</button>`
      + `<button type="button" class="icon-act" data-react aria-haspopup="true" aria-expanded="false" aria-label="React">☺</button>`;
  }
  if (replyOn()) out += '<button type="button" class="text-btn label" data-reply>Reply</button>';
  return out;
}
const replyDrafts = new Map();
/* text whose first letter is Arabic (or another right-to-left script) */
const rtlFirst = text => /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(String(text || ''));
function threadHtml(it, ru) {
  if (!replyOn()) return '';
  const list = repliesOf(it, ru), open = state.replyOpen === `${it.kind}:${it.id}:${ru}`;
  if (!list.length && !open) return '';
  return `<div class="thread">
    ${list.map(x => `<div class="reply">${miniSeal(x.user_id)}<div class="reply-b"><b>${bdi(nameOf(x.user_id))}</b> <span dir="auto"${rtlFirst(x.body) ? ' class="reply-rtl"' : ''}>${esc(x.body)}</span>
      <span class="label reply-f"><span>${esc(fmtWhen(x.created_at))}</span>${x.user_id !== state.me.id && freshSince(x.created_at) ? NEW_TAG : ''}${x.user_id === state.me.id ? `<button type="button" class="text-btn label" data-unreply="${esc(x.id)}">Delete</button>` : ''}</span></div></div>`).join('')}
    ${open ? `<form class="reply-in"><input type="text" dir="auto" maxlength="2000" enterkeyhint="send" autocomplete="off" aria-label="Your reply" placeholder="Reply…" value="${esc(replyDrafts.get(`${it.kind}:${it.id}:${ru}`) || '')}"><button type="submit" class="text-btn label">Send</button></form>` : ''}
  </div>`;
}
async function setReact(it, ru, emoji, burst) {
  const cur = myReact(it, ru);
  const row = { kind: it.kind, item_id: it.id, review_user: ru, user_id: state.me.id, emoji, created_at: nowISO() };
  const keep = state.reacts;
  state.reacts = state.reacts.filter(x => x !== cur);
  const off = !emoji || (cur && cur.emoji === emoji && !burst);
  if (!off) state.reacts.push(row);
  if (burst) heartBurst(ru);
  renderItem();
  try {
    if (off) await state.store.remove('review_reactions', { kind: it.kind, item_id: it.id, review_user: ru, user_id: state.me.id });
    else if (!(cur && cur.emoji === emoji)) await state.store.upsert('review_reactions', row, ['kind', 'item_id', 'review_user', 'user_id']);
  } catch (e) { state.reacts = keep; renderItem(); toast('Could not react: ' + why(e)); }
}
function heartBurst(ru) {
  if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) { /* not allowed here */ }
  if (calm()) return;
  requestAnimationFrame(() => {
    const card = $(`#view-film .review[data-ru="${CSS.escape(ru)}"]`); if (!card) return;
    const b = document.createElement('span'); b.className = 'burst'; b.textContent = '♥'; b.setAttribute('aria-hidden', 'true');
    card.appendChild(b); setTimeout(() => b.remove(), 900);
  });
}
async function sendReply(it, ru, body) {
  body = body.trim(); if (!body) return;
  const row = { id: uuid(), kind: it.kind, item_id: it.id, review_user: ru, user_id: state.me.id, user_name: state.me.name, body, created_at: nowISO() };
  state.replies = [...state.replies, row];
  state.replyOpen = null;
  renderItem();
  try { await state.store.upsert('review_replies', row, ['id']); }
  catch (e) {
    state.replies = state.replies.filter(x => x !== row); state.replyOpen = `${it.kind}:${it.id}:${ru}`; renderItem();
    replyDrafts.set(`${it.kind}:${it.id}:${ru}`, body);
    const inp = $(`#view-film .review[data-ru="${CSS.escape(ru)}"] .reply-in input`); if (inp) inp.value = body;
    toast('Could not send: ' + why(e));
  }
}
function dropReply(it, id) {
  const x = state.replies.find(y => y.id === id); if (!x) return;
  state.replies = state.replies.filter(y => y !== x);
  renderItem();
  const h = hold({ op: 'remove', table: 'review_replies', match: { id } });
  toast('Deleted', { label: 'Undo', run: () => {
    if (!unhold(h)) return toast('Too late to undo');
    state.replies = [...state.replies, x].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    renderItem();
  } });
}
function closePicker() { const p = $('.react-pick'); if (p) { const b = p.parentNode.querySelector('[data-react]'); if (b) b.setAttribute('aria-expanded', 'false'); p.remove(); } }
function openPicker(it, ru, btn) {
  closePicker();
  const card = btn.closest('.review'), cur = myReact(it, ru);
  const pick = document.createElement('div');
  pick.className = 'react-pick'; pick.setAttribute('role', 'menu'); pick.setAttribute('aria-label', 'Pick a reaction');
  const opts = cur && !REACTS.includes(cur.emoji) ? [...REACTS, cur.emoji] : REACTS;
  pick.innerHTML = opts.map(e => `<button type="button" role="menuitemradio" aria-checked="${!!(cur && cur.emoji === e)}" data-emoji="${esc(e)}">${esc(e)}</button>`).join('')
    + `<button type="button" class="pick-more" data-more aria-label="Any emoji">+</button>`;
  card.appendChild(pick);
  btn.setAttribute('aria-expanded', 'true');
  ($('[aria-checked="true"]', pick) || $('button', pick)).focus();
  pick.onclick = e => {
    if (e.target.closest('[data-more]')) return anyEmoji(it, ru, pick, btn);
    const b = e.target.closest('[data-emoji]'); if (!b) return; closePicker(); setReact(it, ru, b.dataset.emoji);
  };
  pick.onkeydown = e => {
    if (e.target.matches('input')) return;
    const all = $$('button', pick), i = all.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); closePicker(); btn.focus(); }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length].focus(); }
  };
  setTimeout(() => document.addEventListener('pointerdown', function away(e) {
    if (!pick.contains(e.target) && e.target !== btn) { closePicker(); }
    if (!pick.isConnected || !pick.contains(e.target)) document.removeEventListener('pointerdown', away);
  }), 0);
}
/* any emoji: the phone's own emoji keyboard types into a small box */
function firstEmoji(text) {
  const parts = window.Intl && Intl.Segmenter ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map(x => x.segment) : [...text];
  return parts.find(g => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g) && [...g].length <= 16) || null;
}
function anyEmoji(it, ru, pick, btn) {
  pick.classList.add('typing');
  pick.innerHTML = `<input type="text" class="pick-in" inputmode="text" enterkeyhint="done" autocomplete="off" aria-label="Type or pick any emoji" placeholder="Any emoji">`;
  const inp = $('input', pick);
  inp.focus();
  inp.oninput = () => { const e = firstEmoji(inp.value); if (e) { closePicker(); setReact(it, ru, e); } };
  inp.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePicker(); btn.focus(); } if (e.key === 'Enter') { e.preventDefault(); inp.oninput(); } };
}
function wireSocial(it, el) {
  $$('.review[data-ru]', el).forEach(card => {
    const ru = card.dataset.ru;
    const on = (sel, fn) => { const b = $(sel, card); if (b) b.onclick = fn; };
    on('[data-like]', () => { const m = myReact(it, ru); setReact(it, ru, m && m.emoji === '❤️' ? null : '❤️', !(m && m.emoji === '❤️')); });
    on('[data-react]', e => { e.stopPropagation(); if ($('.react-pick', card)) closePicker(); else openPicker(it, ru, e.currentTarget); });
    on('[data-unreact]', () => setReact(it, ru, null));
    on('[data-reply]', () => {
      const k = `${it.kind}:${it.id}:${ru}`;
      state.replyOpen = state.replyOpen === k ? null : k; renderItem();
      const inp = $(`#view-film .review[data-ru="${CSS.escape(ru)}"] .reply-in input`); if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    $$('[data-unreply]', card).forEach(b => b.onclick = () => dropReply(it, b.dataset.unreply));
    const form = $('.reply-in', card);
    if (form) {
      const k = `${it.kind}:${it.id}:${ru}`, inp = $('input', form);
      form.onsubmit = e => { e.preventDefault(); const v = inp.value; replyDrafts.delete(k); sendReply(it, ru, v); };
      inp.oninput = () => { if (inp.value) replyDrafts.set(k, inp.value); else replyDrafts.delete(k); };
      inp.onkeydown = e => { if (e.key === 'Escape') { state.replyOpen = null; renderItem(); } };
    }
    /* double-tap their review for a heart, as on Instagram */
    if (card.classList.contains('likeable')) {
      let last = 0, lx = 0, ly = 0;
      card.addEventListener('pointerup', e => {
        if (e.target.closest('button, a, input, textarea, .react-pick, .thread')) return;
        const t = Date.now();
        if (t - last < 320 && Math.abs(e.clientX - lx) < 24 && Math.abs(e.clientY - ly) < 24) {
          last = 0; window.getSelection && window.getSelection().removeAllRanges();
          const m = myReact(it, ru);
          if (m && m.emoji === '❤️') heartBurst(ru); else setReact(it, ru, '❤️', true);
        } else { last = t; lx = e.clientX; ly = e.clientY; }
      });
    }
  });
}
/* a half-written review is kept on this phone until it is saved or thrown away */
const draftKey = it => `2222.draft.${it.kind}.${it.id}`;
const getDraft = it => { try { return JSON.parse(localGet(draftKey(it))); } catch (e) { return null; } };
const setDraft = (it, v) => { if (v) localSet(draftKey(it), JSON.stringify(v)); else try { localStorage.removeItem(draftKey(it)); } catch (e) { /* storage blocked */ } };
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
  const ref = {};
  try {
    await saveRev(it.kind, it.id, { stars: null, review: null }, ref);
    state.editing = false; state.dirty = false;
    renderItem();
    toast('Etmasa7 el ra2y', { label: 'Undo', run: () => {
      if (!unhold(ref.held)) return toast('Too late to undo');
      /* nothing reached the server: put it back exactly as it was */
      state.revs[it.kind] = [...state.revs[it.kind].filter(r => !(r.id === it.id && r.user_id === state.me.id)), mine];
      if (state.route.v === 'item' && state.route.id === it.id) renderItem();
      toast('Rege3 ✓');
    } });
  } catch (e) { toast('Could not delete: ' + why(e)); }
}
/* with `held`, the write waits out an Undo (see hold) and its id is left in held.held */
async function saveRev(kind, id, patch, held) {
  const K = KINDS[kind];
  const prev = state.revs[kind].find(r => r.id === id && r.user_id === state.me.id) || {};
  const rev = { stars: null, review: null, page: null, finished: false, ...prev, ...patch, id, user_id: state.me.id, user_name: state.me.name, updated_at: patch.updated_at || nowISO() };
  if (kind === 'show') { const it = state.items.show.get(id), at = it && it.status === 'watching' ? placeOf(it, state.me.id) : null; rev.season = at && at.season != null ? at.season : null; rev.episode = rev.season != null ? at.episode : null; }
  const empty = !hasWords(rev) && (kind !== 'book' || (rev.page == null && !rev.finished));
  const w = empty ? { op: 'remove', table: K.rtable, match: { [K.key]: keyVal(kind, id), user_id: state.me.id } }
    : { op: 'upsert', table: K.rtable, row: revTo(kind, rev), keys: [K.key, 'user_id'] };
  if (held) held.held = hold(w);
  else if (empty) await state.store.remove(w.table, w.match);
  else await state.store.upsert(w.table, w.row, w.keys);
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
  const alone = $('#s-alone');
  if (alone) alone.onclick = () => watchAlone(it);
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
    const mem = state.mems.get(memKey(it));
    if (mem && mem.photo && isCloud()) sb.storage.from('stubs').remove([mem.photo]).catch(() => {});
    state.mems.delete(memKey(it));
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
    ${list.length ? `<div class="notes${opts.animate ? ' animate' : ''}">${list.map((n, i) => { const sp = splitNote(n.body), fresh = isNew('note:' + n.id); return `<a class="note-card${fresh ? ' fresh' : ''}" href="#/note/${esc(n.id)}" style="--i:${Math.min(i, 12)}">
        ${fresh ? '<i class="fresh-dot" aria-hidden="true"></i>' : ''}<h3 dir="auto"${n.title.trim() ? '' : ' class="untitled"'}>${esc(n.title.trim() || 'Untitled')}${fresh ? '<span class="sr-only">, new</span>' : ''}</h3>
        ${sp.text.trim() ? `<p dir="auto">${esc(preview(sp.text))}</p>` : ''}${checksPreview(sp.items)}
        <footer class="label">${esc(n.updated_by === state.me.id ? state.me.name : n.updated_by_name || '')}${n.updated_at ? ' · ' + esc(fmtShort(n.updated_at)) : ''}</footer>
      </a>`; }).join('')}</div>`
    : `<div class="empty">${f ? `<strong>Mafeesh 7aga keda</strong>No page mentions “${esc(state.noteFilter.trim())}”.` : '<strong>El kashkool fady</strong>mostanqa3 el afkar'}</div>`}`;
}

let noteT = null, noteDraft = null, saving = Promise.resolve(), fresh = null;
/* what each open page looked like when you started typing, so a change from the other phone in the meantime is kept, not overwritten */
const noteBase = new Map();
const itemKey = i => i.text.trim().toLowerCase();
/* a three-way merge of two edits of the same list (lines, or words in a line): what only one of you changed is taken as is;
   where you both changed the same stretch, it tries word by word, and failing that keeps both, hers first, so nothing typed is lost */
function lcsPairs(a, b) {
  const n = a.length, m = b.length;
  if (n * m > 4e6) return null;
  const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const at = new Array(n).fill(-1);
  for (let i = 0, j = 0; i < n && j < m;) { if (a[i] === b[j]) { at[i] = j; i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  return at;
}
function merge3(B, M, T, inner) {
  const mm = lcsPairs(B, M), tm = lcsPairs(B, T);
  if (!mm || !tm) return [...T, ...M.filter(x => !T.includes(x))];
  const out = [], eq = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);
  let i = 0, j = 0, k = 0;
  const chunk = (b, je, ke) => {
    const cb = B.slice(i, b), cm = M.slice(j, je), ct = T.slice(k, ke);
    const has = (x, y) => y.length <= x.length && (eq(x.slice(0, y.length), y) || eq(x.slice(x.length - y.length), y));
    if (eq(cm, cb)) out.push(...ct);
    else if (eq(ct, cb) || eq(cm, ct)) out.push(...cm);
    /* one of you only wrote on from what the other wrote: that is one change, not two */
    else if (has(cm, ct) && has(cm, cb)) out.push(...cm);
    else if (has(ct, cm) && has(ct, cb)) out.push(...ct);
    else out.push(...((inner && inner(cb, cm, ct)) || [...ct, ...cm]));
  };
  for (let b = 0; b < B.length; b++) {
    if (mm[b] < j || tm[b] < k || mm[b] < 0 || tm[b] < 0) continue;
    chunk(b, mm[b], tm[b]); out.push(B[b]); i = b + 1; j = mm[b] + 1; k = tm[b] + 1;
  }
  chunk(B.length, M.length, T.length);
  return out;
}
const words = s => s.split(/(\s+)/).filter(x => x !== '');
const mergeWords = (b, m, t) => {
  const glue = parts => parts.reduce((acc, w) => acc && w && !/\s$/.test(acc) && !/^\s/.test(w) ? acc + ' ' + w : acc + w, '');
  return glue(merge3(words(b), words(m), words(t), (cb, cm, ct) => [glue(ct), glue(cm)].filter(Boolean)));
};
/* new lines both of you added in the same place stay lines of their own; a line you both changed is merged word by word */
const mergeLines = (b, m, t) => merge3(b.split('\n'), m.split('\n'), t.split('\n'),
  (cb, cm, ct) => cb.length ? mergeWords(cb.join('\n'), cm.join('\n'), ct.join('\n')).split('\n') : null).join('\n');
function mergeNote(base, mine, theirs) {
  /* base: the page as your screen last drew it. If the saved page still matches it, nobody else changed anything */
  if (!base || !theirs || (theirs.title === base.title && theirs.body === base.body)) return mine;
  const title = mine.title === base.title ? theirs.title : theirs.title === base.title ? mine.title : mergeWords(base.title, mine.title, theirs.title);
  const B = splitNote(base.body), M = splitNote(mine.body), T = splitNote(theirs.body);
  const text = M.text === B.text ? T.text : T.text === B.text ? M.text : mergeLines(B.text, M.text, T.text);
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
  if (isNew('note:' + id)) { markSeen('note:' + id); dots(); }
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
    let theirs = (!n0.local && cloudStore.latestNote && isCloud() && navigator.onLine !== false ? await cloudStore.latestNote(draft.id) : null) || n0;
    let merged, next;
    /* if she saved the page between that read and this write, read it again and merge again, so neither save undoes the other */
    for (let tries = 0; ; tries++) {
      merged = mergeNote(noteBase.get(draft.id), draft, theirs);
      next = { ...n, title: merged.title, body: merged.body, updated_by: state.me.id, updated_by_name: state.me.name, updated_at: nowISO() };
      delete next.local;
      /* if it has to wait for the connection, it keeps what it was written on, to be merged again when it goes */
      const base = { base: { title: theirs.title, body: theirs.body } };
      if (theirs === n0 || !theirs.updated_at || tries >= 3 || outbox.mine().length) { await state.store.upsert('notes', next, ['id'], base); break; }
      let saved;
      try { saved = await cloudStore.saveNoteIf(next, theirs.updated_at); }
      catch (e) { if (!netErr(e)) throw e; await state.store.upsert('notes', next, ['id'], base); break; }
      if (saved) break;
      theirs = (await cloudStore.latestNote(draft.id)) || n0;
    }
    const theirsKept = merged.title !== draft.title || merged.body !== draft.body;
    if (state.notes.has(draft.id)) state.notes.set(draft.id, noteDraft && noteDraft.id === draft.id ? { ...next, title: noteDraft.title, body: noteDraft.body } : next);
    /* what you go on typing builds on what you had when this was saved; her change, if any, is in the saved page,
       so the next save takes it from there rather than counting your words twice */
    noteBase.set(draft.id, { title: draft.title, body: draft.body, updated_at: next.updated_at });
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
/* the app put away or closed mid-word: what is not saved yet goes in the outbox at once, which outlives the page,
   and is merged with the saved page when it goes out, as an offline change is. A save that waited on the server could be cut off */
function stashNote() {
  const draft = noteDraft, n0 = draft && state.notes.get(draft.id);
  if (!draft || !n0 || !isCloud()) return flushNote();
  clearTimeout(noteT); noteDraft = null;
  if (n0.local && !draft.title.trim() && !draft.body.trim()) return;   /* a blank page opened by mistake */
  const base = noteBase.get(draft.id) || n0;
  const next = { ...n0, title: draft.title, body: draft.body, updated_by: state.me.id, updated_by_name: state.me.name, updated_at: nowISO() };
  delete next.local;
  state.notes.set(draft.id, next);
  noteBase.set(draft.id, { title: draft.title, body: draft.body, updated_at: next.updated_at });
  outbox.push({ op: 'upsert', table: 'notes', row: next, keys: ['id'], base: n0.local ? null : { title: base.title, body: base.body }, uid: state.me.id });
  if (state.route.v === 'note' && state.route.id === draft.id) { state.dirty = false; $('#n-status').textContent = editedLine(next); }
  flushOutbox().catch(offline);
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
  if (blocked('notes')) { toast('Apply the database migrations in Supabase first.'); return; }
  /* a second tap before the first page opens goes to that same blank page, not a second one */
  const spare = fresh && state.notes.get(fresh);
  if (spare && spare.local && !spare.title.trim() && !spare.body.trim()) { location.hash = '#/note/' + spare.id; return; }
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

      ${cloud && !state.missing.has('greetings') ? notesForHtml() : ''}
      ${pushHtml()}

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
  wireNotesFor(el);
  wirePush(el);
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
    await sendAllHeld();
    /* this phone stops getting this account's notifications */
    try { const reg = await pushReg(), sub = reg && await reg.pushManager.getSubscription(); if (sub) await pushOff(sub); } catch (e) { /* signing out still works */ }
    state.signingOut = true; dropCache(); await sb.auth.signOut(); location.hash = ''; location.reload(); };
}

/* ---------- notes for each other: each one greets the other once, the next time they open the app ---------- */
/* you write them on your profile; the other gets one at a time (the oldest not yet seen) and never sees the list */
const themWord = uid => ({ lime: 'him', clementine: 'her' })[faceOf(uid)] || 'them';
function notesForHtml() {
  const p = partner(), who = p ? p.name : 'them', them = p ? themWord(p.id) : 'them';
  const opens = them === 'her' ? 'she opens' : them === 'him' ? 'he opens' : 'they open';
  const list = state.greetings;
  return `<section class="form-section notes-for">
    <div class="section-h label"><span>Notes for ${bdi(who)}</span></div>
    <p class="hint">${p ? `${bdi(who)} sees` : 'They see'} each note once, the next time ${opens} the app. Only you can see this list.</p>
    <form id="gn-form" novalidate>
      <textarea id="gn-text" dir="auto" maxlength="500" rows="2" aria-label="A new note" placeholder="Write something for ${esc(who)}…"></textarea>
      <div class="form-actions"><span class="form-msg" id="gn-msg" role="status"></span><button class="primary">Add note</button></div>
    </form>
    ${list.length ? `<ul class="gn-list">${list.map(g => `<li><p dir="auto">${esc(g.body)}</p><span class="label gn-f"><span>${g.shown_at ? 'Seen ' + esc(fmtShort(g.shown_at)) : 'Not seen yet'}</span><button type="button" class="text-btn label danger" data-gdel="${esc(g.id)}">Delete</button></span></li>`).join('')}</ul>` : ''}
  </section>`;
}
function wireNotesFor(el) {
  const form = $('#gn-form', el); if (!form) return;
  const ta = $('#gn-text', form);
  form.onsubmit = async e => {
    e.preventDefault();
    const body = ta.value.trim(); if (!body) { ta.focus(); return; }
    const row = { id: uuid(), author: state.me.id, body, shown_at: null, created_at: nowISO() };
    state.greetings = [row, ...state.greetings];
    renderProfile(); toast('Saved');
    try { await state.store.upsert('greetings', row, ['id']); }
    catch (err) { state.greetings = state.greetings.filter(g => g !== row); renderProfile(); $('#gn-text').value = body; toast('Could not save: ' + why(err)); }
  };
  ta.onkeydown = e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) form.requestSubmit(); };
  $$('[data-gdel]', el).forEach(b => b.onclick = async () => {
    const g = state.greetings.find(x => x.id === b.dataset.gdel); if (!g) return;
    state.greetings = state.greetings.filter(x => x !== g); renderProfile();
    try {
      await state.store.remove('greetings', { id: g.id });
      toast('Deleted', { label: 'Undo', run: async () => {
        state.greetings = [g, ...state.greetings]; if (state.route.v === 'profile') renderProfile();
        try { await state.store.upsert('greetings', g, ['id']); } catch (err) { toast('Could not undo: ' + why(err)); }
      } });
    } catch (err) { state.greetings = [g, ...state.greetings]; renderProfile(); toast('Could not delete: ' + why(err)); }
  });
}
/* when you open the app (or come back to it after a while), the next note from the other one, full screen */
const GREET_AFTER = 30 * 60 * 1000;
let greetBusy = false, hiddenAt = 0;
async function greet() {
  if (greetBusy || !isCloud() || !sb || $('.greet') || navigator.onLine === false) return;
  greetBusy = true;
  try {
    /* no time limit: picking a note marks it shown, so a slow answer is still shown when it comes */
    const res = await sb.rpc('pick_greeting');
    const g = res && !res.error && Array.isArray(res.data) ? res.data[0] : null;
    if (g && g.body && !$('.greet')) showGreeting(g);
  } catch (e) { /* no note this time */ } finally { greetBusy = false; }
}
function showGreeting(g) {
  const from = nameOf(g.author), mine = faceOf(state.me.id);
  const ov = document.createElement('div');
  const len = [...g.body].length;
  ov.className = 'greet' + (len > 260 ? ' long' : len > 110 ? ' mid' : '');
  ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', `A note from ${from}`);
  ov.innerHTML = `<div class="greet-in">
      ${mine ? `<div class="greet-face">${faceImg(mine)}</div>` : '<div class="couple" data-art="plain"></div>'}
      <p class="greet-note" dir="auto">${esc(g.body)}</p>
      <p class="greet-from label">From ${bdi(from)}${miniSeal(g.author)}</p>
      <button type="button" class="greet-go label">Tap to continue</button>
    </div>`;
  const before = document.activeElement;
  const done = () => {
    document.removeEventListener('keydown', key, true);
    ov.classList.add('out');
    holdStill(false);
    setTimeout(() => ov.remove(), calm() ? 0 : 420);
    if (before && before.focus && before !== document.body) before.focus({ preventScroll: true });
  };
  const key = e => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); done(); } };
  ov.onclick = done;
  document.addEventListener('keydown', key, true);
  document.body.appendChild(ov);
  holdStill(true);
  $('.greet-go', ov).focus({ preventScroll: true });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (hiddenAt && Date.now() - hiddenAt > GREET_AFTER) { hiddenAt = 0; greet(); }
});

/* ---------- new since you looked: what the other one did since you last opened it, kept on this phone ---------- */
const SEEN_KEY = '2222.seen';
const ms = t => (t && Date.parse(t)) || 0;
/* overlays hold the page still; it scrolls again only when the last one closes */
let stills = 0;
function holdStill(on) {
  stills = Math.max(0, stills + (on ? 1 : -1));
  document.documentElement.classList.toggle('still', stills > 0);
}
let seenMap = null;
function seenStore() {
  if (seenMap && seenMap.uid === state.me.id) return seenMap;
  try { seenMap = JSON.parse(localGet(SEEN_KEY)); } catch (e) { seenMap = null; }
  /* the first time, everything already here counts as seen */
  if (!seenMap || seenMap.uid !== state.me.id || !seenMap.base) { seenMap = { uid: state.me.id, base: Date.now(), at: {} }; localSet(SEEN_KEY, JSON.stringify(seenMap)); }
  return seenMap;
}
const seenAt = key => { const s = seenStore(); return s.at[key] || s.base; };
/* what their review said when I last looked (stars and words), so a bookmark move is not news */
const revSig = r => hasWords(r) ? `${r.stars == null ? '' : r.stars}|${r.review || ''}` : '';
function theirSigs(key) {
  const [kind, id] = key.split(/:(.*)/s);
  if (!KINDS[kind]) return null;
  return Object.fromEntries(state.revs[kind].filter(r => r.id === id && r.user_id !== state.me.id).map(r => [r.user_id, revSig(r)]));
}
const seenSig = (key, uid) => ((seenStore().sig || {})[key] || {})[uid];
function markSeen(key) {
  const s = seenStore(), n = state.news.get(key);
  /* their clock may run ahead of ours: never count something as seen before it happened */
  s.at[key] = Math.max(Date.now(), n ? n.t : 0);
  const sig = theirSigs(key); if (sig) (s.sig = s.sig || {})[key] = sig;
  localSet(SEEN_KEY, JSON.stringify(s));
}
function computeNews() {
  const news = new Map();
  if (isCloud()) {
    const me = state.me.id;
    const put = (key, t, by) => { const v = ms(t); if (v && (!news.has(key) || v > news.get(key).t)) news.set(key, { t: v, by }); };
    for (const kind of Object.keys(KINDS)) {
      for (const it of state.items[kind].values()) if (it.added_by && it.added_by !== me) put(`${kind}:${it.id}`, it.created_at, it.added_by);
      for (const r of state.revs[kind]) if (r.user_id !== me && hasWords(r) && seenSig(`${kind}:${r.id}`, r.user_id) !== revSig(r)) put(`${kind}:${r.id}`, r.updated_at, r.user_id);
    }
    for (const x of [...state.reacts, ...state.replies]) if (x.user_id !== me) put(`${x.kind}:${x.item_id}`, x.created_at, x.user_id);
    for (const n of state.notes.values()) if (n.updated_by && n.updated_by !== me && !n.local) put('note:' + n.id, n.updated_at, n.updated_by);
    for (const x of state.mems.values()) if (x.updated_by && x.updated_by !== me) put(`${x.kind}:${x.item_id}`, x.updated_at, x.updated_by);
  }
  state.news = news;
}
const isNew = key => { const n = state.news.get(key); return !!n && n.t > seenAt(key); };
const itemNew = it => isNew(`${it.kind}:${it.id}`);
const newsBy = it => (state.news.get(`${it.kind}:${it.id}`) || {}).by;
const freshSince = t => !!state.pageSeen && ms(t) > state.pageSeen.t;
/* their review is new on this page if its words or stars changed since I last looked */
const revFresh = r => hasWords(r) && freshSince(r.updated_at) && state.pageSeen.sig[r.user_id] !== revSig(r);
const NEW_TAG = '<span class="new-tag label">New</span>';
/* a dot on each section with something new in it */
function dots() {
  const has = {
    notes: [...state.notes.keys()].some(id => isNew('note:' + id)),
    ...Object.fromEntries(Object.keys(KINDS).map(k => [k, [...state.items[k].values()].some(itemNew)])),
  };
  $$('.sections a').forEach(a => {
    const on = !!has[a.dataset.sec];
    a.classList.toggle('fresh', on);
    let sr = $('.sr-only', a);
    if (on && !sr) { sr = document.createElement('span'); sr.className = 'sr-only'; sr.textContent = ', something new'; a.append(sr); }
    else if (!on && sr) sr.remove();
  });
}

/* ---------- us: the two of us, side by side ---------- */
/* movie night roulette: one pick from the watchlist, so nobody has to decide */
const spin = { from: 'film', len: 'any', who: 'any', pick: null, busy: false };
const nap = t => new Promise(r => setTimeout(r, t));
function spinPool() {
  const me = state.me.id;
  return [...state.items[spin.from].values()].filter(it => it.status === 'watchlist'
    && (spin.from !== 'film' || spin.len === 'any' || (it.details.runtime && (spin.len === 'short' ? it.details.runtime < 120 : it.details.runtime >= 120)))
    && (spin.who === 'any' || (spin.who === 'me' ? it.added_by === me : !!it.added_by && it.added_by !== me)));
}
const segHtml = (name, label, opts) => `<div class="seg label" role="group" aria-label="${esc(label)}">${opts.map(([v, text]) =>
  `<button type="button" data-${name}="${esc(v)}" aria-pressed="${spin[name] === v}" class="${spin[name] === v ? 'on' : ''}">${text}</button>`).join('')}</div>`;
function spinFace(pool) {
  const pick = spin.pick && pool.find(it => it.id === spin.pick);
  if (pick) return `<div class="spin-pick">${ticketCard(pick, 0)}</div>`;
  if (!pool.length) {
    const any = [...state.items[spin.from].values()].some(it => it.status === 'watchlist');
    return `<div class="empty">${any ? '<strong>Nothing fits</strong>Try another filter.'
      : `<strong>The watchlist is empty</strong>Add ${KINDS[spin.from].many} to the watchlist to pick from here.`}</div>`;
  }
  return `<div class="spin-deck" aria-hidden="true">${pool.slice(0, 3).map((it, i) => `<div class="spin-card c${i}">${artBox(it.kind, it.details, 'card')}</div>`).join('')}</div>`;
}
function renderUs() {
  const el = $('#view-us');
  const p = isCloud() ? partner() : null;
  if (blocked('shows') && spin.from === 'show') spin.from = 'film';
  if (!p) spin.who = 'any';
  const pool = spinPool();
  if (spin.pick && !pool.some(it => it.id === spin.pick)) spin.pick = null;
  el.innerHTML = `<div class="us">
    <div class="programme"><h1 class="shelf-h">Elkanaba</h1></div>
    <section class="spin">
      <div class="section-h label"><span>Pick something for us</span></div>
      <div class="spin-tools">
        ${blocked('shows') ? '' : segHtml('from', 'Spin from', [['film', 'Films'], ['show', 'Shows']])}
        ${spin.from === 'film' ? segHtml('len', 'Length', [['any', 'Any length'], ['short', 'Under 2 h'], ['long', '2 h or more']]) : ''}
        ${p ? segHtml('who', 'Whose pick', [['any', 'Either'], ['me', 'My picks'], ['them', `${bdi(p.name)}’s picks`]]) : ''}
      </div>
      <div class="spin-stage" id="spin-stage" aria-live="polite">${spinFace(pool)}</div>
      <div class="spin-go">${pool.length ? `<button type="button" class="primary" id="spin-go">${spin.pick ? 'Again' : 'Spin'}</button>` : ''}
        <span class="label spin-n">${pool.length ? `${pool.length} on the watchlist` : ''}</span></div>
    </section>
    ${wrapHtml()}
    ${p ? tasteHtml(p) : ''}
    ${stubsHtml()}
  </div>`;
  fillPhotos(el);
  $$('[data-year]', el).forEach(b => b.onclick = () => openWrapped(Number(b.dataset.year)));
  for (const name of ['from', 'len', 'who']) $$(`[data-${name}]`, el).forEach(b => b.onclick = () => {
    if (spin.busy || spin[name] === b.dataset[name]) return;
    spin[name] = b.dataset[name]; spin.pick = null; renderUs();
  });
  const go = $('#spin-go', el);
  if (go) go.onclick = doSpin;
}
async function doSpin() {
  const pool = spinPool();
  if (spin.busy || !pool.length) return;
  /* never the same one twice in a row, if there is a choice */
  const rest = pool.length > 1 ? pool.filter(it => it.id !== spin.pick) : pool;
  const choice = rest[Math.floor(Math.random() * rest.length)];
  spin.busy = true;
  $('#spin-go').disabled = true;
  if (!calm() && pool.length > 1) {
    const stage = $('#spin-stage');
    stage.setAttribute('aria-busy', 'true');
    stage.innerHTML = '<div class="spin-slot"><div class="spin-card"></div></div>';
    const card = $('.spin-card', stage);
    /* round the list, slowing down, landing on the pick */
    const steps = 14 + Math.floor(Math.random() * 4), start = pool.indexOf(choice) - steps;
    let delay = 45;
    for (let n = 0; n <= steps; n++) {
      if (!document.contains(card)) break;
      const it = pool[((start + n) % pool.length + pool.length) % pool.length];
      card.innerHTML = artBox(it.kind, it.details, 'card');
      await nap(delay); delay = Math.min(delay * 1.16, 340);
    }
  }
  spin.pick = choice.id; spin.busy = false;
  if (state.route && state.route.v === 'us') {
    renderUs();
    const t = $('#spin-stage .ticket'); if (t && !calm()) t.classList.add('stamped');
    const again = $('#spin-go'); if (again) again.focus({ preventScroll: true });
  }
}

/* where we disagree: every film, show and book we both gave stars to */
function tastePairs(p) {
  const out = [];
  for (const kind of Object.keys(KINDS)) for (const it of state.items[kind].values()) {
    const rs = revsFor(kind, it.id);
    const a = rs.find(r => r.user_id === state.me.id), b = rs.find(r => r.user_id === p.id);
    if (a && b && a.stars != null && b.stars != null) out.push({ it, a: a.stars, b: b.stars, d: Math.abs(a.stars - b.stars), t: Math.max(ms(a.updated_at), ms(b.updated_at)) });
  }
  return out;
}
function tasteHtml(p) {
  const pairs = tastePairs(p);
  const head = '<div class="section-h label"><span>Our ratings</span></div>';
  if (!pairs.length) return `<section class="taste">${head}<div class="empty"><strong>No shared ratings yet</strong>Rate the same film, show or book and it shows up here.</div></section>`;
  const n = pairs.length, mean = pairs.reduce((s, x) => s + x.d, 0) / n;
  const score = Math.round(100 * (1 - mean / 4.5));
  const lean = pairs.reduce((s, x) => s + x.b - x.a, 0) / n;
  const softer = Math.abs(lean) < 0.25 ? 'We rate about the same on average.'
    : `${bdi(lean > 0 ? p.name : state.me.name)} rates ${fmtStars(Math.abs(lean))}★ higher on average.`;
  const gaps = pairs.filter(x => x.d >= 1).sort((x, y) => y.d - x.d || y.t - x.t).slice(0, 5);
  const same = pairs.filter(x => x.d === 0).sort((x, y) => y.a - x.a || y.t - x.t);
  const thumb = it => `<span class="pair-art">${artBox(it.kind, it.details, 'thumb')}</span>`;
  return `<section class="taste">${head}
    <div class="match">
      <div class="match-seals">${sealHtml(state.me.id, state.me.name)}${sealHtml(p.id, p.name)}</div>
      <div class="match-n"><b>${score}</b><span>%</span></div>
      <div class="match-t"><div class="label">Match</div><p>From ${plural(n, 'thing', 'things')} we both rated. ${softer}</p></div>
    </div>
    <h2 class="label sub-h">We disagree most on</h2>
    ${gaps.length ? `<div class="pairs">${gaps.map(x => `<a class="pair" href="${itemHref(x.it)}">${thumb(x.it)}
        <span class="pair-mid"><b class="t">${bdi(x.it.details.title)}</b>
          <span class="pair-s">${miniSeal(state.me.id)}${starsEl(x.a)}</span><span class="pair-s">${miniSeal(p.id)}${starsEl(x.b)}</span></span>
        <span class="label pair-gap">${fmtStars(x.d)}★ apart</span></a>`).join('')}</div>`
      : '<p class="taste-none">No big disagreements yet.</p>'}
    ${same.length ? `<h2 class="label sub-h">Same rating<sup>${same.length}</sup></h2>
    <div class="same">${same.slice(0, 12).map(x => `<a class="same-c" href="${itemHref(x.it)}" title="${esc(x.it.details.title)}">${artBox(x.it.kind, x.it.details, 'card')}${starsEl(x.a)}</a>`).join('')}</div>` : ''}
  </section>`;
}

/* ---------- shows: each of you keeps your own place, so nobody spoils the other ---------- */
const progOn = () => isCloud() && !state.missing.has('show_progress');
const posOf = p => p.season == null ? -1 : p.season * 1000 + (p.episode || 0);
const SE = p => `S${p.season} E${p.episode}`;
/* where someone is: the place you reached together, or further if they went on alone */
function placeOf(it, uid) {
  const t = { season: it.season, episode: it.episode, alone: false };
  const own = progOn() && state.prog.get(`${uid}:${it.id}`);
  return own && own.season != null && posOf(own) > posOf(t) ? { season: own.season, episode: own.episode, alone: true } : t;
}
function epsApart(it, a, b) {
  const seasons = it.details.seasons || [];
  if (a.season === b.season || !seasons.length) return Math.max(1, (b.episode || 0) - (a.season === b.season ? (a.episode || 0) : 0));
  let n = 0;
  for (const s of seasons) {
    if (s.n < (a.season ?? 0) || s.n > b.season) continue;
    if (s.n === a.season) n += s.eps - (a.episode || 0);
    else if (s.n === b.season) n += b.episode || 0;
    else n += s.eps;
  }
  return Math.max(1, n);
}
function aheadLine(it) {
  const p = progOn() ? partner() : null; if (!p) return '';
  const me = placeOf(it, state.me.id), them = placeOf(it, p.id);
  if (them.alone && posOf(them) > posOf(me)) {
    const n = epsApart(it, me.season == null ? { season: 0, episode: 0 } : me, them);
    return `<p class="ahead">${miniSeal(p.id)}<span>${bdi(p.name)} is ${plural(n, 'episode', 'episodes')} ahead (${SE(them)}).</span></p>`;
  }
  if (me.alone && posOf(me) > posOf(them)) {
    const n = epsApart(it, them.season == null ? { season: 0, episode: 0 } : them, me);
    return `<p class="ahead">${miniSeal(state.me.id)}<span>You're ${plural(n, 'episode', 'episodes')} ahead (${SE(me)}).</span></p>`;
  }
  return '';
}
/* a review from further along than you are stays blurred until you ask for it */
const spoilOk = new Set();
function spoils(it, r) {
  if (it.kind !== 'show' || it.status !== 'watching' || !progOn() || r.season == null || r.user_id === state.me.id) return false;
  if (spoilOk.has(`${it.id}:${r.user_id}:${r.updated_at}`)) return false;
  return posOf(r) > posOf(placeOf(it, state.me.id));
}
async function watchAlone(it) {
  const cur = state.items.show.get(it.id), key = `${state.me.id}:${it.id}`, was = state.prog.get(key) || null;
  const from = placeOf(cur, state.me.id), nx = nextEp({ ...cur, season: from.season, episode: from.episode });
  if (!nx) { toast('That was the last episode'); return; }
  const row = { user_id: state.me.id, tmdb_id: Number(it.id), season: nx.season, episode: nx.episode, updated_at: nowISO() };
  state.prog.set(key, row); renderItem();
  try {
    await state.store.upsert('show_progress', row, ['user_id', 'tmdb_id']);
    toast(`${SE(nx)}, just you`, { label: 'Undo', run: async () => {
      try {
        if (was) await state.store.upsert('show_progress', was, ['user_id', 'tmdb_id']);
        else await state.store.remove('show_progress', { user_id: state.me.id, tmdb_id: Number(it.id) });
        if (was) state.prog.set(key, was); else state.prog.delete(key);
        if (state.route.v === 'item' && state.route.id === it.id && !state.dirty) renderItem();
      } catch (e) { toast('Could not undo: ' + why(e)); }
    } });
  } catch (e) {
    if (was) state.prog.set(key, was); else state.prog.delete(key);
    renderItem(); toast('Could not save: ' + why(e));
  }
}

/* ---------- memories: how we watched it and a note (photos live on places now; these helpers serve them) ---------- */
const memOn = () => isCloud() && !state.missing.has('memories');
const memKey = it => `${it.kind}:${it.id}`;
const HOW = { cinema: 'Cinema', home: 'Home', call: 'On a call', away: 'Somewhere else' };
const photoUrls = new Map();
const photoNow = path => { const c = photoUrls.get(path); return c && c.until > Date.now() ? c.url : ''; };
async function photoUrl(path) {
  const now = photoNow(path); if (now) return now;
  const { data, error } = await sb.storage.from('stubs').createSignedUrl(path, 3600);
  if (error) throw error;
  photoUrls.set(path, { url: data.signedUrl, until: Date.now() + 3500e3 });
  return data.signedUrl;
}
const photoImg = (path, alt = '') => { const u = photoNow(path); return `<img data-photo="${esc(path)}" alt="${esc(alt)}"${u ? ` src="${esc(u)}" class="ok"` : ''}>`; };
function fillPhotos(el) {
  $$('img[data-photo]:not([src])', el).forEach(async img => {
    try { img.src = await photoUrl(img.dataset.photo); } catch (e) { const f = img.closest('.polaroid'); if (f) f.classList.add('gone'); }
  });
}
/* phones take huge photos: keep a 1600px copy, which is plenty for a polaroid */
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That photo could not be opened. Try a JPEG or PNG.')); i.src = url; });
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);   /* a see-through PNG would turn black as a JPEG */
    g.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.84));
    if (!blob) throw new Error('That photo could not be opened. Try a JPEG or PNG.');
    return blob;
  } finally { URL.revokeObjectURL(url); }
}
function memoryHtml(it) {
  const m = state.mems.get(memKey(it)), head = '<div class="section-h label">Memory</div>';
  if (state.memEdit === memKey(it)) return head + memForm(it, m);
  if (!m) return `${head}<button type="button" class="mem-add" id="m-add"><span class="label">+ Add a note</span></button>`;
  const who = m.updated_by ? nameOf(m.updated_by) : '';
  return `${head}<article class="mem">
    <div class="mem-b">
      ${m.how && HOW[m.how] && it.kind !== 'book' ? `<dl><div><dt class="label">How</dt><dd>${HOW[m.how]}</dd></div></dl>` : ''}
      ${m.note ? `<p dir="auto">${esc(m.note)}</p>` : ''}
      <footer class="label"><span>${who ? 'Added by ' + bdi(who) : ''}</span><button type="button" class="text-btn label" id="m-edit">Edit</button></footer>
    </div>
  </article>`;
}
function memForm(it, m = {}) {
  const how = state.memDraft ? state.memDraft.how : m.how;
  return `<form class="mem-form" id="m-form" novalidate>
    ${it.kind !== 'book' ? `<div class="f"><span class="label" id="m-how-l">How</span><div class="seg label how" role="group" aria-labelledby="m-how-l">${Object.entries(HOW).map(([k, v]) =>
      `<button type="button" data-how="${k}" aria-pressed="${how === k}" class="${how === k ? 'on' : ''}">${v}</button>`).join('')}</div></div>` : ''}
    <label class="f" for="m-note"><span class="label">Note</span><textarea id="m-note" maxlength="1000" dir="auto" placeholder="Write a note…"></textarea></label>
    <div class="form-actions">${m.kind ? '<button type="button" class="text-btn label danger" id="m-del">Delete</button>' : ''}<span class="sp"></span>
      <button type="button" class="text-btn label" id="m-cancel">Cancel</button><button class="primary" id="m-save">Save</button></div>
  </form>`;
}
function wireMemory(it, el) {
  const key = memKey(it), m = state.mems.get(key);
  const add = $('#m-add', el), edit = $('#m-edit', el);
  const open = () => { state.memEdit = key; state.memDraft = { how: m ? m.how : null }; renderItem(); };
  if (add) add.onclick = open;
  if (edit) edit.onclick = open;
  const form = $('#m-form', el); if (!form) return;
  const d = state.memDraft || (state.memDraft = { how: m ? m.how : null });
  const note = $('#m-note', form);
  note.value = d.note ?? (m && m.note) ?? '';
  const keep = () => { state.dirty = true; d.note = note.value; };
  note.oninput = keep;
  $$('[data-how]', form).forEach(b => b.onclick = () => { keep(); d.how = d.how === b.dataset.how ? null : b.dataset.how; renderItem(); });
  const close = () => { state.memEdit = null; state.memDraft = null; state.dirty = false; renderItem(); };
  $('#m-cancel', form).onclick = close;
  const del = $('#m-del', form);
  if (del) del.onclick = async () => {
    if (!(await ask('Delete this memory?', '', 'Delete'))) return;
    try {
      await state.store.remove('memories', { kind: it.kind, item_id: it.id });
      state.mems.delete(key);
      if (m && m.photo) sb.storage.from('stubs').remove([m.photo]).catch(() => {});
      close(); toast('Deleted');
    } catch (err) { toast('Could not delete: ' + why(err)); }
  };
  form.onsubmit = async e => {
    e.preventDefault();
    const btn = $('#m-save', form); btn.disabled = true;
    const was = state.mems.get(key) || null;
    const photo = (was && was.photo) || null;   /* one kept from before photos moved to places stays as it was */
    try {
      const row = { kind: it.kind, item_id: it.id, place: null, how: it.kind !== 'book' ? d.how || null : null,
        note: note.value.trim() || null, photo, updated_by: state.me.id, updated_at: nowISO() };
      if (!row.how && !row.note && !row.photo) {
        if (was) await state.store.remove('memories', { kind: it.kind, item_id: it.id });
        state.mems.delete(key);
      } else {
        await state.store.upsert('memories', row, ['kind', 'item_id']);
        state.mems.set(key, row);
      }
      state.memEdit = null; state.memDraft = null; state.dirty = false;
      renderItem(); toast(state.mems.has(key) ? 'Saved' : 'Deleted');
    } catch (err) { btn.disabled = false; toast('Could not save: ' + why(err)); }
  };
}
/* a photo, full screen: tap anywhere or Escape to close */
function viewPhoto(img) {
  if (!img.src || $('.photo-ov')) return;
  const ov = document.createElement('div');
  ov.className = 'photo-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Photo');
  ov.innerHTML = `<img src="${esc(img.src)}" alt="${esc(img.alt)}"><button type="button" class="x" aria-label="Close">✕</button>`;
  const close = () => { document.removeEventListener('keydown', key, true); ov.classList.add('out'); holdStill(false); setTimeout(() => ov.remove(), calm() ? 0 : 200); img.focus({ preventScroll: true }); };
  const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } else if (e.key === 'Tab') { e.preventDefault(); $('.x', ov).focus(); } };
  ov.onclick = close;
  document.addEventListener('keydown', key, true);
  document.body.appendChild(ov); holdStill(true);
  $('.x', ov).focus({ preventScroll: true });
}
/* every stub we kept, newest night first, on Elkanaba */
function stubsHtml() {
  if (!memOn()) return '';
  const list = [...state.mems.values()].map(m => ({ m, it: state.items[m.kind] && state.items[m.kind].get(String(m.item_id)) })).filter(x => x.it)
    .map(x => ({ ...x, when: x.it.date || String(x.m.updated_at || '').slice(0, 10) })).sort((a, b) => String(b.when).localeCompare(String(a.when)));
  const head = `<div class="section-h label"><span>Memories</span></div>`;
  if (!list.length) return `<section class="stubs">${head}<div class="empty"><strong>No memories yet</strong>Add one from any film, show or book.</div></section>`;
  return `<section class="stubs">${head}<ol class="tl">${list.map(({ m, it }, i) => {
    const d = asDate(it.date || m.updated_at);
    return `<li style="--i:${Math.min(i, 12)}"><a href="${itemHref(it)}" class="tl-a">
      <span class="tl-d label"><b>${d.toLocaleDateString('en-GB', { day: 'numeric' })}</b>${esc(d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }))}</span>
      <span class="tl-pic"><span class="tl-art">${artBox(it.kind, it.details, 'thumb')}</span></span>
      <span class="tl-b"><b class="t">${bdi(it.details.title)}</b>${it.kind !== 'book' && HOW[m.how] ? `<span class="tl-where">${HOW[m.how]}</span>` : ''}${m.note ? `<span class="tl-note" dir="auto">${esc(m.note)}</span>` : ''}</span>
    </a></li>`;
  }).join('')}</ol></section>`;
}

/* ---------- our year: a few cards to tap through, from what we finished that year ---------- */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function doneIn(year) {
  const out = [];
  for (const [kind, K] of Object.entries(KINDS)) for (const it of state.items[kind].values())
    if (it.status === K.done && it.date && String(it.date).slice(0, 4) === String(year)) out.push(it);
  return out;
}
function wrapYears() {
  const ys = new Set();
  for (const [kind, K] of Object.entries(KINDS)) for (const it of state.items[kind].values()) if (it.status === K.done && it.date) ys.add(Number(String(it.date).slice(0, 4)));
  return [...ys].filter(Boolean).sort((a, b) => b - a);
}
function wrapSlides(year) {
  const all = doneIn(year), by = k => all.filter(it => it.kind === k);
  const films = by('film'), shows = by('show'), books = by('book');
  const p = isCloud() ? partner() : null, now = new Date(), soFar = year === now.getFullYear() && !(now.getMonth() === 11 && now.getDate() === 31);
  const slides = [];
  const num = n => n.toLocaleString('en-GB');
  slides.push({ cls: 'w-intro', html: `<div class="w-kick label">${soFar ? 'So far' : 'Our year'}</div><div class="w-year">${year}</div>
    <div class="couple" data-art="plain" role="img" aria-label="A lime and a clementine holding hands"></div>
    <p class="w-sub">Films, shows and books${soFar ? ', up to today' : ''}.</p>` });
  if (films.length) {
    const mins = films.reduce((s, it) => s + (it.details.runtime || 0), 0), hours = Math.round(mins / 60);
    slides.push({ cls: 'w-red', html: `<div class="w-kick label">Films</div><div class="w-big">${num(films.length)}</div><p class="w-sub">${films.length === 1 ? 'film' : 'films'} watched together${hours ? `, about ${plural(hours, 'hour', 'hours')} in all` : ''}.</p>
      <div class="w-strip">${films.slice().sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(-7).map(it => `<span>${artBox('film', it.details, 'card')}</span>`).join('')}</div>` });
  }
  if (shows.length || books.length) {
    const eps = shows.reduce((s, it) => s + (it.details.episodes || 0), 0), pages = books.reduce((s, it) => s + (it.details.pages || 0), 0);
    slides.push({ cls: 'w-paper', html: `<div class="w-two">
      ${shows.length ? `<div><div class="w-kick label">Shows</div><div class="w-big">${num(shows.length)}</div><p class="w-sub">${shows.length === 1 ? 'show' : 'shows'} finished${eps ? `, ${num(eps)} episodes` : ''}</p></div>` : ''}
      ${books.length ? `<div><div class="w-kick label">Books</div><div class="w-big">${num(books.length)}</div><p class="w-sub">${books.length === 1 ? 'book' : 'books'} read${pages ? `, ${num(pages)} pages` : ''}</p></div>` : ''}
    </div>` });
  }
  const months = new Array(12).fill(0); for (const it of all) months[Number(String(it.date).slice(5, 7)) - 1]++;
  const top = Math.max(...months);
  if (all.length >= 3 && top >= 2) {
    const mi = months.indexOf(top);
    slides.push({ cls: 'w-dark', html: `<div class="w-kick label">Busiest month</div><div class="w-mid">${MONTHS[mi]}</div><p class="w-sub">${plural(top, 'thing', 'things')} finished.</p>
      <div class="w-bars" aria-hidden="true">${months.map((n, i) => `<i style="--h:${top ? Math.max(4, Math.round(n / top * 100)) : 4}%"${i === mi ? ' class="on"' : ''}><b>${MONTHS[i][0]}</b></i>`).join('')}</div>` });
  }
  const rated = all.map(it => ({ it, avg: seenAvg(it) })).filter(x => x.avg != null).sort((a, b) => b.avg - a.avg || String(b.it.date).localeCompare(String(a.it.date)));
  if (rated.length) {
    const fav = rated[0].it, rs = revsFor(fav.kind, fav.id).filter(r => r.stars != null);
    slides.push({ cls: 'w-paper', html: `<div class="w-kick label">Our favourite</div>
      <div class="w-poster">${artBox(fav.kind, fav.details, 'card')}</div><div class="w-title">${bdi(fav.details.title)}</div>
      <div class="w-stars">${rs.map(r => `<span>${miniSeal(r.user_id)}${starsEl(r.stars)}</span>`).join('')}</div>` });
  }
  if (p) {
    const pairs = tastePairs(p).filter(x => all.includes(x.it)), gap = pairs.filter(x => x.d >= 1).sort((a, b) => b.d - a.d)[0];
    if (gap) slides.push({ cls: 'w-red', html: `<div class="w-kick label">We disagreed most on</div>
      <div class="w-poster sm">${artBox(gap.it.kind, gap.it.details, 'card')}</div><div class="w-title">${bdi(gap.it.details.title)}</div>
      <div class="w-stars"><span>${miniSeal(state.me.id)}${starsEl(gap.a)}</span><span>${miniSeal(p.id)}${starsEl(gap.b)}</span></div>` });
  }
  const genres = new Map(); for (const it of [...films, ...shows]) for (const g of it.details.genres || []) genres.set(g, (genres.get(g) || 0) + 1);
  const g = [...genres.entries()].sort((a, b) => b[1] - a[1]);
  if (g.length && g[0][1] >= 2) slides.push({ cls: 'w-dark', html: `<div class="w-kick label">Most watched</div><div class="w-mid">${esc(g[0][0])}</div>
    <p class="w-sub">${g.slice(1, 4).map(x => esc(x[0])).join(', ')}${g.length > 1 ? ' after that.' : ''}</p>` });
  if (p) {
    const mine = all.filter(it => it.added_by === state.me.id).length, theirs = all.filter(it => it.added_by === p.id).length;
    if (mine + theirs >= 2) slides.push({ cls: 'w-paper', html: `<div class="w-kick label">Who picked</div>
      <div class="w-who"><div>${sealHtml(state.me.id, state.me.name)}<b>${mine}</b><span class="label">${esc(state.me.name)}</span></div><div>${sealHtml(p.id, p.name)}<b>${theirs}</b><span class="label">${bdi(p.name)}</span></div></div>
      <p class="w-sub">Of what we finished, who put it on the list.</p>` });
  }
  if (memOn()) {
    const ms = [...state.mems.values()].filter(m => { const it = state.items[m.kind] && state.items[m.kind].get(String(m.item_id)); return it && all.includes(it); });
    if (ms.length) {
      slides.push({ cls: 'w-red', html: `<div class="w-kick label">Memories</div><div class="w-big">${ms.length}</div><p class="w-sub">${ms.length === 1 ? 'memory' : 'memories'} kept.</p>` });
    }
  }
  slides.push({ cls: 'w-intro', html: `<div class="w-year sm">${year}</div><p class="w-sub">${plural(all.length, 'thing', 'things')} together${soFar ? ' so far' : ''}.</p>
    <button type="button" class="primary w-close">Close</button>` });
  return slides;
}
function openWrapped(year) {
  if ($('.wrap')) return;
  const slides = wrapSlides(year);
  let i = 0;
  const ov = document.createElement('div');
  ov.className = 'wrap'; ov.tabIndex = -1; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', `Our ${year}`);
  ov.innerHTML = `<div class="w-bar" aria-hidden="true">${slides.map(() => '<i><b></b></i>').join('')}</div>
    <button type="button" class="x" aria-label="Close">✕</button>
    <div class="w-stage" aria-live="polite"></div>
    <button type="button" class="w-nav prev" aria-label="Previous"></button><button type="button" class="w-nav next" aria-label="Next"></button>`;
  const stage = $('.w-stage', ov), bars = $$('.w-bar i', ov);
  const show = n => {
    i = Math.max(0, Math.min(slides.length - 1, n));
    stage.className = 'w-stage ' + slides[i].cls;
    ov.dataset.tone = slides[i].cls;
    stage.innerHTML = `<div class="w-slide">${slides[i].html}</div>`;
    bars.forEach((b, k) => b.className = k < i ? 'done' : k === i ? 'now' : '');
    fillPhotos(stage);
    const c = $('.w-close', stage); if (c) c.onclick = e => { e.stopPropagation(); close(); };
  };
  const close = () => { document.removeEventListener('keydown', key, true); ov.classList.add('out'); holdStill(false); setTimeout(() => ov.remove(), calm() ? 0 : 250); const b = $('#wrap-go'); if (b) b.focus({ preventScroll: true }); };
  const key = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); if (i < slides.length - 1) show(i + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); show(i - 1); }
  };
  $('.x', ov).onclick = close;
  $('.prev', ov).onclick = () => show(i - 1);
  $('.next', ov).onclick = () => { if (i < slides.length - 1) show(i + 1); };
  /* swipe like a story */
  let sx = null;
  ov.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
  ov.addEventListener('touchend', e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 50) show(i + (dx < 0 ? 1 : -1)); }, { passive: true });
  document.addEventListener('keydown', key, true);
  document.body.appendChild(ov); holdStill(true);
  show(0);
  ov.focus({ preventScroll: true });
}
function wrapHtml() {
  const ys = wrapYears(); if (!ys.length) return '';
  const y = ys[0];
  return `<section class="wrapped">
    <div class="section-h label"><span>Our year</span></div>
    <button type="button" class="wrap-card" id="wrap-go" data-year="${y}">
      <span class="wrap-y">${y}</span><span class="wrap-t"><b>${y === new Date().getFullYear() ? 'Our year so far' : `Our ${y}`}</b><small>${plural(doneIn(y).length, 'thing', 'things')} finished · tap to see</small></span><span class="wrap-arrow" aria-hidden="true">→</span>
    </button>
    ${ys.length > 1 ? `<div class="wrap-more label">${ys.slice(1).map(x => `<button type="button" class="text-btn label" data-year="${x}">${x}</button>`).join('')}</div>` : ''}
  </section>`;
}

/* ---------- map: places we've been (a pin with the date and a note) and places we want to go ---------- */
/* Google Maps loads only when the Map tab is first opened (or quietly once the app is idle), so nothing else gets slower.
   One row per visit; visits to the same Google place share its pin. A want-to-go row (want = true) has no date until we go. */
const MAP_START = { center: { lat: 38, lng: 20 }, zoom: 3 };   /* Europe and Egypt, until there are places to show */
const PLACE_FIELDS = ['id', 'displayName', 'formattedAddress', 'location'];
const mapState = { map: null, lib: null, failed: '', dark: null, markers: new Map(), draftPin: null, mePin: null,
  sel: null, draft: null, editing: false, went: false, tab: 'been', tabPicked: false, sugg: [], token: null, seq: 0, fitted: false };
let mapsLoading = null;
const placesOn = () => !blocked('places');
const placeList = () => [...state.places.values()].sort((a, b) =>
  String(b.visited_on || '').localeCompare(String(a.visited_on || '')) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
const beenList = () => placeList().filter(p => !p.want);
const wantList = () => placeList().filter(p => p.want);
/* every visit to the same place: by Google's id, or by the exact spot for a place without one */
const visitsOf = p => beenList().filter(x => p.place_id ? x.place_id === p.place_id : (!x.place_id && x.lat === p.lat && x.lng === p.lng));
const pinKey = p => p.place_id || `${p.lat},${p.lng}`;
const gmapsUrl = p => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.lat},${p.lng}`)}${p.place_id ? `&query_place_id=${encodeURIComponent(p.place_id)}` : ''}`;

function loadMaps() {
  if (window.google && google.maps && google.maps.importLibrary) return Promise.resolve();
  if (!C.MAPS_KEY) return Promise.reject(new Error('nokey'));
  if (!mapsLoading) mapsLoading = new Promise((resolve, reject) => {
    window.__mapsReady = () => { delete window.__mapsReady; resolve(); };
    /* Google calls this when it refuses the key (wrong site, API not switched on, no billing) */
    window.gm_authFailure = () => { mapState.failed = 'key'; mapMessage(); };
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(C.MAPS_KEY)}&v=weekly&loading=async&callback=__mapsReady`;
    s.async = true;
    s.onerror = () => { mapsLoading = null; s.remove(); reject(new Error('offline')); };
    document.head.appendChild(s);
  });
  return mapsLoading;
}
async function mapLibs() {
  if (!mapState.lib) {
    await loadMaps();
    const [core, maps, marker, places] = await Promise.all(['core', 'maps', 'marker', 'places'].map(n => google.maps.importLibrary(n)));
    mapState.lib = { core, maps, marker, places };
  }
  return mapState.lib;
}

function renderMap() {
  const el = $('#view-map');
  if (!placesOn()) {
    mapState.shell = false;
    el.innerHTML = `<div class="mapv"><div class="programme"><h1 class="shelf-h">Map</h1></div>
      <div class="empty"><strong>One more step</strong>The map needs the places table. Apply the database migrations in Supabase, then refresh this page.</div></div>`;
    return;
  }
  if (!mapState.shell || !$('#map-canvas', el)) {
    mapState.shell = true;
    mapState.map = null; mapState.markers = new Map(); mapState.draftPin = null; mapState.mePin = null; mapState.fitted = false;
    el.innerHTML = `<div class="mapv">
      <h1 class="sr-only">Map</h1>
      <div class="map-box">
        <div class="map-canvas" id="map-canvas" role="region" aria-label="Map"></div>
        <div class="map-search">
          <label class="search map-q" for="map-q">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></svg>
            <input id="map-q" type="search" placeholder="hane7tal eh?" aria-label="Search for a place" autocomplete="off" enterkeyhint="search"
              role="combobox" aria-expanded="false" aria-controls="map-sugg" aria-autocomplete="list">
          </label>
          <div class="results map-sugg" id="map-sugg" role="listbox" aria-label="Places" hidden></div>
        </div>
        <button type="button" class="map-me" id="map-me" aria-label="Show where I am">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.5"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/><circle cx="12" cy="12" r="7"/></svg>
        </button>
        <div class="map-msg" id="map-msg" hidden></div>
        <div class="map-card" id="map-card" hidden></div>
      </div>
      <section class="places" aria-label="Places">
        <div class="seg label pl-tabs" id="pl-tabs" role="group" aria-label="Show"></div>
        <div id="places-list"></div>
      </section>
    </div>`;
    wireMap(el);
  }
  const r = state.route;
  if (r && r.id && state.places.has(r.id)) { mapState.sel = r.id; mapState.draft = null; mapState.editing = false; mapState.went = false; mapState.tab = state.places.get(r.id).want ? 'want' : 'been'; }
  drawPlaces();
  drawCard();
  startMap();
}
/* fresh data: pins, list and card catch up without rebuilding the map */
function paintMap() {
  if (!placesOn() || !mapState.shell) { renderMap(); return; }
  if (mapState.sel && !state.places.has(mapState.sel)) { mapState.sel = null; mapState.editing = false; mapState.went = false; }
  drawPlaces();
  /* a half-filled form stays as it is (Been or Want to go, what was typed) while the other one's changes come in */
  const formOpen = $('.pl-form') && (mapState.draft || mapState.editing);
  if (!typing() && !formOpen) drawCard();
  drawPins(false);
}

async function startMap() {
  const dark = document.documentElement.dataset.mode === 'evening';
  /* the colours are fixed when the map is made: a new theme needs a new map */
  if (mapState.map && mapState.dark !== dark) { for (const m of mapState.markers.values()) m.map = null; mapState.markers.clear(); mapState.map = null; mapState.draftPin = null; mapState.mePin = null; }
  if (mapState.map || mapState.starting) { drawPins(false); return; }
  mapState.starting = true;
  try {
    const { maps } = await mapLibs();
    const el = $('#map-canvas'); if (!el) return;
    el.innerHTML = '';
    mapState.dark = dark;
    mapState.map = new maps.Map(el, { ...MAP_START, mapId: C.MAP_ID || 'DEMO_MAP_ID', colorScheme: dark ? 'DARK' : 'LIGHT',
      disableDefaultUI: true, zoomControl: !(window.matchMedia && matchMedia('(pointer: coarse)').matches),   /* phones pinch */
      clickableIcons: true, gestureHandling: 'greedy', keyboardShortcuts: true });
    mapState.map.addListener('click', onMapClick);
    if (mapState.failed !== 'key') mapState.failed = '';
    mapMessage();
    drawPins(true);
  } catch (e) {
    mapState.failed = e && e.message === 'nokey' ? 'nokey' : 'offline';
    mapMessage();
  } finally { mapState.starting = false; }
}
function mapMessage() {
  const box = $('#map-msg'); if (!box) return;
  const text = { nokey: 'The map needs a Google Maps key in config.js. See README.md.',
    offline: 'The map needs a connection. Your places are listed below.',
    key: 'Google refused the map key. Check it in Google Cloud (see README.md).' }[mapState.failed];
  box.hidden = !text; box.textContent = text || '';
  $('.map-box').classList.toggle('dead', !!text);
}

/* our pins: her lime and clementine, stuck in the map on a silver pin (the blue dot for "you are here" stays plain);
   a place we only want to go is the same pair in grey, in colour once tapped */
const PIN_H = 55;   /* how tall our pin stands, in pixels (style.css: .pin) */
const PAIR = '<img src="art/lime.webp" alt="" draggable="false"><img src="art/clementine.webp" alt="" draggable="false">';
function pinEl(cls) {
  const d = document.createElement('div'); d.className = 'pin ' + cls;
  d.innerHTML = cls === 'me' ? '<i></i>' : `<span class="pin-pair">${PAIR}</span><i class="pin-needle"></i>`;
  return d;
}
function drawPins(fit) {
  if (!mapState.map) return;
  const { marker } = mapState.lib;
  const groups = new Map();
  for (const p of [...beenList(), ...wantList()]) if (!groups.has(pinKey(p))) groups.set(pinKey(p), p);   /* newest visit stands for the place */
  for (const [k, m] of mapState.markers) if (!groups.has(k)) { m.map = null; mapState.markers.delete(k); }
  const selKey = mapState.sel && state.places.has(mapState.sel) ? pinKey(state.places.get(mapState.sel)) : null;
  for (const [k, p] of groups) {
    let m = mapState.markers.get(k);
    if (!m) {
      m = new marker.AdvancedMarkerElement({ map: mapState.map, position: { lat: p.lat, lng: p.lng }, title: p.name, content: pinEl('saved'), gmpClickable: true });
      m.addEventListener('gmp-click', () => { const top = [...beenList(), ...wantList()].find(x => pinKey(x) === k); if (top) selectPlace(top.id, false); });
      mapState.markers.set(k, m);
    } else { m.position = { lat: p.lat, lng: p.lng }; m.title = p.name; }
    m.content.classList.toggle('on', k === selKey);
    m.content.classList.toggle('want', !!p.want);
    m.zIndex = k === selKey ? 10 : null;
  }
  const d = mapState.draft;
  if (d && !mapState.editing) {
    if (!mapState.draftPin) mapState.draftPin = new marker.AdvancedMarkerElement({ map: mapState.map, content: pinEl('new'), zIndex: 20 });
    mapState.draftPin.position = { lat: d.lat, lng: d.lng }; mapState.draftPin.map = mapState.map;
  } else if (mapState.draftPin) mapState.draftPin.map = null;
  if (fit) {
    const r = state.route;
    if (r && r.id && state.places.has(r.id)) focusPlace(state.places.get(r.id));
    else if (!mapState.fitted) fitAll();
  }
}
function fitAll() {
  const all = placeList(); if (!mapState.map || !all.length) return;
  mapState.fitted = true;
  if (all.length === 1) { mapState.map.setCenter({ lat: all[0].lat, lng: all[0].lng }); mapState.map.setZoom(15); return; }
  const b = new mapState.lib.core.LatLngBounds();
  for (const p of all) b.extend({ lat: p.lat, lng: p.lng });
  mapState.map.fitBounds(b, 56);
}
function focusPlace(p) {
  if (!mapState.map) return;
  mapState.fitted = true;
  mapState.map.panTo({ lat: p.lat, lng: p.lng });
  if ((mapState.map.getZoom() || 0) < 15) mapState.map.setZoom(16);
  /* the card covers the bottom of the map on a phone: move the pin up into the clear space between the search box and the card */
  const card = $('#map-card'), box = $('.map-box'), search = $('.map-search');
  if (!card || card.hidden || !box) return;
  const b = box.getBoundingClientRect(), c = card.getBoundingClientRect(), mid = b.left + b.width / 2;
  if (c.left < mid && c.right > mid) {
    const top = search ? Math.max(b.top, search.getBoundingClientRect().bottom) : b.top;
    const tip = (top + Math.max(top, c.top)) / 2 + PIN_H / 2;   /* the pin stands above its tip: centre the whole pin in the gap */
    mapState.map.panBy(0, Math.round(b.top + b.height / 2 - tip));
  }
}

function drawPlaces() {
  const list = $('#places-list'); if (!list) return;
  const been = beenList(), want = wantList();
  if (!mapState.tabPicked && !been.length && want.length) mapState.tab = 'want';   /* open on the list that has places */
  const tab = mapState.tab;
  $('#pl-tabs').innerHTML = [['been', 'Been', been.length], ['want', 'Want to go', want.length]].map(([v, t, n]) =>
    `<button type="button" data-pltab="${v}" aria-pressed="${tab === v}" class="${tab === v ? 'on' : ''}">${t} <span class="pl-n">${n}</span></button>`).join('');
  const all = tab === 'want' ? want : been;
  if (!all.length) { list.innerHTML = '<div class="empty"><strong>No places yet</strong>Search for a place, or tap one on the map.</div>'; return; }
  let year = null;
  const yearsShown = tab === 'been' && new Set(all.map(p => String(p.visited_on).slice(0, 4))).size > 1;
  list.innerHTML = all.map(p => {
    const y = String(p.visited_on || '').slice(0, 4);
    const head = yearsShown && y !== year ? `<h3 class="label places-y">${esc(y)}</h3>` : '';
    year = y;
    return `${head}<button type="button" class="pl-row${p.id === mapState.sel ? ' on' : ''}" data-place="${esc(p.id)}">
      ${p.photo && !p.want ? `<span class="pl-pic" aria-hidden="true">${photoImg(p.photo)}</span>` : `<span class="pl-pair${p.want ? ' want' : ''}" aria-hidden="true">${PAIR}</span>`}
      <span class="pl-t"><b>${bdi(p.name)}</b>${p.note ? `<small dir="auto">${esc(p.note)}</small>` : p.address ? `<small>${bdi(p.address)}</small>` : ''}</span>
      ${p.want ? '' : `<span class="label pl-d">${esc(fmtShort(p.visited_on))}</span>`}</button>`;
  }).join('');
  if (isCloud()) fillPhotos(list);
}

function drawCard() {
  const card = $('#map-card'); if (!card) return;
  const p = mapState.sel && state.places.get(mapState.sel), d = mapState.draft;
  if (!p && !d) { card.hidden = true; card.innerHTML = ''; return; }
  card.hidden = false;
  if (d || mapState.editing) { placeForm(card, mapState.editing ? p : d); return; }
  const visits = visitsOf(p), others = visits.filter(x => x.id !== p.id);
  const pic = isCloud() && !p.want && p.photo, behind = pic ? others.filter(x => x.photo).slice(0, 2) : [];
  card.innerHTML = `<article class="pl-card${pic ? ' has-photo' : ''}" aria-labelledby="pl-h">
    <button type="button" class="x" data-pl="close" aria-label="Close">✕</button>
    <div class="pl-top">
      ${pic ? `<div class="pl-stack">${behind.map((x, i) => `<figure class="polaroid behind b${i}" aria-hidden="true">${photoImg(x.photo)}</figure>`).join('')}<figure class="polaroid">${photoImg(p.photo, 'Our photo from ' + p.name)}</figure></div>` : ''}
      <div><h2 id="pl-h">${bdi(p.name)}</h2>
      ${p.address ? `<p class="pl-addr">${bdi(p.address)}</p>` : ''}
      <p class="label pl-when">${p.want ? 'Want to go' : esc(fmtLong(p.visited_on))}</p></div>
    </div>
    ${p.note ? `<p class="pl-note" dir="auto">${esc(p.note)}</p>` : ''}
    ${others.length ? `<p class="pl-more label">Also here: ${others.map(x => `<button type="button" class="text-btn label" data-visit="${esc(x.id)}">${esc(fmtShort(x.visited_on))}</button>`).join(' ')}</p>` : ''}
    <footer class="pl-foot label">
      <span>${addedBy(p) ? 'Added by ' + bdi(nameOf(p.added_by)) : ''}</span>
      <a class="text-btn label" href="${esc(gmapsUrl(p))}" target="_blank" rel="noopener">Open in Google Maps</a>
    </footer>
    <div class="pl-acts">
      ${p.want ? '<button type="button" class="text-btn label" data-pl="went">We went</button>' : '<button type="button" class="text-btn label" data-pl="again">Another visit</button>'}
      <button type="button" class="text-btn label" data-pl="edit">Edit</button>
      <button type="button" class="text-btn label danger" data-pl="del">Delete</button>
    </div>
  </article>`;
  if (pic) wireStack(card, p, visits);
}
/* the photo opens big on a tap; a swipe flips to the next visit's (or the one before) */
function wireStack(card, p, visits) {
  fillPhotos(card);
  const img = $('.pl-stack .polaroid:not(.behind) img', card); if (!img) return;
  img.tabIndex = 0; img.setAttribute('role', 'button'); img.setAttribute('aria-label', 'Open the photo');
  img.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); viewPhoto(img); } };
  const withPics = visits.filter(x => x.photo), at = withPics.findIndex(x => x.id === p.id);
  let x0 = null, moved = false;
  img.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; moved = false; }, { passive: true });
  img.addEventListener('touchend', e => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) < 40 || withPics.length < 2) return;
    moved = true;
    const next = withPics[(at + (dx < 0 ? 1 : -1) + withPics.length) % withPics.length];
    selectPlace(next.id, false);
  }, { passive: true });
  img.onclick = () => { if (!moved) viewPhoto(img); moved = false; };
}
function placeForm(card, p) {
  const isNew = !mapState.editing, want = !!p.want && !mapState.went;
  dropPhotoDraft(); mapState.photo = { had: !isNew && p.photo ? p.photo : null };
  card.innerHTML = `<form class="pl-card pl-form" novalidate aria-labelledby="pl-h" data-want="${want}">
    <button type="button" class="x" data-pl="cancel" aria-label="Cancel">✕</button>
    <h2 id="pl-h" class="sr-only">${isNew ? 'Add this place' : 'Edit this place'}</h2>
    <div class="seg label pl-kind" role="group" aria-label="Been or want to go">${[['been', 'Been'], ['want', 'Want to go']].map(([v, t]) =>
      `<button type="button" data-plkind="${v}" aria-pressed="${(v === 'want') === want}" class="${(v === 'want') === want ? 'on' : ''}">${t}</button>`).join('')}</div>
    <label class="field"><span class="label">Name</span><input id="pl-name" type="text" maxlength="200" required value="${esc(p.name || '')}" dir="auto" autocomplete="off"></label>
    ${p.address ? `<p class="pl-addr">${bdi(p.address)}</p>` : ''}
    <label class="field pl-date-f"${want ? ' hidden' : ''}><span class="label">Date</span><input id="pl-date" type="date" required max="${today()}" value="${esc(p.visited_on || today())}"></label>
    <label class="field"><span class="label">Note</span><textarea id="pl-note" rows="3" maxlength="4000" dir="auto" placeholder="${want ? '' : 'What we did there'}">${esc(p.note || '')}</textarea></label>
    ${isCloud() ? `<div class="mem-photo pl-photo"${want ? ' hidden' : ''}></div>` : ''}
    <div class="pl-acts"><button type="button" class="text-btn label" data-pl="cancel">Cancel</button><button class="primary" id="pl-save">Save</button></div>
  </form>`;
  const form = $('form', card);
  form.onsubmit = e => { e.preventDefault(); savePlace(p, isNew); };
  drawFormPhoto();
}
const dropPhotoDraft = () => { if (mapState.photo && mapState.photo.preview) URL.revokeObjectURL(mapState.photo.preview); mapState.photo = null; };
/* the photo part of the form, redrawn on its own so what was typed stays */
function drawFormPhoto() {
  const box = $('.pl-photo'), d = mapState.photo; if (!box || !d) return;
  const shown = d.preview ? `<img src="${esc(d.preview)}" alt="" class="ok">` : !d.drop && d.had ? photoImg(d.had) : '';
  box.innerHTML = `<figure class="polaroid${shown ? '' : ' empty'}">${shown || '<span class="label">No photo</span>'}</figure>
    <div class="mem-photo-acts">
      <label class="secondary" for="pl-file">${shown ? 'Change photo' : 'Add photo'}</label>
      <input type="file" id="pl-file" accept="image/*" class="sr-only">
      ${shown ? '<button type="button" class="text-btn label" id="pl-unphoto">Remove photo</button>' : ''}
    </div>`;
  fillPhotos(box);
  $('#pl-file', box).onchange = async e => {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    try {
      const blob = await shrink(file);
      if (d.preview) URL.revokeObjectURL(d.preview);
      d.blob = blob; d.preview = URL.createObjectURL(blob); d.drop = false;
      drawFormPhoto();
    } catch (err) { toast(err.message); }
  };
  const un = $('#pl-unphoto', box);
  if (un) un.onclick = () => { if (d.preview) URL.revokeObjectURL(d.preview); d.blob = null; d.preview = null; d.drop = true; drawFormPhoto(); };
}
/* Been / Want to go in the form: flips the date on or off without losing what was typed */
function setKind(kind) {
  const form = $('.pl-form'); if (!form) return;
  form.dataset.want = String(kind === 'want');
  $$('[data-plkind]', form).forEach(b => { const on = b.dataset.plkind === kind; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  $('.pl-date-f', form).hidden = kind === 'want';
  const ph = $('.pl-photo', form); if (ph) ph.hidden = kind === 'want';
  $('#pl-note').placeholder = kind === 'want' ? '' : 'What we did there';
}

async function savePlace(p, isNew) {
  const name = $('#pl-name').value.trim(), want = $('.pl-form').dataset.want === 'true', note = $('#pl-note').value.trim();
  const date = want ? null : $('#pl-date').value;
  if (!name) { toast('Give the place a name'); $('#pl-name').focus(); return; }
  if (!want && !/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Pick the date you went'); $('#pl-date').focus(); return; }
  const btn = $('#pl-save'); btn.disabled = true;
  const d = mapState.photo || {}, id = isNew ? uuid() : p.id;
  const was = isNew ? null : p.photo || null;
  let photo = want || d.drop ? null : was, uploaded = null;
  const row = isNew
    ? { id, place_id: p.place_id || null, name, address: p.address || null, lat: p.lat, lng: p.lng, want, visited_on: date, note: note || null,
        added_by: isCloud() ? state.me.id : null, created_at: nowISO(), updated_at: nowISO() }
    : { ...p, name, want, visited_on: date, note: note || null, updated_at: nowISO() };
  try {
    if (d.blob && !want && isCloud()) {
      uploaded = `places/${id}/${uuid()}.jpg`;
      const { error } = await sb.storage.from('stubs').upload(uploaded, await d.blob.arrayBuffer(), { contentType: 'image/jpeg', upsert: false });
      if (error) { uploaded = null; throw error; }
      photo = uploaded;
      if (d.preview) { photoUrls.set(uploaded, { url: d.preview, until: Date.now() + 3500e3 }); d.preview = null; }   /* the preview stays as its picture */
    }
    if (photo || was) row.photo = photo;
    await state.store.upsert('places', row, ['id']);
    if (was && was !== photo) sb.storage.from('stubs').remove([was]).catch(() => {});
    dropPhotoDraft();
    state.places.set(row.id, row);
    mapState.draft = null; mapState.editing = false; mapState.went = false; mapState.sel = row.id; mapState.tab = want ? 'want' : 'been';
    if (document.activeElement) document.activeElement.blur();
    paintMap(); drawCard(); toast('Saved');
  } catch (err) {
    if (uploaded) sb.storage.from('stubs').remove([uploaded]).catch(() => {});
    btn.disabled = false; toast('Could not save: ' + why(err));
  }
}
function deletePlace(p) {
  const ref = {};
  state.places.delete(p.id);
  mapState.sel = null;
  ref.held = hold({ op: 'remove', table: 'places', match: { id: p.id } }, p.photo && isCloud() ? () => sb.storage.from('stubs').remove([p.photo]).catch(() => {}) : null);
  paintMap(); drawCard();
  toast('Deleted', { label: 'Undo', run: () => {
    if (!unhold(ref.held)) { toast('Too late to undo'); return; }
    state.places.set(p.id, p); mapState.sel = p.id; paintMap(); drawCard();
  } });
}

function selectPlace(id, pan = true) {
  const p = state.places.get(id); if (!p) return;
  mapState.sel = id; mapState.draft = null; mapState.editing = false; mapState.went = false; mapState.tab = p.want ? 'want' : 'been';
  closeSugg();
  drawPlaces(); drawCard(); drawPins(false);
  if (pan) focusPlace(p);
}
function closeCard() {
  mapState.sel = null; mapState.draft = null; mapState.editing = false; mapState.went = false;
  drawPlaces(); drawCard(); drawPins(false);
}
/* a place from Google, about to be added (or the visits we already have there) */
function offerPlace(gp) {
  const have = gp.place_id && placeList().find(x => x.place_id === gp.place_id);
  if (have) { selectPlace(have.id); return; }
  mapState.sel = null; mapState.editing = false; mapState.went = false;
  mapState.draft = { ...gp, want: mapState.tab === 'want', visited_on: today(), note: '' };   /* from the Want to go list: saved as want to go */
  drawPlaces(); drawCard(); drawPins(false); focusPlace(gp);
}
async function fetchPlace(place) {
  await place.fetchFields({ fields: PLACE_FIELDS });
  const loc = place.location;
  return { place_id: place.id, name: place.displayName || '', address: place.formattedAddress || '', lat: loc.lat(), lng: loc.lng() };
}
async function onMapClick(e) {
  if (e.placeId) {
    if (e.stop) e.stop();   /* our card, not Google's little window */
    try { offerPlace(await fetchPlace(new mapState.lib.places.Place({ id: e.placeId }))); }
    catch (err) { toast('Could not open that place: ' + why(err)); }
    return;
  }
  if (mapState.sel || mapState.draft) closeCard();
}

/* search: Google's suggestions, near what the map shows */
let suggT;
function onMapSearch() {
  const q = $('#map-q').value.trim();
  clearTimeout(suggT);
  if (q.length < 2) { closeSugg(); return; }
  suggT = setTimeout(async () => {
    const seq = ++mapState.seq;
    try {
      const { places } = await mapLibs();
      if (!mapState.token) mapState.token = new places.AutocompleteSessionToken();
      const req = { input: q, sessionToken: mapState.token };
      const bounds = mapState.map && mapState.map.getBounds();
      if (bounds) req.locationBias = bounds;
      const { suggestions } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions(req);
      if (seq !== mapState.seq) return;
      mapState.sugg = (suggestions || []).map(s => s.placePrediction).filter(Boolean).slice(0, 6);
      drawSugg(q);
    } catch (err) {
      if (seq !== mapState.seq) return;
      mapState.sugg = [];
      const box = $('#map-sugg'); box.hidden = false;
      box.innerHTML = `<div class="res-msg">${esc(err && err.message === 'nokey' ? 'Search needs a Google Maps key.' : 'Search needs a connection.')}</div>`;
    }
  }, 180);
}
function drawSugg(q) {
  const box = $('#map-sugg'), inp = $('#map-q');
  if (!mapState.sugg.length) { box.innerHTML = `<div class="res-msg">Nothing found for “${esc(q)}”</div>`; box.hidden = false; inp.setAttribute('aria-expanded', 'true'); return; }
  box.innerHTML = mapState.sugg.map((s, i) => `<button type="button" class="res sugg" role="option" id="sugg-${i}" data-sugg="${i}" aria-selected="false">
    <span class="pl-pin" aria-hidden="true"></span><span class="pl-t"><b>${bdi(s.mainText ? s.mainText.text : s.text.text)}</b>${s.secondaryText ? `<small>${bdi(s.secondaryText.text)}</small>` : ''}</span></button>`).join('');
  box.hidden = false; inp.setAttribute('aria-expanded', 'true');
}
function closeSugg() {
  const box = $('#map-sugg'); if (!box) return;
  box.hidden = true; box.innerHTML = ''; mapState.sugg = [];
  $('#map-q').setAttribute('aria-expanded', 'false'); $('#map-q').removeAttribute('aria-activedescendant');
}
async function pickSugg(i) {
  const s = mapState.sugg[i]; if (!s) return;
  const inp = $('#map-q');
  closeSugg(); inp.value = ''; inp.blur();
  try { offerPlace(await fetchPlace(s.toPlace())); }
  catch (err) { toast('Could not open that place: ' + why(err)); }
  finally { mapState.token = null; }   /* one search, one session: Google bills it as one */
}
function locateMe() {
  if (!navigator.geolocation) { toast('This phone can’t share where you are.'); return; }
  const btn = $('#map-me'); btn.classList.add('busy');
  navigator.geolocation.getCurrentPosition(async pos => {
    btn.classList.remove('busy');
    const here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    if (!mapState.map) return;
    if (!mapState.mePin) mapState.mePin = new mapState.lib.marker.AdvancedMarkerElement({ map: mapState.map, content: pinEl('me'), title: 'You are here' });
    mapState.mePin.position = here; mapState.mePin.map = mapState.map;
    mapState.fitted = true; mapState.map.panTo(here); mapState.map.setZoom(15);
  }, () => { btn.classList.remove('busy'); toast('Could not find where you are.'); }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
}

function wireMap(el) {
  const inp = $('#map-q', el);
  inp.addEventListener('input', onMapSearch);
  inp.addEventListener('keydown', e => {
    const rows = $$('[data-sugg]', el);
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && rows.length) {
      e.preventDefault();
      const i = rows.findIndex(x => x.classList.contains('active'));
      const n = e.key === 'ArrowDown' ? (i + 1) % rows.length : (i <= 0 ? rows.length - 1 : i - 1);
      rows.forEach((x, k) => { x.classList.toggle('active', k === n); x.setAttribute('aria-selected', String(k === n)); });
      inp.setAttribute('aria-activedescendant', rows[n].id);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const i = rows.findIndex(x => x.classList.contains('active'));
      if (rows.length) pickSugg(i < 0 ? 0 : i);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (inp.value) { inp.value = ''; closeSugg(); } else inp.blur();
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !state.route || state.route.v !== 'map' || e.target.matches('#map-q') || $('.ask-ov') || !$('#modal').hidden) return;
    const card = $('#map-card'); if (!card || card.hidden) return;
    e.preventDefault();
    dropPhotoDraft();
    if (mapState.editing) { mapState.editing = false; mapState.went = false; drawCard(); } else closeCard();
  });
  $('#map-me', el).onclick = locateMe;
  el.addEventListener('click', e => {
    if (!e.target.closest('.map-search')) closeSugg();
    const s = e.target.closest('[data-sugg]'); if (s) { pickSugg(Number(s.dataset.sugg)); return; }
    const row = e.target.closest('[data-place]');
    if (row) {
      selectPlace(row.dataset.place);
      const again = $(`[data-place="${CSS.escape(row.dataset.place)}"]`); if (again) again.focus({ preventScroll: true });   /* the list was redrawn */
      $('.map-box').scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
      return;
    }
    const v = e.target.closest('[data-visit]'); if (v) { selectPlace(v.dataset.visit, false); return; }
    const t = e.target.closest('[data-pltab]'); if (t) { mapState.tab = t.dataset.pltab; mapState.tabPicked = true; drawPlaces(); return; }
    const k = e.target.closest('[data-plkind]'); if (k) { setKind(k.dataset.plkind); return; }
    const a = e.target.closest('[data-pl]'); if (!a) return;
    const p = mapState.sel && state.places.get(mapState.sel);
    if (a.dataset.pl === 'close' || a.dataset.pl === 'cancel') {
      dropPhotoDraft();
      if (mapState.editing) { mapState.editing = false; mapState.went = false; drawCard(); } else closeCard();
    } else if (a.dataset.pl === 'edit' && p) { mapState.editing = true; drawCard(); $('#pl-note').focus(); }
    else if (a.dataset.pl === 'went' && p) { mapState.editing = true; mapState.went = true; drawCard(); $('#pl-date').focus(); }
    else if (a.dataset.pl === 'again' && p) {
      mapState.draft = { place_id: p.place_id, name: p.name, address: p.address, lat: p.lat, lng: p.lng, want: false, visited_on: today(), note: '' };
      mapState.sel = null; drawPlaces(); drawCard(); drawPins(false); $('#pl-date').focus();
    } else if (a.dataset.pl === 'del' && p) deletePlace(p);
  });
  window.addEventListener('online', () => { if (mapState.failed === 'offline' && state.route && state.route.v === 'map') startMap(); });
}
/* once the app has settled, fetch the map's code so the tab opens at once (Google charges for showing a map, not for this) */
function warmMaps() {
  if (!C.MAPS_KEY) return;
  const go = () => { if (!navigator.connection || !navigator.connection.saveData) loadMaps().catch(() => {}); };
  if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 8000 }); else setTimeout(go, 4000);
}

/* ---------- notifications on this phone (needs the push_notifications migration and the notify function; see README) ---------- */
const pushKey = () => (C.PUSH_KEY || '').trim();
const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const b64u = s => { const raw = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, c => c.charCodeAt(0)); };
async function pushReg() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return null;
  return (await navigator.serviceWorker.getRegistration()) || null;
}
function pushHtml() {
  if (!isCloud() || !pushKey()) return '';
  const p = partner(), who = p ? bdi(p.name) : 'the other one';
  return `<section class="form-section push-sec">
    <div class="section-h label">Notifications</div>
    <p class="hint">Get a notification on this phone when ${who} replies, reacts, reviews or adds something.</p>
    <div class="push-row"><span class="push-state" id="push-state" role="status">Checking…</span><button type="button" class="secondary" id="push-btn" hidden></button></div>
  </section>`;
}
/* forget this phone on the server, then stop its notifications */
async function pushOff(sub) {
  try { await sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint); } catch (e) { /* the server forgets it once it bounces */ }
  await sub.unsubscribe();
}
async function wirePush(el) {
  const box = $('#push-state', el), btn = $('#push-btn', el); if (!box) return;
  const say = (text, label) => { box.textContent = text; btn.hidden = !label; if (label) btn.textContent = label; };
  const draw = async () => {
    const reg = await pushReg().catch(() => null);
    if (!reg) return say(isIOS() && !standalone() ? 'On iPhone, add the app to your Home Screen first (Share, then Add to Home Screen), open it from there, and turn this on.' : 'This browser cannot show notifications.');
    if (Notification.permission === 'denied') return say('Notifications are blocked for this app. You can allow them in your phone’s settings.');
    const sub = await reg.pushManager.getSubscription().catch(() => null);
    if (sub) say('On for this phone.', 'Turn off'); else say('Off.', 'Turn on');
  };
  btn.onclick = async () => {
    btn.disabled = true;
    const on = btn.textContent === 'Turn on';
    try {
      if (on) {
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') { await draw(); return; }
        const reg = await pushReg(); if (!reg) throw new Error('This browser cannot show notifications.');
        const subscribe = () => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(pushKey()) });
        /* not through the outbox: "on" should mean the server has it */
        const save = async sub => {
          const j = sub.toJSON();
          const { error } = await sb.from('push_subscriptions').upsert({ endpoint: j.endpoint, user_id: state.me.id, p256dh: j.keys.p256dh, auth: j.keys.auth }, { onConflict: 'endpoint' });
          if (error) throw error;
        };
        let sub = (await reg.pushManager.getSubscription()) || await subscribe();
        try { await save(sub); }
        catch (e) {
          await sub.unsubscribe().catch(() => {});
          if (isMissing(e)) throw new Error('Apply the database migrations in Supabase first.');
          /* this phone's old address belongs to the other account (signed in here before): get a new one */
          sub = await subscribe();
          try { await save(sub); } catch (e2) { await sub.unsubscribe().catch(() => {}); throw e2; }
        }
        toast('Notifications on');
      } else {
        const reg = await pushReg(), sub = reg && await reg.pushManager.getSubscription();
        if (sub) await pushOff(sub);
        toast('Notifications off');
      }
    } catch (e) { toast(`Could not turn ${on ? 'on' : 'off'} notifications: ` + why(e)); }
    finally { btn.disabled = false; await draw(); }
  };
  await draw();
}
/* a tapped notification opens the page it is about */
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => {
  const go = e.data && e.data.go;
  if (typeof go === 'string' && /^#\/[\w/%.-]*$/.test(go) && location.hash !== go) location.hash = go;
});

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
const STAGE = { film: 'beret', show: 'shows', book: 'glasses', notes: 'notes', us: 'sofa', map: 'travel' };
function updateSeal() {
  const b = $('#btn-me'), f = state.me && faceOf(state.me.id);
  b.innerHTML = f ? faceImg(f) : esc(initial(state.me && state.me.name));
  b.classList.toggle('face', !!f);
}

/* the drawings come alive. Each section's pair is made of pictures (art/source/parts.py): the two of them apart, their outer
   arms and hands, and what each holds, so each moves on their own. A tap or a hold (the same) steps them forward, three times
   the size, over the page; they play their scene together, then step back into place. Films: a clapperboard snaps, he lifts
   his beret, she tips hers, then both berets fly up and land. Shows: he points the remote at a little TV and it changes
   channel with each click, while she bites her pickle. Books: a book opens above them, they lean in, a page turns, they push
   their glasses up and they shine. Notebook: he holds up his notepad; she writes a heart on a note and it flies onto his page.
   Map: a map unfolds and a pin drops; he looks through the binoculars, she takes a photo and a polaroid drops out.
   Elkanaba: they sink into the sofa and lean together, hearts float up. On the profile: a hop and hearts.
   With reduced motion none of this plays (only the sofa's hearts fade in and out). */
/* crayon hearts drawn by art/source/scene.py, one picture for each colour */
const HEART_INKS = 4;
function hearts(at, n) {
  const r = at.getBoundingClientRect(); if (!r.width) return;
  const box = document.createElement('div'); box.className = 'hearts'; box.setAttribute('aria-hidden', 'true');
  box.style.left = (r.left + r.width / 2) + 'px'; box.style.top = (r.top + r.height * .45) + 'px';
  const big = n > 4;
  /* near the top of the screen (the header drawing on a phone) they spread wider and rise less, so they stay in sight */
  const room = Math.max(36, r.top + r.height * .45 - 14), lift = v => -Math.round(Math.min(v, room));
  const grow = Math.max(1, r.width / 300);   /* bigger drawing, bigger hearts that go further */
  for (let i = 0; i < n; i++) {
    const h = document.createElement('i');
    const spread = (big ? 90 : 34) * (room < 100 ? 1.4 : 1) * grow;
    h.style.cssText = `--dx:${Math.round((Math.random() * 2 - 1) * spread)}px;--dy:${lift(((big ? 70 : 55) + Math.random() * (big ? 70 : 30)) * grow)}px;`
      + `--rot:${Math.round((Math.random() * 2 - 1) * 28)}deg;--s:${((big ? .8 : .7) + Math.random() * .6) * Math.min(grow, 1.8)};--d:${Math.round(i * (big ? 55 : 110) + Math.random() * 60)}ms`;
    h.innerHTML = `<img src="art/scene/heart-${i % HEART_INKS}.webp" alt="" decoding="async">`;
    box.appendChild(h);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 2400);
}
/* who holds what: it moves with them. The jar stands on the floor. */
const PARTS = {
  beret: { body: 'beret-body', him: ['beret-him'], her: ['beret-her'] },
  shows: { him: ['remote'], her: ['grp-pickle'], free: ['jar'] },
  glasses: { him: ['glasses-him'], her: ['glasses-her'] },
  notes: { him: ['notepad'], her: ['pencil'] },
  travel: { him: ['binoculars'], her: ['camera'] },
  sofa: { back: ['sofa-back'], front: ['sofa-front'] },
};
const piece = p => p === 'grp-pickle' ? '<i class="grp grp-pickle"><i class="pt p-pickle"></i><i class="pt p-pickle-b1"></i><i class="pt p-pickle-b2"></i></i>'
  : `<i class="pt p-${p}">${p.startsWith('glasses') ? '<b class="glint"></b>' : ''}</i>`;
function dress(c, art) {
  if (!c || c.dataset.dressed === art) return;
  const P = PARTS[art];
  if (!P) { delete c.dataset.dressed; c.innerHTML = ''; return; }
  c.dataset.dressed = art;
  const body = P.body || 'body', list = k => (P[k] || []).map(piece).join('');
  /* the outer arm and hand are pieces of their own wherever someone reaches (Films keeps them in its body) */
  const limbs = w => P.body ? '' : `<i class="pt p-arm-${w}"></i><i class="pt p-hand-${w}"></i>`;
  c.innerHTML = list('back') + ['him', 'her'].map(w => `<i class="who ${w}"><i class="pt p-${body}-${w}"></i>${limbs(w)}${list(w)}</i>`).join('') + list('free') + list('front');
}

/* ---- the scenes: Web Animations on the big copy, in the drawing's own units. Its frame is 871 x 454, and every point below
   was measured on her drawings: his eyes are at (221, 211) and (306, 211), hers at (594, 250) and (667, 248), her mouth at
   (629, 311). A move says which point of a thing goes where, turned and scaled; the path is sampled every 20 ms with eased,
   curved motion, so nothing stops dead at a keyframe. ---- */
const FW = 871, FH = 454, D2R = Math.PI / 180;
/* the outer arm turns at the shoulder S and stretches to the wrist W; the hand follows the wrist (parts.py ARMS) */
const ARM = { him: { S: [148, 281], W: [121, 324] }, her: { S: [741, 288], W: [771, 318] } };
const fpct = (x, y) => `${(x / FW * 100).toFixed(3)}%,${(y / FH * 100).toFixed(3)}%`;
const turn = (v, r, s = 1) => { const c = Math.cos(r * D2R), n = Math.sin(r * D2R); return [(v[0] * c - v[1] * n) * s, (v[0] * n + v[1] * c) * s]; };
const originOf = el => { const [x, y] = getComputedStyle(el).transformOrigin.split(' ').map(parseFloat), k = FW / (el.offsetWidth || 1); return [x * k, y * k]; };
/* where point Q of a thing is when its point A sits at st.p, turned st.r and scaled st.s */
const spot = (A, Q, st) => { const v = turn([Q[0] - A[0], Q[1] - A[1]], st.r, st.s); return [st.p[0] + v[0], st.p[1] + v[1]]; };
const place = (O, A, st) => { const v = turn([A[0] - O[0], A[1] - O[1]], st.r, st.s); return `translate(${fpct(st.p[0] - O[0] - v[0], st.p[1] - O[1] - v[1])}) rotate(${st.r.toFixed(2)}deg) scale(${st.s.toFixed(4)})`; };
const EASES = {
  io: u => u < .5 ? 4 * u * u * u : 1 - (2 - 2 * u) ** 3 / 2,   // gently away, gently in
  soft: u => .5 - .5 * Math.cos(Math.PI * u),
  out: u => 1 - (1 - u) ** 3,                                    // quick away, gently in
  in: u => u * u * u,
  back: u => 1 + 2.4 * (u - 1) ** 3 + 1.4 * (u - 1) ** 2,       // a touch past, and settles
  lin: u => u,
};
/* keys: [{ t (0 to 1), numbers, p: [x, y], via: [x, y] (the path curves towards it), ease }]; a key keeps what it leaves out */
function track(keys) {
  const ks = []; let last = {};
  for (const k of keys) { const f = { ...last, ...k, via: k.via, ease: k.ease || 'io' }; ks.push(f); last = f; }
  return t => {
    let i = 0; while (i < ks.length - 2 && t >= ks[i + 1].t) i++;
    const a = ks[i], b = ks[i + 1] || a;
    const u = b === a || b.t <= a.t ? 1 : EASES[b.ease](Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))));
    const o = {};
    for (const key in b) {
      if (key === 't' || key === 'via' || key === 'ease') continue;
      const x = a[key] === undefined ? b[key] : a[key], y = b[key];
      o[key] = Array.isArray(y) ? [0, 1].map(j => b.via && key === 'p' ? (1 - u) ** 2 * x[j] + 2 * u * (1 - u) * b.via[j] + u * u * y[j] : x[j] + (y[j] - x[j]) * u) : x + (y - x) * u;
    }
    return o;
  };
}
const sample = (keys, ms) => { const f = track(keys), n = Math.max(12, Math.round(ms / 20)); return Array.from({ length: n + 1 }, (_, i) => f(i / n)); };
const go = (el, list, ms, delay, render) => el && el.animate(list.map((st, i) => ({ ...render(st, i), offset: i / (list.length - 1) })), { duration: ms, delay, fill: 'both' });
const ends = (rest, keys) => [{ t: 0, ...rest }, ...keys, ...(keys.length && keys[keys.length - 1].t >= 1 ? [] : [{ t: 1, ...rest }])];
const at = (list, t) => list[Math.round(Math.min(1, Math.max(0, t)) * (list.length - 1))];
/* a body: x, y (frame px), r (degrees), sx, sy, about its feet */
const REST = { x: 0, y: 0, r: 0, sx: 1, sy: 1 };
const body = (el, keys, ms) => go(el, sample(ends(REST, keys), ms), ms, 0, st =>
  ({ transform: `translate(${fpct(st.x, st.y)}) rotate(${st.r.toFixed(2)}deg) scale(${st.sx.toFixed(4)},${st.sy.toFixed(4)})` }));
/* a little hop at t0, over len: down to gather, up, a soft landing */
const hop = (t0, len, h = 14) => [{ t: t0, ...REST }, { t: t0 + len * .22, y: 4, sx: 1.05, sy: .94 }, { t: t0 + len * .5, y: -h, sx: .97, sy: 1.04, ease: 'out' },
  { t: t0 + len * .78, y: 2, sx: 1.05, sy: .95, ease: 'in' }, { t: t0 + len, ...REST, ease: 'back' }];
/* a thing on its own (a beret): its point A goes to p */
function free(el, A, keys, ms) {
  if (!el) return [];
  const O = originOf(el), list = sample(ends({ p: A, r: 0, s: 1 }, keys), ms);
  go(el, list, ms, 0, st => ({ transform: place(O, A, st) }));
  return list;
}
/* a thing in someone's hand: its point A goes to p, turned r, scaled s; their arm and hand reach with it, the hand moving from
   where it rests to grip G on the thing as g goes from 0 to 1. Returns the samples, to find points on it later (at, spot). */
function inHand(c, who, sel, A, G, keys, ms) {
  const el = c.querySelector(sel); if (!el) return [];
  const O = originOf(el), list = sample(ends({ p: A, r: 0, s: 1, g: 0 }, keys), ms);
  go(el, list, ms, 0, st => ({ transform: place(O, A, st) }));
  const arm = c.querySelector('.p-arm-' + who), hand = c.querySelector('.p-hand-' + who);
  if (arm && hand) {
    const { S, W } = ARM[who], base = Math.atan2(W[1] - S[1], W[0] - S[0]) / D2R, len = Math.hypot(W[0] - S[0], W[1] - S[1]);
    let prev = 0;
    const R = list.map(st => {
      const g = Math.min(1, Math.max(0, st.g)), w = spot(A, [W[0] + (G[0] - W[0]) * g, W[1] + (G[1] - W[1]) * g], st);
      let d = Math.atan2(w[1] - S[1], w[0] - S[0]) / D2R - base;
      while (d - prev > 180) d -= 360; while (d - prev < -180) d += 360; prev = d;
      return { w, d, k: Math.hypot(w[0] - S[0], w[1] - S[1]) / len };
    });
    go(arm, R, ms, 0, q => ({ transform: `rotate(${(base + q.d).toFixed(2)}deg) scaleX(${q.k.toFixed(4)}) rotate(${(-base).toFixed(2)}deg)` }));
    go(hand, R, ms, 0, q => ({ transform: `translate(${fpct(q.w[0] - W[0], q.w[1] - W[1])}) rotate(${q.d.toFixed(2)}deg)` }));
    list.reach = R.map(q => q.k);
  }
  return list;
}
/* opacity, colour and the like, on the extras a scene draws */
const play = (el, frames, ms, delay = 0, easing = 'cubic-bezier(.45,0,.55,1)') => el && el.animate(frames.map(f => 'easing' in f ? f : { ...f, easing }), { duration: ms, delay, fill: 'both' });
/* the things a scene brings (clapperboard, TV, book, map) float above their heads, twice the size: drawn round (455, cy) */
const above = (inner, cy) => `<g transform="translate(455 -96) scale(2) translate(-455 -${cy})">${inner}</g>`;
function svgFx(c, inner) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 871 454'); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('class', 'fx-svg');
  s.innerHTML = inner; c.appendChild(s); return s;
}
/* in at a, out at b (parts of the scene): a soft pop up, a soft fade */
const show = (el, a, b, ms, from = 'scale(.4)') => play(el, [{ opacity: 0, transform: from }, { opacity: 0, transform: from, offset: a },
  { opacity: 1, transform: 'scale(1.05)', offset: a + .06, easing: 'cubic-bezier(.2,.8,.3,1)' }, { opacity: 1, transform: 'none', offset: a + .1 },
  { opacity: 1, transform: 'none', offset: b }, { opacity: 0, transform: 'scale(.92)', offset: Math.min(1, b + .06) }, { opacity: 0, transform: 'scale(.92)' }], ms);
/* the things a scene brings out are her crayon drawings too (art/source/scene.py), placed in the scene's units */
const pic = (n, x, y, w, h, more = '') => `<image href="art/scene/${n}.webp" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none" ${more}/>`;
const SPARK = (x, y, r = 16) => pic('spark', x - r * 23 / 16, y - r * 23 / 16, r * 46 / 16, r * 46 / 16, `class="spark" style="transform-origin:${x}px ${y}px"`);
const twinkle = (el, t, ms) => play(el, [{ opacity: 0, transform: 'scale(0)' }, { opacity: 0, transform: 'scale(0)', offset: t },
  { opacity: 1, transform: 'scale(1.25) rotate(45deg)', offset: t + .05 }, { opacity: 1, transform: 'scale(1) rotate(90deg)', offset: t + .1 }, { opacity: 0, transform: 'scale(0) rotate(120deg)', offset: Math.min(1, t + .16) }, { opacity: 0 }], ms);
function crumbs(c, [x, y], n, t, ms) {
  const s = svgFx(c, Array.from({ length: n }, (_, i) => `<circle class="crumb" cx="${x}" cy="${y}" r="${3 + (i % 3) * 1.5}" fill="${['#7aa83a', '#a8c65a', '#d6e296'][i % 3]}"/>`).join(''));
  [...s.children].forEach((e, i) => {
    const a = Math.PI * (.1 + .8 * i / Math.max(1, n - 1)), d = 26 + (i * 37) % 30, len = 900 / ms;
    play(e, [{ opacity: 0, transform: 'none' }, { opacity: 0, transform: 'none', offset: t }, { opacity: 1, transform: 'none', offset: t + .01 },
      { opacity: 1, transform: `translate(${Math.cos(a) * d}px,${-14 - (i * 13) % 20}px)`, offset: t + len * .35, easing: 'cubic-bezier(.2,.6,.5,1)' },
      { opacity: 0, transform: `translate(${Math.cos(a) * d * 1.3}px,${60 + (i * 17) % 30}px)`, offset: Math.min(1, t + len), easing: 'cubic-bezier(.5,0,.8,.6)' }, { opacity: 0 }], ms, 0, 'linear');
  });
}
const SCENES = {
  beret(c) {
    const T = 3900, q = s => c.querySelector(s), bh = q('.p-beret-him'), bs = q('.p-beret-her');
    /* the clapperboard snaps: action */
    const s = svgFx(c, above(`<g class="clap" style="transform-origin:455px 190px">
      ${pic('clap', 391, 143, 128, 94)}<g class="clap-top" style="transform-origin:400px 148px">${pic('clap-top', 389, 119, 132, 40)}</g>
      <path class="snap" d="M386 120l-16-14M455 104v-20M524 120l16-14" stroke="#e8b04a" stroke-width="5" stroke-linecap="round" opacity="0"/></g>`, 178));
    show(s.querySelector('.clap'), 0, .3, T, 'translateY(30px) scale(.4)');
    play(s.querySelector('.clap-top'), [{ transform: 'rotate(-34deg)' }, { transform: 'rotate(-34deg)', offset: .13 }, { transform: 'rotate(0deg)', offset: .17, easing: 'cubic-bezier(.6,0,1,.6)' },
      { transform: 'rotate(-12deg)', offset: .2 }, { transform: 'rotate(0deg)', offset: .23 }, { transform: 'rotate(0deg)' }], T);
    play(s.querySelector('.snap'), [{ opacity: 0 }, { opacity: 0, offset: .17 }, { opacity: 1, offset: .18 }, { opacity: 0, offset: .22 }, { opacity: 1, offset: .235 }, { opacity: 0, offset: .28 }, { opacity: 0 }], T, 0, 'linear');
    /* he lifts his beret like a hello and she tips hers; then both toss them up, they spin and land back on */
    const OH = originOf(bh), OS = originOf(bs), by = (O, dx, dy) => [O[0] + dx, O[1] + dy];
    free(bh, OH, [{ t: .28, p: OH, r: 0 }, { t: .31, p: by(OH, 0, 5), r: 3 }, { t: .39, p: by(OH, -8, -64), r: -16, ease: 'back' }, { t: .46, r: -24, ease: 'soft' },
      { t: .53, p: by(OH, 0, -3), r: -2 }, { t: .56, p: OH, r: 0, ease: 'out' }, { t: .63 },
      { t: .75, p: by(OH, -50, -250), via: by(OH, -64, -110), r: -200, ease: 'out' }, { t: .89, p: by(OH, 0, 6), via: by(OH, -44, -160), r: -360, ease: 'in' }, { t: .93, p: OH, r: -360, ease: 'out' }, { t: 1, p: OH, r: -360 }], T);
    free(bs, OS, [{ t: .3, p: OS, r: 0 }, { t: .37, p: by(OS, 4, -18), r: 22, ease: 'back' }, { t: .44, p: by(OS, -4, -10), r: -10, ease: 'soft' }, { t: .5, r: 6 }, { t: .56, p: OS, r: 0, ease: 'out' }, { t: .65 },
      { t: .77, p: by(OS, 50, -250), via: by(OS, 64, -110), r: 200, ease: 'out' }, { t: .91, p: by(OS, 0, 6), via: by(OS, 44, -160), r: 360, ease: 'in' }, { t: .95, p: OS, r: 360, ease: 'out' }, { t: 1, p: OS, r: 360 }], T);
    body(q('.who.him'), [{ t: .28 }, { t: .31, y: 3, sx: 1.03, sy: .96 }, { t: .39, y: -3, r: -3, sx: .99, sy: 1.02, ease: 'out' }, { t: .5, r: 2, y: 0, sx: 1, sy: 1, ease: 'soft' }, { t: .58, ...REST },
      { t: .62, y: 4, sx: 1.05, sy: .94 }, { t: .7, y: -12, sx: .98, sy: 1.04, ease: 'out' }, { t: .8, y: 0, sx: 1, sy: 1, ease: 'in' }, { t: .9, y: 3, sx: 1.04, sy: .95 }, { t: .97, ...REST, ease: 'back' }], T);
    body(q('.who.her'), [{ t: .3 }, { t: .37, r: 6, ease: 'back' }, { t: .44, r: -4, ease: 'soft' }, { t: .5, r: 2 }, { t: .58, ...REST },
      { t: .62, y: 4, sx: 1.05, sy: .94 }, { t: .7, y: -12, sx: .98, sy: 1.04, ease: 'out' }, { t: .8, y: 0, sx: 1, sy: 1, ease: 'in' }, { t: .9, y: 3, sx: 1.04, sy: .95 }, { t: .97, ...REST, ease: 'back' }], T);
    return T;
  },
  shows(c) {
    const T = 4200, q = s => c.querySelector(s);
    /* a little TV above them; he points the remote at it and it changes channel with each click, its light on them both */
    const s = svgFx(c, above(`<g class="tv" style="transform-origin:455px 210px"><rect class="screen" x="400" y="123" width="96" height="84" rx="10" fill="#26303f"/>${pic('tv-glass', 394, 117, 108, 96, 'style="mix-blend-mode:overlay"')}${pic('tv', 389, 77, 132, 158)}${pic('tv-shine', 407, 127, 32, 32)}</g>`, 160));
    show(s.querySelector('.tv'), 0, .86, T);
    const CLICKS = [.26, .4, .54, .68], COLS = ['#7fb4ff', '#ff8cc4', '#8ce69c', '#ffcf66'];
    play(s.querySelector('.screen'), [{ fill: '#26303f' }, ...CLICKS.map((t, i) => [{ fill: i ? COLS[i - 1] : '#26303f', offset: t }, { fill: '#ffffff', offset: t + .01 }, { fill: COLS[i], offset: t + .03 }]).flat(),
      { fill: COLS[3], offset: .84 }, { fill: '#26303f', offset: .9 }, { fill: '#26303f' }], T, 0, 'linear');
    COLS.forEach((col, i) => {
      const t = CLICKS[i], u = CLICKS[i + 1] || .84;
      ['him', 'her'].forEach(w => {   /* on each body only, inside it so it moves with them (not on the arms they lifted) */
        const g = document.createElement('i'); g.className = 'fx fx-glow ' + w; g.style.backgroundColor = col; q('.p-body-' + w).after(g);
        play(g, [{ opacity: 0 }, { opacity: 0, offset: t }, { opacity: .2, offset: t + .02 }, { opacity: .1, offset: t + .06 }, { opacity: .1, offset: u }, { opacity: 0, offset: u + .02 }, { opacity: 0 }], T, 0, 'linear');
      });
    });
    /* the remote, aimed up at the TV: its far end (47, 286) is what points */
    const AR = [99, 330], TIP = [47, 286], aim = { p: [170, 318], r: 84, s: 1, g: 1 };
    const rk = [{ t: .06, g: 0 }, { t: .18, ...aim, ease: 'back' }];
    CLICKS.forEach(t => rk.push({ t: t - .01, ...aim }, { t: t + .015, p: [171, 320], r: 87, s: .97, ease: 'out' }, { t: t + .05, ...aim, ease: 'soft' }));
    rk.push({ t: .8, ...aim }, { t: .92, p: AR, r: 0, s: 1, g: 0 });
    const remote = inHand(c, 'him', '.p-remote', AR, [130, 357], rk, T);
    const tip = spot(AR, TIP, aim), dir = Math.atan2(-404, 285);
    const arc = r => { const a1 = dir - .6, a2 = dir + .6; return `M${tip[0] + r * Math.cos(a1)} ${tip[1] + r * Math.sin(a1)}A${r} ${r} 0 0 1 ${tip[0] + r * Math.cos(a2)} ${tip[1] + r * Math.sin(a2)}`; };
    const sig = svgFx(c, [16, 30, 44].map(r => `<path class="signal" d="${arc(r)}"/>`).join(''));
    [...sig.children].forEach((p, i) => play(p, [{ opacity: 0 }, ...CLICKS.map(t => [{ opacity: 0, offset: t + .01 + i * .012 }, { opacity: 1, offset: t + .02 + i * .012 }, { opacity: 0, offset: t + .06 + i * .012 }]).flat(), { opacity: 0 }], T, 0, 'linear'));
    /* she brings the pickle to her mouth, from the side, and bites twice: the tip (814, 292) goes in, each bite a little deeper */
    const AP = [814, 292], MOUTH = [644, 309], IN = [-.985, -.173];
    const deep = d => [MOUTH[0] + IN[0] * d, MOUTH[1] + IN[1] * d], near = d => [MOUTH[0] + IN[0] * (d - 7), MOUTH[1] + IN[1] * (d - 7)];
    const B1 = .36, B2 = .6;
    inHand(c, 'her', '.grp-pickle', AP, [777, 333.6], [{ t: .12, g: 0 }, { t: .27, p: near(0), r: -130, g: 1, ease: 'back' },
      { t: B1 - .02, p: near(0) }, { t: B1, p: deep(0), ease: 'in' }, { t: B1 + .04, p: near(12), ease: 'out' },
      { t: B2 - .02, p: near(12) }, { t: B2, p: deep(13), ease: 'in' }, { t: B2 + .04, p: near(24), ease: 'out' },
      { t: .8, p: near(24) }, { t: .92, p: AP, r: 0, g: 0 }], T);
    play(q('.p-pickle'), [{ opacity: 1 }, { opacity: 1, offset: B1 }, { opacity: 0, offset: B1 + .001 }, { opacity: 0 }], T, 0, 'linear');
    play(q('.p-pickle-b1'), [{ opacity: 0 }, { opacity: 0, offset: B1 }, { opacity: 1, offset: B1 + .001 }, { opacity: 1, offset: B2 }, { opacity: 0, offset: B2 + .001 }, { opacity: 0 }], T, 0, 'linear');
    play(q('.p-pickle-b2'), [{ opacity: 0 }, { opacity: 0, offset: B2 }, { opacity: 1, offset: B2 + .001 }, { opacity: 1 }], T, 0, 'linear');
    crumbs(c, MOUTH, 6, B1 + .005, T); crumbs(c, deep(10), 6, B2 + .005, T);
    const chew = t => [{ t }, { t: t + .03, sx: 1.04, sy: .95 }, { t: t + .06, sx: .99, sy: 1.02 }, { t: t + .09, sx: 1.03, sy: .96 }, { t: t + .12, sx: 1, sy: 1 }];
    body(q('.who.her'), [{ t: .12 }, { t: .27, r: -2 }, ...chew(B1 + .02).map(k => ({ r: -2, ...k })), ...chew(B2 + .02).map(k => ({ r: -2, ...k })), { t: .86, r: -2 }], T);
    body(q('.who.him'), [{ t: .1 }, { t: .2, r: 2, ease: 'soft' }, { t: .8, r: 2 }], T);
    return T;
  },
  glasses(c) {
    const T = 3900, q = s => c.querySelector(s), gh = q('.p-glasses-him'), gs = q('.p-glasses-her');
    /* a book opens above them; they lean in, their glasses slide down as they read, a page turns twice; they push them up and they shine */
    const s = svgFx(c, SPARK(372, 162, 22) + SPARK(728, 234, 18) + above(`<g class="book" style="transform-origin:455px 205px">${pic('book', 385, 153, 140, 102)}
      <g class="leaf" style="transform-origin:455px 205px" opacity="0">${pic('leaf', 448, 153, 71, 94)}</g></g>`, 205));
    play(s.querySelector('.book'), [{ opacity: 0, transform: 'scale(.2,.6)' }, { opacity: 1, transform: 'scale(1.05)', offset: .08, easing: 'cubic-bezier(.2,.8,.3,1)' }, { opacity: 1, transform: 'none', offset: .13 },
      { opacity: 1, transform: 'none', offset: .84 }, { opacity: 0, transform: 'scale(.9)', offset: .91 }, { opacity: 0, transform: 'scale(.9)' }], T);
    /* a page turns: a copy of the right page, lines and all, swings over the spine and lands as the left page (its lines mirror
       exactly), then is gone; there only while it turns, so nothing pops */
    const flip = (a, b) => [{ transform: 'scaleX(1)', opacity: 0, offset: a - .001 }, { transform: 'scaleX(1)', opacity: 1, offset: a, easing: 'cubic-bezier(.45,0,.55,1)' },
      { transform: 'scaleX(-1)', opacity: 1, offset: b }, { transform: 'scaleX(-1)', opacity: 0, offset: b + .001 }];
    play(s.querySelector('.leaf'), [{ transform: 'scaleX(1)', opacity: 0 }, ...flip(.34, .44), ...flip(.5, .6), { transform: 'scaleX(-1)', opacity: 0 }], T, 0, 'linear');
    const OG = originOf(gh), slide = [{ t: .14, p: OG }, { t: .3, p: [OG[0], OG[1] + 7] }, { t: .68, p: [OG[0], OG[1] + 7] }, { t: .73, p: [OG[0], OG[1] - 5], ease: 'out' }, { t: .78, p: OG, ease: 'back' }];
    free(gh, OG, slide, T); free(gs, originOf(gs), slide.map(k => ({ ...k, p: [k.p[0], k.p[1]] })), T);
    const glint = (el, dist, t) => play(el && el.querySelector('.glint'), [{ opacity: 0, transform: 'skewX(-22deg)' }, { opacity: 0, transform: 'skewX(-22deg)', offset: t },
      { opacity: 1, offset: t + .03 }, { opacity: 1, offset: t + .09 }, { opacity: 0, transform: `translateX(${dist}%) skewX(-22deg)`, offset: t + .12 }, { opacity: 0, transform: `translateX(${dist}%) skewX(-22deg)` }], T, 0, 'ease-in-out');
    glint(gh, 680, .74); glint(gs, 675, .76);
    const [sh, ss] = s.querySelectorAll('.spark'); twinkle(sh, .76, T); twinkle(ss, .78, T);
    body(q('.who.him'), [{ t: .1 }, { t: .24, r: 5, y: -2 }, { t: .7, r: 5, y: -2 }, { t: .76, r: -1, y: 0, ease: 'out' }, { t: .84, ...REST, ease: 'back' }], T);
    body(q('.who.her'), [{ t: .1 }, { t: .24, r: -5, y: -2 }, { t: .7, r: -5, y: -2 }, { t: .76, r: 1, y: 0, ease: 'out' }, { t: .84, ...REST, ease: 'back' }], T);
    return T;
  },
  notes(c) {
    const T = 4600, q = s => c.querySelector(s);
    /* he holds up his notepad, level; she writes a heart on a note at her side; the note flies over and lands on his page */
    const AN = [100, 351], PAD = { p: [150, 252], r: 34.4, s: 1.2, g: 1 };
    inHand(c, 'him', '.p-notepad', AN, [67, 373], [{ t: .04, g: 0 }, { t: .18, ...PAD, ease: 'back', via: [60, 260] }, { t: .86, ...PAD }, { t: .95, p: AN, r: 0, s: 1, g: 0, via: [60, 260] }], T);
    const C = [800, 355];
    const s = svgFx(c, `<g class="note" style="transform-origin:${C[0]}px ${C[1]}px"><g transform="rotate(-5 ${C[0]} ${C[1]})">
      ${pic('note', C[0] - 32, C[1] - 29, 64, 58)}</g>
      <path class="ink heart" pathLength="1" d="M${C[0]} ${C[1] + 10.4}c-10.4-7.2-15.2-12-15.2-17.6 0-4.8 3.2-8 7.2-8 4 0 6.4 2.4 8 5.6 1.6-3.2 4-5.6 8-5.6 4 0 7.2 3.2 7.2 8 0 5.6-4.8 10.4-15.2 17.6z"/></g>`);
    const note = s.querySelector('.note'), ink = s.querySelector('.ink');
    /* the note pops up at her side, waits for the heart, then flies in an arc over to his page and settles there */
    const dx = PAD.p[0] - C[0], dy = PAD.p[1] + 4 - C[1];
    play(note, [{ opacity: 0, transform: 'scale(.3)' }, { opacity: 0, transform: 'scale(.3)', offset: .12 }, { opacity: 1, transform: 'scale(1.06)', offset: .17, easing: 'cubic-bezier(.2,.8,.3,1)' },
      { opacity: 1, transform: 'none', offset: .2 }, { opacity: 1, transform: 'none', offset: .56 },
      { opacity: 1, transform: `translate(${dx * .08}px,-200px) rotate(-8deg) scale(1.05)`, offset: .61, easing: 'cubic-bezier(.3,.6,.6,1)' },
      { opacity: 1, transform: `translate(${dx * .55}px,${dy - 150}px) rotate(-14deg) scale(1.05)`, offset: .66, easing: 'cubic-bezier(.4,0,.6,1)' },
      { opacity: 1, transform: `translate(${dx}px,${dy}px) rotate(5deg) scale(.92)`, offset: .72, easing: 'cubic-bezier(.4,0,.6,1)' },
      { opacity: 1, transform: `translate(${dx}px,${dy + 3}px) rotate(4deg) scale(.95,.88)`, offset: .74 }, { opacity: 1, transform: `translate(${dx}px,${dy}px) rotate(4deg) scale(.92)`, offset: .77 },
      { opacity: 1, transform: `translate(${dx}px,${dy}px) rotate(4deg) scale(.92)`, offset: .84 }, { opacity: 0, transform: `translate(${dx}px,${dy}px) rotate(4deg) scale(.85)`, offset: .88 }, { opacity: 0 }], T, 0, 'linear');
    /* her pencil's point (843, 260) follows the heart as it draws */
    const W0 = .22, W1 = .52, L = ink.getTotalLength(), pts = Array.from({ length: 41 }, (_, i) => { const p = ink.getPointAtLength(L * i / 40); return [p.x, p.y]; });
    const AQ = [843, 260], WRITE = 85, ARC = [860, 340];
    inHand(c, 'her', '.p-pencil', AQ, [816.8, 287.6], [{ t: .1, g: 0 }, { t: W0 - .01, p: [pts[0][0], pts[0][1] - 10], r: WRITE, s: 1, g: 1, ease: 'out', via: ARC },
      ...pts.map((p, i) => ({ t: W0 + (W1 - W0) * i / 40, p, r: WRITE + 3 * Math.sin(i / 3), ease: i ? 'lin' : 'out' })),
      { t: W1 + .04, p: [pts[40][0] + 4, pts[40][1] - 12], r: WRITE }, { t: .66, p: AQ, r: 0, g: 0, via: ARC }], T);
    play(ink, [{ strokeDashoffset: 1, opacity: 1 }, { strokeDashoffset: 1, offset: W0 }, { strokeDashoffset: 0, offset: W1 }, { strokeDashoffset: 0 }], T, 0, 'linear');
    body(q('.who.her'), [{ t: .14 }, { t: .22, r: 4 }, { t: .52, r: 4 }, { t: .6, r: -3, ease: 'soft' }, { t: .72, r: -3 }, { t: .8, ...REST }, ...hop(.86, .13, 10)], T);
    /* they hop together once the note has gone, so it never slides off his page */
    body(q('.who.him'), [{ t: .1 }, { t: .2, r: -2 }, { t: .6, r: -2 }, { t: .66, r: 2, ease: 'soft' }, { t: .8, r: 2 }, ...hop(.86, .13, 10)], T);
    return T;
  },
  travel(c) {
    const T = 4600, q = s => c.querySelector(s);
    /* a map unfolds above them, a red trail draws across it and a pin drops */
    const s = svgFx(c, above(`<g class="map" style="transform-origin:455px 185px">${pic('map', 381, 131, 148, 108)}
      <path class="trail" pathLength="1" d="M402 220c20-30 40-50 60-46s34-12 40-28" stroke="#c8493c" stroke-width="6.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>
      <g class="fx-pin">${pic('pin', -23, -53, 46, 60)}</g>`, 185));
    play(s.querySelector('.map'), [{ opacity: 0, transform: 'scale(.15,1)' }, { opacity: 1, transform: 'scale(.5,1)', offset: .05 }, { opacity: 1, transform: 'scale(1.03,1)', offset: .11, easing: 'cubic-bezier(.2,.8,.3,1)' },
      { opacity: 1, transform: 'none', offset: .14 }, { opacity: 1, transform: 'none', offset: .9 }, { opacity: 0, transform: 'scale(.92)', offset: .96 }, { opacity: 0 }], T);
    play(s.querySelector('.trail'), [{ strokeDasharray: '0 1' }, { strokeDasharray: '0 1', offset: .14 }, { strokeDasharray: '1 0', offset: .34 }, { strokeDasharray: '1 0' }], T, 0, 'linear');
    play(s.querySelector('.fx-pin'), [{ opacity: 0, transform: 'translate(502px,40px)' }, { opacity: 0, transform: 'translate(502px,40px)', offset: .33 }, { opacity: 1, transform: 'translate(502px,60px)', offset: .35 },
      { opacity: 1, transform: 'translate(502px,148px) scale(1.1,.85)', offset: .4, easing: 'cubic-bezier(.5,0,.9,.5)' }, { opacity: 1, transform: 'translate(502px,136px)', offset: .43, easing: 'cubic-bezier(.2,.6,.4,1)' },
      { opacity: 1, transform: 'translate(502px,148px)', offset: .46, easing: 'cubic-bezier(.5,0,.9,.5)' }, { opacity: 1, transform: 'translate(502px,148px)', offset: .9 }, { opacity: 0, transform: 'translate(502px,148px)', offset: .96 }, { opacity: 0 }], T, 0, 'linear');
    /* he raises the binoculars: both lenses go on his eyes, (221, 211) and (306, 211); he looks left and right */
    const AB = [76.65, 384.55], EYES = { p: [263.5, 218], r: 14.4, s: 1.75, g: 1 };
    inHand(c, 'him', '.p-binoculars', AB, [30, 398], [{ t: .06, g: 0 }, { t: .19, ...EYES, ease: 'out', via: [260, 340] }, { t: .44, ...EYES }, { t: .54, p: AB, r: 0, s: 1, g: 0, via: [260, 340] }], T);
    /* then she takes a photo of him: the viewfinder (776, 313) goes to her left eye (594, 250), a flash, a polaroid drops out */
    const AC = [776, 313], LENS = [805, 344], SHOT = .66, FACE = { p: [594, 250], r: -4, s: 1.25, g: 1 };
    const cam = inHand(c, 'her', '.p-camera', AC, [848, 345], [{ t: .46, g: 0 }, { t: .58, ...FACE, ease: 'out', via: [710, 345] }, { t: SHOT - .01, ...FACE },
      { t: SHOT + .015, p: [594, 252], r: -6, s: 1.21, ease: 'out' }, { t: SHOT + .06, ...FACE, ease: 'soft' }, { t: .8, ...FACE }, { t: .91, p: AC, r: 0, s: 1, g: 0, via: [710, 345] }], T);
    const lens = spot(AC, LENS, at(cam, SHOT)), slot = spot(AC, [802, 374], at(cam, SHOT));
    const fx = svgFx(c, `<defs><radialGradient id="flash-g"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#fffbe8" stop-opacity=".9"/><stop offset="1" stop-color="#fffbe8" stop-opacity="0"/></radialGradient>
      <linearGradient id="pola-g" x1="0" y1="0" x2=".4" y2="1"><stop offset="0" stop-color="#9cc4e4"/><stop offset=".55" stop-color="#5d86b0"/><stop offset="1" stop-color="#e8b26a"/></linearGradient></defs>
      <g class="pola">${pic('pola', -33, -37, 66, 74)}${pic('photo', -25, -29, 50, 48, 'class="dev" opacity="0"')}</g>
      <circle class="flash" cx="${lens[0]}" cy="${lens[1]}" r="40" fill="url(#flash-g)" style="transform-origin:${lens[0]}px ${lens[1]}px" opacity="0"/>`);
    play(fx.querySelector('.flash'), [{ opacity: 0, transform: 'scale(.3)' }, { opacity: 0, transform: 'scale(.3)', offset: SHOT }, { opacity: 1, transform: 'scale(2.4)', offset: SHOT + .012 },
      { opacity: 0, transform: 'scale(4.5)', offset: SHOT + .1, easing: 'cubic-bezier(.2,.6,.4,1)' }, { opacity: 0 }], T, 0, 'linear');
    const [px, py] = slot, pose = (x, y, r, sc = 1) => `translate(${x}px,${y}px) rotate(${r}deg) scale(${sc})`;
    play(fx.querySelector('.pola'), [{ opacity: 0, transform: pose(px, py - 20, 0, .7) }, { opacity: 0, transform: pose(px, py - 20, 0, .7), offset: SHOT + .02 },
      { opacity: 1, transform: pose(px, py + 22, 2), offset: SHOT + .07, easing: 'cubic-bezier(.3,.7,.4,1)' }, { opacity: 1, transform: pose(px + 40, py + 70, 14), offset: SHOT + .17, easing: 'cubic-bezier(.4,0,.6,1)' },
      { opacity: 1, transform: pose(px + 62, py + 104, 20), offset: .9, easing: 'cubic-bezier(.4,0,.6,1)' }, { opacity: 0, transform: pose(px + 66, py + 112, 22), offset: .96 }, { opacity: 0 }], T, 0, 'linear');
    fx.querySelectorAll('.dev').forEach(d => play(d, [{ opacity: 0 }, { opacity: 0, offset: SHOT + .08 }, { opacity: 1, offset: .88 }, { opacity: 1 }], T, 0, 'linear'));
    body(q('.who.him'), [{ t: .2 }, { t: .26, r: -6 }, { t: .31, r: -6 }, { t: .38, r: 6, ease: 'soft' }, { t: .43, r: 6 }, { t: .5, ...REST },
      { t: .58, r: 4, sx: 1.02, sy: .98 }, { t: SHOT, r: 4 }, ...hop(SHOT + .04, .14, 12).map(k => ({ ...k, r: 4 })), { t: .86, r: 2 }], T);
    /* they hop together: their hands are joined, so neither goes up alone */
    body(q('.who.her'), [{ t: .1 }, { t: .2, r: -3, ease: 'soft' }, { t: .44, r: -3 }, { t: .52, ...REST }, { t: .58, r: -2 }, { t: SHOT, r: -2 }, ...hop(SHOT + .04, .14, 12).map(k => ({ ...k, r: -2 })), { t: .86, r: -2 }], T);
    return T;
  },
  sofa(c) {
    const T = 2800, q = s => c.querySelector(s);
    /* they sink into the cushions, lean together and stay there a moment */
    const sink = dir => [{ t: .04 }, { t: .18, y: 22, sx: 1.05, sy: .92, ease: 'in' }, { t: .32, y: 14, r: dir * 6, sx: 1, sy: 1, ease: 'back' }, { t: .76, y: 14, r: dir * 6 }, { t: .9, y: -3, r: 0, ease: 'io' }];
    body(q('.who.him'), sink(1), T); body(q('.who.her'), sink(-1), T);
    return T;
  },
};
/* stepping forward: a big copy over the page (the small one waits, hidden, in its place), then back into place */
let acting = null;
function endAct() {
  if (!acting) return;
  clearTimeout(acting.timer); acting.ov.remove(); acting.c.style.visibility = ''; acting = null;
}
function act(c) {
  const art = c.dataset.dressed;
  if (calm()) { if (art === 'sofa') hearts(c, 4); return; }
  if (acting || !SCENES[art]) return;
  const r0 = c.getBoundingClientRect(); if (!r0.width) return;
  const w = Math.min(innerWidth - 16, 600), h = w * 454 / 871;
  /* room above them for what a scene brings */
  const left = (innerWidth - w) / 2, top = Math.max(h * .55 + 40, (innerHeight - h) / 2 + h * .12);
  const ov = document.createElement('div'); ov.className = 'act'; ov.setAttribute('aria-hidden', 'true');
  ov.innerHTML = `<i class="act-scrim"></i><div class="couple" style="left:${left}px;top:${top}px;width:${w}px;height:${h}px"></div>`;
  document.body.appendChild(ov);
  const big = $('.couple', ov), scrim = $('.act-scrim', ov);
  dress(big, art);
  const from = r => `translate(${r.left - left}px,${r.top - top}px) scale(${r.width / w})`;
  c.style.visibility = 'hidden';
  acting = { ov, c };
  const IN = 480, OUT = 440;
  big.animate([{ transform: from(r0) }, { transform: 'none' }], { duration: IN, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' });
  scrim.animate([{ opacity: 0 }, { opacity: .97 }], { duration: IN, easing: 'ease-out', fill: 'both' });
  const me = acting;
  me.timer = setTimeout(() => {
    if (acting !== me) return;
    const ms = SCENES[art](big);
    if (art === 'sofa') me.timer2 = setTimeout(() => acting === me && hearts(big, 6), 500);
    me.timer = setTimeout(() => {
      if (acting !== me) return;
      big.animate([{ transform: 'none' }, { transform: from(c.getBoundingClientRect()) }], { duration: OUT, easing: 'cubic-bezier(.64,0,.78,0)', fill: 'both' });
      scrim.animate([{ opacity: .97 }, { opacity: 0 }], { duration: OUT, easing: 'ease-in', fill: 'both' });
      me.timer = setTimeout(endAct, OUT);
    }, ms + 120);
  }, IN);
}
/* a tap and a hold do the same */
function cheer(c) {
  if (c.dataset.dressed) { act(c); return; }
  if (!calm()) {
    const moves = ['hop', 'sway', 'squish'];
    c.classList.remove('alive', ...moves.map(m => 'a-' + m)); void c.offsetWidth;
    c.classList.add('alive', 'a-' + moves[Math.floor(Math.random() * moves.length)]);
  }
  hearts(c, 3);
}
(function wireCouple() {
  const PAIR = '#stage .couple, #mast-art .couple, .profile .couple';
  let down = null;
  document.addEventListener('pointerdown', e => {
    const c = e.target.closest && e.target.closest(PAIR); if (!c || e.button > 0) return;
    down = { c, x: e.clientX, y: e.clientY, held: false };
    down.timer = setTimeout(() => { if (down) { down.held = true; cheer(down.c); } }, 480);
  });
  const drop = () => { if (down) clearTimeout(down.timer); down = null; };
  document.addEventListener('pointermove', e => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) drop(); }, { passive: true });
  document.addEventListener('pointercancel', drop);
  document.addEventListener('pointerup', e => {
    if (down && !down.held && e.target.closest && e.target.closest(PAIR) === down.c) cheer(down.c);
    drop();
  });
  document.addEventListener('animationend', e => { if (e.target.classList && e.target.classList.contains('alive')) e.target.classList.remove('alive', 'a-hop', 'a-sway', 'a-squish'); });
  document.addEventListener('contextmenu', e => { if (e.target.closest && e.target.closest(PAIR)) e.preventDefault(); });
})();

/* ---------- bulk import from the Notes app ---------- */
function openImport(kind) {
  const K = KINDS[kind];
  if (blocked(K.table)) { toast('Apply the database migrations in Supabase first.'); return; }
  $('#sheet').innerHTML = `<button class="x" data-close aria-label="Close">✕</button>
    <div class="imp"><h2>Import from Notes</h2>
    <p class="hint">Our ${K.what}, straight from Notes, one per line. A year in brackets helps when a title is ambiguous, like ${esc(K.example)}. Bullets, ticks and numbers are fine.</p>
    <textarea id="i-text" dir="auto" placeholder="${K.sample}"></textarea>
    <div class="row"><button class="primary" id="i-find">Find matches</button><span id="i-prog" class="prog"></span></div>
    <div id="i-rows"></div>
    <div class="row" id="i-foot" hidden>
      <label class="foot-label" for="i-status"><span class="label">Add as</span><select id="i-status">${K.statuses.map(s => `<option value="${s}">${esc(K.tab[s])}</option>`).join('')}</select></label>
      <span class="sp"></span><button class="primary" id="i-add">Add selected</button></div></div>`;
  const mo = $('#modal'); if (mo.hidden || mo.classList.contains('out')) holdStill(true);
  mo.classList.remove('out'); mo.hidden = false;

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
        const it = { kind, id: pick.id, status, details, date: null, created_at: new Date(Date.now() + n).toISOString(), season: null, episode: null, added_by: state.me.id };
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
  m.classList.add('out'); holdStill(false);
  /* reopened while it was closing: leave it open */
  setTimeout(() => { if (m.classList.contains('out')) { m.hidden = true; m.classList.remove('out'); } }, calm() ? 0 : 200);
}

/* ---------- sign in (shared mode only) ---------- */
/* Supabase's own wording, said plainly */
function authError(e) {
  const m = String((e && e.message) || e || '');
  if (/invalid login credentials/i.test(m)) return 'Wrong email or password.';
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
    const draw = (msg = '', ok = false) => {
      /* what you typed stays put; only a wrong password is cleared so you can try again */
      const keep = { email: $('#a-email') ? $('#a-email').value : '', pass: $('#a-pass') && !/^Wrong email/.test(msg) ? $('#a-pass').value : '' };
      box.innerHTML = `<form class="auth" novalidate>
        <div class="face-top"><div class="couple" data-art="plain" role="img" aria-label="A lime and a clementine holding hands"></div><span class="label admit">Admit two</span><span class="num">22.2.22</span>
          <span class="sub">Our diary of films, shows and books.</span></div>
        <div class="face-bottom">
          <label class="f" for="a-email"><span class="label">Email</span><input id="a-email" type="email" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false"></label>
          <label class="f" for="a-pass"><span class="label">Password</span><input id="a-pass" type="password" autocomplete="current-password"></label>
          <div class="forgot-row"><button type="button" class="text-btn label" id="a-forgot">Forgot password?</button></div>
          <div class="msg${ok ? ' ok' : ''}" role="alert">${esc(msg)}</div>
          <button class="primary">Sign in</button>
        </div></form>`;
      $('#a-email').value = keep.email;
      $('#a-pass').value = keep.pass;
      const forgot = $('#a-forgot');
      forgot.onclick = async () => {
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
        if (!email || !password) return draw('Enter your email and password.');
        const btn = $('.auth .primary'); btn.disabled = true;
        let res;
        try {
          res = await sb.auth.signInWithPassword({ email, password });
        } catch (err) { return draw(authError(err)); }
        if (res.error) return draw(authError(res.error));
        cloudStore.setUser(res.data.session.user);
        box.hidden = true; resolve();
      };
    };
    draw();
  });
}

/* ---------- boot ---------- */
/* iPhones zoom the page with a pinch even when the viewport says not to; their gesture events let us say no.
   The map still pinches: Google Maps works from the touches, not from these. */
for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, e => e.preventDefault(), { passive: false });
/* scroll up past the top of the page to refresh, in the app on the home screen (a browser tab has its own).
   If a new version is out, the page reloads into it; otherwise the latest from the server comes in without a reload. */
const installed = () => navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
const appVersion = html => ((html || '').match(/app\.js\?v=([\w.-]+)/) || [])[1] || '';
async function newVersionOut() {
  const mine = appVersion(($('script[src*="app.js"]') || {}).outerHTML);
  const c = window.AbortController ? new AbortController() : null, t = c && setTimeout(() => c.abort(), 6000);
  try {
    const r = await fetch(location.href.split('#')[0], { cache: 'no-store', signal: c && c.signal });
    const theirs = r.ok ? appVersion(await r.text()) : '';
    return !!(mine && theirs && theirs !== mine);
  } catch (e) { return false; } finally { clearTimeout(t); }
}
async function pullRefresh() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => {});
  const [fresh] = await Promise.all([newVersionOut(), isCloud() ? refresh().catch(offline) : null, new Promise(r => setTimeout(r, 600))]);
  if (fresh) { flushNote(); location.reload(); return new Promise(() => {}); }
}
function pullToRefresh() {
  /* the page scrolls as it always does: nothing here holds it or moves it. Scrolling up past the top, the arrow shows
     in the gap above the page (on iPhone the page bounces down; elsewhere it stays and the arrow just comes down).
     Let go once it has turned red, and it refreshes. */
  const ARM = 120;   /* finger travel past the top */
  let top = null, x0 = 0, y0 = 0, far = 0, touching = false, busy = false, el = null;
  const blocked = t => busy || !installed() || document.documentElement.classList.contains('still') || !$('#modal').hidden ||
    $('.greet, .wrap, .photo-ov, .ask-ov') || typing() || t.closest('.map-box, input, textarea, select, [contenteditable], .results');
  const show = () => {
    if (!el) { el = document.createElement('div'); el.className = 'pull'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v4.5h-4.5"/></svg>'; document.body.appendChild(el); }
    return el;
  };
  /* how far down the page has been pulled: iPhone reports the bounce as a scroll above the top */
  const bounce = () => Math.max(0, -window.scrollY, document.body.getBoundingClientRect().top);
  const put = () => {
    const e = show(), gap = bounce() || far * .45;
    e.classList.remove('glide');
    e.style.transform = `translate(-50%,${Math.min(gap, 90) / 2 - 20}px)`;   /* the circle only moves up and down */
    e.firstChild.style.setProperty('--a', `${far * 2}deg`);                   /* the arrow inside turns, and spins on from there */
    e.style.opacity = Math.min(1, far / ARM);
    e.classList.toggle('ready', far >= ARM);
  };
  const hide = () => { if (!el) return; el.classList.remove('spin', 'ready'); el.classList.add('glide'); el.style.transform = 'translate(-50%,-52px)'; el.style.opacity = 0; };
  document.addEventListener('touchstart', e => {
    touching = false; top = null; far = 0;
    if (e.touches.length !== 1 || blocked(e.target)) return;
    touching = true; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
    if (window.scrollY <= 0) top = y0;
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!touching) return;
    const t = e.touches[0];
    if (window.scrollY > 0) { if (top != null) { top = null; far = 0; hide(); } return; }   /* scrolled back into the page */
    if (top == null) top = t.clientY;                    /* reached the top during this swipe: count from here */
    if (Math.abs(t.clientX - x0) > Math.abs(t.clientY - y0) && Math.abs(t.clientX - x0) > 12) { touching = false; far = 0; hide(); return; }   /* sideways */
    far = Math.max(0, t.clientY - top);
    if (far > 6) put(); else if (el && el.style.opacity !== '0') hide();
  }, { passive: true });
  const end = async () => {
    if (!touching) return;
    touching = false;
    if (far < ARM) { far = 0; hide(); return; }
    far = 0; busy = true;
    const e = show(); e.classList.remove('ready'); e.classList.add('spin', 'glide'); e.style.transform = 'translate(-50%,10px)'; e.style.opacity = 1;
    try { await pullRefresh(); } finally { busy = false; hide(); }
  };
  document.addEventListener('touchend', end, { passive: true });
  document.addEventListener('touchcancel', () => { touching = false; far = 0; hide(); }, { passive: true });
}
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
  $('#q').addEventListener('focus', () => { if (state.section !== 'notes' && $('#results').innerHTML && $('#q').value.trim().length > 1) { $('#results').hidden = false; fitResults(); } });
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
      if (state.tab[kind] !== tab.dataset.tab) { state.tab[kind] = tab.dataset.tab; localSet(tabKey(kind), tab.dataset.tab); render({ swap: true, tabMoved: true }); }
      return;
    }
    if (e.target.closest('[data-act="note"]')) { newNote(); return; }
    if (e.target.closest('[data-close]')) closeModal();
  });
  /* the iPhone sends a tap's click only to something that listens for it itself, never to plain page around it,
     so the backdrop has its own listener, and a touch anywhere outside the search closes its results */
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.searchbox')) $('#results').hidden = true; });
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
  document.addEventListener('visibilitychange', () => { if (document.hidden) stashNote(); else catchUp(); });
  window.addEventListener('pagehide', () => stashNote());
  pullToRefresh();
  watchEdgeSwipe();
  /* typing: the bottom bar steps aside (style.css, phones only) and comes back when the keyboard goes */
  const field = el => !!el && (el.tagName === 'TEXTAREA' || el.isContentEditable || (el.tagName === 'INPUT' && !/^(checkbox|radio|range|color|file|button|submit|reset|image|hidden)$/.test(el.type)));
  document.addEventListener('focusin', e => { if (field(e.target)) document.documentElement.classList.add('kb'); fitResults(); });
  document.addEventListener('focusout', () => setTimeout(() => { if (!field(document.activeElement)) document.documentElement.classList.remove('kb'); fitResults(); }, 60));
  if (window.visualViewport) { visualViewport.addEventListener('resize', fitResults); visualViewport.addEventListener('scroll', fitResults); }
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
    /* the note from the other one comes up as soon as we know their name */
    if (cached && !state.recovery) greet();
    await refresh();
    if (!cached && !state.recovery) greet();
  } catch (e) {
    if (state.route) offline(e);
    else { banner.hidden = false; banner.textContent = netErr(e) ? 'Could not reach the server. Check your connection, then open the app again.' : 'Something went wrong loading your list: ' + (e.message || e); }
  }
  if (!state.route) route();
  if (state.recovery) recover();
  warmMaps();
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
