// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-brown; icon-glyph: envelope;

// Note: the newest note the other one wrote for you in the app, as the app's own greeting shows it: their words centred
// in serif on the cream page, and FROM <NAME> with the small app icon; their fruit on top in the large size.
// On Noor's phone it is his note and his lime; on his phone it is hers and her clementine. Nothing to tap.
// It only reads the note, so the app still shows each note once.
// The same widget as the Claude one, made for Scriptable (free on the App Store).
// The first time, run it in Scriptable to sign in with the app's email and password. Only the sign-in session is kept,
// in the iPhone's Keychain; the password is never saved.

const SB = "https://lhztpupsvilbewiodinx.supabase.co", KEY = "sb_publishable_6avEfAl2bAJG8HXGcQaR6g_2SugShsH"; // public, as in the app's config.js
const KC = "22.2.22 session", DAY = 86400000, APP = "https://abdhatim.github.io/22.2.22/";
const P = (light, dark) => Color.dynamic(new Color(light), new Color(dark));
const PAPER = P("#F2ECE1", "#140D0E"), INK = P("#1E1614", "#EFE6D6"), GRAY = P("#6B5D55", "#B5A898");
const serif = z => new Font("Georgia", z);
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
async function image(name, url) {
  const file = fm.joinPath(dir, "22.2.22-" + name + ".png");
  try { const img = await new Request(url).loadImage(); fm.writeImage(file, img); return img; }
  catch (e) { return fm.fileExists(file) ? fm.readImage(file) : null; }
}

const dayNo = t => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY; };
const short = t => new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(t));
const when = t => { const n = dayNo(Date.now()) - dayNo(t); return n === 0 ? "Today" : n === 1 ? "Yesterday" : short(t); };
const old = st => st.at > 0 && Date.now() - st.at > 2 * DAY;
function familySize(fam) {
  const s = Device.screenSize(), w = Math.round(Math.min(s.width, s.height)), h = Math.round(Math.max(s.width, s.height));
  const T = { "320x568": [141, 292, 311], "375x667": [148, 321, 324], "414x736": [157, 348, 357], "360x780": [155, 329, 345], "375x812": [155, 329, 345],
    "390x844": [158, 338, 354], "393x852": [158, 338, 354], "402x874": [162, 346, 362], "414x896": [169, 360, 379], "428x926": [170, 364, 382],
    "430x932": [170, 364, 382], "440x956": [173, 372, 390] };
  const k = T[w + "x" + h] || [158, 338, 354].map(v => Math.round(v * w / 390));
  return fam === "small" ? [k[0], k[0]] : fam === "medium" ? [k[1], k[0]] : [k[1], k[2]];
}
// the largest size at which the words fit in w x h, no word broken
const lines = (s, h) => Math.max(1, Math.floor((h + 3) / (s * 1.2 + 3)));
const fit = (t, w, h, sizes) => { const word = Math.max(...t.split(/\s+/).map(x => x.length)); return sizes.find(s => word * s * 0.6 <= w * 0.94 && Math.ceil(t.length * s * 0.56 / (w * 0.94)) <= lines(s, h)) || sizes[sizes.length - 1]; };

async function build(fam, st, signedIn) {
  const w = new ListWidget(), [W, H] = familySize(fam), small = fam === "small", med = fam === "medium";
  w.backgroundColor = PAPER; w.setPadding(20, 20, 20, 20);
  w.refreshAfterDate = new Date(Date.now() + 3 * 3600000);
  const name = st.name || "them";
  // their fruit on top where there is room, the words on one even scale from size to size, and who wrote them with the small app icon
  const IZ = small || med ? 0 : 52, FZ = 18, GAP = small ? 6 : med ? 8 : 14, room = H - 40 - (IZ ? IZ + GAP : 0) - FZ - 3 * GAP;
  const words = !signedIn ? "Open in Scriptable to sign in" : st.text || (st.at ? "No note yet" : "The note comes when you're online");
  const z = fit(words, W - 40, room, small ? [15, 13] : med ? [20, 17, 15] : [28, 20, 17]);
  w.addSpacer();
  if (IZ && st.fruit) {
    const img = await image(st.fruit, APP + "art/" + st.fruit + ".webp");
    if (img) { const r = w.addStack(); r.addSpacer(); const i = r.addImage(img); i.imageSize = new Size(IZ, IZ); i.applyFittingContentMode(); r.addSpacer(); w.addSpacer(GAP); }
  }
  const tr = w.addStack(); tr.addSpacer();
  const t = tr.addText(words); t.font = serif(z); t.textColor = INK; t.lineLimit = lines(z, room); t.centerAlignText();
  tr.addSpacer();
  w.addSpacer(GAP);
  const by = old(st) ? "As of " + short(st.at) : st.text && !small ? "From " + name + " · " + when(st.when) : "From " + name;
  const f = w.addStack(); f.centerAlignContent(); f.spacing = 8; f.addSpacer();
  const ft = f.addText(by.toUpperCase()); ft.font = capsFont(small ? 13 : 15); ft.textColor = GRAY; ft.lineLimit = 1; ft.minimumScaleFactor = 0.8;
  const icon = await image("icon", APP + "icon.png");
  if (icon) { const i = f.addImage(icon); i.imageSize = new Size(FZ, FZ); i.cornerRadius = Math.round(FZ * 0.23); }
  f.addSpacer();
  w.addSpacer();
  return w;
}

/* ---------- run ---------- */
const st = load();
let s = null;
try {
  s = await session();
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
