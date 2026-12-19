// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-brown; icon-glyph: film;

// Movie night: one film from the shared watchlist for tonight, as the app's movie night roulette shows it: a cream ticket
// with NO. and NOT YET, the title in serif, the year and length, and the wine "neshoof ghero" button (pick another).
// The same film all day, and the same one on both phones. The list is read live from the app, as whoever owns this phone.
// The same widget as the Claude one, made for Scriptable (free on the App Store).
// The first time, run it in Scriptable to sign in with the app's email and password. Only the sign-in session is kept,
// in the iPhone's Keychain; the password is never saved.

const SB = "https://lhztpupsvilbewiodinx.supabase.co", KEY = "sb_publishable_6avEfAl2bAJG8HXGcQaR6g_2SugShsH"; // public, as in the app's config.js
const KC = "22.2.22 session", DAY = 86400000;
const P = (light, dark) => Color.dynamic(new Color(light), new Color(dark));
// the app's page and its cream ticket (the ticket stays cream at night, as paper does)
const PAPER = P("#F2ECE1", "#140D0E"), INK = P("#1E1614", "#EFE6D6"), GRAY = P("#6B5D55", "#B5A898"), ACC = P("#6B1F2A", "#D4AF6A");
const RULE = P("#DCD2C3", "#3B2B2C"), WINE = P("#6B1F2A", "#7A2632"), ON = new Color("#F7F1E6");
const CARD = P("#FBF8F2", "#EBE2D2"), CI = new Color("#1E1614"), CS = new Color("#6B5D55"), CW = new Color("#6B1F2A"), TEAR = new Color("#C9BBA6");
// Charter: a book serif built into iOS, close to the system serif the Claude widgets use, with numbers that sit on the line
const serif = (z, bold) => new Font(bold ? "Charter-Bold" : "Charter-Roman", z);
const capsFont = z => new Font("AvenirNextCondensed-DemiBold", z);
// the app's spaced capitals: Scriptable has no letter spacing, so a narrow no-break space goes between the letters
const spaced = s => s.toUpperCase().split(" ").map(w => [...w].join("\u202F")).join(" \u202F");

/* ---------- sign-in (the same in each widget, so one sign-in serves all) ---------- */
async function token(grant, body) {
  const q = new Request(SB + "/auth/v1/token?grant_type=" + grant);
  q.method = "POST"; q.headers = { apikey: KEY, "Content-Type": "application/json" }; q.body = JSON.stringify(body);
  const j = await q.loadJSON(); // throws with no network
  if (!j.access_token) return null;
  const s = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at || Math.floor(Date.now() / 1000) + j.expires_in, user: j.user && j.user.id };
  Keychain.set(KC, JSON.stringify(s));
  return s;
}
async function signIn() {
  for (let msg = "Use the same email and password as the app."; ;) {
    const a = new Alert();
    a.title = "Sign in to 22.2.22"; a.message = msg;
    a.addTextField("Email"); a.addSecureTextField("Password");
    a.addAction("Sign in"); a.addCancelAction("Cancel");
    if (await a.presentAlert() === -1) return null;
    const s = await token("password", { email: a.textFieldValue(0).trim(), password: a.textFieldValue(1) });
    if (s) return s;
    msg = "That email and password didn't work.";
  }
}
// a fresh session, or null when nobody has signed in on this phone yet
async function session() {
  const s = Keychain.contains(KC) ? JSON.parse(Keychain.get(KC)) : null;
  if (s && s.expires_at * 1000 > Date.now() + 60000) return s;
  if (s && s.refresh_token) { const r = await token("refresh_token", { refresh_token: s.refresh_token }); if (r) return r; }
  return config.runsInWidget ? null : await signIn();
}
async function rest(path, s) {
  const q = new Request(SB + "/rest/v1/" + encodeURI(path));
  q.headers = { apikey: KEY, Authorization: "Bearer " + s.access_token };
  const j = await q.loadJSON();
  if (q.response.statusCode >= 300) throw new Error("The app answered " + q.response.statusCode);
  return j;
}

