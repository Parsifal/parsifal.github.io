// Each character in the HTML occupies a fixed 12 × 16 cell.
const cell = 12;
const line = 16;
const shades = 12;
const trailDuration = 680;
const radius = 175;
const symbols = "01A2BC3D4E5F6789$#%&{}<>/+=*";
const font = '800 20px "JetBrains Mono"';

const reduced = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");

function randomGlyph(pool = symbols) {
  return pool[Math.floor(Math.random() * pool.length)];
}

// Mask only unresolved letters. The browser still lays out, selects and reads the original text.
function startDecoding() {
  if (!CSS.highlights || !window.IntersectionObserver || !getComputedStyle(document.body).getPropertyValue("--blue")) return;
  const mask = new Highlight();
  CSS.highlights.set("decode", mask);
  const active = new Map();
  let timer;

  function prepare(element) {
    const box = element.getBoundingClientRect();
    const chars = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.parentElement.closest(".detail, svg, .profiles")) continue;
      const size = parseFloat(getComputedStyle(node.parentElement).fontSize);
      for (const { index } of node.data.matchAll(/\S/g)) {
        const range = new Range();
        range.setStart(node, index);
        range.setEnd(node, index + 1);
        const { x, y, width, height } = range.getBoundingClientRect();
        if (width) chars.push({ range, size, width, x: x - box.x + width / 2, y: y - box.y + height / 2 });
      }
    }
    // Each social icon resolves from a single glyph.
    if (element.matches(".profiles a")) chars.push({ size: 24, width: 24, x: box.width / 2, y: box.height / 2 });
    if (!chars.length) return;

    const canvas = document.createElement("canvas");
    const scale = Math.min(devicePixelRatio, 2);
    canvas.hidden = true;
    canvas.ariaHidden = "true";
    canvas.width = Math.ceil(box.width * scale);
    canvas.height = Math.ceil(box.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(scale, scale);
    ctx.textAlign = "center";
    const style = getComputedStyle(element);
    const ink = ctx.createLinearGradient(0, 0, Math.max(...chars.map((c) => c.x)), 0);
    for (const [stop, color] of [[0, "--blue"], [0.52, "--accent"], [1, "--rose"]])
      ink.addColorStop(stop, style.getPropertyValue(color));
    ctx.fillStyle = element.matches(".download") ? style.color : ink;
    const duration = element.matches("h1, .role") ? 630 : Math.min(440, 220 + chars.length * 5);
    const start = performance.now() + Math.max(0, Math.min(150, box.top * 0.19));
    // Left-to-right sweep, with a little jitter so nearby letters settle out of order.
    chars.forEach((c, i) => {
      c.end = start + duration * (0.14 + 0.7 * i / chars.length + Math.random() * 0.16);
    });
    return { element, canvas, ctx, chars, box };
  }

  function finish(element) {
    const job = active.get(element);
    if (!job) return;
    for (const c of job.chars) if (c.range) mask.delete(c.range);
    job.canvas.remove();
    delete element.dataset.decode;
    active.delete(element);
  }

  function draw() {
    const now = performance.now();
    for (const { element, ctx, chars, box } of active.values()) {
      ctx.clearRect(0, 0, box.width, box.height);
      let size;
      for (let i = chars.length - 1; i >= 0; i--) {
        const c = chars[i];
        if (now >= c.end) {
          if (c.range) mask.delete(c.range);
          chars.splice(i, 1);
          continue;
        }
        if (size !== c.size) {
          size = c.size;
          ctx.font = `600 ${size}px "JetBrains Mono", monospace`;
        }
        ctx.globalAlpha = 0.45 + 0.55 * Math.max(0, 1 - (c.end - now) / 180);
        ctx.fillText(randomGlyph(c.width < size * 0.4 ? "|!:/1" : symbols), c.x, c.y + size * 0.36, c.width);
      }
      if (!chars.length) finish(element);
    }
    timer = active.size ? setTimeout(draw, 45) : 0;
  }

  const observer = new IntersectionObserver((entries) => {
    if (reduced.matches || document.hidden) return;
    const entering = [];
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) finish(target);
      else if (!active.has(target) && !target.matches(":focus-visible")) entering.push(target);
    }
    // Measure the whole batch before writing to the DOM.
    for (const job of entering.map(prepare)) {
      if (!job) continue;
      for (const c of job.chars) if (c.range) mask.add(c.range);
      job.element.dataset.decode = "";
      job.element.append(job.canvas);
      active.set(job.element, job);
    }
    if (entering.length && !timer) draw();
  });
  document.querySelectorAll("header a, .status > span, h1, p, address a, h2, h3, dt, dd").forEach((element) => {
    if (!element.closest(".detail")) observer.observe(element);
  });
  function stop() {
    clearTimeout(timer);
    timer = 0;
    for (const element of active.keys()) finish(element);
  }
  for (const event of ["visibilitychange", "pointerdown", "focusin", "beforeprint", "resize"])
    window.addEventListener(event, stop);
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
