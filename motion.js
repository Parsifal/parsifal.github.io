"use strict";

const root = document.documentElement;
const portrait = document.querySelector(".portrait");
const image = portrait.querySelector("img");
const field = document.querySelector(".field");
const reduced = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active), print");
const dark = matchMedia("(prefers-color-scheme: dark)");
const symbols = "01{}[]()<>/+=;:abcdefxyz";

// Read actual letter boxes once. Wrapping, selection and accessible text stay native.
function measureLetters(distanceFromFace, overlays) {
  const letters = [];
  for (const target of document.querySelectorAll("[data-type]")) {
    const box = target.getBoundingClientRect();
    const text = target.firstChild;
    if (!box.width || text?.nodeType !== Node.TEXT_NODE) continue;
    const overlay = document.createElement("span");
    overlay.className = "codes";
    overlay.setAttribute("aria-hidden", "true");
    overlays.set(target, overlay);
    const size = parseFloat(getComputedStyle(target).fontSize);
    for (const { index, 0: char } of text.data.matchAll(/\S/gu)) {
      const range = new Range();
      range.setStart(text, index);
      range.setEnd(text, index + char.length);
      const rect = range.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const distance = distanceFromFace(x, y);
      const glyph = document.createElement("span");
      glyph.className = "cipher";
      glyph.style.left = (x - box.left) + "px";
      glyph.style.top = (y - box.top) + "px";
      glyph.style.setProperty("--fit", Math.min(1, rect.width / (size * .6)));
      overlay.append(glyph);
      letters.push({ range, glyph, distance });
    }
  }
  return letters;
}

async function assemble() {
  const events = new AbortController();
  const options = { signal: events.signal };
  const icons = [];
  const overlays = new Map();
  let frame, letters = [];
  function finish() {
    cancelAnimationFrame(frame);
    events.abort();
    CSS.highlights?.delete("pending");
    for (const overlay of overlays.values()) overlay.remove();
    for (const effect of icons) effect.cancel();
    root.classList.add("ready", "assembled");
  }
  const width = innerWidth;
  window.addEventListener("resize", () => { if (innerWidth !== width) finish(); }, options);
  document.addEventListener("focusin", finish, options);
  document.addEventListener("pointerdown", finish, options);
  document.addEventListener("visibilitychange", finish, options);
  reduced.addEventListener("change", finish, options);

  if (reduced.matches || document.hidden || !CSS.highlights) return finish();
  const assets = Promise.all([document.fonts.ready, image.decode().catch(() => {})]);
  await Promise.race([assets, new Promise(resolve => setTimeout(resolve, 450))]);
  // Give Safari a paint opportunity to apply the CSS opening before checking --primed.
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  if (events.signal.aborted) return;

  // A late script must never cover text already revealed by the CSS fallback.
  const name = document.querySelector("h1 [data-type]");
  if (getComputedStyle(name).getPropertyValue("--primed").trim() !== "yes") return finish();
  const face = image.getBoundingClientRect();
  const originX = face.left + face.width * .36;
  const originY = face.top + face.height * .37;
  const distanceFromFace = (x, y) => Math.hypot(x - originX, y - originY);
  letters = measureLetters(distanceFromFace, overlays);
  if (!letters.length) return finish();
  const furthest = Math.max(...letters.map(letter => letter.distance));
  const arrival = distance => 160 + 1050 * distance / furthest;
  for (const icon of document.querySelectorAll(".brand img, svg")) {
    const box = icon.getBoundingClientRect();
    const distance = distanceFromFace(box.left + box.width / 2, box.top + box.height / 2);
    icons.push(icon.animate({ opacity: [.56, 1] }, {
      duration: 320, delay: arrival(distance) - 260, easing: "ease-out", fill: "backwards",
    }));
  }

  // A little variation breaks up the wave. Once resolved, a letter never scrambles again.
  const pending = new Highlight();
  for (const letter of letters) {
    const { range, glyph, distance } = letter;
    letter.lock = arrival(distance) + Math.random() * 210;
    letter.shuffle = 0;
    glyph.style.animationDelay = (letter.lock - 320) + "ms";
    pending.add(range);
  }
  for (const [target, overlay] of overlays) target.prepend(overlay);
  CSS.highlights.set("pending", pending);
  root.classList.add("ready");
  const start = performance.now();
  function draw(now) {
    const elapsed = now - start;
    for (const letter of letters) {
      const { range, glyph } = letter;
      if (elapsed >= letter.lock) {
        if (pending.delete(range)) glyph.remove();
      } else if (elapsed >= letter.shuffle) {
        glyph.dataset.code = symbols[Math.floor(Math.random() * symbols.length)];
        letter.shuffle = elapsed + 65 + Math.random() * 35;
      }
    }
    if (pending.size) frame = requestAnimationFrame(draw);
    else finish();
  }
  draw(start);
}