/* ---------- what it keeps on the phone ---------- */
const fm = FileManager.local(), FILE = fm.joinPath(fm.documentsDirectory(), "22.2.22-movie-night.json");
// Scriptable gives null for a file that isn't there yet, rather than an error
const load = () => { const none = { at: 0, films: [], turn: null }; try { const j = fm.fileExists(FILE) ? JSON.parse(fm.readString(FILE)) : null; return j && typeof j === "object" && Array.isArray(j.films) ? { ...none, ...j } : none; } catch (e) { return none; } };
const save = st => fm.writeString(FILE, JSON.stringify(st));

// today as a day number in this phone's time zone, as the Claude widget counts it
const today = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY; };
// tonight's film: the same all day, and each neshoof ghero moves on through the whole list before one comes back
const tonight = st => { const n = st.films.length, t = today(); if (!n) return null; const turns = st.turn && st.turn.day === t ? st.turn.n : 0; return st.films[((t * 7919) % n + turns) % n]; };
const length = m => (m > 0 ? (m >= 60 ? Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : "") : m + " min") : "");
const meta = f => [f.year, length(f.mins)].filter(Boolean).join(" · ");
const old = st => st.at > 0 && Date.now() - st.at > 2 * DAY;
const fromDay = st => "From " + new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(st.at));

function familySize(fam) {
  const s = Device.screenSize(), w = Math.round(Math.min(s.width, s.height)), h = Math.round(Math.max(s.width, s.height));
  const T = { "320x568": [141, 292, 311], "375x667": [148, 321, 324], "414x736": [157, 348, 357], "360x780": [155, 329, 345], "375x812": [155, 329, 345],
    "390x844": [158, 338, 354], "393x852": [158, 338, 354], "402x874": [170, 360, 379], "414x896": [169, 360, 379], "428x926": [170, 364, 382],
    "430x932": [170, 364, 382], "440x956": [173, 372, 390] };
  const k = T[w + "x" + h] || [158, 338, 354].map(v => Math.round(v * w / 390));
  return fam === "small" ? [k[0], k[0]] : fam === "medium" ? [k[1], k[0]] : [k[1], k[2]];
}
// the largest size at which the title fits in w x h, no word broken
const lines = (s, h) => Math.max(1, Math.floor((h + 3) / (s * 1.2 + 3)));
const fit = (t, w, h, sizes) => { const word = Math.max(...t.split(/\s+/).map(x => x.length)); return sizes.find(s => word * s * 0.62 <= w * 0.94 && Math.ceil(t.length * s * 0.58 / (w * 0.94)) <= lines(s, h)) || sizes[sizes.length - 1]; };

