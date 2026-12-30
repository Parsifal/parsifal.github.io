"use strict";

const root = document.documentElement;
const button = document.querySelector(".motion");
const portrait = document.querySelector(".portrait");
const image = portrait.querySelector("img");
const reduced = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active), print");
const dark = matchMedia("(prefers-color-scheme: dark)");
const symbols = "01{}[]()<>/+=;:constvarletxy";
let paused = false;

// Reveal each line in place. Neither the text nodes nor the size of a link ever change.
function decodeOnce() {
  if (!CSS.supports("background-clip", "text")) return;
  const active = new Set();
  const range = new Range();
  let timer;

  function shuffle() {
    for (const strip of active) {
      strip.element.dataset.code = strip.lines.map(length => {
        let text = "";
        for (let i = 0; i < length; i++) text += symbols[Math.floor(Math.random() * symbols.length)];
        return text;
      }).join("\n");
    }
  }

  function finish(strip) {
    strip.parent.classList.remove("decoding");
    strip.element.remove();
    active.delete(strip);
    if (!active.size) clearInterval(timer);
  }

  function reveal(entries) {
    const entering = [];
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      once.unobserve(target);
      if (paused || reduced.matches || document.hidden || target.closest(":focus")) continue;
      range.selectNodeContents(target);
      const style = getComputedStyle(target);
      const step = parseFloat(style.fontSize) * .6 + (parseFloat(style.letterSpacing) || 0);
      const lines = [...range.getClientRects()].map(rect => Math.round(rect.width / step));
      const element = document.createElement("span");
      element.className = "cipher";
      element.setAttribute("aria-hidden", "true");
      entering.push({ parent: target, element, lines });
    }
    if (!entering.length) return;
    if (!active.size) timer = setInterval(shuffle, 90);
    for (const strip of entering) {
      active.add(strip);
      strip.element.onanimationend = strip.element.onanimationcancel = () => finish(strip);
      strip.parent.append(strip.element);
      strip.parent.classList.add("decoding");
    }
    shuffle();
  }

  // Start immediately. If the script arrived late, leave already readable text alone.
  const once = new IntersectionObserver(reveal);
  const initial = [];
  const [paint] = performance.getEntriesByName("first-contentful-paint");
  const late = paint && performance.now() - paint.startTime > 150;
  for (const target of document.querySelectorAll("[data-type]")) {
    const rect = target.getBoundingClientRect();
    if (rect.top >= innerHeight || rect.bottom <= 0) once.observe(target);
    else if (!late) initial.push({ target, isIntersecting: true });
  }
  reveal(initial);

  function stop() {
    active.forEach(finish);
  }
  let width = innerWidth;
  window.addEventListener("resize", () => {
    if (innerWidth !== width) stop();
    width = innerWidth;
  });
  document.addEventListener("focusin", stop);
  document.addEventListener("pointerdown", event => {
    if (event.pointerType !== "touch" || event.target.closest("button, a")) stop();
  });
  document.addEventListener("visibilitychange", stop);
  button.addEventListener("click", stop);
  reduced.addEventListener("change", stop);
}

// The WebPs share a 144 × 96 grid. Read one alpha sample per character, never per frame.
const dx = 8, dy = 12, hues = 12;
function portraitCells() {
  const sample = document.createElement("canvas");
  sample.width = image.naturalWidth / dx;
  sample.height = image.naturalHeight / dy;
  const ctx = sample.getContext("2d");
  if (!ctx) return [];
  const { width, height } = sample;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, width, height);
  let pixels;
  try {
    pixels = ctx.getImageData(0, 0, width, height).data;
  } catch (error) {
    if (error.name === "SecurityError") return [];
    throw error;
  }
  const cells = [];
  for (let row = 0; row < height; row++) {
    let end = 0, period, offset;
    for (let col = 0; col < width; col++) {
      const alpha = pixels[(row * width + col) * 4 + 3];
      if (alpha < 10) continue;
      // Short, independent runs keep the silhouette still and avoid a synchronized reset.
      if (col >= end) {
        end = col + 3 + Math.floor(Math.random() * 6);
        period = 3000 + Math.random() * 3800;
        offset = Math.random() * period;
      }
      const hue = Math.min(1, Math.max(0, (col / width - .12) * 1.05 + row / height * .23));
      cells.push({
        x: col * dx, y: row * dy, power: Math.min(1, alpha / 65),
        hue: Math.round(hue * (hues - 1)) * dy, seed: (col + 7 * row) % symbols.length,
        period, offset: offset + (end - col) * 58, hit: -Infinity, opacity: 0,
      });
    }
  }
  return cells;
}

