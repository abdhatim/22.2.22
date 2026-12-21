// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-brown; icon-glyph: envelope;

// Notes: the newest note the other one wrote for you in the app, as the app's own greeting shows it: their words in the middle
// in serif on the cream page, and their citrus with FROM <NAME> under it. It looks for a newer note about every 15 minutes.
// On Noor's phone it is his note and his lime; on his phone it is hers and her clementine. A tap looks for a newer note.
// It only reads the note, so the app still shows each note once.
// The same widget as the Claude one, made for Scriptable (free on the App Store).
// The first time, run it in Scriptable to sign in with the app's email and password. Only the sign-in session is kept,
// in the iPhone's Keychain; the password is never saved.

const SB = "https://lhztpupsvilbewiodinx.supabase.co", KEY = "sb_publishable_6avEfAl2bAJG8HXGcQaR6g_2SugShsH"; // public, as in the app's config.js
const KC = "22.2.22 session", DAY = 86400000, APP = "https://abdhatim.github.io/22.2.22/";
const P = (light, dark) => Color.dynamic(new Color(light), new Color(dark));
const PAPER = P("#F2ECE1", "#140D0E"), INK = P("#1E1614", "#EFE6D6"), GRAY = P("#6B5D55", "#B5A898");
// Charter: a book serif built into iOS, close to the system serif the Claude widgets use, with numbers that sit on the line
const serif = z => new Font("Charter-Roman", z);
// the app's spaced capitals: Scriptable has no letter spacing, so a narrow no-break space goes between the letters
const spaced = s => s.toUpperCase().split(" ").map(w => [...w].join("\u202F")).join(" \u202F");
const capsFont = z => new Font("AvenirNextCondensed-DemiBold", z);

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
async function session() {
  const s = Keychain.contains(KC) ? JSON.parse(Keychain.get(KC)) : null;
  if (s && s.expires_at * 1000 > Date.now() + 60000) return s;
  if (s && s.refresh_token) { const r = await token("refresh_token", { refresh_token: s.refresh_token }); if (r) return r; }
  return config.runsInWidget ? null : await signIn();
}
async function rest(path, s, post) {
  const q = new Request(SB + "/rest/v1/" + encodeURI(path));
  q.headers = { apikey: KEY, Authorization: "Bearer " + s.access_token, "Content-Type": "application/json" };
  if (post) { q.method = "POST"; q.body = "{}"; }
  const j = await q.loadJSON();
  if (q.response.statusCode >= 300) throw new Error("The app answered " + q.response.statusCode);
  return j;
}

/* ---------- what it keeps on the phone ---------- */
const fm = FileManager.local(), dir = fm.documentsDirectory(), FILE = fm.joinPath(dir, "22.2.22-note.json");
// Scriptable gives null for a file that isn't there yet, rather than an error
const load = () => { const none = { at: 0, text: "", when: "", name: "", fruit: "" }; try { const j = fm.fileExists(FILE) ? JSON.parse(fm.readString(FILE)) : null; return j && typeof j === "object" ? { ...none, ...j } : none; } catch (e) { return none; } };
// the app icon and the fruit come from the site once a day at most, so a widget refresh draws at once
async function image(name, url) {
  const file = fm.joinPath(dir, "22.2.22-" + name + ".png"), have = fm.fileExists(file);
  if (have && Date.now() - fm.modificationDate(file).getTime() < DAY) return fm.readImage(file);
  try { const img = await new Request(url).loadImage(); fm.writeImage(file, img); return img; }
  catch (e) { return have ? fm.readImage(file) : null; }
}

const dayNo = t => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY; };
const short = t => new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(t));
const when = t => { const n = dayNo(Date.now()) - dayNo(t); return n === 0 ? "Today" : n === 1 ? "Yesterday" : short(t); };
const old = st => st.at > 0 && Date.now() - st.at > 2 * DAY;
function familySize(fam) {
  const s = Device.screenSize(), w = Math.round(Math.min(s.width, s.height)), h = Math.round(Math.max(s.width, s.height));
  const T = { "320x568": [141, 292, 311], "375x667": [148, 321, 324], "414x736": [157, 348, 357], "360x780": [155, 329, 345], "375x812": [155, 329, 345],
    "390x844": [158, 338, 354], "393x852": [158, 338, 354], "402x874": [170, 360, 379], "414x896": [169, 360, 379], "428x926": [170, 364, 382],
    "430x932": [170, 364, 382], "440x956": [173, 372, 390] };
  const k = T[w + "x" + h] || [158, 338, 354].map(v => Math.round(v * w / 390));
  return fam === "small" ? [k[0], k[0]] : fam === "medium" ? [k[1], k[0]] : [k[1], k[2]];
}
// how many lines the words take at size s in width w, wrapped word by word as iOS does
// (Charter, measured: a letter is 0.45 to 0.5 of the size and a line 1.22; 0.5 and 1.25 leave a little to spare)
const wrap = (t, s, w) => { const per = Math.floor(w / (s * 0.5)); let n = 0;
  for (const para of t.split("\n")) { let at = 0; n++;
    for (const x of para.split(/[ \t]+/).filter(Boolean)) { if (x.length > per) return Infinity; if (at && at + 1 + x.length > per) { n++; at = x.length; } else at += (at ? 1 : 0) + x.length; } }
  return n; };