function followMouse() {
  let frame = null;
  let x = 0, y = 0;
  function move() {
    frame = null;
    field.style.translate = x + "px " + y + "px";
  }
  function reset() {
    cancelAnimationFrame(frame);
    frame = null;
    field.style.removeProperty("translate");
  }
  window.addEventListener("pointermove", event => {
    if (reduced.matches || event.pointerType !== "mouse") return;
    x = 14 * (1 - 2 * event.clientX / innerWidth);
    y = 10 * (1 - 2 * event.clientY / innerHeight);
    if (frame === null) frame = requestAnimationFrame(move);
  }, { passive: true });
  root.addEventListener("pointerleave", reset);
  window.addEventListener("blur", reset);
  reduced.addEventListener("change", reset);
}

// The precomputed 144 × 96 grids avoid reading WebP pixels back from a canvas in Safari.
const dx = 8, dy = 12, hues = 12;
const code = "const {x,y} = cell; ctx.clearRect(x,y,dx,dy); const age = time - cell.start; ";
function portraitCells(time) {
  const grid = dark.matches ? portraitGrids.dark : portraitGrids.light;
  const width = image.naturalWidth / dx;
  const height = grid.length;
  const cells = [];
  for (let row = 0; row < height; row++) {
    let end = 0, period, offset;
    for (let col = 0; col < grid[row].length; col++) {
      const power = parseInt(grid[row][col], 16) / 15;
      if (!power) continue;
      // Short, independent runs keep the silhouette still and avoid a synchronized reset.
      if (col >= end) {
        end = col + 3 + Math.floor(Math.random() * 6);
        period = 3000 + Math.random() * 3800;
        offset = Math.random() * period;
      }
      const hue = Math.min(1, Math.max(0, (col / width - .12) * 1.05 + row / height * .23));
      cells.push({
        x: col * dx, y: row * dy, power,
        hue: Math.round(hue * (hues - 1)) * dy, seed: col + 17 * row,
        period, start: time - (offset + (end - col) * 58) % period,
        energy: 0, glow: 0, opacity: 0, glyph: 0,
      });
    }
  }
  return cells;
}

// Safari can accept draw calls but leave its default canvas backing store blank.
// Use the same readback-friendly context for the glyph source and visible layer.
function portraitContext(canvas) {
  return canvas.getContext("2d", { willReadFrequently: true });
}

const portraitFont = '800 13.33px "JetBrains Mono", monospace';
function glyphs(font) {
  const sheet = document.createElement("canvas");
  sheet.width = code.length * dx;
  sheet.height = dy * hues;
  const ctx = portraitContext(sheet);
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
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let row = 0; row < hues; row++) {
    for (let col = 0; col < code.length; col++) {
      ctx.fillText(code[col], (col + .5) * dx, (row + .5) * dy, dx);
    }
  }
  return sheet;
}

const brushRadius = 174;
// Sweep a soft brush over the whole segment between frames, including quick reversals.
function illuminate(cells, from, to, ring = null) {
  const vx = to.x - from.x, vy = to.y - from.y;
  const length2 = vx * vx + vy * vy;
  for (const cell of cells) {
    const x = cell.x + dx / 2 - from.x, y = cell.y + dy / 2 - from.y;
    const t = length2 ? Math.min(1, Math.max(0, (x * vx + y * vy) / length2)) : 0;
    const distance2 = (x - vx * t) ** 2 + (y - vy * t) ** 2;
    if (distance2 >= brushRadius * brushRadius) continue;
    const strength = ring !== null
      ? Math.max(0, 1 - Math.abs(Math.sqrt(distance2) - ring) / 68) * (1 - (ring / brushRadius) ** 4)
      : 1 - distance2 / (brushRadius * brushRadius);
    cell.energy = Math.max(cell.energy, strength * strength);
  }
}

