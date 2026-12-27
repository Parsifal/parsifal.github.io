// One character in the HTML maps to a 12 × 16 cell on the drawing surface.
const cell = 12;
const line = 16;
const shades = 12;
const symbols = "01{}[]/+=$#%";
const font = '800 20px "JetBrains Mono"';

function clamp(value) {
  return Math.max(0, Math.min(1, value));
}

// Rasterise each glyph once. Moving a cell only needs a small bitmap copy.
function makeAtlas(chars, style) {
  const atlas = new OffscreenCanvas(chars.length * cell, (shades + 1) * line);
  const ctx = atlas.getContext("2d");
  if (!ctx) return null;
  ctx.font = font;
  const ink = ctx.createLinearGradient(0, line / 2, 0, atlas.height - line / 2);
  ink.addColorStop(0, style.getPropertyValue("--accent"));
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
  const cells = [];
  const chars = [...new Set(symbols + source.replace(/\s/g, ""))];
  source.split("\n").forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i] === " ") continue;
      const x = i * cell, y = j * line;
      const u = x / canvas.width, v = y / canvas.height;
      const seed = Math.random();
      cells.push({
        x, y, seed, glyph: chars.indexOf(row[i]),
        shade: shades * clamp((u - 0.28 * v - 0.13) * 3.2),
        delay: (1 - u + v) / 2 + 0.08 * seed,
        // The brim and glasses stay sharp. The shoulder and hair trail off to the left.
        drift: Math.min(i * 0.8, 0.4 + 15 * clamp(0.89 - u + v * 0.68) ** 4) * seed ** 2
      });
    }
  });
  return { cells, chars };
}

async function startPortrait() {
  const root = document.querySelector(".portrait");
  const canvas = root.querySelector("canvas");
  const button = root.querySelector("button");
  const ctx = canvas.getContext("2d");
  if (!ctx || !window.OffscreenCanvas || !window.IntersectionObserver) return;
  if (!(await document.fonts.load(font).catch(() => [])).length) return;
  const { cells, chars } = makePortrait(canvas, root.querySelector("pre").textContent);
  const reduced = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const style = getComputedStyle(root);
  let atlas = makeAtlas(chars, style);
  let visible = false;
  let frame, timer;

  function draw(front = 2) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of cells) {
      const pulse = Math.max(0, 1 - Math.abs(front - p.delay) * 6);
      const energy = pulse * pulse * (3 - 2 * pulse);
      const glyph = energy > p.seed * 1.32
        ? Math.floor((p.seed * 43 + front * 23) % symbols.length)
        : p.glyph;
      const shift = p.drift * energy;
      const tone = Math.round(p.shade * (1 - pulse));
      ctx.drawImage(atlas, glyph * cell, tone * line, cell, line,
        Math.round(p.x - shift * cell), Math.round(p.y + shift * (p.seed - 0.92) * line), cell, line);
    }
  }

  // A short sweep followed by a still interval with no frames scheduled.
  function sweep() {
    const start = performance.now();
    let last = -Infinity;
    function tick(now) {
      const front = (now - start) / 2900;
      if (front >= 1.2) {
        draw();
        timer = setTimeout(sweep, 4500);
        return;
      }
      if (now - last >= 40) {
        draw(front);
        last = now;
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }

  function syncPlayback() {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    if (visible && !document.hidden && !button.hidden && !button.hasAttribute("data-paused")) sweep();
  }

  function reset() {
    canvas.hidden = !atlas;
    button.hidden = !atlas || reduced.matches;
    if (atlas) draw();
    syncPlayback();
  }

  reset();
  button.addEventListener("click", () => {
    const paused = button.toggleAttribute("data-paused");
    button.setAttribute("aria-label", paused ? "Play portrait animation" : "Pause portrait animation");
    reset();
  });
  new IntersectionObserver(entries => {
    visible = entries.at(-1).isIntersecting;
    syncPlayback();
  }).observe(root);
  document.addEventListener("visibilitychange", syncPlayback);
  reduced.addEventListener("change", reset);
  dark.addEventListener("change", () => {
    atlas?.close();
    atlas = makeAtlas(chars, style);
    reset();
  });
}

startPortrait();
