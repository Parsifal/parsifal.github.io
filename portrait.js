"use strict";

const menu = document.querySelector(".menu");
const header = document.querySelector("header");
const setMenu = (open) => menu.setAttribute("aria-expanded", String(open));

menu.addEventListener("click", () => setMenu(menu.getAttribute("aria-expanded") !== "true"));
document.addEventListener("click", (event) => {
  if (!menu.contains(event.target)) setMenu(false);
});
function closeOutsideHeader(event) {
  if (menu.getAttribute("aria-expanded") === "true" && !header.contains(event.target)) setMenu(false);
}
// Mobile WebKit may skip click when tapping plain text outside the menu.
document.addEventListener("pointerup", closeOutsideHeader);
document.addEventListener("focusin", closeOutsideHeader);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
    setMenu(false);
    menu.focus();
  }
});
// A mobile menu must not reopen when returning from the desktop layout.
window.addEventListener("resize", () => {
  if (menu.getAttribute("aria-expanded") === "true" && !menu.getClientRects().length) setMenu(false);
});
document.documentElement.classList.add("js");

const reduce = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");
const dark = matchMedia("(prefers-color-scheme: dark)");
const pointer = matchMedia("(any-hover: hover) and (any-pointer: fine)");

function observePage() {
  if (!("IntersectionObserver" in window)) return;
  new IntersectionObserver(([entry]) => {
    document.body.classList.toggle("reading", entry.boundingClientRect.bottom <= 0);
  }).observe(document.querySelector(".status"));

  const once = new IntersectionObserver((entries, observer) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      if (!reduce.matches) entry.target.classList.add("seen");
    }
  });
  document.querySelectorAll("section[id], #experience article").forEach((item) => once.observe(item));
  // A local file has an opaque origin. Keep the picture when sampling is blocked.
  if ("ResizeObserver" in window && location.protocol !== "file:") {
    // A canvas keeps the fallback typeface even after the web font arrives.
    document.fonts.ready.then(() => startPortrait(document.querySelector(".portrait")));
  }
}

const clamp = (n) => Math.min(1, Math.max(0, n));

function surface(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext("2d");
}

// Cache a row of glyphs per hue. During motion we copy only the tiles that
// change, with no text shaping or gradient creation in the animation loop.
function typeSheet(code, dx, dy, night, font) {
  const alphabet = [...new Set(code + "·")];
  const levels = 16;
  const sheet = surface(alphabet.length * dx, (levels + 1) * dy);
  if (!sheet) return;
  const colors = night ? ["#69eaff", "#94baff", "#c1a1ff", "#e5a0ff", "#ff98ce"] :
    ["#006484", "#2441a3", "#5023a0", "#8125a5", "#a8186a"];
  const ink = sheet.createLinearGradient(0, dy / 2, 0, (levels - .5) * dy);
  colors.forEach((color, i) => ink.addColorStop(i / (colors.length - 1), color));
  sheet.font = font;
  sheet.textBaseline = "middle";
  sheet.textAlign = "center";
  for (let row = 0; row <= levels; row++) {
    sheet.fillStyle = row < levels ? ink : night ? "#fff" : "#230c51";
    const y = row * dy;
    sheet.globalAlpha = row === levels ? .26 : .17;
    sheet.fillRect(0, y, sheet.canvas.width, dy);
    sheet.globalAlpha = 1;
    alphabet.forEach((char, i) => sheet.fillText(char, (i + .5) * dx, y + dy * .51, dx));
  }
  const offsets = new Map(alphabet.map((char, i) => [char, i * dx]));
  return { canvas: sheet.canvas, offsets, levels };
}