const tall = (t, s, w) => wrap(t, s, w) * s * 1.25;
// the largest size, in half points from top down to 8, at which all the words fit in w x h, no word broken
const fit = (t, top, w, h) => { for (let s = top; s >= 8; s -= 0.5) if (tall(t, s, w) <= h) return s; return 0; };

async function build(fam, st, signedIn) {
  const lw = new ListWidget(), [W, H] = familySize(fam), small = fam === "small", med = fam === "medium";
  lw.backgroundColor = PAPER; lw.setPadding(0, 0, 0, 0);
  // look for a newer note about every 15 minutes (iOS decides the exact time)
  lw.refreshAfterDate = new Date(Date.now() + 15 * 60000);
  // the note in the middle of the widget, and their citrus leading who wrote it at the bottom
  const PAD = small ? 16 : 20, FR = small ? 24 : med ? 28 : 36, GAP = small ? 6 : med ? 8 : 14;
  // the whole widget is one tap area: a tap looks for a newer note right away, and never opens Scriptable
  const w = lw.addStack();
  w.layoutVertically(); w.size = new Size(W, H); w.setPadding(PAD, PAD, PAD, PAD); w.spacing = 0;
  if (typeof w.setAction === "function") w.setAction("Check for a new note", { id: "check" });
  const name = st.name || "them";
  const words = !signedIn ? "Open in Scriptable to sign in" : st.text || (st.at ? "No note yet" : "The note comes when you're online");
  // TW leaves out the little gap iOS keeps beside the centred words; the wide one is the shortest for its words, so it starts at 17
  const TW = W - 2 * PAD - 16, TOP = small ? 15 : med ? 17 : 28;
  // as much room above the note as the footer takes below it, so the note sits in the true middle;
  // a longer note gets smaller, then moves up only as far as it needs, so all of it always shows (8% kept spare in case the widget is smaller than planned)
  const even = H - 2 * PAD - 2 * (FR + GAP), all = H - 2 * PAD - (FR + GAP);
  const z = fit(words, TOP, TW, even * 0.92) || fit(words, TOP, TW, all * 0.92) || 8;
  w.addSpacer(Math.max(0, Math.min(FR + GAP, Math.floor(all - tall(words, z, TW)))));
  w.addSpacer();
  const tr = w.addStack(); tr.addSpacer();
  // no line limit: whatever happens, iOS shrinks the words rather than cutting them off
  const t = tr.addText(words); t.font = serif(z); t.textColor = INK; t.lineLimit = 0; t.minimumScaleFactor = 0.6; t.centerAlignText();
  tr.addSpacer();
  w.addSpacer();
  w.addSpacer(GAP);
  const by = old(st) ? "As of " + short(st.at) : st.text && !small ? "From " + name + " · " + when(st.when) : "From " + name;
  const f = w.addStack(); f.size = new Size(W - 2 * PAD, FR); f.centerAlignContent(); f.spacing = small ? 4 : 6; f.addSpacer();
  const fruit = st.fruit ? await image(st.fruit, APP + "art/" + st.fruit + ".webp") : null;
  if (fruit) { const i = f.addImage(fruit); i.imageSize = new Size(FR, FR); i.applyFittingContentMode(); }
  const ft = f.addText(spaced(by)); ft.font = capsFont(small ? 13 : med ? 14 : 15); ft.textColor = GRAY; ft.lineLimit = 1; ft.minimumScaleFactor = 0.8;
  f.addSpacer();
  return lw;
}

/* ---------- run ---------- */
const st = load();
// When iOS redraws the widget (another widget's tap does that too), the note is read again only if it is more than 15 minutes old,
// so the widget draws at once from what it has and doesn't change under the finger.
let s = null;
try {
  const check = !!(args.widgetAction && args.widgetAction.id === "check"); // a tap: look now
  if (check || !config.runsInWidget || Date.now() - st.at > 10 * 60000) s = await session();
  if (s) {
    const people = await rest("profiles?select=user_id,name,pronoun", s);
    const them = people.find(p => p.user_id !== s.user) || {};
    st.name = (them.name || "").trim();
    st.fruit = them.pronoun === "he" ? "lime" : them.pronoun === "she" ? "clementine" : /^noor/i.test(st.name) ? "clementine" : "lime";
    const rows = await rest("rpc/latest_note", s, true);
    const n = rows && rows[0];
    st.text = n ? String(n.body || "").trim().slice(0, 500) : "";
    st.when = n ? n.created_at : "";
    st.at = Date.now();
    fm.writeString(FILE, JSON.stringify(st));
  }
} catch (e) { console.error(e); /* no network: keep the last note; the footer says how old it is */ }
const signedIn = !!s || Keychain.contains(KC);
const fam = config.widgetFamily || "medium";
const widget = await build(fam, st, signedIn);
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentMedium();
Script.complete();
