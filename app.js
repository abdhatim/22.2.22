/* 22.2.22 — a tiny shared movie diary. No build step, no framework. */
(() => {
const C = window.CONFIG || {};
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const IMG = 'https://image.tmdb.org/t/p/';
const today = () => new Date().toISOString().slice(0, 10);

const state = { movies: new Map(), reviews: [], tab: 'watched', sort: 'recent', filter: '', me: null, store: null };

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
  data: { movies: [], reviews: [] },
  async init() {
    try { this.data = JSON.parse(localStorage.getItem(LS)) || this.data; } catch (e) { /* first run */ }
    state.me = { id: 'me', name: 'You' };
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
        { tmdb_id: r.tmdb_id, user_id: r.user_id, user_name: r.user_name, stars: r.stars, review: r.review, updated_at: new Date().toISOString() },
        { onConflict: 'tmdb_id,user_id' });
      if (error) throw error;
    }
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
const starsEl = v => `<span class="stars" style="--v:${v == null ? 0 : (v / 5) * 100}%">★★★★★</span>`;
const fmtRuntime = m => m ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : '';
const fmtDate = d => d ? new Date(d + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const posterUrl = (p, size = 'w342') => p ? IMG + size + p : '';

async function refresh() {
  const d = await state.store.load();
  state.movies = new Map(d.movies.map(m => [Number(m.tmdb_id), { ...m, tmdb_id: Number(m.tmdb_id) }]));
  state.reviews = d.reviews.map(r => ({ ...r, tmdb_id: Number(r.tmdb_id), stars: r.stars == null ? null : Number(r.stars) }));
  render();
}

/* ---------- main grid ---------- */
function render() {
  const all = [...state.movies.values()];
  $('#n-watched').textContent = all.filter(m => m.status === 'watched').length;
  $('#n-watchlist').textContent = all.filter(m => m.status === 'watchlist').length;
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === state.tab));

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

  $('#grid').innerHTML = list.map(m => {
    const d = m.details, avg = avgFor(m.tmdb_id);
    const img = d.poster ? `<img class="poster" loading="lazy" alt="" src="${esc(posterUrl(d.poster))}">` : `<div class="ph">${esc(d.title)}</div>`;
    return `<button class="card" data-id="${m.tmdb_id}">${img}
      <div class="meta"><div class="name">${esc(d.title)}</div>
      <div class="sub"><span>${esc(d.year)}</span>${avg != null ? starsEl(avg) : ''}</div></div></button>`;
  }).join('');
  const empty = $('#empty');
  empty.hidden = list.length > 0;
  if (!list.length) empty.textContent = f ? 'Nothing matches that filter.'
    : state.tab === 'watched' ? 'Nothing here yet. Search for a movie above, or use “Import list” to bring in your notes.'
    : 'Your watchlist is empty. Search for a movie and add it with “Watchlist”.';
}

/* ---------- add / search ---------- */
async function addMovie(id, status) {
  if (state.movies.has(id)) { openMovie(id); return; }
  toast('Adding…');
  try {
    const details = await fetchDetails(id);
    const m = { tmdb_id: id, status, details, watched_on: status === 'watched' ? today() : null, created_at: new Date().toISOString() };
    await state.store.upsertMovie(m);
    state.movies.set(id, m);
    state.tab = status; render();
    toast(`Added “${details.title}”`);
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
      if (!rs.length) { box.innerHTML = '<div class="res-note">No results.</div>'; return; }
      box.innerHTML = rs.map(r => {
        const have = state.movies.get(r.id);
        const img = r.poster_path ? `<img alt="" src="${esc(posterUrl(r.poster_path, 'w92'))}">` : '<div class="ph"></div>';
        const acts = have
          ? `<button data-open="${r.id}">Open (${have.status === 'watched' ? 'watched' : 'watchlist'})</button>`
          : `<button class="go" data-add="${r.id}" data-st="watched">+ Watched</button><button data-add="${r.id}" data-st="watchlist">+ Watchlist</button>`;
        return `<div class="res">${img}<div class="info"><div class="t">${esc(r.title)} <span style="color:var(--muted);font-weight:400">${esc((r.release_date || '').slice(0, 4))}</span></div><div class="o">${esc(r.overview)}</div></div><div class="acts">${acts}</div></div>`;
      }).join('');
    } catch (e) { box.innerHTML = `<div class="res-note">${esc(e.message)}</div>`; }
  }, 300);
}

