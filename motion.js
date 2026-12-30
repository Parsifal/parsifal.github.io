"use strict";

const root = document.documentElement;
const portrait = document.querySelector(".portrait");
const image = portrait.querySelector("img");
const reduced = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active), print");
const dark = matchMedia("(prefers-color-scheme: dark)");
const symbols = "01{}[]()<>/+=;:constvarletxy";

// Reveal each line in place. Neither the text nodes nor the size of a link ever change.
function decodeOnce() {
  if (reduced.matches || !CSS.supports("background-clip", "text")) return;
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
      if (reduced.matches || document.hidden || target.closest(":focus")) continue;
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
    if (event.pointerType !== "touch" || event.target.closest("a")) stop();
  });
  document.addEventListener("visibilitychange", stop);
  reduced.addEventListener("change", stop);
}

// The WebPs share a 144 × 96 grid. Read one alpha sample per character, never per frame.
const dx = 8, dy = 12, hues = 12;
const code = "const {x,y} = cell; ctx.clearRect(x,y,dx,dy); const age = time - cell.start; ";
function portraitCells(time) {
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
        hue: Math.round(hue * (hues - 1)) * dy, seed: col + 17 * row,
        period, start: time - (offset + (end - col) * 58) % period,
        energy: 0, glow: 0, opacity: 0, glyph: 0,
      });
    }
  }
  return cells;
}

function glyphs() {
  const sheet = document.createElement("canvas");
  sheet.width = code.length * dx;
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
  ctx.fillStyle = dark.matches ? gradient("#102d3c", "#241c40", "#3d1c32") : gradient("#d5f5ff", "#e9e1ff", "#ffe0f1");
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.fillStyle = dark.matches ? gradient("#9af9ff", "#ebdeff", "#ffbce5") : gradient("#004f75", "#38127f", "#88104d");
  ctx.font = '800 13.33px "JetBrains Mono", monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let row = 0; row < hues; row++) {
    for (let col = 0; col < code.length; col++) {
      ctx.fillText(code[col], (col + .5) * dx, (row + .5) * dy, dx);
    }
  }
  return sheet;
}

// Sweep a soft brush over the whole segment between frames, including quick reversals.
function illuminate(cells, from, to) {
  const vx = to.x - from.x, vy = to.y - from.y;
  const length2 = vx * vx + vy * vy;
  const radius = 174;
  for (const cell of cells) {
    const x = cell.x + dx / 2 - from.x, y = cell.y + dy / 2 - from.y;
    const t = length2 ? Math.min(1, Math.max(0, (x * vx + y * vy) / length2)) : 0;
    const distance2 = (x - vx * t) ** 2 + (y - vy * t) ** 2;
    if (distance2 >= radius * radius) continue;
    const strength = 1 - distance2 / (radius * radius);
    cell.energy = Math.max(cell.energy, strength * strength);
  }
}

function animatePortrait() {
  const layer = document.createElement("canvas");
  layer.setAttribute("aria-hidden", "true");
  const ctx = layer.getContext("2d");
  if (!ctx) return;
  layer.hidden = true;
  portrait.append(layer);

  let cells, sheet, visible = false, frame = null;
  let time = 0, last = null, ambientFrame = -Infinity;
  let pointer, previous, moved = -Infinity;

  function tick(now) {
    frame = requestAnimationFrame(tick);
    const delta = last === null ? 0 : Math.min(80, now - last);
    if (last !== null && delta < 32 && !pointer && time - moved > 600) return;
    time += delta;
    last = now;

    if (pointer) {
      const rect = image.getBoundingClientRect();
      const tip = {
        x: (pointer.clientX - rect.left) * layer.width / rect.width,
        y: (pointer.clientY - rect.top) * layer.height / rect.height,
      };
      illuminate(cells, previous && time - moved < 100 ? previous : tip, tip);
      previous = tip;
      moved = time;
      pointer = null;
    }

    // Only the trail needs the display's full refresh rate.
    const ambientDue = time - ambientFrame >= 32;
    if (ambientDue) ambientFrame = time;
    const rise = 1 - Math.exp(-delta / 32);
    const decay = Math.exp(-delta / 145);
    for (const cell of cells) {
      if (!cell.energy && (!ambientDue || (time < cell.start && !cell.opacity))) continue;
      if (time >= cell.start + 960) cell.start += cell.period;
      const age = time - cell.start;
      const ambient = age >= 0 ? Math.sin(age * Math.PI / 960) * cell.power * .78 : 0;
      if (cell.energy) {
        cell.glow += (cell.energy - cell.glow) * rise;
        cell.energy *= decay;
        if (cell.glow < .01 && cell.energy < .01) cell.energy = cell.glow = 0;
      }
      const amount = ambient + (1 - ambient) * Math.min(1, cell.glow * 1.42);
      const opacity = Math.round(20 * amount * amount * (3 - 2 * amount));
      const glyph = (cell.seed + Math.floor((time + cell.y * 2) / 145)) % code.length;
      if (opacity === cell.opacity && (!opacity || glyph === cell.glyph)) continue;
      cell.opacity = opacity;
      cell.glyph = glyph;
      const { x, y } = cell;
      ctx.clearRect(x, y, dx, dy);
      if (!opacity) continue;
      ctx.globalAlpha = opacity / 20;
      ctx.drawImage(sheet, glyph * dx, cell.hue, dx, dy, x, y, dx, dy);
    }
  }

  function sync() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = last = pointer = previous = null;
    const running = visible && !reduced.matches && !document.hidden;
    root.classList.toggle("running", running);
    layer.hidden = !running || !image.complete || !image.naturalWidth;
    if (layer.hidden) return;
    if (!cells) {
      layer.width = image.naturalWidth;
      layer.height = image.naturalHeight;
      cells = portraitCells(time);
      sheet = cells.length && glyphs();
    }
    layer.hidden = !sheet;
    if (sheet) frame = requestAnimationFrame(tick);
  }

  image.addEventListener("pointermove", event => {
    if (frame !== null && event.pointerType === "mouse") pointer = event;
  });
  image.addEventListener("pointerleave", () => { pointer = previous = null; });
  image.addEventListener("load", () => {
    cells = null;
    sync();
  });
  document.addEventListener("visibilitychange", sync);
  reduced.addEventListener("change", sync);
  new IntersectionObserver(entries => {
    visible = entries.at(-1).isIntersecting;
    sync();
  }).observe(image);
}

if ("IntersectionObserver" in window) {
  decodeOnce();
  animatePortrait();
}
