// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-brown; icon-glyph: image;

// Her drawings: one of her crayon drawings of the lime and the clementine, hung straight in a gallery frame:
// a thin wine frame, a cream mat (even on three sides, deeper below), a hairline round the drawing, on a wire from a nail.
// A new drawing every 4 hours, the same one on both phones at the same time. Nothing to tap. Needs no sign-in.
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
const HAIR = P("#DCD2C3", "#DCD2C3"), WIRE = P("#6B5D55", "#A8978A");
// per size: frame width and the wire's height
const LOOK = { small: [4, 14], medium: [5, 14], large: [6, 28], extraLarge: [6, 32] };

// the widget's size in points on this iPhone
function familySize(fam) {
  const s = Device.screenSize(), w = Math.round(Math.min(s.width, s.height)), h = Math.round(Math.max(s.width, s.height));
  const T = { "320x568": [141, 292, 311], "375x667": [148, 321, 324], "414x736": [157, 348, 357], "360x780": [155, 329, 345], "375x812": [155, 329, 345],
    "390x844": [158, 338, 354], "393x852": [158, 338, 354], "402x874": [162, 346, 362], "414x896": [169, 360, 379], "428x926": [170, 364, 382],
    "430x932": [170, 364, 382], "440x956": [173, 372, 390] };
  const k = T[w + "x" + h] || [158, 338, 354].map(v => Math.round(v * w / 390));
  return fam === "small" ? [k[0], k[0]] : fam === "medium" ? [k[1], k[0]] : [k[1], k[2]];
}

// her drawing, kept on the phone so it still shows with no network
async function picture(art) {
  const fm = FileManager.local(), file = fm.joinPath(fm.documentsDirectory(), "22.2.22-couple-" + art + ".png");
  try {
    const img = await new Request(APP + "art/couple-" + art + ".webp").loadImage();
    fm.writeImage(file, img);
    return img;
  } catch (e) {
    return fm.fileExists(file) ? fm.readImage(file) : null;
  }
}

// the wire and the nail, drawn in white and tinted with the app's colour
function wire(w, h) {
  const d = new DrawContext();
  d.size = new Size(w, h); d.opaque = false; d.respectScreenScale = true;
  const p = new Path();
  p.move(new Point(w * 0.24, h)); p.addLine(new Point(w * 0.5, h * 0.15)); p.addLine(new Point(w * 0.76, h));
  d.addPath(p); d.setStrokeColor(Color.white()); d.setLineWidth(1); d.strokePath();
  d.setFillColor(Color.white()); d.fillEllipse(new Rect(w / 2 - 2, 0, 4, 4));
  return d.getImage();
}

async function build(fam) {
  const now = Date.now(), s = SCENES[Math.floor(now / H4) % SCENES.length];
  const [FT, WZ] = LOOK[fam] || LOOK.large, [W, H] = familySize(fam), M = 16;
  // the mat is 8% of the drawing's width plus 4 on the sides and top, 30% more below; the drawing as large as the wall allows
  const byW = (W - 2 * M - 2 * FT - 8) / 1.16, byH = (H - 2 * M - WZ - 2 * FT - 9.2) / (1 / s.ar + 0.184);
  const dw = Math.floor(Math.min(byW, byH)), dh = Math.round(dw / s.ar), m = Math.round(dw * 0.08 + 4), mb = Math.round(m * 1.3);
  const fw = dw + 2 * (FT + m), fh = dh + 2 * FT + m + mb;
  // the picture hangs a little above the middle of the wall
  const top = Math.max(M - 4, Math.round((H - WZ - fh) / 2 - H * 0.03));

  const w = new ListWidget();
  w.backgroundColor = WALL;
  w.setPadding(top, 0, 0, 0);
  w.spacing = 0;
  // the next drawing comes at the next 4-hour mark
  w.refreshAfterDate = new Date((Math.floor(now / H4) + 1) * H4 + 1000);

  const hang = w.addStack();
  hang.addSpacer();
  const wi = hang.addImage(wire(fw, WZ));
  wi.imageSize = new Size(fw, WZ); wi.tintColor = WIRE;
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
  return w;
}

const fam = config.widgetFamily || "medium";
const widget = await build(fam);
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentMedium();
Script.complete();