/* ---------- drawing ---------- */
function text(parent, s, font, color, o = {}) {
  const row = parent.addStack();
  if (o.center) row.addSpacer();
  const t = row.addText(s); t.font = font; t.textColor = color; t.lineLimit = o.lines || 1;
  if (o.scale) t.minimumScaleFactor = o.scale;
  if (o.center) t.centerAlignText();
  row.addSpacer();
  return t;
}
const caps = (parent, s, z, color, o) => text(parent, spaced(s), capsFont(z), color, o);
// the tear line: short dashes, and a notch bitten out of each side; drawn in white and tinted
const NR = 7;
function dashes(w) {
  const d = new DrawContext(); d.size = new Size(w, 3); d.opaque = false; d.respectScreenScale = true;
  d.setFillColor(Color.white());
  for (let x = 0; x < w; x += 7) d.fillRect(new Rect(x, 0.9, Math.min(4, w - x), 1.2));
  return d.getImage();
}
function notch(left) {
  const d = new DrawContext(); d.size = new Size(NR, 2 * NR); d.opaque = false; d.respectScreenScale = true;
  d.setFillColor(Color.white()); d.fillEllipse(new Rect(left ? -NR : 0, 0, 2 * NR, 2 * NR));
  return d.getImage();
}
function tearLine(parent, w) {
  const tear = parent.addStack(); tear.size = new Size(w, 2 * NR); tear.spacing = 0; tear.centerAlignContent();
  const l = tear.addImage(notch(true)); l.imageSize = new Size(NR, 2 * NR); l.tintColor = PAPER;
  tear.addSpacer();
  const di = tear.addImage(dashes(w - 2 * NR - 16)); di.imageSize = new Size(w - 2 * NR - 16, 3); di.tintColor = TEAR;
  tear.addSpacer();
  const r = tear.addImage(notch(false)); r.imageSize = new Size(NR, 2 * NR); r.tintColor = PAPER;
}
// the ticket: NO. and NOT YET over the tear line, then the title and the year and length
function ticket(parent, w, h, st, f, sizes, head = true) {
  const t = parent.addStack(); t.layoutVertically(); t.size = new Size(w, h);
  t.backgroundColor = CARD; t.cornerRadius = 4;
  let used = 0;
  if (head) {
    const top = t.addStack(); top.size = new Size(w, 26); top.setPadding(4, 12, 0, 12); top.centerAlignContent();
    if (old(st)) { const x = top.addText(spaced(fromDay(st))); x.font = capsFont(13); x.textColor = CW; top.addSpacer(); }
    else {
      const no = top.addText(spaced("No. " + String(st.films.indexOf(f) + 1).padStart(3, "0"))); no.font = capsFont(13); no.textColor = CS;
      top.addSpacer();
      const ny = top.addText(spaced("Not yet")); ny.font = capsFont(13); ny.textColor = CW;
    }
    tearLine(t, w);
    used = 26 + 2 * NR;
  }
  const body = t.addStack(); body.layoutVertically(); body.size = new Size(w, h - used); body.setPadding(head ? 6 : 10, 12, 8, 12); body.spacing = 4;
  if (!head && old(st)) caps(body, fromDay(st), 13, CW, { scale: 0.8 });
  const m = meta(f), room = h - used - 18 - (m ? 22 : 0) - (!head && old(st) ? 20 : 0), z = fit(f.title, w - 24, room, sizes);
  text(body, f.title, serif(z, true), CI, { lines: lines(z, room) });
  if (m) text(body, m, serif(head ? 15 : 13), CS, { scale: 0.9 });
  body.addSpacer();
}
function again(parent, w, h) {
  const b = parent.addStack(); b.size = new Size(w, h); b.backgroundColor = WINE; b.cornerRadius = 4; b.centerAlignContent(); b.setPadding(0, 8, 0, 8);
  b.addSpacer();
  const t = b.addText("neshoof ghero"); t.font = serif(15, true); t.textColor = ON; t.lineLimit = 2; t.centerAlignText();
  b.addSpacer();
  // Scriptable 1.8+: the tap picks another film right on the Home Screen; older versions open Scriptable to do it
  if (typeof b.setAction === "function") b.setAction("neshoof ghero", { id: "another" });
  else b.url = URLScheme.forRunningScript() + "?another=1";
}

