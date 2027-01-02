// A vertex is (x, y, z, width), linear light RGB, atlas tile, motion family.
const tau = 2 * Math.PI;
const {
  cos,
  sin,
  sqrt,
  pow,
  max,
  min
} = Math;
const chars = " 0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz+-_={};[](),./<>!&#*:@%|$?";
const source = "const {x,y} = cell; ctx.clearRect(x,y,dx,dy); function illuminate(cells,from,to) { const radius = Math.hypot(x,y); return Math.sin(t + radius); } 0x01011 parsifal.dev // async function assemble() { await document.fonts.ready; } requestAnimationFrame(tick); ";
const colors = [[.05, .46, 1], [.10, .93, 1], [.20, .51, 1], [.42, .22, 1], [.77, .19, 1], [1, .19, .61], [1, .47, .39]];

function tint(h, white = 0) {
  const v = Math.max(0, Math.min(.99999, h)) * (colors.length - 1),
    n = v | 0;
  return colors[n].map((v0, i) => white + (1 - white) * (v0 + (v - n) * (colors[n + 1][i] - v0)));
}

export function universe(sample, density) {
  let seed = 637721;
  const rnd = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  const noise = () => rnd() + rnd() + rnd() - 1.5;
  const out = [];
  const add = (x, y, z, w, c, p, letter = -1, kind = 0) => {
    out.push(x, y, z, w, c[0] * p, c[1] * p, c[2] * p, letter, kind);
  };
  const glyph = i => chars.indexOf(source[(i >>> 0) % source.length]);
  const symbol = () => 1 + Math.floor(rnd() * (chars.length - 1));
  const fleck = (x, y, z, c, p, w, k) => {
    add(x, y, z, w, c, p, -2, k);
    add(x, y, z, w * 2.6, c, p * .077, -3, k);
  };
  // Parallax dust, thin veils of legible source, then distant pinpricks.
  for (let i = 0; i < 12500 * density; i++) {
    const a = rnd() * tau,
      r = .45 + pow(rnd(), .73) * 29,
      z = rnd() * 123 - 29;
    const c = tint(rnd(), rnd() * .68),
      x = r * cos(a),
      y = r * sin(a);
    if (i % 63 === 0) fleck(x, y, z, c, .5 + rnd(), .27 + rnd() * .54, 0);
    else add(x, y, z, .012 + rnd() * .036, c, .10 + rnd() * .56, -1, 0);
  }
  for (let i = 0; i < 3400 * density; i++) {
    const a = rnd() * tau,
      k = rnd() * 2 - 1,
      r = sqrt(1 - k * k);
    add(r * cos(a), k, r * sin(a), .00086 + rnd() * .0014, tint(rnd(), .4), .14 + rnd() * .65, -1, 7);
  }
  for (let i = 0; i < 440 * density; i++) {
    const a = rnd() * tau,
      r = 3.8 + rnd() * 16,
      z = rnd() * 96 - 16;
    const len = 4 + (rnd() * 26 | 0),
      col = tint(rnd(), .1),
      index = rnd() * source.length | 0;
    const size = .12 + rnd() * .27,
      p = .11 + rnd() * .32;
    for (let j = 0; j < len; j++) {
      const v = a + (j - len * .5) * size * .59 / r;
      add(cos(v) * r, sin(v) * r, z + .02 * j, size, col, p * sin(Math.PI * j / len), glyph(index + j), 4);
    }
  }
  // The iris. Multiple thin sheets of dust curl into an incandescent inner edge.
  const scale = 1 / sqrt(density);
  for (let i = 0; i < 115000 * density; i++) {
    const layer = rnd(),
      u = rnd(),
      k = rnd(),
      band = i % 19;
    const phi = tau * (band / 19 + noise() * .065) + .54 * sin(band * 11);
    const t = layer < .36 ? pow(u, 3) * .24 : pow(u, 1.75);
    const r = 2.02 + t * (8 + 2 * sin(phi)) + noise() * (.038 + .42 * t);
    const a = phi + logSpiral(r) + .08 * sin(r * 2 + band) + .08 * noise();
    const th = .3 * sin(a * 3 + r * .8) + .22 * sin(5 * a - 2 * r) + .17 * cos(2 * a + band);
    const z = th * (.25 + 1.8 * t) + .9 * t * cos(a * 2) + noise() * (.08 + t * 1.6) + t * 2;
    const h = .48 + .35 * cos(a - .32) + .125 * sin(r * 1.3 - a * 2) + .07 * noise();
    const c = tint(h, .09 + rnd() * .31);
    const code = k < .034 && i % 2 === 1;
    const size = code ? .08 + rnd() * .123 : (.011 + .033 * pow(rnd(), 2)) * (1 + t);
    add(r * cos(a), r * sin(a), z, size, c, code ? .28 + rnd() * .43 : (.052 + .22 * rnd()) * scale * (1 - .55 * t), code ? symbol() : -1, 1);
  }
  function logSpiral(r) {
    return 2.2 * Math.log(r);
  }
  // Fine orbital strands, split into arcs of different eccentricities.
  for (let j = 0; j < 44; j++) {
    const radius = j < 9 ? 1.98 + .014 * j : 2.14 + pow(rnd(), 1.5) * 3.9;
    const pitch = j < 9 ? .02 : .16 + rnd() * .64,
      tilt = rnd() * tau;
    const length = 1.4 + rnd() * 4.88,
      count = Math.floor(radius * length * 95 * sqrt(density));
    for (let i = 0; i < count; i++) {
      const t = i / count,
        a = t * length + j * 9.1;
      const v = a + tilt,
        r = radius + .04 * pitch * sin(6 * v + j);
      const x = r * cos(a),
        y = r * sin(a) * cos(pitch),
        z = r * sin(a) * sin(pitch);
      const X = x * cos(tilt) - y * sin(tilt),
        Y = x * sin(tilt) + y * cos(tilt);
      const c = tint(.47 + .39 * cos(v - .35) + .1 * sin(j), j < 9 ? .44 : .18);
      let power = (j < 9 ? .325 : .115) * sin(t * Math.PI) * scale;
      add(X, Y, z, .018, c, power, -1, 1);
      if (i === count >> 1 && j % 2 === 0) fleck(X, Y, z, c, 1.35, j < 9 ? .84 : .45, 1);
    }
  }
  // A folded double helix. Its filaments surround an open flight corridor.
  for (let i = 0; i < 76000 * density; i++) {
    const u = rnd(),
      z = 12 + u * 34,
      t = u * tau * 1.82;
    const b = i % 2,
      strand = i % 23;
    const a = t + b * Math.PI + .132 * sin(3 * t + strand) + noise() * (i % 4 ? .065 : .36);
    const r = 3.15 + .67 * sin(2 * t + 1) + .29 * cos(t * 4 + strand) + noise() * (i % 5 ? .21 : .93);
    const x = r * cos(a) + 1.56 * sin(t * .67),
      y = r * sin(a) + 1.16 * cos(t * .7);
    const c = tint(b ? .80 + .15 * sin(t) : .16 + .12 * cos(t), .1 + rnd() * .45);
    const fall = min(1, u * 7, (1 - u) * 6),
      letter = i % 26 === 0;
    add(x, y, z, letter ? .17 : .011 + rnd() * .033, c, (.08 + rnd() * .44) * fall * scale, letter ? symbol() : -1, 2);
    if (i % 511 === 0) fleck(x, y, z, c, fall, .72, 2);
  }
  for (let j = 0; j < 94; j++) {
    const u = (j + .5) / 94,
      z = 12 + u * 34,
      t = u * tau * 1.82;
    const r = 3.15 + .67 * sin(t * 2 + 1),
      x = 1.56 * sin(t * .67),
      y = 1.16 * cos(t * .7);
    const n = 46;
    for (let i = 0; i < n; i++) {
      const q = (i + .5) / n,
        v = (q * 2 - 1) * r;
      const w = v < 0 ? -1 : 1,
        a = t + w * .09 * sin(q * tau);
      const fall = min(1, u * 7, (1 - u) * 6) * (.3 + .7 * Math.abs(v / r));
      add(x + v * cos(a), y + v * sin(a), z + .22 * cos(q * tau), .144, tint(1 - q, .28), fall * .68, glyph(i + j * 34), 2);
    }
  }
  // Flowing streams around the route. Their scale makes translation visible while looking sideways.
  for (let j = 0; j < 85; j++) {
    const anchor = rnd() * tau,
      start = rnd() * 98 - 26,
      len = 12 + rnd() * 21;
    const r = 6 + rnd() * 10,
      h = rnd(),
      n = Math.floor(len * 45 * density);
    for (let i = 0; i < n; i++) {
      const q = i / n,
        z = start + len * q,
        a = anchor + .17 * z + .6 * sin(q * 3.8);
      const d = r + 1.7 * cos(q * tau) + noise() * (.06 + j % 4 * .1);
      const c = tint(h + .17 * sin(a), .13);
      add(cos(a) * d, sin(a) * d, z, .02 + rnd() * .036, c, (.14 + .31 * rnd()) * sin(q * Math.PI) * scale, -1, 4);
    }
  }
  const split = out.length / 9;
  // A shallow point relief uses the finished code silhouette only.
  for (const [u, v, lum, alpha] of sample) {
    const x = (u - .5) * 10,
      y = (.5 - v) * 10;
    const d = .65 + 1.18 * Math.sqrt(max(0, 1 - 6 * x * x / 100 - 4 * y * y / 100));
    const z = 67 - d * (.5 + .2 * lum) + noise() * .16;
    const c = tint((u - .16) * 1.52 + noise() * .125, lum * .58);
    const letter = rnd() < .106;
    const power = (.026 + lum * .36) * alpha;
    add(x, y, z, letter ? .095 : .018 + lum * .022, c, power * scale, letter ? symbol() : -1, 3);
    if (rnd() < .035) add(x, y, z, .25 + lum * .4, c, power * .045, -3, 3);
  }
  return {
    data: new Float32Array(out),
    split
  };
}