function glyphs() {
  const sheet = document.createElement("canvas");
  sheet.width = symbols.length * dx;
  sheet.height = dy * hues;
  const ctx = sheet.getContext("2d");
  if (!ctx) return;
  function gradient(left, middle, right) {
    const ink = ctx.createLinearGradient(0, 0, 0, sheet.height);
    ink.addColorStop(0, left);
    ink.addColorStop(.5, middle);
    ink.addColorStop(1, right);
    return ink;
  }
  ctx.fillStyle = dark.matches ? gradient("#18415b", "#392763", "#502444") : gradient("#bdefff", "#dfd4ff", "#ffdaee");
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.fillStyle = dark.matches ? gradient("#bcffff", "#f3eaff", "#ffdbf1") : gradient("#004f75", "#38127f", "#88104d");
  ctx.font = '800 13.33px "JetBrains Mono", monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let row = 0; row < hues; row++) {
    [...symbols].forEach((char, col) => ctx.fillText(char, (col + .5) * dx, (row + .5) * dy, dx));
  }
  return sheet;
}

function animatePortrait() {
  const layer = document.createElement("canvas");
  layer.setAttribute("aria-hidden", "true");
  layer.hidden = true;
  const ctx = layer.getContext("2d");
  if (!ctx) return;
  portrait.append(layer);

  let cells, sheet, visible = false, frame = null;
  let time = 0, last = null, pointer, pointerUntil = 0;

  function tick(now) {
    frame = requestAnimationFrame(tick);
    // Gentle background updates need fewer frames than a live pointer trail.
    if (last !== null && time >= pointerUntil && !pointer && now - last < 32) return;
    time += last === null ? 0 : now - last;
    last = now;
    if (pointer) pointerUntil = time + 850;
    for (const cell of cells) {
      const { x, y } = cell;
      if (pointer) {
        const distance = Math.hypot(x - pointer.x, y - pointer.y) / 185;
        if (distance < 1 && time - cell.hit >= 700) {
          cell.hit = time + distance * 135;
          cell.intensity = 1 - distance * distance;
        }
      }
      const age = (time + cell.offset) % cell.period;
      const wave = age < 960 ? Math.sin(age * Math.PI / 960) * .78 : 0;
      const trail = time - cell.hit;
      if (trail >= 700 && !wave && !cell.opacity) continue;
      const glow = trail >= 0 && trail < 700 ? cell.intensity * Math.min(trail / 80, (700 - trail) / 620) : 0;
      const amount = Math.max(wave * cell.power, glow);
      const opacity = Math.round(24 * amount * amount * (3 - 2 * amount));
      const glyph = (cell.seed + Math.floor((glow > wave * cell.power ? trail : age) / 125)) % symbols.length;
      if (opacity === cell.opacity && (!opacity || glyph === cell.glyph)) continue;
      cell.opacity = opacity;
      cell.glyph = glyph;
      ctx.clearRect(x, y, dx, dy);
      if (!opacity) continue;
      ctx.globalAlpha = opacity / 24;
      ctx.drawImage(sheet, glyph * dx, cell.hue, dx, dy, x, y, dx, dy);
    }
    pointer = null;
  }

  function sync() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = last = null;
    pointer = null;
    layer.hidden = reduced.matches || !cells?.length || !sheet;
    if (paused || reduced.matches || !visible || document.hidden || !image.complete || !image.naturalWidth) return;
    if (!cells) {
      layer.width = image.naturalWidth;
      layer.height = image.naturalHeight;
      cells = portraitCells();
      sheet = glyphs();
      layer.hidden = !cells.length || !sheet;
    }
    if (!layer.hidden) frame = requestAnimationFrame(tick);
  }

  let lastX, lastY;
  image.addEventListener("pointermove", event => {
    if (event.pointerType !== "mouse" || frame === null) return;
    if (event.clientX === lastX && event.clientY === lastY) return;
    lastX = event.clientX;
    lastY = event.clientY;
    const rect = image.getBoundingClientRect();
    pointer = {
      x: (lastX - rect.left) * layer.width / rect.width,
      y: (lastY - rect.top) * layer.height / rect.height,
    };
  }, { passive: true });
  image.addEventListener("load", () => {
    cells = null;
    sync();
  });
  document.addEventListener("visibilitychange", sync);
  button.addEventListener("click", sync);
  reduced.addEventListener("change", sync);
  new IntersectionObserver(entries => {
    visible = entries.at(-1).isIntersecting;
    root.classList.toggle("running", visible);
    sync();
  }).observe(image);
}

if ("IntersectionObserver" in window) {
  button.hidden = reduced.matches;
  reduced.addEventListener("change", () => { button.hidden = reduced.matches; });
  button.addEventListener("click", () => {
    paused = !paused;
    root.classList.toggle("paused", paused);
    button.title = paused ? "Resume animation" : "Pause animation";
    button.setAttribute("aria-label", button.title);
  });
  decodeOnce();
  animatePortrait();
}