function animatePortrait() {
  const layer = document.createElement("canvas");
  layer.setAttribute("aria-hidden", "true");
  let ctx;
  layer.hidden = true;
  portrait.append(layer);

  let source, cells, sheet, visible = false, frame = null;
  let time = 0, last = null, ambientFrame = -Infinity;
  let pulse = !reduced.matches;
  let pointer, previous, tap, moved = -Infinity;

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
      tap = pointer.pointerType === "touch" ? tip : null;
      if (!tap) illuminate(cells, previous && time - moved < 100 ? previous : tip, tip);
      previous = tap ? null : tip;
      moved = time;
      pointer = null;
    }

    // Expand after release so the finger never covers the whole response.
    if (tap) {
      const radius = (time - moved) * .6;
      if (radius < brushRadius) illuminate(cells, tap, tap, radius);
      else tap = null;
    }

    // Light the profile once, starting at the glasses and travelling toward its edges.
    if (pulse) {
      for (const cell of cells) {
        const radius = Math.hypot(cell.x - layer.width * .36, cell.y - layer.height * .37);
        const strength = Math.max(0, 1 - Math.abs(radius - time * 1.8) / 180);
        cell.energy = Math.max(cell.energy, strength * cell.power * .46);
      }
      pulse = time < 610;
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
      // Stagger adjacent columns by 16 ms instead of flipping a row at once.
      const glyph = (cell.seed + Math.floor((time + (layer.width - cell.x + cell.y) * 2) / 145)) % code.length;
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
    frame = last = pointer = previous = tap = null;
    const running = visible && !reduced.matches && !document.hidden;
    root.classList.toggle("running", running);
    layer.hidden = !running || !image.complete || !image.naturalWidth || typeof portraitGrids === "undefined";
    if (layer.hidden) return;
    if (source !== image.currentSrc) {
      layer.width = image.naturalWidth;
      layer.height = image.naturalHeight;
      ctx = portraitContext(layer);
      if (!ctx) {
        layer.hidden = true;
        return;
      }
      source = image.currentSrc;
      cells = portraitCells(time);
      // Canvas snapshots the glyphs. Never bake a still-loading web font into the sheet.
      const loaded = document.fonts.check(portraitFont);
      sheet = cells.length && glyphs(loaded ? portraitFont : "800 13.33px monospace");
      if (sheet && !loaded) {
        document.fonts.ready.then(() => {
          if (document.fonts.check(portraitFont)) sheet = glyphs(portraitFont);
        });
      }
    }
    layer.hidden = !sheet;
    if (sheet) frame = requestAnimationFrame(tick);
  }

  image.addEventListener("pointermove", event => {
    if (frame !== null && event.pointerType === "mouse") pointer = event;
  });
  image.addEventListener("pointerup", event => {
    if (frame !== null && event.pointerType === "touch" && event.isPrimary) pointer = event;
  });
  image.addEventListener("pointerleave", event => {
    // Touch leaves immediately after release, before the next animation frame.
    if (event.pointerType === "mouse") pointer = previous = null;
  });
  // The observer can see a complete image before its load event is delivered.
  // Only a different picture (e.g. a theme change) needs a new grid.
  image.addEventListener("load", () => {
    if (frame === null || source !== image.currentSrc) sync();
  });
  // Only the portrait needs the grid. The text and background can start without it.
  if (typeof portraitGrids === "undefined") {
    document.getElementById("portrait-grid").addEventListener("load", sync, { once: true });
  }
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("pageshow", event => { if (event.persisted) sync(); });
  reduced.addEventListener("change", sync);
  new IntersectionObserver(entries => {
    visible = entries.at(-1).isIntersecting;
    sync();
  }).observe(image);
}

if ("IntersectionObserver" in window) {
  animatePortrait();
  followMouse();
  assemble();
}