/* ---------- movie detail ---------- */
function openMovie(id) {
  $('#results').hidden = true;
  const m = state.movies.get(id); if (!m) return;
  const d = m.details, mine = reviewsFor(id).find(r => r.user_id === state.me.id) || {};
  const others = reviewsFor(id).filter(r => r.user_id !== state.me.id);
  let stars = mine.stars ?? null;

  const facts = [d.year, fmtRuntime(d.runtime), (d.director || []).length ? 'Dir. ' + d.director.join(', ') : ''].filter(Boolean).join(' · ');
  const hero = d.backdrop ? `<div class="hero" style="background-image:url('${esc(posterUrl(d.backdrop, 'w780'))}')"></div>` : '';
  const poster = d.poster ? `<img class="poster" alt="" src="${esc(posterUrl(d.poster, 'w342'))}">` : '<div class="poster"></div>';

  const otherHtml = others.length ? others.map(r => `
    <div class="rev"><div class="who"><span>${esc(r.user_name || 'Them')}</span>${r.stars != null ? starsEl(r.stars) : '<span class="none">no rating</span>'}</div>
    ${r.review ? `<div class="txt">${esc(r.review)}</div>` : ''}</div>`).join('') : '';

  $('#sheet').innerHTML = `
    <button class="x" data-close aria-label="Close">✕</button>${hero}
    <div class="d-body ${d.backdrop ? '' : 'nohero'}">
      ${poster}
      <div>
        <h2>${esc(d.title)}</h2>
        <div class="facts">${esc(facts)}${d.tmdb_rating ? ` · TMDB ${esc(d.tmdb_rating)}` : ''}</div>
        ${d.tagline ? `<p class="tag">${esc(d.tagline)}</p>` : ''}
        <div class="chips">${(d.genres || []).map(g => `<span class="chip">${esc(g)}</span>`).join('')}</div>
      </div>
      <div class="d-full">
        <p>${esc(d.overview)}</p>
        ${(d.cast || []).length ? `<p style="color:var(--muted);font-size:13.5px"><b>Cast:</b> ${esc(d.cast.join(', '))}</p>` : ''}
        <div class="row">
          <label class="sm">Status
            <select id="d-status"><option value="watched">Watched</option><option value="watchlist">Watchlist</option></select></label>
          <label class="sm" id="d-date-wrap">Watched on <input type="date" id="d-date" value="${esc(m.watched_on || '')}"></label>
        </div>
        <div class="sect"><h3>${state.me.name === 'You' ? 'Your' : esc(state.me.name) + '’s'} take</h3>
          <div class="rating-row"><div id="d-stars" class="rating-in" title="Tap a star. Left half = half star."></div>
            <span class="val" id="d-val"></span><button class="ghost" id="d-clear" style="padding:4px 10px">Clear</button></div>
          <textarea id="d-review" placeholder="Write your review… (optional)">${esc(mine.review || '')}</textarea>
          <div class="row"><button class="primary" id="d-save">Save</button><span class="sp"></span>
            <button class="ghost danger" id="d-del">Remove movie</button></div>
        </div>
        ${others.length ? `<div class="sect"><h3>Their take</h3>${otherHtml}</div>` : ''}
      </div>
    </div>`;
  $('#modal').hidden = false;
  document.body.style.overflow = 'hidden';

  const st = $('#d-status'); st.value = m.status;
  const syncDate = () => { $('#d-date-wrap').style.display = st.value === 'watched' ? '' : 'none'; };
  syncDate(); st.onchange = syncDate;

  const drawStars = () => {
    const el = $('#d-stars');
    el.innerHTML = starsEl(stars);
    $('#d-val').textContent = stars == null ? 'not rated' : stars.toFixed(1) + ' / 5';
  };
  drawStars();
  $('#d-stars').onclick = e => {
    const r = e.currentTarget.firstElementChild.getBoundingClientRect();
    const x = Math.min(Math.max(e.clientX - r.left, 0), r.width);
    stars = Math.max(0.5, Math.ceil((x / r.width) * 10) / 2);
    drawStars();
  };
  $('#d-clear').onclick = () => { stars = null; drawStars(); };

  $('#d-save').onclick = async () => {
    const btn = $('#d-save'); btn.disabled = true;
    try {
      const status = st.value;
      const next = { ...m, status, watched_on: status === 'watched' ? ($('#d-date').value || today()) : null };
      if (next.status !== m.status || next.watched_on !== m.watched_on) {
        await state.store.upsertMovie(next); state.movies.set(id, next);
      }
      const rev = { tmdb_id: id, user_id: state.me.id, user_name: state.me.name, stars, review: $('#d-review').value.trim() || null };
      await state.store.setReview(rev);
      state.reviews = state.reviews.filter(r => !(r.tmdb_id === id && r.user_id === state.me.id));
      if (rev.stars != null || rev.review) state.reviews.push(rev);
      render(); closeModal(); toast('Saved');
    } catch (e) { toast('Could not save: ' + (e.message || e)); btn.disabled = false; }
  };
  $('#d-del').onclick = async () => {
    if (!confirm(`Remove “${d.title}” for both of you? This also deletes the reviews.`)) return;
    try {
      await state.store.deleteMovie(id);
      state.movies.delete(id); state.reviews = state.reviews.filter(r => r.tmdb_id !== id);
      render(); closeModal(); toast('Removed');
    } catch (e) { toast('Could not remove: ' + (e.message || e)); }
  };
}
function closeModal() { $('#modal').hidden = true; document.body.style.overflow = ''; }

