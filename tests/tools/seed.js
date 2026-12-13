// Builds realistic sample data (seed.json) from TMDB and Open Library, shaped exactly like the app stores it.
const fs = require('fs');
const { FIXTURES, TMDB_KEY: KEY } = require('../lib/paths');
const tmdb = async (p, q = {}) => { const u = new URL('https://api.themoviedb.org/3' + p); u.searchParams.set('api_key', KEY); for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v); return (await fetch(u)).json(); };
const ol = async p => (await fetch('https://openlibrary.org' + p)).json();
const F = 'key,title,author_name,first_publish_year,cover_i,number_of_pages_median,subject';
async function film(id) {
  const d = await tmdb('/movie/' + id, { append_to_response: 'credits' });
  return { id: d.id, title: d.title, year: (d.release_date || '').slice(0, 4), poster: d.poster_path, backdrop: d.backdrop_path, runtime: d.runtime || null,
    genres: d.genres.map(g => g.name), director: d.credits.crew.filter(x => x.job === 'Director').map(x => x.name), cast: d.credits.cast.slice(0, 6).map(c => c.name),
    overview: d.overview || '', tagline: d.tagline || '', tmdb_rating: d.vote_average ? Math.round(d.vote_average * 10) / 10 : null };
}
async function show(id) {
  const d = await tmdb('/tv/' + id, { append_to_response: 'credits' }); const ended = d.status === 'Ended' || d.status === 'Canceled';
  return { id: d.id, title: d.name, year: (d.first_air_date || '').slice(0, 4), end_year: ended ? (d.last_air_date || '').slice(0, 4) : '', poster: d.poster_path, backdrop: d.backdrop_path,
    genres: d.genres.map(g => g.name), creators: d.created_by.map(x => x.name), network: (d.networks[0] || {}).name || '', cast: d.credits.cast.slice(0, 6).map(c => c.name),
    overview: d.overview || '', tagline: d.tagline || '', seasons: d.seasons.filter(s => s.season_number > 0 && s.episode_count > 0).map(s => ({ n: s.season_number, eps: s.episode_count })),
    episodes: d.number_of_episodes || null, tmdb_rating: d.vote_average ? Math.round(d.vote_average * 10) / 10 : null, fetched: Date.now() };
}
async function book(id) {
  const [w, s] = await Promise.all([ol(`/works/${id}.json`), ol(`/search.json?q=${encodeURIComponent('key:/works/' + id)}&fields=${F}&limit=1`)]);
  const doc = (s.docs || [])[0] || {};
  let desc = typeof w.description === 'string' ? w.description : (w.description && w.description.value) || '';
  desc = desc.split(/\r?\n\s*(?:-{3,}|\*{3,})|\(\[source\]/i)[0].replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim();
  const subjects = (w.subjects || doc.subject || []).filter(x => !/[:=]/.test(x) && x.length < 28).slice(0, 3).map(x => x[0].toUpperCase() + x.slice(1));
  return { id, title: w.title || doc.title || 'Untitled', year: String(doc.first_publish_year || ''), authors: (doc.author_name || []).slice(0, 3),
    cover: (w.covers || []).find(c => c > 0) || doc.cover_i || null, pages: doc.number_of_pages_median || null, genres: subjects, overview: desc };
}
const at = d => new Date(Date.UTC(2026, 10, d, 20)).toISOString();
(async () => {
  const F_ = [[666277, 'watched', '2026-11-02', 1], [843, 'watched', '2026-11-09', 2], [120467, 'watched', '2026-11-20', 3], [976893, 'watchlist', null, 4], [4935, 'watchlist', null, 5], [19913, 'watched', '2026-11-28', 6]];
  const S_ = [[1396, 'watching', 2, 5, 1], [67070, 'watched', null, null, 2], [136315, 'watchlist', null, null, 3]];
  const B_ = [['OL20150260W', 'reading', 1], ['OL4321141W', 'read', 2], ['OL1599742W', 'toread', 3]];
  const movies = []; for (const [id, status, date, d] of F_) movies.push({ tmdb_id: id, status, details: await film(id), watched_on: date, created_at: at(d) });
  const shows = []; for (const [id, status, season, episode, d] of S_) shows.push({ tmdb_id: id, status, details: await show(id), finished_on: status === 'watched' ? '2026-11-15' : null, season, episode, created_at: at(d) });
  const books = []; for (const [id, status, d] of B_) books.push({ book_id: id, status, details: await book(id), finished_on: status === 'read' ? '2026-11-25' : null, created_at: at(d) });
  const seed = {
    movies, shows, books,
    reviews: [
      { tmdb_id: 666277, user_id: 'me', user_name: 'You', stars: 4.5, review: 'Quiet and devastating. The bar scene at the end.', updated_at: at(3) },
      { tmdb_id: 843, user_id: 'me', user_name: 'You', stars: 5, review: null, updated_at: at(10) },
    ],
    show_reviews: [{ tmdb_id: 67070, user_id: 'me', user_name: 'You', stars: 4, review: 'Comfort food.', updated_at: at(16) }],
    book_reviews: [{ book_id: 'OL20150260W', user_id: 'me', user_name: 'You', stars: null, review: null, page: 120, finished: false, updated_at: at(12) }],
    notes: [
      { id: '1912c2be-97bb-4abd-a991-ce8afe659071', title: 'Gift ideas', body: 'That candle from the shop in Zamalek\nVinyl of the Past Lives soundtrack\nA nice copy of Palace Walk', updated_by: 'me', updated_by_name: 'You', created_at: at(5), updated_at: at(21) },
      { id: 'bc3b399f-019b-434b-849c-2286a7f193c1', title: 'Dahab weekend', body: 'Leave Thursday night\nBlue Hole early before the crowds\nDownload two films for the bus\n\n[ ] Book the bus\n[x] Ask about the camp\n[ ] Snorkel gear', updated_by: 'me', updated_by_name: 'You', created_at: at(6), updated_at: at(22) },
    ],
    me_name: 'Sakr',
  };
  fs.writeFileSync(FIXTURES + '/seed.json', JSON.stringify(seed));
  console.log('seed:', movies.map(m => m.details.title).join(', '), '|', shows.map(m => m.details.title).join(', '), '|', books.map(m => m.details.title).join(', '));
})();
