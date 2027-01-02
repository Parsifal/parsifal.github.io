"use strict";

const root = document.documentElement;
const portrait = document.querySelector(".portrait");
const image = portrait.querySelector("img");
const field = document.querySelector(".field");
const reduced = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active), print");
const dark = matchMedia("(prefers-color-scheme: dark)");

// One fixed-width slot per letter. The real heading stays selectable throughout.
function assemble() {
  const words = [...document.querySelectorAll("h1 [data-type]")];
  const events = new AbortController();
  const options = { signal: events.signal };
  let frame;
  function finish() {
    cancelAnimationFrame(frame);
    events.abort();
    root.classList.remove("decoding");
    root.classList.add("assembled");
  }

  if (reduced.matches || document.hidden || !words.length) return finish();
  const width = innerWidth;
  window.addEventListener("resize", () => { if (innerWidth !== width) finish(); }, options);
  document.addEventListener("focusin", finish, options);
  document.addEventListener("pointerdown", finish, options);
  document.addEventListener("visibilitychange", finish, options);
  reduced.addEventListener("change", finish, options);

  const symbols = "01{}[]<>/+=#";
  let start, last = -1;
  function draw(now) {
    if (start === undefined) {
      // Sample after the first paint. Safari can run deferred JS before CSS animations start.
      if (getComputedStyle(words[0]).getPropertyValue("--primed").trim() !== "yes") return finish();
      root.classList.add("decoding");
      start = now;
    }
    const step = Math.floor((now - start) / 72);
    if (step > last) {
      last = step;
      // Two beats of code, then read the name in order across both lines.
      let remaining = Math.max(0, step - 1);
      for (const word of words) {
        const text = word.textContent;
        const locked = Math.min(remaining, text.length);
        remaining -= locked;
        word.dataset.type = text.slice(0, locked) + text.slice(locked).replace(/./g,
          () => symbols[Math.floor(Math.random() * symbols.length)]);
      }
      if (words.every(word => word.dataset.type === word.textContent)) return finish();
    }
    frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(() => { frame = requestAnimationFrame(draw); });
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
  let ctx;
  layer.hidden = true;
  portrait.append(layer);

  let source, cells, sheet, visible = false, frame = null;
  let time = 0, last = null, ambientFrame = -Infinity;
  let pulse = !reduced.matches;
  let pointer, previous, moved = -Infinity;

  function tick(now) {
    frame = requestAnimationFrame(tick);
    const delta = last === null ? 0 : Math.min(80, now - last);
    // Keep the opening sweep and pointer response at their original cadence.
    const tracking = Boolean(pointer) || time - moved <= 600;
    const interval = tracking || time < 1500 ? 32 : 64;
    if (!tracking && last !== null && delta < interval) return;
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
    const ambientDue = time - ambientFrame >= interval;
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
      // Hold each fragment still as it lights up. Only the brush scrambles it.
      const phase = cell.energy ? Math.floor(time / 145) : Math.floor(cell.start / 1000);
      const glyph = (cell.seed + phase + code.length) % code.length;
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
  // Native clicks exclude scroll gestures. Start each tap with a fresh brush.
  image.addEventListener("click", event => {
    if (frame !== null && event.pointerType === "touch") {
      previous = null;
      pointer = event;
    }
  });
  image.addEventListener("pointerleave", () => { pointer = previous = null; });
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
