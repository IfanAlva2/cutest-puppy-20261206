// Draw the Cutest Puppy — main.ts
// A program that draws ONE cute puppy image entirely with code (vector
// shapes, gradients and pixels) and writes it to /output/entry.png.
// No network, no external files, no dependencies — only Node built-ins.
// The image is rendered at 2x supersampling into a float RGBA buffer and
// box-downsampled to 1024x1024 for smooth, soft edges.

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

// ---------------------------------------------------------------- canvas
const S = 2; // supersampling factor
const W = 1024;
const H = 1024;
const w = W * S;
const h = H * S;
// straight-alpha float buffer, values 0..1
const buf = new Float32Array(w * h * 4);

type RGBA = [number, number, number, number]; // r,g,b 0..255, a 0..1
type Fill = RGBA | ((x: number, y: number) => RGBA);

function hex(c: string, a = 1): RGBA {
  const n = parseInt(c.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, a];
}

function mix(c1: RGBA, c2: RGBA, t: number): RGBA {
  return [
    c1[0] + (c2[0] - c1[0]) * t,
    c1[1] + (c2[1] - c1[1]) * t,
    c1[2] + (c2[2] - c1[2]) * t,
    c1[3] + (c2[3] - c1[3]) * t,
  ];
}

function blend(px: number, py: number, col: RGBA): void {
  const x = Math.floor(px);
  const y = Math.floor(py);
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const i = (y * w + x) * 4;
  const sa = col[3];
  if (sa <= 0) return;
  const da = buf[i + 3];
  const oa = sa + da * (1 - sa);
  if (oa <= 0) return;
  buf[i] = (col[0] * sa + buf[i] * da * (1 - sa)) / oa;
  buf[i + 1] = (col[1] * sa + buf[i + 1] * da * (1 - sa)) / oa;
  buf[i + 2] = (col[2] * sa + buf[i + 2] * da * (1 - sa)) / oa;
  buf[i + 3] = oa;
}

// fill a pixel region with a predicate + fill (coords in 1024 space)
function paint(
  x0: number, y0: number, x1: number, y1: number,
  inside: (x: number, y: number) => boolean,
  fill: Fill,
): void {
  const sx0 = Math.max(0, Math.floor(x0 * S));
  const sy0 = Math.max(0, Math.floor(y0 * S));
  const sx1 = Math.min(w - 1, Math.ceil(x1 * S));
  const sy1 = Math.min(h - 1, Math.ceil(y1 * S));
  for (let py = sy0; py <= sy1; py++) {
    for (let px = sx0; px <= sx1; px++) {
      const x = (px + 0.5) / S;
      const y = (py + 0.5) / S;
      if (!inside(x, y)) continue;
      const col = typeof fill === "function" ? fill(x, y) : fill;
      blend(px, py, col);
    }
  }
}

function ellipse(
  cx: number, cy: number, rx: number, ry: number, rot: number, fill: Fill,
): void {
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const r = Math.max(rx, ry);
  paint(cx - r, cy - r, cx + r, cy + r, (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    const lx = dx * cos + dy * sin;
    const ly = -dx * sin + dy * cos;
    return (lx * lx) / (rx * rx) + (ly * ly) / (ry * ry) <= 1;
  }, fill);
}

function circle(cx: number, cy: number, r: number, fill: Fill): void {
  ellipse(cx, cy, r, r, 0, fill);
}

function polygon(pts: [number, number][], fill: Fill): void {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y);
    x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  paint(x0, y0, x1, y1, (x, y) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
    return inside;
  }, fill);
}

function capsule(
  x1: number, y1: number, x2: number, y2: number, rad: number, fill: Fill,
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const r = rad + 2;
  paint(
    Math.min(x1, x2) - r, Math.min(y1, y2) - r,
    Math.max(x1, x2) + r, Math.max(y1, y2) + r,
    (x, y) => {
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2));
      const px = x1 + t * dx - x;
      const py = y1 + t * dy - y;
      return px * px + py * py <= rad * rad;
    }, fill,
  );
}

// quadratic bezier stroke, drawn as a chain of capsules
function quadStroke(
  x0: number, y0: number, cx: number, cy: number,
  x1: number, y1: number, rad: number, fill: Fill,
): void {
  let px = x0;
  let py = y0;
  const N = 24;
  for (let i = 1; i <= N; i++) {
    const t = i / N;
    const mt = 1 - t;
    const x = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
    const y = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
    capsule(px, py, x, y, rad, fill);
    px = x; py = y;
  }
}

function heart(cx: number, cy: number, s: number, fill: Fill): void {
  circle(cx - s * 0.32, cy - s * 0.18, s * 0.38, fill);
  circle(cx + s * 0.32, cy - s * 0.18, s * 0.38, fill);
  polygon(
    [[cx - s * 0.62, cy - s * 0.05], [cx + s * 0.62, cy - s * 0.05], [cx, cy + s * 0.75]],
    fill,
  );
}

