(() => {
  "use strict";
  const $ = (selector) => document.querySelector(selector);
  const root = document.documentElement;
  const isA = root.classList.contains("a");
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const reduce = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");
  const art = $(".art"),
    canvas = $("canvas"),
    portrait = $(".art img");
  const control = $(".motion"),
    menu = $(".menu"),
    theme = $(".theme");
  const context = canvas.getContext("2d", { alpha: false });
  const { PI, sin, cos, abs, max, min, exp, floor, sqrt, pow } = Math;
  const clamp = (v) => min(1, max(0, v));
  const smooth = (v) => clamp(v) ** 2 * (3 - 2 * clamp(v));
  const mix = (a, b, v) => a + (b - a) * v;
  const tau = PI * 2;
  const color = (hex, a) =>
    hex +
    Math.round(clamp(a) * 255)
      .toString(16)
      .padStart(2, "0");
  const rng = () => {
    let seed = 36981;
    return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  };
  function layer(w, h = w) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c.getContext("2d", { willReadFrequently: true });
  }
  function circle(ctx, x, y, r, ink) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    ctx.fillStyle = ink;
    ctx.fill();
  }
  function glow(ctx, x, y, r, ink, a) {
    const wash = ctx.createRadialGradient(x, y, 0, x, y, r);
    wash.addColorStop(0, color(ink, a));
    wash.addColorStop(0.5, color(ink, a * 0.38));
    wash.addColorStop(1, color(ink, 0));
    ctx.fillStyle = wash;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  function line(ctx, x, y, x1, y1) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  // Read the existing portrait once. Blue separates the violet disk from the printed silhouette.
  function material(night) {
    const n = 900,
      orig = layer(n),
      matte = layer(n);
    orig.drawImage(portrait, 0, 0, n, n);
    const src = orig.getImageData(0, 0, n, n);
    const px = src.data,
      rand = rng();
    const solid = new Float32Array(n * n);
    for (let i = 0; i < solid.length; i++) {
      const k = i * 4;
      solid[i] = clamp((241 - px[k + 2]) / 214);
      px[k] = px[k + 1] = px[k + 2] = 255;
      px[k + 3] = 255 * solid[i];
    }
    orig.putImageData(src, 0, 0);
    matte.filter = "blur(3px)";
    matte.drawImage(orig.canvas, 0, 0);
    const blur = matte.getImageData(0, 0, n, n).data;
    const out = layer(n),
      data = out.createImageData(n, n),
      dst = data.data;
    const cold = night ? [8, 10, 24] : [17, 19, 55];
    const ink = night ? [24, 23, 20] : [28, 30, 26];
    const spectrum = night
      ? [
          [110, 244, 255],
          [145, 151, 255],
          [248, 159, 247],
        ]
      : [
          [15, 101, 155],
          [78, 48, 180],
          [156, 42, 151],
        ];
    function hue(x, y) {
      const t = clamp((x - 0.26) * 1.04 + y * 0.38 + 0.14 * sin(8 * y + 4 * x));
      return spectrum[t > 0.5 ? 1 : 0].map((v, i) => mix(v, spectrum[t > 0.5 ? 2 : 1][i], t > 0.5 ? t * 2 - 1 : t * 2));
    }
    for (let j = 0; j < n; j++) {
      const y = j / n;
      for (let i = 0; i < n; i++) {
        const index = i + n * j,
          k = 4 * index,
          d = solid[index],
          shade = blur[k + 3] / 255;
        if (!d && shade < 0.025) continue;
        const x = i / n,
          noise = rand();
        if (isA) {
          const light = clamp((1 - d) * 0.74 + Math.max(0, 1 - shade) * 0.4);
          const tint = hue(x, y);
          const alpha = clamp(shade * 1.9 + d * 0.4) * smooth((0.94 - y + 0.04 * noise) / 0.28);
          const base = night ? 0.04 + 0.07 * noise : 0.09 + 0.14 * noise;
          for (let l = 0; l < 3; l++) {
            dst[k + l] = mix(cold[l], tint[l], clamp(base + light * (night ? 1.25 : 1.88))) + light ** 3 * 52;
          }
          dst[k + 3] = 255 * alpha;
        } else {
          const v = night ? [249, 227, 184] : [255, 244, 221];
          const light = clamp((1 - d) * 1.2 + 0.08 * noise);
          for (let l = 0; l < 3; l++) dst[k + l] = mix(ink[l], v[l], light);
          dst[k + 3] = 255 * clamp(shade * 2 + d * 0.5) * smooth((0.81 - y) / 0.08);
        }
      }
    }
    out.putImageData(data, 0, 0);
    const detail = layer(n),
      dust = [];
    if (isA) {
      detail.font = "bold 10px JB, monospace";
      detail.textAlign = "center";
      const glyphs = " .+01:/<>%$#{}=*";
      for (let j = 28; j < n - 32; j += 10) {
        for (let i = 30; i < n - 32; i += 7) {
          const x = i / n,
            y = j / n,
            shade = blur[(i + j * n) * 4 + 3] / 255;
          if (shade < 0.09) continue;
          const hueHere = hue(x, y);
          const tint = "rgb(" + (night ? hueHere : hueHere.map((v) => v + 99)).map(Math.round).join(",") + ")";
          const val = rand(),
            z = rand();
          const fall = smooth((0.945 - y + 0.05 * (z - 0.5)) / 0.25);
          const edge = clamp((1 - shade) * 1.9);
          const w = 0.5 + 0.5 * cos(12 * x + 10 * y + 3 * sin(y * 8));
          if (val < 0.17 || fall < 0.12) continue;
          detail.globalAlpha = clamp((night ? 0.11 : 0.18) + z * z * 0.54 + edge * 0.65 + 0.13 * w) * fall;
          detail.fillStyle = tint;
          if (val < 0.46) detail.fillRect(i - 1, j - 1, 1.2 + z, 1.2 + z);
          else detail.fillText(glyphs[floor(rand() * glyphs.length)], i, j + 3);
          if ((x > 0.5 || y > 0.66) && rand() < 0.34) {
            const scatter = pow(rand(), 2);
            dust.push([x + scatter * 0.34, y + 0.14 * scatter * (rand() - 0.72), z, rand() * tau, tint]);
          }
        }
      }
    }
    return { body: out.canvas, light: detail.canvas, dust };
  }

  // A. A field of travelling points crosses behind the face and breaks into glyphs.
  function signal(c, w, h, mobile, night, mat) {
    const s = mobile ? min(h * 1.08, w * 0.95) : min(h * 1.015, w * 0.535, 790);
    const cx = mobile ? w * 0.51 : w / 2 + min(w * 0.215, 313),
      cy = mobile ? h * 0.553 : h * 0.529;
    const rand = rng(),
      background = layer(w, h);
    const paper = night ? "#090a12" : "#f6f7fd";
    const palette = night ? ["#6cebff", "#9997ff", "#c498ff", "#ffa7e5"] : ["#177da7", "#5346bc", "#7b43c2", "#bf5daf"];
    background.fillStyle = paper;
    background.fillRect(0, 0, w, h);
    glow(background, cx + 0.048 * s, cy - 0.07 * s, s * 0.65, night ? "#432a96" : "#d6ceff", night ? 0.52 : 0.73);
    glow(background, cx - 0.22 * s, cy - 0.1 * s, s * 0.38, night ? "#107ca4" : "#7ddff1", night ? 0.35 : 0.46);
    glow(background, cx + 0.18 * s, cy - 0.16 * s, s * 0.36, night ? "#862799" : "#f1b5ff", night ? 0.36 : 0.42);
    const stars = [];
    const scan = layer(mat.light.width);
    const strength = scan.createLinearGradient(0, 0, 0, 320);
    strength.addColorStop(0, "transparent");
    strength.addColorStop(0.5, "#fff");
    strength.addColorStop(1, "transparent");
    for (let i = 0; i < 1700; i++) {
      const x = cx + (rand() - 0.5) * s * 1.66,
        y = rand() * h;
      const z = rand(),
        v = rand(),
        u = rand();
      const fade = clamp(1.13 - (Math.hypot(x - cx, y - cy) / s) * 1.42);
      const a = fade * (0.15 + v * 0.72),
        tint = palette[floor(rand() * 4)];
      if (u < 0.15) stars.push([x, y, z, tint, a]);
      else {
        background.fillStyle = color(tint, a * 0.63);
        background.fillRect(x, y, z * 1.8 + 0.3, z * 1.8 + 0.3);
      }
    }
    // Three broken arcs with registration marks, travelling in sync with the field.
    function orbit(r, offset, start, end, alpha, step) {
      c.lineWidth = mobile ? 0.75 : 1;
      c.strokeStyle = color(palette[2], alpha);
      c.beginPath();
      c.arc(cx, cy, r * s, start + offset, end + offset);
      c.stroke();
      for (let i = start; i < end; i += step) {
        const x = cx + cos(i + offset) * s * r,
          y = cy + sin(i + offset) * s * r;
        c.fillStyle = color(palette[1], 0.38);
        c.fillRect(x, y, 1.45, 1.45);
      }
    }
    function stream(t, intro) {
      const rows = mobile ? 19 : 32,
        count = mobile ? 112 : 222;
      const scale = s * (mobile ? 0.0039 : 0.0026);
      for (let j = 0; j < rows; j++) {
        const q = j / rows;
        for (let i = 0; i < count; i++) {
          const u = (i + ((t * 0.0025 + j * 0.03) % 1)) / count;
          const dx = u * 1.85 - 0.98;
          const wave = 0.12 * sin(6.4 * dx + t * 0.00044 + q * 1.8) + 0.058 * cos(9.5 * dx + q * 1.7 - t * 0.00048);
          const y = 0.084 + wave + (q - 0.5) * (0.21 + 0.24 * cos(7.5 * dx + 0.9)) + dx * -0.25 - 0.14 * (1 - intro);
          const a =
            smooth((dx + 0.91) / 0.49) *
            (mobile ? 1 : smooth((cx + dx * s - w * 0.4) / (w * 0.11))) *
            smooth((0.92 - dx) / 0.28) *
            sin(q * PI) ** 0.6;
          if (a < 0.015) continue;
          const z = 0.52 + 0.48 * cos(12 * dx + q * 5 - t * 0.0006);
          const x = cx + dx * s,
            py = cy + y * s;
          const len = scale * (0.43 + 0.62 * z);
          c.globalAlpha = a * (0.15 + 0.64 * z) * intro;
          c.fillStyle = palette[dx < -0.2 ? (q < 0.65 ? 0 : 1) : q < 0.4 ? 2 : 3];
          c.fillRect(x, py, len, len);
        }
      }
      c.globalAlpha = 1;
    }
    return (time, scroll) => {
      const t = time,
        u = smooth(t / 1470);
      c.drawImage(background.canvas, 0, 0, w, h);
      c.save();
      c.translate(0, scroll * s * 0.04);
      for (const [x, y, z, tint, a] of stars) {
        const tw = 0.5 + 0.5 * sin(t * 0.0016 + z * 52);
        const r = 0.55 + tw * z * 1.2;
        circle(c, x, y, r, color(tint, a * (0.5 + tw * 0.5)));
        if (z > 0.91) glow(c, x, y, r * 6, tint, a * tw * 0.5);
      }
      orbit(0.396 + 0.027 * (1 - u), t * 0.00003, -2.83, 0.58, 0.25, 0.035);
      orbit(0.427 + 0.044 * (1 - u), -t * 0.000024, 0.61, 4.32, 0.12, 0.048);
      for (const [r, p, col] of [
        [0.396, 3.88, 0],
        [0.427, 5.93, 3],
        [0.396, 0.24, 2],
        [0.427, 2.51, 0],
      ]) {
        const angle = p + 0.12 * sin(t * 0.00048 + p * 1.5) - 0.58 * (1 - u);
        const x = cx + cos(angle) * r * s,
          y = cy + sin(angle) * r * s;
        glow(c, x, y, s * 0.045, palette[col], 0.37);
        circle(c, x, y, mobile ? 1.75 : 2.55, night ? "#eeeeff" : palette[col]);
      }
      stream(t, 0.32 + 0.68 * u);
      const x = cx - s * 0.5,
        y = cy - s * 0.5;
      c.save();
      c.translate(x, y);
      c.globalAlpha = 0.76 + u * 0.24;
      c.drawImage(mat.body, 0, 0, s, s);
      c.globalAlpha = 0.53 + u * 0.47;
      c.drawImage(mat.light, 0, 0, s, s);
      if (t < 1750) {
        const front = (1.22 - (1.5 * t) / 1750) * s;
        scan.clearRect(0, 0, 900, 900);
        scan.save();
        scan.translate(0, (front / s) * 900 - 160);
        scan.fillStyle = strength;
        scan.fillRect(0, 0, 900, 320);
        scan.restore();
        scan.globalCompositeOperation = "source-in";
        scan.drawImage(mat.light, 0, 0);
        scan.globalCompositeOperation = "source-over";
        c.save();
        c.globalAlpha = 0.94;
        c.globalCompositeOperation = "lighter";
        c.drawImage(scan.canvas, 0, 0, s, s);
        c.restore();
      }
      c.globalAlpha = 1;
      const l = s * (mobile ? 0.005 : 0.0035);
      for (const [ax, ay, z, p, tint] of mat.dust) {
        const d = 1 - u;
        const xx = s * (ax + (d * 0.26 + 0.021) * cos(p + t * 0.00045)),
          yy = s * (ay + (0.014 + 0.1 * d) * sin(p + t * 0.00037));
        c.fillStyle = tint;
        c.globalAlpha = (0.38 + 0.28 * sin(t * 0.0013 + p) + z * 0.27) * smooth((1 - ay) / 0.19);
        c.fillRect(xx, yy, l * z + 0.45, l * z + 0.45);
      }
      c.restore();
      c.restore();
      const f = c.createLinearGradient(0, 0, 0, h);
      f.addColorStop(0, paper);
      f.addColorStop(0.088, color(paper, 0));
      f.addColorStop(0.78, color(paper, 0));
      f.addColorStop(1, paper);
      c.fillStyle = f;
      c.fillRect(0, 0, w, h);
    };
  }

  // B. An ink landscape drawn in layers. The sun rises once, then the water comes to rest.
  function meridian(c, w, h, mobile, night, mat) {
    const paper = night ? "#191916" : "#f8f3e9";
    const ink = night ? "#f4e7cf" : "#272a24",
      accent = night ? "#ff7540" : "#ec5125";
    const s = min(mobile ? w * 1.05 : w * 0.432, h * 1.076, 760);
    const x0 = mobile ? w * 0.5 : w / 2 - min(w * 0.242, 329);
    const y0 = h * 0.51;
    const grain = layer(800),
      rnd = rng();
    const pixels = grain.createImageData(800, 800);
    for (let i = 0; i < 640000; i++) {
      const tone = rnd() > 0.58 ? 255 : 0;
      pixels.data.set([tone, tone, tone, 28 * rnd()], 4 * i);
    }
    grain.putImageData(pixels, 0, 0);
    function landscape(progress, scroll) {
      const rise = 1 - progress;
      const sea = 119;
      c.fillStyle = paper;
      c.fillRect(0, 0, w, h);
      c.save();
      c.translate(x0, y0);
      c.scale(s / 800, s / 800);
      const cx = -4,
        cy = -30 + rise * 237 + scroll * 35;
      const r = 249;
      // Fine circular guides are interrupted at the waterline.
      c.save();
      c.beginPath();
      c.rect(-800, -500, 1600, sea + 500);
      c.clip();
      c.strokeStyle = color(ink, 0.28);
      c.lineWidth = 0.84;
      for (const radius of [289, 301]) {
        c.beginPath();
        c.arc(cx, -36, radius, -PI * 0.5 - PI * progress, -PI * 0.5 + PI * progress);
        c.stroke();
      }
      for (let i = 0; i < 180; i++) {
        if (abs(i - 90) > 90 * progress) continue;
        const t = (tau * i) / 180 + PI * 0.5;
        const long = i % 15 === 0,
          d = long ? 16 : i % 5 === 0 ? 8 : 3;
        c.lineWidth = long ? 1.6 : 0.85;
        c.strokeStyle = color(ink, long ? 0.62 : 0.36);
        line(c, cx + cos(t) * 289, -36 + sin(t) * 289, cx + cos(t) * (289 + d), -36 + sin(t) * (289 + d));
      }
      const dye = c.createLinearGradient(0, cy - r, 0, cy + r);
      dye.addColorStop(0, night ? "#ff8850" : "#fb6026");
      dye.addColorStop(0.6, accent);
      dye.addColorStop(1, "#b42f15");
      circle(c, cx, cy, r, dye);
      c.save();
      c.beginPath();
      c.arc(cx, cy, r, 0, tau);
      c.clip();
      c.fillStyle = paper;
      for (let i = 0; i < 38; i++) {
        c.globalAlpha = clamp(0.08 + i * 0.023);
        c.fillRect(-320, cy - 65 + i * 7, 640, 0.65 + i * 0.06);
      }
      c.globalAlpha = 0.85;
      c.drawImage(grain.canvas, -345, -340, 670, 650);
      c.restore();
      c.strokeStyle = color(ink, 0.45);
      c.lineWidth = 1;
      for (const [x, y, l] of [
        [-278, -155, 140],
        [-304, -146, 91],
        [283, -192, 84],
        [266, -199, 45],
        [-302, -28, 83],
        [283, -14, 94],
      ]) {
        const lean = x < 0 ? -1 : 1;
        line(c, x - l / 2 + lean * 44 * rise, y, x + l / 2 + lean * 44 * rise, y);
      }
      const rand = rng();
      for (let j = 0; j < 3; j++) {
        const points = [];
        let noise = 0;
        for (let i = -540; i <= 540; i += 2) {
          noise = 0.85 * noise + (rand() - 0.5) * 6;
          const p = i + (1 - progress) * 39 * (j + 1);
          const y =
            68 +
            j * 32 +
            sin(p * 0.021 + 3 * j) * 20 +
            sin(p * 0.082 + j) * 4 +
            noise -
            75 * exp(-(((p + 246 + j * 51) / 61) ** 2)) -
            59 * exp(-(((p - 281 - j * 49) / 85) ** 2));
          points.push([i, y]);
        }
        c.fillStyle = paper;
        c.beginPath();
        c.moveTo(-540, sea);
        points.forEach(([x, y]) => c.lineTo(x, y));
        c.lineTo(540, sea);
        c.fill();
        c.fillStyle = color(ink, 0.14 + j * 0.14);
        c.fill();
        c.lineWidth = 1.2;
        c.strokeStyle = color(ink, 0.27);
        c.beginPath();
        points.forEach(([x, y], i) => {
          if (i % 2 === 0) {
            c.moveTo(x, y);
            c.lineTo(x - 12, Math.max(y, sea));
          }
        });
        c.stroke();
      }
      // The source portrait faces into the copy, as in the original site.
      c.save();
      c.translate(8, -307 + rise * 23 + scroll * 12);
      c.scale(-1, 1);
      c.drawImage(mat.body, -356, 0, 712, 712);
      c.restore();
      c.restore();
      c.lineWidth = 1.5;
      c.strokeStyle = color(ink, 0.7);
      line(c, -500, sea, 500, sea);
      const ocean = rng();
      for (let i = 0; i < 58; i++) {
        const q = i / 58;
        const y = sea + 3 + i * 2.08 + q * q * 78;
        const span = (1 - q * q) * 460;
        const front = (q + 0.08) * sin(5 * q + progress * 3.1) * 16;
        let x = -span + ocean() * 15;
        while (x < span) {
          const k = x + front;
          const length = min(span - x, 1 + pow(ocean(), 2) * (0.63 + q) * 64);
          const f = abs(k + sin(q * 20) * 25) < 130 * (1 - q) * ocean() + 12;
          const strength = (1 - q ** 1.8) * (0.24 + 0.73 * ocean());
          const wave = sin(13 * q + progress * 5 + x * 0.016);
          c.fillStyle = color(f ? accent : ink, strength);
          c.fillRect(x + wave * 11 * (0.18 + q), y, length, 0.6 + ocean() * 1.7);
          x += length + 2 + ocean() * 10 * (1 + q * 2);
        }
      }
      const radius = mobile ? 478 : 425;
      const edge = c.createLinearGradient(-radius, 0, radius, 0);
      edge.addColorStop(0, paper);
      edge.addColorStop(0.2, color(paper, 0));
      edge.addColorStop(0.8, color(paper, 0));
      edge.addColorStop(1, paper);
      c.fillStyle = edge;
      c.fillRect(-600, -350, 1200, 710);
      c.restore();
    }
    return (time, scroll) => landscape(1 - pow(1 - clamp(time / 1880), 3), scroll);
  }

  let paused = false,
    visible = false,
    ready = false,
    frame,
    last,
    time = 0;
  let render,
    materialCache,
    artWidth,
    artHeight,
    camera = 0;
  let isDark = dark.matches;
  function applyTheme() {
    isDark = root.dataset.mode ? root.dataset.mode === "dark" : dark.matches;
    root.classList.toggle("dark", isDark);
    theme.setAttribute("aria-label", isDark ? "Switch to light mode" : "Switch to dark mode");
    materialCache = null;
    if (ready) build();
  }
  function paint() {
    if (render) render(reduce.matches ? 2400 : time, reduce.matches ? 0 : camera);
  }
  function build() {
    const width = art.clientWidth,
      height = art.clientHeight;
    if (!width || !height) return;
    const dpr = min(window.devicePixelRatio || 1, 1.75);
    artWidth = width;
    artHeight = height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    materialCache ??= material(isDark);
    render = (isA ? signal : meridian)(
      context,
      width,
      height,
      matchMedia("(max-width:850px)").matches,
      isDark,
      materialCache,
    );
    paint();
    canvas.hidden = false;
    portrait.hidden = true;
    sync();
  }
  function playing() {
    return ready && visible && !document.hidden && !paused && !reduce.matches && (isA || time < 1880);
  }
  function step(now) {
    frame = null;
    if (!playing()) return;
    if (last !== undefined) time += min(64, now - last);
    last = now;
    paint();
    if (playing()) frame = requestAnimationFrame(step);
  }
  function sync() {
    if (frame != null) cancelAnimationFrame(frame);
    frame = null;
    last = undefined;
    control.hidden = !isA || !ready || reduce.matches;
    if (playing()) frame = requestAnimationFrame(step);
  }
  function position() {
    $("header").classList.toggle("pinned", scrollY > 4);
    camera = clamp(scrollY / Math.max(1, artHeight));
    if (!isA && ready && !playing() && visible && !reduce.matches && !document.hidden) paint();
  }
  function toggleMenu(open) {
    menu.setAttribute("aria-expanded", String(open));
    $("nav").classList.toggle("open", open);
  }
  root.classList.add("js");
  theme.hidden = menu.hidden = false;
  menu.addEventListener("click", () => toggleMenu(menu.getAttribute("aria-expanded") !== "true"));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && $("nav").classList.contains("open")) {
      toggleMenu(false);
      menu.focus();
    }
  });
  document.addEventListener("click", (e) => {
    if (!menu.contains(e.target)) toggleMenu(false);
    // The two sections outside the study continue on the current public page.
    const destination = e.target.closest("nav a");
    if (destination && !$(destination.hash)) {
      e.preventDefault();
      location.assign($(".brand").href + destination.hash);
    }
  });
  theme.addEventListener("click", () => {
    root.dataset.mode = isDark ? "light" : "dark";
    applyTheme();
  });
  dark.addEventListener("change", () => {
    delete root.dataset.mode;
    applyTheme();
  });
  applyTheme();
  control.addEventListener("click", () => {
    paused = !paused;
    const label = paused ? "Play motion" : "Pause motion";
    control.setAttribute("aria-label", label);
    control.setAttribute("aria-pressed", String(paused));
    control.querySelector("span").textContent = label;
    sync();
  });
  reduce.addEventListener("change", () => {
    if (reduce.matches) time = max(time, 2400);
    sync();
    paint();
  });
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("scroll", position, { passive: true });
  if (!context || !window.IntersectionObserver || !window.ResizeObserver) return;
  root.classList.add("drawing");
  new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    sync();
  }).observe(art);
  new IntersectionObserver(
    ([entry], observer) => {
      if (entry.isIntersecting) {
        $("#skills").classList.add("seen");
        observer.disconnect();
      }
    },
    { threshold: 0.17 },
  ).observe($("#skills"));
  new ResizeObserver(() => {
    if (ready && (art.clientWidth !== artWidth || art.clientHeight !== artHeight)) build();
  }).observe(art);
  Promise.all([document.fonts.ready, portrait.decode()])
    .then(() => {
      ready = true;
      if (reduce.matches) time = 2400;
      build();
      position();
    })
    .catch(() => {
      root.classList.remove("drawing");
      portrait.hidden = false;
      canvas.hidden = true;
      ready = false;
      sync();
    });
})();