function build(fam, st, signedIn) {
  const lw = new ListWidget(), [W, H] = familySize(fam), TW = W - 32, f = tonight(st);
  lw.backgroundColor = PAPER; lw.setPadding(0, 0, 0, 0);
  // pick up a new list after midnight and a few times a day
  const d = new Date(); lw.refreshAfterDate = new Date(Math.min(d.getTime() + 6 * 3600000, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() + 1000));
  // the whole widget is one tap area that does nothing, so a tap beside the button never opens Scriptable
  const w = lw.addStack();
  w.layoutVertically(); w.size = new Size(W, H); w.setPadding(16, 16, 16, 16); w.spacing = 0;
  if (typeof w.setAction === "function") w.setAction("Movie night", { id: "stay" }); // a null title leaves the tap to iOS, which opens Scriptable
  // not signed in, no list yet, or an empty watchlist
  if (!f) {
    caps(w, "Movie night", 13, ACC);
    w.addSpacer(6);
    const says = !signedIn ? "Open in Scriptable to sign in" : st.at ? "The watchlist is empty" : "Your watchlist comes when you're online";
    text(w, says, serif(fam === "small" ? 15 : 20, true), INK, { lines: 3 });
    w.addSpacer();
    return lw;
  }
  if (fam === "small") {
    // one cream ticket with the title, and neshoof ghero under it
    ticket(w, TW, H - 32 - 36 - 8, st, f, [17, 15, 13], false);
    w.addSpacer(8);
    again(w, TW, 36);
    return lw;
  }
  // medium and up: the ticket, and neshoof ghero beside it with how many are on the watchlist
  const top = (TH, sizes) => {
    const CWD = Math.round(TW * 0.64), RW = TW - CWD - 12, row = w.addStack();
    row.size = new Size(TW, TH); row.spacing = 12;
    ticket(row, CWD, TH, st, f, sizes);
    const col = row.addStack(); col.layoutVertically(); col.size = new Size(RW, TH); col.spacing = 3;
    const c = col.addStack(); c.size = new Size(RW, 38); c.centerAlignContent();
    const ct = c.addText(spaced(st.films.length + " on the watchlist")); ct.font = capsFont(13); ct.textColor = GRAY; ct.lineLimit = 2; ct.minimumScaleFactor = 0.85; ct.centerAlignText();
    again(col, RW, TH - 41);
  };
  if (fam === "medium") { top(H - 32, [20, 17, 15]); return lw; }
  // large: then the rest of the list, headed as the app heads its sections
  top(124, [28, 20, 17]);
  w.addSpacer(16);
  const rest = st.films.filter(x => x !== f);
  if (!rest.length) { text(w, "It's the only one on the list", serif(15), GRAY); w.addSpacer(); return lw; }
  const hd = w.addStack(); hd.size = new Size(TW, 32); hd.centerAlignContent(); hd.spacing = 10;
  const ht = hd.addText(spaced("Also on the list")); ht.font = capsFont(13); ht.textColor = GRAY;
  const rl = hd.addStack(); rl.backgroundColor = RULE; rl.size = new Size(Math.max(20, TW - 160), 1);
  const n = Math.max(1, Math.floor((H - 32 - 124 - 16 - 32) / 32)), RH = Math.floor((H - 32 - 124 - 16 - 32) / n);
  for (const x of rest.slice(0, n)) {
    const r = w.addStack(); r.size = new Size(TW, RH); r.centerAlignContent(); r.spacing = 12;
    const a = r.addText(x.title); a.font = serif(15); a.textColor = INK; a.lineLimit = 1;
    r.addSpacer();
    const b = r.addText(length(x.mins) || x.year); b.font = serif(15); b.textColor = GRAY;
  }
  w.addSpacer();
  return lw;
}

/* ---------- run ---------- */
const st = load();
// neshoof ghero: a tap on the button runs this script with the action "another"
const tapped = (args.widgetAction && args.widgetAction.id === "another") || (args.queryParameters && args.queryParameters.another);
const quiet = !!args.widgetAction; // any tap on the widget: no network, draw at once
// A tap only moves on to the next film: no sign-in check and no network, so the new film shows at once.
// When iOS redraws the widget for another reason, the list is read again only if it is more than 15 minutes old.
let s = null;
try {
  const due = !config.runsInWidget || Date.now() - st.at > 15 * 60000;
  if (!quiet && due) s = await session();
  if (s) {
    const rows = await rest("movies?select=title:details->>title,year:details->>year,mins:details->runtime&status=eq.watchlist&order=created_at.desc&limit=40", s);
    st.films = rows.filter(r => r.title).map(r => ({ title: String(r.title).trim(), year: String(r.year || "").slice(0, 4), mins: Number(r.mins) || 0 }));
    st.at = Date.now();
  }
} catch (e) { console.error(e); /* no network: keep the last list; the ticket says how old it is */ }
// neshoof ghero: a tap on the button runs this script with the action "another"
if (tapped) { const t = today(); st.turn = { day: t, n: (st.turn && st.turn.day === t ? st.turn.n : 0) + 1 }; }
save(st);
const signedIn = !!s || Keychain.contains(KC);
const fam = config.widgetFamily || "medium";
const widget = build(fam, st, signedIn);
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentMedium();
Script.complete();