function paw(cx: number, cy: number, s: number, fill: Fill): void {
  ellipse(cx, cy, s * 0.52, s * 0.42, 0, fill);
  circle(cx - s * 0.42, cy - s * 0.42, s * 0.2, fill);
  circle(cx - s * 0.14, cy - s * 0.52, s * 0.2, fill);
  circle(cx + s * 0.14, cy - s * 0.52, s * 0.2, fill);
  circle(cx + s * 0.42, cy - s * 0.42, s * 0.2, fill);
}

// soft shadow: concentric ellipses with falling alpha
function softShadow(cx: number, cy: number, rx: number, ry: number): void {
  for (let i = 5; i >= 1; i--) {
    const t = i / 5;
    ellipse(cx, cy, rx * (1 + (1 - t) * 0.35), ry * (1 + (1 - t) * 0.35), 0,
      hex("#5A3A1E", 0.05 * t));
  }
}

// ---------------------------------------------------------------- drawing
const C = {
  bgTop: hex("#FFF8EC"),
  bgBot: hex("#FFE6CC"),
  glow: hex("#FFD9AC"),
  fur: hex("#F3C47C"),
  furLight: hex("#FBDDA6"),
  furDark: hex("#C98A45"),
  ear: hex("#B57A3C"),
  earDark: hex("#96602A"),
  cream: hex("#FFF4DC"),
  nose: hex("#2B1A11"),
  eye: hex("#3A2415"),
  eyeRing: hex("#6B4226"),
  blush: hex("#F29BA4"),
  collar: hex("#E86A5A"),
  gold: hex("#F2C14E"),
  tongue: hex("#F2A0A8"),
  line: hex("#7A4A22"),
};

