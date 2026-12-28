// Each character in the HTML occupies a fixed 12 × 16 cell.
const cell = 12;
const line = 16;
const shades = 12;
const trailDuration = 680;
const radius = 175;
const symbols = "01A2BC3D4E5F6789$#%&";
const font = '800 20px "JetBrains Mono"';

const reduced = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");

// Only the decorative overlay changes. Keep the actual heading readable and selectable.
function reveal(element, duration) {
  const text = element.textContent;
  const start = performance.now();
  function step() {
    const progress = (performance.now() - start) / duration;
    if (progress >= 1 || reduced.matches || document.hidden) {
      delete element.dataset.decode;
      return;
    }
    element.dataset.decode = text.replace(/[a-z]/gi, (letter, i) =>
      i < progress * text.length ? letter : symbols[Math.floor(Math.random() * symbols.length)],
    );
    setTimeout(step, 50);
  }
  step();
}

// Cache all glyphs in the current palette, including the violet highlight.
function makeAtlas(chars, style) {
  const atlas = new OffscreenCanvas(chars.length * cell, (shades + 1) * line);
  const ctx = atlas.getContext("2d");
  if (!ctx) return null;
  ctx.font = font;
  const ink = ctx.createLinearGradient(0, line / 2, 0, atlas.height - line / 2);
  ink.addColorStop(0, style.getPropertyValue("--pulse"));
  ink.addColorStop(0.25, style.getPropertyValue("--accent"));
  ink.addColorStop(1, style.getPropertyValue("--art"));
  ctx.fillStyle = ctx.strokeStyle = ink;
  for (let y = 0; y < atlas.height; y += line) {
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], i * cell, y + 15);
      ctx.strokeText(chars[i], i * cell, y + 15);
    }
  }
  return atlas.transferToImageBitmap();
}

function makePortrait(canvas, source) {
  const chars = [...new Set(symbols + source.replace(/\s/g, ""))];
  const cells = [];
  source.split("\n").forEach((row, j) => {
    // Short runs decode from left to right on independent clocks.
    let end = 0, period, offset;
    for (let i = 0; i < row.length; i++) {
      if (row[i] === " ") continue;
      if (i >= end) {
        end = i + 3 + Math.floor(Math.random() * 6);
        period = 4200 + Math.random() * 3600;
        offset = Math.random() * period;
      }
      const x = i * cell, y = j * line;
      const depth = (x / canvas.width - (0.28 * y) / canvas.height - 0.13) * 3.2;
      cells.push({
        x, y,
        glyph: chars.indexOf(row[i]),
        seed: Math.floor(Math.random() * symbols.length),
        sparse: ".,':-".includes(row[i]),
        shade: 3 + Math.round(9 * Math.max(0, Math.min(1, depth))),
        period,
        offset: offset + (end - i) * 60,
        hit: -Infinity, gain: 0,
      });
    }
  });
  return { cells, chars };
}

async function startPortrait() {
  const root = document.querySelector(".portrait");
  const canvas = root.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx || !window.OffscreenCanvas || !window.IntersectionObserver) return;
  if (!(await document.fonts.load(font).catch(() => [])).length) return;
  const { cells, chars } = makePortrait(canvas, root.querySelector("pre").textContent);
  const style = getComputedStyle(root);
  let atlas, frame, lastDraw = 0, visible = false;

  function draw(now, still = false) {
    for (const p of cells) {
      if (still) p.hit = -Infinity;
      const age = (now + p.offset) % p.period;
      const elapsed = now - p.hit;
      const trail = Math.max(0, p.gain - Math.abs(elapsed) / (elapsed < 0 ? 180 : trailDuration));
      const pulse = still || age >= 950 ? 0 : Math.sin((age * Math.PI) / 950);
      const light = Math.max(trail, pulse * 0.62);
      const decode = light > 0.25 && (!p.sparse || trail > 0);
      const glyph = decode ? (p.seed + Math.floor((trail ? now : age) / 110)) % symbols.length : p.glyph;
      const tone = Math.round(p.shade * (1 - light));
      // Most cells are unchanged. Only replace tiles whose appearance changed.
      const tile = tone * chars.length + glyph;
      if (!still && tile === p.tile) continue;
      p.tile = tile;
      ctx.clearRect(p.x, p.y, cell, line);
      ctx.drawImage(atlas, glyph * cell, tone * line, cell, line, p.x, p.y, cell, line);
    }
  }

  function tick(now) {
    if (now - lastDraw >= 50) {
      draw(now);
      lastDraw = now;
    }
    frame = requestAnimationFrame(tick);
  }

  function sync() {
    cancelAnimationFrame(frame);
    if (!atlas || !visible || document.hidden || reduced.matches) return;
    frame = requestAnimationFrame(tick);
  }

  function reset() {
    atlas?.close();
    atlas = makeAtlas(chars, style);
    canvas.hidden = !atlas;
    if (atlas) draw(performance.now(), true);
    sync();
  }

  function trace(event) {
    if (reduced.matches) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) * canvas.width) / rect.width;
    const y = ((event.clientY - rect.top) * canvas.height) / rect.height;
    const now = performance.now();
    for (const p of cells) {
      // Cells are in row order. Only scan the vertical band around the pointer.
      if (p.y < y - radius) continue;
      if (p.y > y + radius) break;
      const d = ((p.x - x) ** 2 + (p.y - y) ** 2) / radius ** 2;
      if (d < 1 && (d < 1 - p.gain || now - p.hit > 100)) {
        p.hit = now + d * 220;
        p.gain = 1 - d;
      }
    }
  }

  reset();
  new IntersectionObserver((entries) => {
    visible = entries.at(-1).isIntersecting;
    sync();
  }).observe(root);
  document.addEventListener("visibilitychange", sync);
  reduced.addEventListener("change", reset);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", reset);
  canvas.addEventListener("pointermove", trace, { passive: true });
  canvas.addEventListener("pointerdown", trace, { passive: true });
}

reveal(document.querySelector("h1"), 560);
reveal(document.querySelector(".role"), 820);
startPortrait();
