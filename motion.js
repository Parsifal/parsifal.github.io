"use strict";

const reduced = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");

function revealAccents() {
  const once = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      once.unobserve(entry.target);
      if (!reduced.matches) entry.target.classList.add("seen");
    }
  });
  for (const item of document.querySelectorAll("section[id], #skills dt, #experience article")) {
    once.observe(item);
  }
}

// Each finished WebP contains 92 columns of 12 × 22 px characters.
// Sample one alpha value per cell, once per source, independent of viewport size.
const dx = 12, dy = 22, hues = 12;
function portraitCells(image) {
  const sample = document.createElement("canvas");
  const cols = Math.floor(image.naturalWidth / dx);
  const rows = Math.floor(image.naturalHeight / dy);
  sample.width = cols;
  sample.height = rows;
  const ctx = sample.getContext("2d");
  if (!ctx) return [];
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, cols * dx, rows * dy, 0, 0, cols, rows);
  let pixels;
  try {
    pixels = ctx.getImageData(0, 0, cols, rows).data;
  } catch (error) {
    if (error.name === "SecurityError") return [];
    throw error;
  }
  const cells = [];
  for (let i = 0; i < rows * cols; i++) {
    const alpha = pixels[4 * i + 3];
    if (alpha < 9) continue;
    const col = i % cols, row = Math.floor(i / cols);
    const phase = i * .618034 % 1;
    cells.push({
      x: col * dx, y: row * dy, power: Math.min(1, .2 + alpha / 60),
      hue: Math.round(Math.min(1, Math.max(0, (col / cols - .25) / .53)) * (hues - 1)) * dy,
      start: row * 44 + col * 3 + phase * 220 - 180,
      seed: (i * 17 + row) % symbols.length, opacity: 0,
    });
  }
  return cells;
}

// Cache the highlights once. The animation copies tiles, never shapes text per frame.
const symbols = "01{}[]()<>/+=;:constvarletxy";
function glyphs(dark) {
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
  ctx.fillStyle = dark ? gradient("#18415b", "#392763", "#502444") : gradient("#bdefff", "#dfd4ff", "#ffdaee");
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.fillStyle = dark ? gradient("#bcffff", "#f3eaff", "#ffdbf1") : gradient("#004f75", "#38127f", "#88104d");
  ctx.font = "bold 19px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let row = 0; row < hues; row++) {
    [...symbols].forEach((char, col) => ctx.fillText(char, (col + .5) * dx, (row + .5) * dy, dx));
  }
  return sheet;
}

function animatePortrait(image) {
  const layer = document.createElement("canvas");
  layer.setAttribute("aria-hidden", "true");
  layer.hidden = true;
  image.closest(".portrait").append(layer);
  const ctx = layer.getContext("2d");
  if (!ctx) return;

  let cells, sheet, visible = false, frame = null, last = null, time = 0;
  const duration = 3200;
  const mouse = { remaining: 0, strength: 0 };

  function paint() {
    for (const cell of cells) {
      const { x, y, start } = cell;
      const age = time - start;
      const wave = Math.max(0, 1 - Math.abs(age - 400) / 400);
      const hover = mouse.strength && mouse.strength *
        Math.max(0, 1 - Math.hypot(x - mouse.x, y - mouse.y) / 180);
      const amount = Math.max(wave, hover);
      if (!amount && !cell.opacity) continue;
      const opacity = Math.round(32 * cell.power * amount * amount * (3 - 2 * amount));
      const glyph = (cell.seed + Math.floor(age / 120) + symbols.length) % symbols.length;
      if (opacity === cell.opacity && glyph === cell.glyph) continue;
      cell.opacity = opacity;
      cell.glyph = glyph;
      ctx.clearRect(x, y, dx, dy);
      if (!opacity) continue;
      ctx.globalAlpha = opacity / 32;
      ctx.drawImage(sheet, glyph * dx, cell.hue, dx, dy, x, y, dx, dy);
    }
  }

  function tick(now) {
    frame = null;
    const dt = last === null ? 0 : now - last;
    last = now;
    time += dt;
    if (mouse.remaining) {
      const follow = 1 - Math.exp(-dt / 48);
      mouse.x += (mouse.targetX - mouse.x) * follow;
      mouse.y += (mouse.targetY - mouse.y) * follow;
      mouse.remaining = Math.max(0, mouse.remaining - dt);
      mouse.strength = Math.min(mouse.strength + (1 - mouse.strength) * follow, mouse.remaining / 420);
    }
    paint();
    if (time < duration || mouse.remaining) {
      if (layer.hidden) layer.hidden = false;
      frame = requestAnimationFrame(tick);
    } else {
      layer.hidden = true;
      last = null;
    }
  }

  function start() {
    if (frame !== null || !visible || document.hidden || reduced.matches || !image.complete || !image.naturalWidth) return;
    if (time >= duration && !mouse.remaining) return;
    if (!cells) {
      layer.width = image.naturalWidth;
      layer.height = image.naturalHeight;
      cells = portraitCells(image);
      sheet = glyphs(matchMedia("(prefers-color-scheme: dark)").matches);
    }
    if (cells.length && sheet) frame = requestAnimationFrame(tick);
  }

  function sync() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = last = null;
    layer.hidden = true;
    mouse.remaining = mouse.strength = 0;
    if (reduced.matches) time = duration;
    start();
  }

  let lastX, lastY;
  image.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || reduced.matches || !visible) return;
    if (event.clientX === lastX && event.clientY === lastY) return;
    lastX = event.clientX;
    lastY = event.clientY;
    const rect = image.getBoundingClientRect();
    mouse.targetX = (lastX - rect.left) * image.naturalWidth / rect.width;
    mouse.targetY = (lastY - rect.top) * image.naturalHeight / rect.height;
    if (!mouse.remaining) {
      mouse.x = mouse.targetX;
      mouse.y = mouse.targetY;
    }
    mouse.remaining = 620;
    start();
  }, { passive: true });

  image.addEventListener("load", () => {
    cells = null;
    sync();
  });
  document.addEventListener("visibilitychange", sync);
  reduced.addEventListener("change", sync);
  new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    sync();
  }).observe(image);
}

if ("IntersectionObserver" in window) {
  revealAccents();
  animatePortrait(document.querySelector(".portrait img"));
}