function draw(): void {
  // ---- background: warm vertical gradient + glow
  paint(0, 0, W, H, () => true, (x, y) => {
    const t = y / H;
    let c = mix(C.bgTop, C.bgBot, t);
    // radial glow behind the puppy
    const dx = (x - 512) / 560;
    const dy = (y - 470) / 560;
    const d = Math.sqrt(dx * dx + dy * dy);
    const g = Math.max(0, 1 - d);
    c = mix(c, C.glow, g * g * 0.55);
    // soft vignette at the corners
    const vx = (x - 512) / 512;
    const vy = (y - 512) / 512;
    const v = Math.sqrt(vx * vx + vy * vy);
    if (v > 1) c = mix(c, hex("#F3D3AC"), Math.min(1, (v - 1) * 1.4) * 0.5);
    return c;
  });

  // ---- faint decorative hearts + paws at the edges
  const deco = hex("#F2B8A0", 0.35);
  heart(120, 150, 34, deco);
  heart(905, 130, 26, deco);
  heart(930, 880, 30, deco);
  heart(95, 860, 24, deco);
  paw(160, 640, 34, hex("#EFB98F", 0.4));
  paw(880, 620, 30, hex("#EFB98F", 0.4));
  circle(210, 300, 7, hex("#F2C14E", 0.5));
  circle(820, 280, 6, hex("#F2C14E", 0.5));
  circle(760, 920, 7, hex("#F2C14E", 0.5));
  circle(260, 930, 6, hex("#F2C14E", 0.5));

  // ---- ground shadow
  softShadow(512, 918, 250, 42);

  // ---- body (sitting, behind the head)
  ellipse(512, 830, 235, 150, 0, (x, y) => {
    const t = Math.min(1, Math.max(0, (y - 700) / 260));
    return mix(C.furLight, C.fur, t);
  });

  // ---- collar band across the neck + heart tag
  quadStroke(330, 742, 512, 800, 694, 742, 26, C.collar);
  heart(512, 806, 34, C.gold);
  circle(512, 798, 6, hex("#FFF4DC"));

  // ---- floppy ears (behind the head) — long, drooping, darker golden-brown
  ellipse(228, 500, 108, 198, 0.42, (x, y) => {
    const t = Math.min(1, Math.max(0, (y - 300) / 400));
    return mix(C.ear, C.earDark, t);
  });
  ellipse(796, 500, 108, 198, -0.42, (x, y) => {
    const t = Math.min(1, Math.max(0, (y - 300) / 400));
    return mix(C.ear, C.earDark, t);
  });
  // inner ear shadow
  ellipse(252, 520, 56, 128, 0.42, hex("#8A5A26", 0.7));
  ellipse(772, 520, 56, 128, -0.42, hex("#8A5A26", 0.7));

  // ---- head with soft radial fur gradient
  ellipse(512, 440, 302, 278, 0, (x, y) => {
    const dx = (x - 512) / 302;
    const dy = (y - 400) / 278;
    const d = Math.min(1, Math.sqrt(dx * dx + dy * dy));
    return mix(C.furLight, C.fur, d * d * 0.9);
  });
  // cheek fluff
  circle(268, 560, 92, C.fur);
  circle(756, 560, 92, C.fur);
  // forehead tuft — small soft fur spikes, low and rounded
  polygon([[472, 196], [490, 152], [508, 192]], C.fur);
  polygon([[508, 192], [528, 150], [548, 194]], C.furLight);
  polygon([[446, 202], [456, 162], [478, 198]], C.furLight);
  // soft shine on top of the head
  ellipse(430, 250, 130, 38, -0.28, hex("#FFFFFF", 0.15));

  // ---- muzzle (lighter cream)
  ellipse(512, 566, 196, 128, 0, C.cream);
  // forehead blaze
  ellipse(512, 330, 34, 62, 0, hex("#FFF8E8", 0.8));

  // ---- blush
  circle(322, 540, 42, hex("#F29BA4", 0.32));
  circle(702, 540, 42, hex("#F29BA4", 0.32));

  // ---- eyes: HUGE, glossy, with double highlights
  for (const ex of [398, 626]) {
    // soft eye socket shading
    ellipse(ex, 428, 78, 84, 0, hex("#E8A854", 0.35));
    // eye ring
    circle(ex, 428, 62, C.eyeRing);
    // dark eye
    circle(ex, 428, 55, C.eye);
    // big glossy highlight (upper left)
    circle(ex - 20, 406, 17, hex("#FFFFFF", 0.95));
    // small secondary highlight (lower right)
    circle(ex + 20, 448, 8, hex("#FFFFFF", 0.75));
    // tiny sparkle
    circle(ex - 4, 388, 4, hex("#FFFFFF", 0.7));
  }
  // eyebrows — slightly raised inner ends (worried-cute)
  quadStroke(352, 348, 392, 330, 434, 344, 9, hex("#A86B2E", 0.85));
  quadStroke(590, 344, 632, 330, 672, 348, 9, hex("#A86B2E", 0.85));

  // ---- nose: rounded triangle with shine
  polygon(
    [[462, 522], [562, 522], [534, 566], [512, 578], [490, 566]],
    C.nose,
  );
  circle(486, 534, 10, hex("#FFFFFF", 0.35));

  // ---- mouth: little "w" curve + tiny tongue
  quadStroke(512, 578, 488, 606, 462, 596, 7, hex("#5A3A22", 0.9));
  quadStroke(512, 578, 536, 606, 562, 596, 7, hex("#5A3A22", 0.9));
  // tongue peeking out, slightly to the side
  ellipse(536, 626, 26, 34, 0.18, C.tongue);
  quadStroke(536, 606, 536, 632, 536, 648, 4, hex("#D67E88", 0.8));

  // ---- whisker dots on the muzzle
  for (const [wx, wy] of [[392, 556], [410, 580], [632, 556], [614, 580]] as const) {
    circle(wx, wy, 4, hex("#8A5A26", 0.5));
  }

  // ---- front paws with toes
  for (const px of [428, 596]) {
    ellipse(px, 884, 74, 48, 0, C.cream);
    ellipse(px, 884, 74, 48, 0, hex("#E8A854", 0.12));
    for (const tx of [-26, 0, 26]) {
      capsule(px + tx, 872, px + tx, 906, 4, hex("#C98A45", 0.55));
    }
  }
  // tiny fur strokes on the chest
  quadStroke(470, 850, 478, 868, 470, 886, 4, hex("#D89A4E", 0.5));
  quadStroke(554, 850, 546, 868, 554, 886, 4, hex("#D89A4E", 0.5));
}

// ---------------------------------------------------------------- PNG encode
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

function encodePNG(): Buffer {
  // box-downsample 2x2 -> 1024x1024 RGBA
  const out = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let dy = 0; dy < S; dy++) {
        for (let dx = 0; dx < S; dx++) {
          const i = (((y * S + dy) * w + (x * S + dx)) * 4);
          r += buf[i]; g += buf[i + 1]; b += buf[i + 2]; a += buf[i + 3];
        }
      }
      const o = (y * W + x) * 4;
      const n = S * S;
      // composite over white (background is opaque anyway)
      const alpha = a / n;
      out[o] = Math.round(((r / n) * alpha + (1 - alpha)) * 255);
      out[o + 1] = Math.round(((g / n) * alpha + (1 - alpha)) * 255);
      out[o + 2] = Math.round(((b / n) * alpha + (1 - alpha)) * 255);
      out[o + 3] = 255;
    }
  }
  const raw = Buffer.alloc(H * (1 + W * 4));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 4)] = 0; // filter: None
    out.copy(raw, y * (1 + W * 4) + 1, y * W * 4, (y + 1) * W * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- main
function main(): void {
  const outDir = process.env.OUTPUT_DIR || "/output";
  const t0 = Date.now();
  draw();
  const png = encodePNG();
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "entry.png");
  fs.writeFileSync(outPath, png);
  console.log(`wrote ${outPath} (${png.length} bytes) in ${Date.now() - t0} ms`);
}

main();