/* ---------- bulk import from notes ---------- */
function openImport() {
  $('#sheet').innerHTML = `<button class="x" data-close aria-label="Close">✕</button>
    <div class="imp"><h2>Import your list</h2>
    <p class="hint">Paste your movie titles from Notes, one per line. Add the year in brackets if a title is ambiguous, e.g. <i>Crash (2004)</i>. Bullets and numbers are ignored.</p>
    <textarea id="i-text" placeholder="Interstellar&#10;Parasite (2019)&#10;The Notebook"></textarea>
    <div class="row"><button class="primary" id="i-find">Find matches</button><span id="i-prog" style="color:var(--muted)"></span></div>
    <div id="i-rows"></div><div class="row" id="i-foot" hidden>
      <label class="sm">Add as <select id="i-status"><option value="watched">Watched</option><option value="watchlist">Watchlist</option></select></label>
      <span class="sp"></span><button class="primary" id="i-add">Add selected</button></div></div>`;
  $('#modal').hidden = false; document.body.style.overflow = 'hidden';

  let rows = [];
  $('#i-find').onclick = async () => {
    const lines = $('#i-text').value.split('\n').map(l => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean).slice(0, 300);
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
        $('#i-prog').textContent = `Matching ${++done} / ${lines.length}…`;
      }
    };
    await Promise.all([work(), work(), work()]);
    $('#i-prog').textContent = `${lines.length} lines matched. Check the picks, then add.`;
    $('#i-find').disabled = false;
    drawRows();
  };
  const drawRows = () => {
    $('#i-rows').innerHTML = rows.map((r, n) => {
      const sel = r.results[r.pick];
      const have = sel && state.movies.has(sel.id);
      const img = sel && sel.poster_path ? `<img alt="" src="${esc(posterUrl(sel.poster_path, 'w92'))}">` : '<div class="ph"></div>';
      const opts = r.results.map((x, k) => `<option value="${k}" ${k === r.pick ? 'selected' : ''}>${esc(x.title)} (${esc((x.release_date || '').slice(0, 4))})</option>`).join('')
        + `<option value="-1" ${r.pick === -1 ? 'selected' : ''}>— skip this one —</option>`;
      return `<div class="mrow">${img}<div class="info"><span class="line">${esc(r.line)}${have ? ' · already in your list' : ''}${r.err ? ' · ' + esc(r.err) : ''}</span>
        <select data-row="${n}">${opts}</select></div></div>`;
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
      $('#i-prog').textContent = `Adding ${++n} / ${todo.length}…`;
      try {
        const details = await fetchDetails(id);
        const m = { tmdb_id: id, status, details, watched_on: null, created_at: new Date(Date.now() + n).toISOString() };
        await state.store.upsertMovie(m); state.movies.set(id, m);
      } catch (e) { fail++; }
    }
    state.tab = status; render(); closeModal();
    toast(`Added ${n - fail} movie${n - fail === 1 ? '' : 's'}` + (fail ? ` (${fail} failed)` : ''));
  };
}