// Use this renderer's own source as the text. Keep the grid aligned to device
// pixels so a changed character never erases the one next to it.
function makeField(ctx, image, x, y, size, night) {
  const { width, height } = ctx.canvas;
  const dx = Math.max(3, Math.round(size / 92));
  const dy = Math.round(dx * 1.8);
  const cols = Math.round(size / dx);
  const rows = Math.round(size / dy);
  const left = Math.round(x / dx);
  const top = Math.round(y / dy);
  const mask = surface(cols, rows);
  if (!mask) return;
  mask.imageSmoothingQuality = "high";
  mask.drawImage(image, 0, 0, cols, rows);
  const pixels = mask.getImageData(0, 0, cols, rows).data;
  const code = makeField.toString().replace(/\/\/[^\n]*/g, "").replace(/\s+/g, " ");
  const stride = Math.ceil(width / dx);
  const text = code.repeat(Math.ceil(stride * Math.ceil(height / dy) / code.length));
  const font = (weight) => weight + " " + (dx / .6) + 'px "JetBrains Mono", monospace';

  ctx.clearRect(0, 0, width, height);
  const fade = ctx.createLinearGradient(0, 0, 0, height);
  fade.addColorStop(0, night ? "#ddd9fc1c" : "#26213915");
  fade.addColorStop(.66, night ? "#d9daf810" : "#2e26520c");
  fade.addColorStop(1, "transparent");
  ctx.fillStyle = fade;
  ctx.font = font(500);
  ctx.textBaseline = "middle";
  for (let row = 0; row * dy < height; row++) {
    ctx.fillText(text.slice(row * stride, (row + 1) * stride), 0, (row + .51) * dy);
  }

  // Sample the left-facing profile once. Only the character tiles are drawn
  // on screen. A sharper edge picks out the peak of the cap, glasses and chin.
  const sheet = typeSheet(code, dx, dy, night, font(800));
  if (!sheet) return;
  const cells = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const i = (row * cols + col) * 4;
      const alpha = pixels[i + 3] / 255;
      if (alpha < .22) continue;
      const light = clamp((pixels[i + 1] - 30) / (night ? 85 : 47));
      const u = col / cols, v = row / rows;
      const index = ((top + row) * stride + left + col + code.length) % code.length;
      const noise = (i * .618034) % 1;
      const rim = 1 - Math.min(pixels[i - 1] || 0, pixels[i + 7] || 0,
        pixels[i - cols * 4 + 3] || 0, pixels[i + cols * 4 + 3] || 0) / 255;
      const power = clamp((.1 + noise * .19 + light * 1.65 + rim * .78) * Math.sqrt(alpha));
      const fadeOut = clamp((.89 - v) / .16);
      cells.push({
        x: (left + col) * dx, y: (top + row) * dy,
        hue: Math.round(clamp((u - .25) / .53) * (sheet.levels - 1)) * dy,
        char: code[index] === " " ? "·" : code[index], index, power: power * fadeOut,
        delay: 1560 * v + 410 * u + 360 * noise, settled: false,
      });
    }
  }

  const radius = size * .16;
  return (time, mouse) => {
    for (const cell of cells) {
      const { x, y, power } = cell;
      const age = time - cell.delay;
      const proximity = mouse.strength && clamp(1 - Math.hypot(x - mouse.x, y - mouse.y) / radius);
      const settled = age >= 800 && !proximity;
      if ((settled && cell.settled) || (age < -200 && !proximity && cell.dim)) continue;
      cell.dim = age < -200 && !proximity;
      cell.settled = settled;
      const pulse = Math.max(0, 1 - Math.abs(age - 300) / 500);
      const highlight = Math.max(pulse, proximity * mouse.strength);
      const amount = power * (.28 + .72 * clamp(age / 420)) + highlight * .5;
      const char = highlight > .25 ? code[(cell.index + Math.floor(time / 90)) % code.length] : cell.char;
      const hue = amount > 1.13 ? sheet.levels * dy : cell.hue;
      // During the sweep many adjacent frames resolve to the same tile.
      const alpha = Math.round(clamp(amount) * 32) / 32;
      if (cell.alpha === alpha && cell.glyph === char && cell.tint === hue) continue;
      cell.alpha = alpha;
      cell.glyph = char;
      cell.tint = hue;
      ctx.clearRect(x, y, dx, dy);
      ctx.globalAlpha = alpha;
      ctx.drawImage(sheet.canvas, sheet.offsets.get(char), hue, dx, dy, x, y, dx, dy);
    }
  };
}

function startPortrait(root) {
  const canvas = root.querySelector("canvas");
  const picture = root.querySelector("picture");
  const image = picture.querySelector("img");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const duration = 3200;
  const mouse = { x: 0, y: 0, strength: 0 };
  let elapsed = reduce.matches ? duration : 0;
  let visible = false, frame = null, last = null, draw;

  function build() {
    const box = root.getBoundingClientRect();
    const face = picture.getBoundingClientRect();
    if (!box.width || !box.height || !face.width || !image.naturalWidth || ctx.isContextLost?.()) return;
    const dpr = Math.min(devicePixelRatio || 1, 2, 2688 / Math.max(box.width, box.height));
    canvas.width = Math.ceil(box.width * dpr);
    canvas.height = Math.ceil(box.height * dpr);
    return makeField(ctx, image, (face.x - box.x) * dpr, (face.y - box.y) * dpr, face.width * dpr, dark.matches);
  }

  function tick(now) {
    frame = null;
    if (!draw) draw = build();
    if (!draw) {
      canvas.hidden = true;
      return;
    }
    const dt = last === null ? 0 : now - last;
    last = now;
    elapsed = Math.min(duration, elapsed + dt);
    mouse.strength = Math.max(0, mouse.strength - dt / 560);
    draw(elapsed, mouse);
    canvas.hidden = false;
    if (elapsed < duration || mouse.strength) frame = requestAnimationFrame(tick);
    else last = null;
  }

  function sync() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = last = null;
    mouse.strength = 0;
    if (reduce.matches) elapsed = duration;
    if (!visible || document.hidden) return;
    if (elapsed === duration) tick(performance.now());
    else frame = requestAnimationFrame(tick);
  }

  function refresh() {
    draw = null;
    sync();
  }

  // WebKit sends pointermove when scrolling changes the element under a
  // stationary mouse. Compare viewport coordinates, including outside the face.
  let lastX, lastY;
  document.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || !pointer.matches || reduce.matches || document.hidden) return;
    if (event.clientX === lastX && event.clientY === lastY) return;
    lastX = event.clientX;
    lastY = event.clientY;
    if (!visible || !picture.contains(event.target)) return;
    const rect = canvas.getBoundingClientRect();
    mouse.x = (event.clientX - rect.left) * canvas.width / rect.width;
    mouse.y = (event.clientY - rect.top) * canvas.height / rect.height;
    mouse.strength = 1;
    if (frame === null) frame = requestAnimationFrame(tick);
  }, { passive: true, capture: true });
  canvas.addEventListener("contextlost", () => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = last = draw = null;
    canvas.hidden = true;
  });
  canvas.addEventListener("contextrestored", refresh);
  document.addEventListener("visibilitychange", sync);
  image.addEventListener("load", refresh);
  pointer.addEventListener("change", sync);
  dark.addEventListener("change", refresh);
  reduce.addEventListener("change", refresh);
  const resize = new ResizeObserver(refresh);
  resize.observe(root);
  resize.observe(picture);
  new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    sync();
  }).observe(root);
}

observePage();
