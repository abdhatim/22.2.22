// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-brown; icon-glyph: image;

// Her drawings: one of her crayon drawings of the lime and the clementine, hung straight in a gallery frame:
// a thin wine frame, a cream mat (even on three sides, deeper below), a hairline round the drawing, on a wire from a nail.
// A new drawing every 4 hours, the same one on both phones at the same time; a tap shows the next one. Needs no sign-in.
// The same widget as the Claude one, made for Scriptable (free on the App Store).

const APP = "https://abdhatim.github.io/22.2.22/", H4 = 4 * 3600000;
const SCENES = [
  { art: "beret", ar: 871 / 454 },
  { art: "shows", ar: 871 / 454 },
  { art: "glasses", ar: 871 / 454 },
  { art: "notes", ar: 871 / 454 },
  { art: "travel", ar: 871 / 454 },
  { art: "sofa", ar: 1094 / 481 },
];
// only the app's own colours: its cream page by day, its evening page at night
const P = (light, dark) => Color.dynamic(new Color(light), new Color(dark));
const WALL = P("#F2ECE1", "#140D0E"), FRAME = P("#6B1F2A", "#7A2632"), SLIP = P("#FBF8F2", "#C9A45C"), MAT = P("#FBF8F2", "#EFE6D6");
const HAIR = P("#DCD2C3", "#DCD2C3"), WIRE = P("#6B5D55", "#A8978A"), NAIL = P("#1E1614", "#D4AF6A");
// per size: frame width and the wire's height
const LOOK = { small: [4, 14], medium: [5, 14], large: [6, 28], extraLarge: [6, 32] };

// the widget's size in points on this iPhone
function familySize(fam) {
  const s = Device.screenSize(), w = Math.round(Math.min(s.width, s.height)), h = Math.round(Math.max(s.width, s.height));
  const T = { "320x568": [141, 292, 311], "375x667": [148, 321, 324], "414x736": [157, 348, 357], "360x780": [155, 329, 345], "375x812": [155, 329, 345],
    "390x844": [158, 338, 354], "393x852": [158, 338, 354], "402x874": [170, 360, 379], "414x896": [169, 360, 379], "428x926": [170, 364, 382],
    "430x932": [170, 364, 382], "440x956": [173, 372, 390] };
  const k = T[w + "x" + h] || [158, 338, 354].map(v => Math.round(v * w / 390));
  return fam === "small" ? [k[0], k[0]] : fam === "medium" ? [k[1], k[0]] : [k[1], k[2]];
}

// her drawing, kept on the phone: it comes from the site once a day at most, so a widget refresh draws at once
async function picture(art) {
  const fm = FileManager.local(), file = fm.joinPath(fm.documentsDirectory(), "22.2.22-couple-" + art + ".png");
  const have = fm.fileExists(file), fresh = have && Date.now() - fm.modificationDate(file).getTime() < 86400000;
  if (fresh) return fm.readImage(file);
  try {
    const img = await new Request(APP + "art/couple-" + art + ".webp").loadImage();
    fm.writeImage(file, img);
    return img;
  } catch (e) {
    return have ? fm.readImage(file) : null;
  }
}

// one half of the wire, from a top corner of the frame up to the nail, drawn in white and tinted with the app's colour
function half(w, h, up) {
  const d = new DrawContext();
  d.size = new Size(w, h); d.opaque = false; d.respectScreenScale = true;
  const p = new Path();
  p.move(new Point(0, up ? h : h * 0.15)); p.addLine(new Point(w, up ? h * 0.15 : h));
  d.addPath(p); d.setStrokeColor(Color.white()); d.setLineWidth(1); d.strokePath();
  return d.getImage();
}
function nail(h) {
  const d = new DrawContext();
  d.size = new Size(4, h); d.opaque = false; d.respectScreenScale = true;
  d.setFillColor(Color.white()); d.fillEllipse(new Rect(0, 0, 4, 4));
  return d.getImage();
}

// how many drawings a tap has moved on, kept on the phone
const fm = FileManager.local(), STATE = fm.joinPath(fm.documentsDirectory(), "22.2.22-art.json");
const loadShift = () => { try { const j = fm.fileExists(STATE) ? JSON.parse(fm.readString(STATE)) : null; return j && Number.isInteger(j.shift) ? j.shift : 0; } catch (e) { return 0; } };

async function build(fam, shift) {
  const now = Date.now(), s = SCENES[(Math.floor(now / H4) + shift) % SCENES.length];
  const [FT, WZ] = LOOK[fam] || LOOK.large, [W, H] = familySize(fam), M = 16;
  // the mat is 8% of the drawing's width plus 4 on the sides and top, 30% more below; the drawing as large as the wall allows
  const byW = (W - 2 * M - 2 * FT - 8) / 1.16, byH = (H - 2 * M - WZ - 2 * FT - 9.2) / (1 / s.ar + 0.184);
  const dw = Math.floor(Math.min(byW, byH)), dh = Math.round(dw / s.ar), m = Math.round(dw * 0.08 + 4), mb = Math.round(m * 1.3);
  const fw = dw + 2 * (FT + m), fh = dh + 2 * FT + m + mb;
  // the picture hangs a little above the middle of the wall
  const top = Math.max(M - 4, Math.round((H - WZ - fh) / 2 - H * 0.03));

  const lw = new ListWidget();
  lw.backgroundColor = WALL;
  lw.setPadding(0, 0, 0, 0);
  // the next drawing comes at the next 4-hour mark
  lw.refreshAfterDate = new Date((Math.floor(now / H4) + 1) * H4 + 1000);
  // the whole widget is one tap area: a tap shows the next drawing, right on the Home Screen
  const w = lw.addStack();
  w.layoutVertically(); w.size = new Size(W, H); w.setPadding(top, 0, 0, 0); w.spacing = 0;
  if (typeof w.setAction === "function") w.setAction("Next drawing", { id: "next" });

  // the wire in its colour, the nail in gold at night, side by side
  const hang = w.addStack(), a = Math.round(fw * 0.26) - 2;
  hang.spacing = 0; hang.topAlignContent();
  hang.addSpacer();
  const l = hang.addImage(half(a, WZ, true)); l.imageSize = new Size(a, WZ); l.tintColor = WIRE;
  const n = hang.addImage(nail(WZ)); n.imageSize = new Size(4, WZ); n.tintColor = NAIL;
  const r = hang.addImage(half(a, WZ, false)); r.imageSize = new Size(a, WZ); r.tintColor = WIRE;
  hang.addSpacer();

  const row = w.addStack();
  row.addSpacer();
  const frame = row.addStack();
  frame.size = new Size(fw, fh); frame.backgroundColor = FRAME; frame.setPadding(FT, FT, FT, FT);
  const mat = frame.addStack();
  mat.size = new Size(fw - 2 * FT, fh - 2 * FT); mat.backgroundColor = MAT; mat.borderColor = SLIP; mat.borderWidth = 1;
  mat.setPadding(m, m, mb, m);
  const img = await picture(s.art);
  if (img) {
    const pi = mat.addImage(img);
    pi.imageSize = new Size(dw, dh); pi.applyFillingContentMode(); pi.borderColor = HAIR; pi.borderWidth = 1;
  } else {
    mat.addSpacer(dw);
  }
  row.addSpacer();
  w.addSpacer();
  return lw;
}

let shift = loadShift();
if (args.widgetAction && args.widgetAction.id === "next") { shift = (shift + 1) % SCENES.length; fm.writeString(STATE, JSON.stringify({ shift })); }
const fam = config.widgetFamily || "medium";
const widget = await build(fam, shift);
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentMedium();
Script.complete();
