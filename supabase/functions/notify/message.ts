// What a notification says. No imports, so the tests run it in Node (tests/notify/message.test.mjs).

/* each table's kind of item and the column holding its id */
export const KIND: Record<string, string[]> = {
  movies: ['film', 'tmdb_id'], shows: ['show', 'tmdb_id'], books: ['book', 'book_id'],
  reviews: ['film', 'tmdb_id'], show_reviews: ['show', 'tmdb_id'], book_reviews: ['book', 'book_id'],
};

const cut = (s: unknown, n = 90) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
const stars = (v: unknown) => (Math.round(Number(v) * 2) / 2).toFixed(1).replace(/\.0$/, '') + '★';

/* what happened, in one line. Returns null when there is nothing worth a notification.
   With `spoiler`, the words are left out: they were written further into a show than the reader has watched.
   With `blind`, the stars and words are left out too: the reader has not rated it yet, and sees theirs after they do. */
export function message(ev: any, nameOf: (user: string) => string, titleOf: (kind: string, id: string) => string, spoiler = false, blind = false) {
  const { table, op, record: r, old } = ev || {};
  if (!r) return null;
  let actor: string, kind: string, id: string, body: string, to: string | null = null;
  if (table === 'review_replies') {
    actor = r.user_id; kind = r.kind; id = r.item_id;
    body = blind ? `${nameOf(actor)} replied on ${titleOf(kind, id)}` : spoiler ? `${nameOf(actor)} replied on ${titleOf(kind, id)} (may spoil)` : `${nameOf(actor)} replied on ${titleOf(kind, id)}: “${cut(r.body)}”`;
  } else if (table === 'review_reactions') {
    if (op === 'UPDATE' && old && old.emoji === r.emoji) return null;
    actor = r.user_id; kind = r.kind; id = r.item_id; to = r.review_user;
    body = `${nameOf(actor)} reacted ${r.emoji} to your review of ${titleOf(kind, id)}`;
  } else if (table === 'reviews' || table === 'show_reviews' || table === 'book_reviews') {
    [kind] = KIND[table]; id = String(r[KIND[table][1]]); actor = r.user_id;
    const wordsNew = !!r.review && (!old || old.review !== r.review), starsNew = r.stars != null && (!old || Number(old.stars) !== Number(r.stars));
    if (!wordsNew && !starsNew) return null;
    const where = r.season != null ? ` (S${r.season} E${r.episode})` : '';
    body = blind ? `${nameOf(actor)} ${wordsNew ? 'reviewed' : 'rated'} ${titleOf(kind, id)}`
      : wordsNew && spoiler ? `${nameOf(actor)} reviewed ${titleOf(kind, id)}${where}, may spoil`
      : wordsNew ? `${nameOf(actor)} reviewed ${titleOf(kind, id)}${r.stars != null ? ` · ${stars(r.stars)}` : ''}: “${cut(r.review)}”`
      : `${nameOf(actor)} rated ${titleOf(kind, id)} ${stars(r.stars)}`;
  } else if (table === 'movies' || table === 'shows' || table === 'books') {
    if (op !== 'INSERT') return null;
    [kind] = KIND[table]; id = String(r[KIND[table][1]]); actor = r.added_by;
    const where = ['watchlist', 'toread'].includes(r.status) ? (kind === 'book' ? ' to To read' : ' to the watchlist') : '';
    body = `${nameOf(actor)} added ${(r.details && r.details.title) || titleOf(kind, id)}${where}`;
  } else if (table === 'memories') {
    actor = r.updated_by; kind = r.kind; id = r.item_id;
    if (op === 'UPDATE' && old && old.how === r.how && old.note === r.note && old.photo === r.photo) return null;
    const pic = r.photo && (!old || old.photo !== r.photo);
    body = `${nameOf(actor)} added ${pic ? 'a photo' : 'a memory'} to ${titleOf(kind, id)}`;
  } else if (table === 'places') {
    if (op !== 'INSERT') return null;
    actor = r.added_by;
    if (!actor || !r.id) return null;
    return { actor, to: null, body: r.want ? `${nameOf(actor)} wants to go to: ${cut(r.name, 60)}` : `${nameOf(actor)} added a place: ${cut(r.name, 60)}`, url: `./#/map/${encodeURIComponent(r.id)}`, tag: `place:${r.id}` };
  } else return null;
  if (!actor || (to && to === actor)) return null;
  /* adds share one spot on the lock screen, so a burst of them never piles up */
  const tag = table === 'movies' || table === 'shows' || table === 'books' ? `added:${actor}` : `${kind}:${id}`;
  return { actor, to, body, url: `./#/${kind}/${encodeURIComponent(id)}`, tag };
}

/* episodes as one number, as the app counts them: S2 E7 is 2007 */
export const posOf = (p: any) => !p || p.season == null ? -1 : p.season * 1000 + (p.episode || 0);
/* would these words spoil the reader? `at` is where they were written; the reader is at their own place
   or the shared one, whichever is further, and only while the show is being watched */
export function spoils(show: any, at: any, readerOwn: any) {
  if (!show || show.status !== 'watching' || posOf(at) < 0) return false;
  const reader = Math.max(posOf(show), posOf(readerOwn));
  return posOf(at) > reader;
}