/* ---------- login (shared mode only) ---------- */
function showAuth() {
  return new Promise(resolve => {
    const box = $('#auth'); box.hidden = false;
    let signup = false;
    const draw = (msg = '') => {
      box.innerHTML = `<form class="auth"><h2>🎬 22.2.22</h2>
        ${signup ? '<input id="a-name" placeholder="Your name (shown on your reviews)" required>' : ''}
        <input id="a-email" type="email" placeholder="Email" autocomplete="email" required>
        <input id="a-pass" type="password" placeholder="Password (6+ characters)" autocomplete="${signup ? 'new-password' : 'current-password'}" required minlength="6">
        <div class="msg">${esc(msg)}</div>
        <button class="primary" style="width:100%">${signup ? 'Create account' : 'Sign in'}</button>
        <div class="sw">${signup ? 'Have an account? <a id="a-sw">Sign in</a>' : 'First time? <a id="a-sw">Create account</a>'}</div></form>`;
      $('#a-sw').onclick = () => { signup = !signup; draw(); };
      $('.auth').onsubmit = async e => {
        e.preventDefault();
        const email = $('#a-email').value.trim(), password = $('#a-pass').value;
        const res = signup
          ? await sb.auth.signUp({ email, password, options: { data: { name: $('#a-name').value.trim() } } })
          : await sb.auth.signInWithPassword({ email, password });
        if (res.error) return draw(res.error.message);
        if (!res.data.session) return draw('Account created. Confirm via the email we sent, then sign in. (Tip: turn off “Confirm email” in Supabase to skip this.)');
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
  $('#q').addEventListener('focus', () => { if ($('#results').innerHTML) onSearch(); });
  document.addEventListener('click', e => {
    if (!e.target.closest('.searchbox')) $('#results').hidden = true;
    const add = e.target.closest('[data-add]');
    if (add) { addMovie(Number(add.dataset.add), add.dataset.st); $('#results').hidden = true; $('#q').value = ''; return; }
    const open = e.target.closest('[data-open]');
    if (open) { $('#q').value = ''; openMovie(Number(open.dataset.open)); return; }
    const card = e.target.closest('.card');
    if (card) { openMovie(Number(card.dataset.id)); return; }
    if (e.target.closest('[data-close]') || e.target.id === 'modal') closeModal();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
  document.querySelectorAll('.tab').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; render(); });
  $('#filter').oninput = e => { state.filter = e.target.value; render(); };
  $('#sort').onchange = e => { state.sort = e.target.value; render(); };
  $('#btn-import').onclick = openImport;
  $('#btn-out').onclick = async () => { await sb.auth.signOut(); location.reload(); };
  window.addEventListener('focus', () => { if (state.store && state.store.kind === 'cloud' && $('#modal').hidden) refresh().catch(() => {}); });
}

async function boot() {
  wire();
  const banner = $('#banner');
  const useCloud = C.SUPABASE_URL && C.SUPABASE_ANON_KEY && window.supabase;
  try {
    if (useCloud) {
      state.store = cloudStore;
      if (!(await cloudStore.init())) await showAuth();
      $('#btn-out').hidden = false;
    } else {
      state.store = localStore; await localStore.init();
      banner.hidden = false;
      banner.textContent = 'Saving in this browser only. Add your Supabase details to config.js to share the list between your phones.';
    }
    if (!C.TMDB_KEY) { banner.hidden = false; banner.textContent = 'Movie search is off: add your free TMDB key to config.js (see README).'; }
    await refresh();
  } catch (e) {
    banner.hidden = false; banner.textContent = 'Something went wrong loading your list: ' + (e.message || e);
  }
}
boot();
})();
