/* 22.2.22 — a shared film diary for two. No build step, no framework. */
(() => {
const C = window.CONFIG || {};
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const IMG = 'https://image.tmdb.org/t/p/';
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const MODE_KEY = '2222.mode', TAB_KEY = '2222.tab';
const BACK = '<button class="back label" data-back>← Back to the list</button>';

const state = {
  movies: new Map(), reviews: [], ticket: new Map(),
  tab: localGet(TAB_KEY) === 'watchlist' ? 'watchlist' : 'watched',
  sort: 'recent', filter: '', me: null, user: null, store: null,
  route: null, navigated: false, listScroll: 0, editing: false, dirty: false,
};

function localGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function localSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } }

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

/* ---------- TMDB ---------- */
async function tmdb(path, params = {}) {
  if (!C.TMDB_KEY) throw new Error('Add your TMDB key to config.js first (see README).');
  const u = new URL('https://api.themoviedb.org/3' + path);
  u.searchParams.set('api_key', C.TMDB_KEY);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const r = await fetch(u);
  if (!r.ok) throw new Error('TMDB error ' + r.status);
  return r.json();
}
async function fetchDetails(id) {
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
}

/* ---------- storage: browser-only fallback ---------- */
const LS = 'ourmovies.v1';
const localStore = {
  kind: 'local',
  data: { movies: [], reviews: [], me_name: null },
  async init() {
    try { this.data = { ...this.data, ...(JSON.parse(localStorage.getItem(LS)) || {}) }; } catch (e) { /* first run */ }
    state.me = { id: 'me', name: this.data.me_name || 'You' };
  },
  persist() { try { localStorage.setItem(LS, JSON.stringify(this.data)); } catch (e) { /* storage blocked */ } },
  async load() { return this.data; },
  async upsertMovie(m) {
    const i = this.data.movies.findIndex(x => x.tmdb_id === m.tmdb_id);
    if (i < 0) this.data.movies.push(m); else this.data.movies[i] = m;
    this.persist();
  },
  async deleteMovie(id) {
    this.data.movies = this.data.movies.filter(x => x.tmdb_id !== id);
    this.data.reviews = this.data.reviews.filter(x => x.tmdb_id !== id);
    this.persist();
  },
  async setReview(r) {
    this.data.reviews = this.data.reviews.filter(x => !(x.tmdb_id === r.tmdb_id && x.user_id === r.user_id));
    if (r.stars != null || r.review) this.data.reviews.push(r);
    this.persist();
  },
  async updateName(name) {
    this.data.me_name = name;
    this.data.reviews.forEach(r => { if (r.user_id === 'me') r.user_name = name; });
    this.persist();
  },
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
    state.me = { id: u.id, name: (u.user_metadata && u.user_metadata.name) || (u.email || 'me').split('@')[0] };
  },
  async load() {
    const [m, r] = await Promise.all([sb.from('movies').select('*'), sb.from('reviews').select('*')]);
    if (m.error) throw m.error;
    if (r.error) throw r.error;
    return { movies: m.data, reviews: r.data };
  },
  async upsertMovie(m) {
    const { error } = await sb.from('movies').upsert({ tmdb_id: m.tmdb_id, status: m.status, details: m.details, watched_on: m.watched_on });
    if (error) throw error;
  },
  async deleteMovie(id) {
    const { error } = await sb.from('movies').delete().eq('tmdb_id', id);
    if (error) throw error;
  },
  async setReview(r) {
    if (r.stars == null && !r.review) {
      const { error } = await sb.from('reviews').delete().eq('tmdb_id', r.tmdb_id).eq('user_id', r.user_id);
      if (error) throw error;
    } else {
      const { error } = await sb.from('reviews').upsert(
        { tmdb_id: r.tmdb_id, user_id: r.user_id, user_name: r.user_name, stars: r.stars, review: r.review, updated_at: r.updated_at },
        { onConflict: 'tmdb_id,user_id' });
      if (error) throw error;
    }
  },
  async updateName(name) {
    const { data, error } = await sb.auth.updateUser({ data: { name } });
    if (error) throw error;
    state.user = data.user;
    const r = await sb.from('reviews').update({ user_name: name }).eq('user_id', state.me.id);
    if (r.error) throw r.error;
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
const reviewsFor = id => state.reviews.filter(r => r.tmdb_id === id);
const avgFor = id => {
  const s = reviewsFor(id).map(r => r.stars).filter(x => x != null);
  return s.length ? s.reduce((a, b) => a + b, 0) / s.length : null;
};
const fmtStars = v => (Math.round(v * 2) / 2).toFixed(1).replace(/\.0$/, '');
const starsEl = v => `<span class="stars" style="--v:${v == null ? 0 : (v / 5) * 100}%" ${v == null ? 'aria-hidden="true"' : `role="img" aria-label="${fmtStars(v)} out of 5"`}>★★★★★</span>`;
const fmtRuntime = m => !m ? '' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
const asDate = d => d && d.length === 10 ? new Date(d + 'T12:00:00') : new Date(d);
const fmtLong = d => d ? asDate(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
const fmtShort = d => d ? asDate(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const posterUrl = (p, size = 'w342') => p ? IMG + size + p : '';
const ticketLabel = id => 'No. ' + String(state.ticket.get(id) || 0).padStart(3, '0');
const initial = name => ([...String(name || '?').trim()][0] || '?').toUpperCase();
const isCloud = () => state.store && state.store.kind === 'cloud';

function computeTickets() {
  const order = [...state.movies.values()].sort((a, b) =>
    String(a.created_at || '').localeCompare(String(b.created_at || '')) || a.tmdb_id - b.tmdb_id);
  state.ticket = new Map(order.map((m, i) => [m.tmdb_id, i + 1]));
}

async function refresh() {
  const d = await state.store.load();
  state.movies = new Map(d.movies.map(m => [Number(m.tmdb_id), { ...m, tmdb_id: Number(m.tmdb_id) }]));
  state.reviews = d.reviews.map(r => ({ ...r, tmdb_id: Number(r.tmdb_id), stars: r.stars == null ? null : Number(r.stars) }));
  computeTickets();
  render();
  if (state.route && state.route.v === 'film' && !state.dirty) renderFilm(state.route.id);
}

/* ---------- routing ---------- */
function route() {
  const [page, arg] = location.hash.replace(/^#\/?/, '').split('/');
  const v = page === 'film' && arg ? 'film' : page === 'profile' ? 'profile' : 'list';
  const prev = state.route;
  if (prev && prev.v === 'list' && v !== 'list') state.listScroll = window.scrollY;
  state.route = { v, id: v === 'film' ? Number(arg) : null };
  if (!prev || prev.v !== 'film' || prev.id !== state.route.id) { state.editing = false; state.dirty = false; }
  $('#results').hidden = true;
  $('#view-list').hidden = v !== 'list';
  $('#view-film').hidden = v !== 'film';
  $('#view-profile').hidden = v !== 'profile';
  if (v === 'list') { render({ animate: !prev }); window.scrollTo(0, prev ? state.listScroll : 0); }
  else { if (v === 'film') renderFilm(state.route.id); else renderProfile(); window.scrollTo(0, 0); }
}
function goBack() {
  if (state.navigated) history.back(); else location.hash = '#/';
}

/* ---------- list ---------- */
function render(opts = {}) {
  const all = [...state.movies.values()];
  $('#n-watched').textContent = all.filter(m => m.status === 'watched').length;
  $('#n-watchlist').textContent = all.filter(m => m.status === 'watchlist').length;
  $$('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === state.tab));

  const f = state.filter.trim().toLowerCase();
  let list = all.filter(m => m.status === state.tab);
  if (f) list = list.filter(m => {
    const d = m.details;
    return [d.title, d.year, ...(d.director || []), ...(d.cast || []), ...(d.genres || [])].join(' ').toLowerCase().includes(f);
  });
  const by = {
    recent: (a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')),
    watched: (a, b) => String(b.watched_on || '').localeCompare(String(a.watched_on || '')),
    rating: (a, b) => (avgFor(b.tmdb_id) ?? -1) - (avgFor(a.tmdb_id) ?? -1),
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
  if (!list.length) empty.innerHTML = f
    ? `<strong>No matches</strong>Nothing in this list matches “${esc(state.filter.trim())}”.`
    : state.tab === 'watched'
      ? '<strong>Nothing showing yet</strong>Search for a film above, or use Import list to bring over your notes.'
      : '<strong>The list is empty</strong>Search for a film and add it to your watchlist.';
}

function ticketCard(m, i) {
  const d = m.details, avg = avgFor(m.tmdb_id);
  const img = d.poster ? `<img loading="lazy" alt="" src="${esc(posterUrl(d.poster))}">` : `<div class="ph">${esc(d.title)}</div>`;
  const right = m.status === 'watchlist' ? '<span class="waiting">On the list</span>' : avg != null ? starsEl(avg) : '<span>Unrated</span>';
  const meta = [d.year, (d.director || [])[0]].filter(Boolean).join(' · ');
  return `<a class="ticket" href="#/film/${m.tmdb_id}" style="--i:${Math.min(i, 12)}">
    <div class="face-top">${img}</div>
    <div class="face-bottom">
      <div class="stub-row label"><span>${ticketLabel(m.tmdb_id)}</span>${right}</div>
      <h3 class="title">${esc(d.title)}</h3>
      <div class="meta">${esc(meta)}</div>
    </div></a>`;
}

/* ---------- add / search ---------- */
async function addMovie(id, status) {
  if (state.movies.has(id)) { location.hash = '#/film/' + id; return; }
  toast('Adding…');
  try {
    const details = await fetchDetails(id);
    const m = { tmdb_id: id, status, details, watched_on: status === 'watched' ? today() : null, created_at: new Date().toISOString() };
    await state.store.upsertMovie(m);
    state.movies.set(id, m);
    computeTickets();
    state.tab = status; localSet(TAB_KEY, status);
    if (state.route.v !== 'list') location.hash = '#/'; else render();
    toast(`Added ${details.title}`);
  } catch (e) { toast('Could not add: ' + (e.message || e)); }
}

let searchT, searchSeq = 0;
function onSearch() {
  clearTimeout(searchT);
  const q = $('#q').value.trim();
  const box = $('#results');
  if (q.length < 2) { box.hidden = true; return; }
  searchT = setTimeout(async () => {
    const seq = ++searchSeq;
    box.hidden = false; box.innerHTML = '<div class="res-note">Searching…</div>';
    try {
      const data = await tmdb('/search/movie', { query: q, include_adult: 'false' });
      if (seq !== searchSeq) return;
      const rs = (data.results || []).slice(0, 8);
      if (!rs.length) { box.innerHTML = '<div class="res-note">No films found. Try another spelling, or add the year.</div>'; return; }
      box.innerHTML = rs.map(r => {
        const have = state.movies.get(r.id);
        const img = r.poster_path ? `<img alt="" src="${esc(posterUrl(r.poster_path, 'w92'))}">` : '<div class="ph"></div>';
        const acts = have
          ? `<button class="secondary" data-open="${r.id}">Open</button>`
          : `<button class="primary" data-add="${r.id}" data-st="watched">+ Watched</button><button class="secondary" data-add="${r.id}" data-st="watchlist">+ Watchlist</button>`;
        return `<div class="res">${img}<div class="info"><div class="t">${esc(r.title)}<span class="y">${esc((r.release_date || '').slice(0, 4))}</span></div><div class="o">${esc(r.overview)}</div></div><div class="acts">${acts}</div></div>`;
      }).join('');
    } catch (e) { box.innerHTML = `<div class="res-note">${esc(e.message)}</div>`; }
  }, 300);
}

/* ---------- film page ---------- */
function renderFilm(id) {
  const el = $('#view-film');
  const m = state.movies.get(id);
  if (!m) {
    el.innerHTML = `${BACK}<div class="empty"><strong>Not on your list</strong>This film was removed, or the link is wrong.</div>`;
    return;
  }
  const d = m.details;
  const mine = reviewsFor(id).find(r => r.user_id === state.me.id);
  const others = reviewsFor(id).filter(r => r.user_id !== state.me.id);
  const watched = m.status === 'watched';

  const img = d.poster ? `<img alt="${esc(d.title)} poster" src="${esc(posterUrl(d.poster, 'w500'))}">` : `<div class="ph">${esc(d.title)}</div>`;
  const dirs = (d.director || []).length ? `Directed by <b>${esc(d.director.join(', '))}</b>` : '';
  const facts = [esc(d.year), esc(fmtRuntime(d.runtime)), dirs].filter(Boolean).join(' · ');
  const genres = [...(d.genres || []).map(g => `<span>${esc(g)}</span>`), d.tmdb_rating ? `<span>TMDB ${esc(d.tmdb_rating)}</span>` : ''].join('');
  const kicker = watched
    ? (m.watched_on ? `Seen together · ${fmtLong(m.watched_on)}` : 'Seen together')
    : (m.created_at ? `On the list · added ${fmtLong(m.created_at)}` : 'On the list');

  el.innerHTML = `${BACK}
    <div class="film">
      <div class="ticket">
        <div class="face-top">${img}</div>
        <div class="face-bottom">
          <div class="toggle label" role="group" aria-label="Status">
            <button data-status="watched" class="${watched ? 'on' : ''}" aria-pressed="${watched}">Watched</button>
            <button data-status="watchlist" class="${watched ? '' : 'on'}" aria-pressed="${!watched}">Watchlist</button>
          </div>
          ${watched ? `<label class="field-row" for="f-date"><span class="label">Seen on</span><input type="date" id="f-date" value="${esc(m.watched_on || '')}" max="${today()}"></label>` : ''}
          <div class="field-row"><span class="label">Ticket</span><span class="v">${ticketLabel(id)}</span></div>
          <button class="text-btn label danger remove" id="f-del">Remove film</button>
        </div>
      </div>
      <div>
        <div class="label kicker">${esc(kicker)}</div>
        <h1>${esc(d.title)}</h1>
        <p class="facts">${facts}</p>
        ${d.tagline ? `<p class="tagline">“${esc(d.tagline)}”</p>` : ''}
        ${genres ? `<div class="genres label">${genres}</div>` : ''}
        ${d.overview ? `<p class="overview">${esc(d.overview)}</p>` : ''}
        ${(d.cast || []).length ? `<p class="cast">Starring <b>${esc(d.cast.join(', '))}</b></p>` : ''}
        <div class="section-h label">${isCloud() ? 'Our reviews' : 'Your review'}</div>
        <div class="reviews">
          ${state.editing || !mine ? editorCard(mine) : reviewCard(mine, true)}
          ${others.map(r => reviewCard(r, false)).join('')}
          ${isCloud() && !others.length ? '<article class="review placeholder"><p>Their review will appear here once they have written one.</p></article>' : ''}
        </div>
      </div>
    </div>`;

  $$('[data-status]', el).forEach(b => b.onclick = () => setStatus(m, b.dataset.status));
  const date = $('#f-date', el);
  if (date) date.onchange = () => saveMovie({ ...m, watched_on: date.value || today() }, 'Date saved');
  $('#f-del', el).onclick = () => removeFilm(m);
  const edit = $('#r-edit', el);
  if (edit) edit.onclick = () => { state.editing = true; renderFilm(id); $('#r-text').focus(); };
  if ($('#r-save', el)) wireEditor(id, mine);
}

function reviewCard(r, isMine) {
  const name = isMine ? state.me.name : (r.user_name || 'Them');
  return `<article class="review">
    <header><span class="seal" aria-hidden="true">${esc(initial(name))}</span><span class="who">${esc(name)}</span>${r.stars != null ? starsEl(r.stars) : ''}</header>
    ${r.review ? `<p>${esc(r.review)}</p>` : '<p class="none">No written review.</p>'}
    <footer class="label"><span>${esc(fmtShort(r.updated_at))}</span>${isMine ? '<button class="text-btn label" id="r-edit">Edit</button>' : ''}</footer>
  </article>`;
}

function editorCard(mine) {
  return `<article class="review" id="my-review">
    <header><span class="seal" aria-hidden="true">${esc(initial(state.me.name))}</span><span class="who">${esc(state.me.name)}</span></header>
    <div class="rate">
      <button type="button" class="rate-in" id="r-stars" role="slider" aria-label="Your rating, in half stars" aria-valuemin="0" aria-valuemax="5"></button>
      <span class="val label" id="r-val"></span>
    </div>
    <textarea id="r-text" placeholder="What did you think?">${esc((mine && mine.review) || '')}</textarea>
    <div class="editor-actions">
      <button type="button" class="text-btn label" id="r-clear">Clear rating</button>
      <span>${mine ? '<button type="button" class="text-btn label" id="r-cancel">Cancel</button>&ensp;' : ''}<button type="button" class="primary" id="r-save">Save review</button></span>
    </div>
  </article>`;
}

function wireEditor(id, mine) {
  let stars = mine ? mine.stars : null;
  const box = $('#r-stars');
  const draw = () => {
    box.innerHTML = starsEl(stars);
    box.setAttribute('aria-valuenow', stars ?? 0);
    box.setAttribute('aria-valuetext', stars == null ? 'Not rated' : fmtStars(stars) + ' stars');
    $('#r-val').textContent = stars == null ? 'Tap to rate' : fmtStars(stars) + ' / 5';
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
  if (cancel) cancel.onclick = () => { state.editing = false; state.dirty = false; renderFilm(id); };
  $('#r-save').onclick = async () => {
    const btn = $('#r-save'); btn.disabled = true;
    const rev = { tmdb_id: id, user_id: state.me.id, user_name: state.me.name, stars, review: $('#r-text').value.trim() || null, updated_at: new Date().toISOString() };
    try {
      await state.store.setReview(rev);
      state.reviews = state.reviews.filter(r => !(r.tmdb_id === id && r.user_id === state.me.id));
      if (rev.stars != null || rev.review) state.reviews.push(rev);
      state.editing = false; state.dirty = false;
      renderFilm(id); render();
      toast(rev.stars != null || rev.review ? 'Review saved' : 'Review removed');
    } catch (e) { toast('Could not save: ' + (e.message || e)); btn.disabled = false; }
  };
}

async function saveMovie(next, msg) {
  try {
    await state.store.upsertMovie(next);
    state.movies.set(next.tmdb_id, next);
    if (!state.dirty) renderFilm(next.tmdb_id);
    render();
    toast(msg);
  } catch (e) { toast('Could not save: ' + (e.message || e)); }
}
function setStatus(m, status) {
  if (m.status === status) return;
  saveMovie({ ...m, status, watched_on: status === 'watched' ? (m.watched_on || today()) : null },
    status === 'watched' ? 'Moved to Watched' : 'Moved to Watchlist');
}
async function removeFilm(m) {
  const both = isCloud() ? ' for both of you' : '';
  if (!confirm(`Remove ${m.details.title}${both}? Its reviews are deleted too.`)) return;
  try {
    await state.store.deleteMovie(m.tmdb_id);
    state.movies.delete(m.tmdb_id);
    state.reviews = state.reviews.filter(r => r.tmdb_id !== m.tmdb_id);
    computeTickets();
    state.dirty = false;
    location.hash = '#/';
    toast('Removed');
  } catch (e) { toast('Could not remove: ' + (e.message || e)); }
}

/* ---------- profile page ---------- */
function renderProfile() {
  const el = $('#view-profile');
  const cloud = isCloud(), u = state.user;
  const watched = [...state.movies.values()].filter(m => m.status === 'watched').length;
  const reviewed = state.reviews.filter(r => r.user_id === state.me.id).length;
  const since = u && u.created_at ? new Date(u.created_at).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : null;
  const pending = u && u.new_email ? `Waiting for you to confirm ${u.new_email}. Check that inbox for the link.` : '';
  const pref = modePref();

  el.innerHTML = `
    <div class="profile">
      ${BACK}
      <div class="member">
        <div class="l"><span class="seal" aria-hidden="true">${esc(initial(state.me.name))}</span></div>
        <div class="r">
          <div class="label">Admit two · Member</div>
          <div class="name">${esc(state.me.name)}</div>
          <div class="since">${since ? 'Member since ' + esc(since) : 'Saved in this browser only'}</div>
          <div class="stats label"><span><b>${watched}</b>Watched</span><span><b>${reviewed}</b>Reviewed</span></div>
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
        state.reviews.forEach(r => { if (r.user_id === state.me.id) r.user_name = name; });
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

/* ---------- bulk import from notes ---------- */
function openImport() {
  $('#sheet').innerHTML = `<button class="x" data-close aria-label="Close">✕</button>
    <div class="imp"><h2>Import your list</h2>
    <p class="hint">Paste film titles from your Notes, one per line. If a title is ambiguous, add the year in brackets, like Crash (2004). Bullets, ticks and numbers are ignored.</p>
    <textarea id="i-text" placeholder="Interstellar&#10;Parasite (2019)&#10;The Notebook"></textarea>
    <div class="row"><button class="primary" id="i-find">Find matches</button><span id="i-prog" class="prog"></span></div>
    <div id="i-rows"></div>
    <div class="row" id="i-foot" hidden>
      <label class="foot-label" for="i-status"><span class="label">Add as</span><select id="i-status"><option value="watched">Watched</option><option value="watchlist">Watchlist</option></select></label>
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
        try {
          const params = { query: title, include_adult: 'false' };
          if (ym) params.year = ym[1];
          const data = await tmdb('/search/movie', params);
          rows[idx] = { line, results: (data.results || []).slice(0, 5), pick: 0 };
        } catch (e) { rows[idx] = { line, results: [], pick: -1, err: e.message }; }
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
      const have = sel && state.movies.has(sel.id);
      const img = sel && sel.poster_path ? `<img alt="" src="${esc(posterUrl(sel.poster_path, 'w92'))}">` : '<div class="ph"></div>';
      const opts = r.results.map((x, k) => `<option value="${k}" ${k === r.pick ? 'selected' : ''}>${esc(x.title)} (${esc((x.release_date || '').slice(0, 4))})</option>`).join('')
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
    const todo = rows.filter(r => r.pick >= 0 && r.results[r.pick] && !state.movies.has(r.results[r.pick].id));
    if (!todo.length) { toast('Nothing new to add'); return; }
    $('#i-add').disabled = true; let n = 0, fail = 0;
    for (const r of todo) {
      const id = r.results[r.pick].id;
      if (state.movies.has(id)) continue;
      $('#i-prog').textContent = `Adding ${++n} of ${todo.length}…`;
      try {
        const details = await fetchDetails(id);
        const m = { tmdb_id: id, status, details, watched_on: null, created_at: new Date(Date.now() + n).toISOString() };
        await state.store.upsertMovie(m); state.movies.set(id, m);
      } catch (e) { fail++; }
    }
    computeTickets();
    state.tab = status; localSet(TAB_KEY, status);
    closeModal();
    if (state.route.v !== 'list') location.hash = '#/'; else render({ animate: true });
    toast(`Added ${n - fail} film${n - fail === 1 ? '' : 's'}` + (fail ? ` (${fail} failed)` : ''));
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
          <span class="sub">${signup ? 'Make your ticket. One account each.' : 'Your film diary, for two.'}</span></div>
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
  $('#q').addEventListener('focus', () => { if ($('#results').innerHTML && $('#q').value.trim().length > 1) $('#results').hidden = false; });
  document.addEventListener('click', e => {
    if (!e.target.closest('.searchbox')) $('#results').hidden = true;
    const add = e.target.closest('[data-add]');
    if (add) { addMovie(Number(add.dataset.add), add.dataset.st); $('#results').hidden = true; $('#q').value = ''; return; }
    const open = e.target.closest('[data-open]');
    if (open) { $('#results').hidden = true; $('#q').value = ''; location.hash = '#/film/' + open.dataset.open; return; }
    if (e.target.closest('[data-back]')) { goBack(); return; }
    if (e.target.closest('[data-close]') || e.target.id === 'modal') closeModal();
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!$('#modal').hidden) closeModal(); else $('#results').hidden = true;
  });
  $$('.tab').forEach(b => b.onclick = () => {
    if (state.tab === b.dataset.tab) return;
    state.tab = b.dataset.tab; localSet(TAB_KEY, state.tab); render({ animate: true });
  });
  $('#filter').oninput = e => { state.filter = e.target.value; render(); };
  $('#sort').onchange = e => { state.sort = e.target.value; render(); };
  $('#btn-import').onclick = openImport;
  window.addEventListener('hashchange', () => { state.navigated = true; route(); });
  window.addEventListener('focus', () => { if (isCloud() && $('#modal').hidden) refresh().catch(() => {}); });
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
    if (!C.TMDB_KEY) { banner.hidden = false; banner.textContent = 'Film search is off: add your free TMDB key to config.js (see README).'; }
    updateSeal();
    await refresh();
  } catch (e) {
    banner.hidden = false; banner.textContent = 'Something went wrong loading your list: ' + (e.message || e);
  }
  route();
}
boot();
})();