export function relief(img, density) {
  const width = Math.round(430 * sqrt(density));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = width;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const samples = [];
  try {
    ctx.drawImage(img, 0, 0, width, width);
    const pixels = ctx.getImageData(0, 0, width, width).data;
    for (let i = 0; i < width * width; i++) {
      const j = i * 4,
        a = pixels[j + 3] / 255;
      if (a < .115) continue;
      samples.push([(i % width + .5) / width, ((i / width | 0) + .5) / width, Math.min(1, (pixels[j] + pixels[j + 1] + pixels[j + 2]) / 445), a]);
    }
  } catch {/* Safari may decline pixel reads. The grid is also a silhouette. */}
  if (samples.length < 300 && typeof portraitRuns !== 'undefined') {
    for (const [row, a, b] of portraitRuns) for (let x = a; x < b; x++) for (let i = 0; i < 9; i++) samples.push([(x + i % 3 / 3) / 144, (row + (i / 3 | 0) / 3) / 96, .42, 1]);
  }
  return samples;
}

export function atlas() {
  const sheet = document.createElement('canvas');
  sheet.width = 512;
  sheet.height = 384;
  const c = sheet.getContext('2d', { willReadFrequently: true });
  c.fillStyle = '#fff';
  c.font = '700 40px "JetBrains Mono", monospace';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (let i = 0; i < chars.length; i++) c.fillText(chars[i], 16 + i % 16 * 32, 32 + (i >> 4) * 64);
  return sheet;
}
