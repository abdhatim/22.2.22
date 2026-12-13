// The test world: two people with a realistic shared diary.
const fs = require('fs');
const { createMock } = require('./mock');
const A = '0a0a0a0a-0000-4000-8000-00000000000a', B = '0b0b0b0b-0000-4000-8000-00000000000b';
function world() {
  const m = createMock();
  m.addUser(A, 'sakr@example.com', 'Sakr');
  m.addUser(B, 'lina@example.com', 'Lina');
  m.seed(JSON.parse(fs.readFileSync(require('./paths').FIXTURES + '/seed.json', 'utf8')), A);
  const t = d => new Date(Date.UTC(2026, 11, d, 18)).toISOString();
  m.db.reviews.push(
    { tmdb_id: 666277, user_id: B, user_name: 'Lina', stars: 4, review: 'I cried twice. The last shot of them walking apart is going to stay with me.', updated_at: t(4) },
    { tmdb_id: 120467, user_id: B, user_name: 'Lina', stars: 5, review: null, updated_at: t(5) });
  m.db.show_reviews.push({ tmdb_id: 67070, user_id: B, user_name: 'Lina', stars: 5, review: 'Perfect. Two seasons, no notes.', updated_at: t(6) });
  m.db.book_reviews.push({ book_id: 'OL20150260W', user_id: B, user_name: 'Lina', stars: null, review: null, page: 80, finished: false, updated_at: t(7) });
  m.db.profiles.push({ user_id: A, name: 'Sakr', updated_at: t(9), ...(process.env.FACES ? { pronoun: 'he' } : {}) }, { user_id: B, name: 'Lina', updated_at: t(9) });
  m.db.notes[0].updated_by = B; m.db.notes[0].updated_by_name = 'Lina';
  /* places on the map, for tests that want some: three visits, two to the same café, over two years */
  m.seedPlaces = () => m.db.places.push(
    { id: 'pl-1', place_id: 'gp-riche', name: 'Café Riche', address: '17 Talaat Harb, Downtown, Cairo, Egypt', lat: 30.0503, lng: 31.2422, visited_on: '2026-02-22', note: 'Where it started. Two teas, then a third.', added_by: A, created_at: t(1), updated_at: t(1) },
    { id: 'pl-2', place_id: 'gp-riche', name: 'Café Riche', address: '17 Talaat Harb, Downtown, Cairo, Egypt', lat: 30.0503, lng: 31.2422, visited_on: '2025-11-02', note: null, added_by: B, created_at: t(2), updated_at: t(2) },
    { id: 'pl-3', place_id: 'gp-tiergarten', name: 'Tiergarten', address: 'Berlin, Germany', lat: 52.5145, lng: 13.3501, visited_on: '2026-06-14', note: 'A long walk and ice cream by the lake.', added_by: B, created_at: t(3), updated_at: t(3) });
  return m;
}
module.exports = { world, A, B };
