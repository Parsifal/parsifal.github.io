// Each character in the HTML occupies a fixed 12 × 16 cell.
const cell = 12;
const line = 16;
const shades = 12;
const trailDuration = 680;
const radius = 175;
const symbols = "01A2BC3D4E5F6789$#%&{}<>/+=*";
const font = '800 20px "JetBrains Mono"';

const reduced = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");

function randomGlyph() {
  return symbols[Math.floor(Math.random() * symbols.length)];
}

// Cover each rendered line with a strip of symbols. The browser reveals the real
// text underneath, keeping its font, wrapping, selection and accessible name.
function startDecoding() {
  if (!window.IntersectionObserver || !CSS.supports("mask-image", "linear-gradient(black, transparent)") ||
      !getComputedStyle(document.body).getPropertyValue("--blue")) return;
  const active = new Map();
  let timer;

  function prepare(element) {
    const box = element.getBoundingClientRect();
    const lines = [];
    const range = new Range();
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.data.trim() || node.parentElement.closest(".detail, svg, .profiles")) continue;
      range.selectNodeContents(node);
      const size = parseFloat(getComputedStyle(node.parentElement).fontSize);
      for (const rect of range.getClientRects()) {
        if (!rect.width) continue;
        // Inline markup can split a single line into adjacent text runs.
        const previous = lines.at(-1)?.rect;
        if (previous && previous.y === rect.y && previous.right === rect.x) previous.width += rect.width;
        else lines.push({ rect, size });
      }
    }
    if (element.matches(".profiles a")) lines.push({ rect: box, size: 24, icon: true });
    const delay = Math.max(0, Math.min(240, box.top * 0.3));
    const text = lines.length === 1 ? element.innerText.trim().replace(/\s+/g, " ") : "";
    return new Map(lines.map(({ rect, size, icon }, i) => {
      const strip = document.createElement("span");
      strip.hidden = true;
      strip.ariaHidden = "true";
      strip.className = "decode";
      const count = icon ? 1 : Math.max(1, Math.round(rect.width / (size * 0.6)));
      // Retain word breaks where the original text fits the monospace grid.
      const pattern = text && Math.abs(text.length - count) <= 1 ? text : "*".repeat(count);
      const duration = element.matches("h1, .role") ? 1650 : Math.min(1450, 950 + pattern.length * 10);
      const style = strip.style;
      style.left = rect.x - box.x - element.clientLeft + "px";
      style.top = rect.y - box.y - element.clientTop + "px";
      style.width = rect.width + "px";
      style.height = rect.height + "px";
      style.fontSize = size + "px";
      if (!icon) style.letterSpacing = rect.width / pattern.length - size * 0.6 + "px";
      style.animationDelay = delay + i * 115 + "ms";
      style.animationDuration = duration + "ms";
      return [strip, pattern];
    }));
  }

  function shuffle(pattern, strip) {
    strip.dataset.glyphs = pattern.replace(/\S/g, randomGlyph);
  }

  function finish(element) {
    const lines = active.get(element);
    if (!lines) return;
    for (const strip of lines.keys()) strip.remove();
    delete element.dataset.decode;
    active.delete(element);
    if (!active.size) {
      clearInterval(timer);
      timer = 0;
    }
  }

  const observer = new IntersectionObserver((entries) => {
    if (reduced.matches || document.hidden) return;
    const entering = new Map();
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) {
        entering.delete(target);
        finish(target);
      } else if (!active.has(target) && !target.matches(":focus-visible")) {
        entering.set(target, prepare(target));
      }
    }
    for (const [element, lines] of entering) {
      if (!lines.size) continue;
      active.set(element, lines);
      element.dataset.decode = "";
      lines.forEach(shuffle);
      for (const strip of lines.keys()) {
        function remove() {
          strip.remove();
          lines.delete(strip);
          if (!lines.size && active.get(element) === lines) finish(element);
        }
        strip.addEventListener("animationend", remove);
        strip.addEventListener("animationcancel", remove);
        element.append(strip);
      }
    }
    // Start the clock after the initial layout and paint, even on a busy first frame.
    if (entering.size) requestAnimationFrame(() => {
      for (const [element, lines] of entering) {
        if (active.get(element) === lines) element.dataset.decode = "running";
      }
    });
    if (active.size && !timer) timer = setInterval(() => {
      for (const lines of active.values()) lines.forEach(shuffle);
    }, 120);
  });
  document.querySelectorAll("header a, .status > span, h1, p, address a, h2, h3, dt, dd").forEach((element) => {
    if (!element.closest(".detail")) observer.observe(element);
  });

  function stop() {
    for (const element of active.keys()) finish(element);
  }
  // The iOS toolbar changes viewport height during a scroll without reflowing the text.
  let width = innerWidth;
  window.addEventListener("resize", () => {
    if (innerWidth !== width) stop();
    width = innerWidth;
  });
  for (const event of ["visibilitychange", "focusin", "beforeprint", "pagehide"])
    window.addEventListener(event, stop);
  window.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch") stop();
  });
  reduced.addEventListener("change", stop);
}

// Short-lived echoes in empty space only. The portrait has its own pointer response.
function startTrail() {
  let time = 0, x = 0, y = 0;
  window.addEventListener("pointermove", (event) => {
    if (reduced.matches || event.pointerType !== "mouse" || event.buttons || event.timeStamp - time < 55) return;
    if (Math.hypot(event.clientX - x, event.clientY - y) < 24) return;
    if (event.target.closest("a, header, .portrait, .status, h1, h2, h3, p, dt, dd")) return;
    time = event.timeStamp;
    x = event.clientX;
    y = event.clientY;
    const echo = document.createElement("i");
    echo.hidden = true;
    echo.ariaHidden = "true";
    echo.className = "echo";
    echo.dataset.glyph = randomGlyph();
    echo.style.transform = `translate(${x}px, ${y}px)`;
    document.body.append(echo);
    setTimeout(() => echo.remove(), 420);
  }, { passive: true });
}

// Cache all glyphs in the current palette, including the violet highlight.
function makeAtlas(chars, style) {
  const atlas = new OffscreenCanvas(chars.length * cell, (shades + 1) * line);
  const ctx = atlas.getContext("2d");
  if (!ctx) return null;
  ctx.font = font;
  const ink = ctx.createLinearGradient(0, line / 2, 0, atlas.height - line / 2);
  ink.addColorStop(0.16, style.getPropertyValue("--pulse"));
  ink.addColorStop(0.25, style.getPropertyValue("--blue"));
  ink.addColorStop(0.48, style.getPropertyValue("--accent"));
  ink.addColorStop(0.68, style.getPropertyValue("--rose"));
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

startPortrait();
document.fonts.ready.then(startDecoding);
startTrail();
