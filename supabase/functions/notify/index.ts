// 22.2.22 notifications: the database calls this when one of you replies, reacts, reviews, adds something or keeps a memory,
// and it sends a notification to the other one's phone. Setup is in README.md ("Notifications").
//
// Secrets it needs (Supabase -> Edge Functions -> Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, PUSH_SECRET.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are already there in every Supabase function.
// Deploy it with "Verify JWT" off: the database proves who it is with PUSH_SECRET instead.

// @ts-ignore: Deno resolves these through deno.json; VS Code's TypeScript does not
import { createClient } from '@supabase/supabase-js';
// @ts-ignore: same
import webpush from 'web-push';
import { KIND, message, posOf, spoils } from './message.ts';

const TABLE_OF: Record<string, string> = { film: 'movies', show: 'shows', book: 'books' };
const KEY_OF: Record<string, string> = { film: 'tmdb_id', show: 'tmdb_id', book: 'book_id' };
const REVIEWS_OF: Record<string, string> = { film: 'reviews', show: 'show_reviews', book: 'book_reviews' };

declare const Deno: any;

const env = (k: string) => (Deno.env.get(k) || '').trim();
/* a bad key should say so, not crash the function */
let setup = '';
try { webpush.setVapidDetails(env('VAPID_SUBJECT') || 'mailto:noreply@example.com', env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY')); }
catch (e: any) { setup = 'VAPID keys: ' + (e && e.message); }
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('POST only', { status: 405 });
  if (!env('PUSH_SECRET') || req.headers.get('x-push-secret') !== env('PUSH_SECRET')) return new Response('no', { status: 401 });
  if (setup) return new Response(setup, { status: 500 });
  let ev;
  try { ev = await req.json(); } catch { return new Response('bad json', { status: 400 }); }

  const [{ data: people }] = await Promise.all([db.from('profiles').select('user_id,name')]);
  const names = new Map<string, string>((people || []).map((p: any) => [p.user_id, p.name]));
  const r = ev.record || {}, kind = r.kind || KIND[ev.table]?.[0], id = r.item_id ?? r[KIND[ev.table]?.[1]];
  let title = (r.details && r.details.title) || '';
  if (!title && kind && id != null) {
    const { data } = await db.from(TABLE_OF[kind]).select('details').eq(KEY_OF[kind], id).maybeSingle();
    title = data?.details?.title || '';
  }
  const msg = message(ev, (u: string) => names.get(u) || 'Someone', () => title || 'something');
  if (!msg) return new Response('nothing to send');
  /* an import adds dozens at once: say the first few, then stay quiet */
  if (ev.table === 'movies' || ev.table === 'shows' || ev.table === 'books') {
    const since = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const { count } = await db.from(ev.table).select('*', { count: 'exact', head: true }).eq('added_by', msg.actor).gte('created_at', since);
    if ((count || 0) > 3) return new Response('quiet: a burst of adds');
  }

  let q = db.from('push_subscriptions').select('endpoint,p256dh,auth,user_id');
  q = msg.to ? q.eq('user_id', msg.to) : q.neq('user_id', msg.actor);
  const { data: subs } = await q;

  /* a show review, or a reply under one, written further ahead than the reader: leave the words out */
  let at: any = null, show: any = null;
  if (kind === 'show' && (ev.table === 'show_reviews' || ev.table === 'review_replies')) {
    at = ev.table === 'show_reviews' ? r
      : (await db.from('show_reviews').select('season,episode').eq('tmdb_id', id).eq('user_id', r.review_user).maybeSingle()).data;
    if (posOf(at) >= 0) show = (await db.from('shows').select('status,season,episode').eq('tmdb_id', id).maybeSingle()).data;
  }
  const payloads = new Map<string, string>();
  const payloadFor = async (uid: string) => {
    if (!payloads.has(uid)) {
      let m = msg, spoiler = false, blind = false;
      if (show) {
        const own = (await db.from('show_progress').select('season,episode').eq('tmdb_id', id).eq('user_id', uid).maybeSingle()).data;
        spoiler = spoils(show, at, own);
      }
      /* blind ratings: until the reader has rated it, the notification does not give away stars or words */
      if (kind && id != null && (ev.table === REVIEWS_OF[kind] || ev.table === 'review_replies')) {
        const own = (await db.from(REVIEWS_OF[kind]).select('stars,review').eq(KEY_OF[kind], id).eq('user_id', uid).maybeSingle()).data;
        blind = !own || (own.stars == null && !own.review);
      }
      if (spoiler || blind) m = message(ev, (u: string) => names.get(u) || 'Someone', () => title || 'something', spoiler, blind) || msg;
      payloads.set(uid, JSON.stringify({ title: '22.2.22', body: m.body, url: m.url, tag: m.tag }));
    }
    return payloads.get(uid) as string;
  };

  let sent = 0;
  await Promise.all((subs || []).map(async (s: any) => {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, await payloadFor(s.user_id), { TTL: 60 * 60 * 24 }); sent++; }
    catch (e: any) { if (e && (e.statusCode === 404 || e.statusCode === 410)) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint); }
  }));
  return new Response(JSON.stringify({ sent }), { headers: { 'content-type': 'application/json' } });
});
