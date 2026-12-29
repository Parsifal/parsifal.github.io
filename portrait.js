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
const pinHeader = () => header.classList.toggle("pinned", scrollY > 1);
pinHeader();
window.addEventListener("scroll", pinHeader, { passive: true });
document.documentElement.classList.add("js");

const reduce = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");
const dark = matchMedia("(prefers-color-scheme: dark)");
const pointer = matchMedia("(any-hover: hover) and (any-pointer: fine)");

function observePage() {
  if (!("IntersectionObserver" in window)) return;
  const once = new IntersectionObserver((entries, observer) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      if (!reduce.matches) entry.target.classList.add("seen");
    }
  });
  document.querySelectorAll("section[id], #experience article").forEach((item) => once.observe(item));
  if ("ResizeObserver" in window) startPortrait(document.querySelector(".portrait"));
}

const clamp = (n) => Math.min(1, Math.max(0, n));
function ease(n) {
  const u = clamp(n);
  return u * u * (3 - 2 * u);
}

// Keep the expensive portrait texture in the responsive picture, outside the frame loop.
function makeField(ctx, width, height, x, y, size, dpr, night) {
  const palette = night ? ["#6cebff", "#9997ff", "#c498ff", "#ffa7e5"] : ["#177da7", "#5346bc", "#7b43c2", "#bf5daf"];
  const field = document.createElement("canvas");
  field.width = ctx.canvas.width;
  field.height = ctx.canvas.height;
  const bg = field.getContext("2d");
  bg.scale(dpr, dpr);
  const { sin, cos, PI } = Math;
  const small = size < 480;
  let seed = 36981;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

  function glow(c, cx, cy, r, color, alpha) {
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, color);
    g.addColorStop(1, color + "00");
    c.globalAlpha = alpha;
    c.fillStyle = g;
    c.fillRect(cx - r, cy - r, 2 * r, 2 * r);
  }

  glow(bg, x, y - .07 * size, size * .61, night ? "#432a96" : "#d6ceff", .56);
  glow(bg, x - .22 * size, y - .1 * size, size * .38, night ? "#107ca4" : "#7ddff1", .38);
  glow(bg, x + .18 * size, y - .16 * size, size * .38, night ? "#862799" : "#f1b5ff", .38);

  const stars = [];
  for (let i = 0; i < (small ? 650 : 1600); i++) {
    const px = x + (random() - .5) * size * 1.66;
    const py = random() * height;
    const r = .35 + random() * 1.6;
    const alpha = clamp(1 - Math.hypot(px - x, py - y) / size * 1.42) * random();
    const color = palette[i % 4];
    if (i % 9 === 0) stars.push({px, py, r, alpha, color});
    else {
      bg.fillStyle = color;
      bg.globalAlpha = alpha;
      bg.fillRect(px, py, r, r);
    }
  }

  // Project two ribbons of dots. The centre is occluded by the static head.
  const rows = small ? 18 : 30;
  const columns = small ? 100 : 202;
  const dots = [];
  for (let row = 1; row < rows; row++) {
    const q = row / rows;
    for (let col = 0; col < columns; col++) {
      const u = 1.85 * col / columns - .98;
      const px = x + size * u;
      if (px < 0 || px > width || Math.abs(u) < .13) continue;
      const alpha = ease((u + .9) / .5) * ease((.91 - u) / .27) * sin(q * PI) ** .6;
      if (alpha < .012) continue;
      const base = .084 + (q - .5) * (.21 + .24 * cos(7.5 * u + .9)) - u * .25;
      const color = palette[u < 0 ? (q < .65 ? 0 : 1) : (q < .4 ? 2 : 3)];
      dots.push({px, base, color, alpha, a: 6.4*u + q*1.8, b: 9.5*u + q*1.7, z: 12*u + q*5});
    }
  }

  return (t) => {
    const enter = ease(t / 1470);
    ctx.clearRect(0, 0, width, height);
    ctx.globalAlpha = 1;
    ctx.drawImage(field, 0, 0, width, height);
    for (const star of stars) {
      const wave = .5 + .5 * sin(t * .0016 + star.r * 52);
      ctx.globalAlpha = star.alpha * wave;
      ctx.fillStyle = star.color;
      ctx.fillRect(star.px, star.py, star.r, star.r);
    }
    for (const r of [.396, .427]) {
      ctx.globalAlpha = r < .4 ? .23 : .13;
      ctx.strokeStyle = palette[2];
      ctx.beginPath();
      ctx.arc(x, y, (r + .035 * (1-enter)) * size, -.9*PI + t*.00003, .22*PI + t*.00003);
      ctx.stroke();
    }
    for (const [radius, start, color] of [[.396,3.88,0],[.427,5.93,3],[.396,.24,2],[.427,2.51,0]]) {
      const angle = start + .12 * sin(t*.00048 + start*1.5) - .58*(1-enter);
      const px = x + cos(angle) * radius * size;
      const py = y + sin(angle) * radius * size;
      glow(ctx, px, py, .046 * size, palette[color], .42);
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(px, py, small ? 1.7 : 2.3, 0, 2*PI);
      ctx.fillStyle = night ? "#eeeeff" : palette[color];
      ctx.fill();
    }
    for (const dot of dots) {
      const wave = .12 * sin(dot.a + t*.00044) + .058 * cos(dot.b - t*.00048);
      const py = y + size * (dot.base + wave - .11*(1-enter));
      const z = .52 + .48 * cos(dot.z - t*.0006);
      const length = (small ? 1.4 : 1.85) * (.43 + .62*z);
      ctx.globalAlpha = dot.alpha * (.15 + .64*z) * (.32 + .68*enter);
      ctx.fillStyle = dot.color;
      ctx.fillRect(dot.px, py, length, length);
    }
  };
}

function startPortrait(root) {
  const canvas = root.querySelector("canvas");
  const picture = root.querySelector("picture");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const duration = 3200;
  const rest = 2480;
  let elapsed = reduce.matches ? duration : 0;
  let visible = false, frame = null, last = null, draw, dirty = true;
  let light = 0, px = 0, py = 0;

  function build() {
    const box = root.getBoundingClientRect();
    const face = picture.getBoundingClientRect();
    if (!box.width || !box.height || !face.width) return;
    const dpr = Math.min(devicePixelRatio || 1, 1.5, 1600 / Math.max(box.width, box.height));
    canvas.width = Math.ceil(box.width * dpr);
    canvas.height = Math.ceil(box.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const x = face.x - box.x + face.width / 2;
    const y = face.y - box.y + face.height / 2;
    draw = makeField(ctx, box.width, box.height, x, y, face.width, dpr, dark.matches);
    dirty = false;
  }

  function tick(now) {
    frame = null;
    const dt = last === null ? 0 : now - last;
    last = now;
    const redraw = dirty || elapsed < duration;
    if (dirty) build();
    if (!draw) return;
    elapsed = Math.min(duration, elapsed + dt);
    if (redraw) {
      // Ease into the final frame without restarting on resize, scroll or a theme change.
      const t = elapsed < 1760 ? elapsed : rest - 720 * ((duration - elapsed) / 1440) ** 2;
      draw(t);
      canvas.hidden = false;
    }
    const sweep = Math.sin(Math.PI * clamp(elapsed / 1800));
    light = Math.max(0, light - dt / 560);
    if (light > 0 || sweep > .001) {
      picture.style.setProperty("--x", (light ? px : 50) + "%");
      picture.style.setProperty("--y", (light ? py : 100 - elapsed / 18) + "%");
      picture.style.setProperty("--power", Math.max(light * .24, sweep * .18));
    } else {
      picture.style.removeProperty("--power");
    }
    if (light > 0 || elapsed < duration) frame = requestAnimationFrame(tick);
    else last = null;
  }

  function sync() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = last = null;
    if (reduce.matches || !pointer.matches || !visible || document.hidden) {
      light = 0;
      picture.style.removeProperty("--power");
    }
    if (reduce.matches) elapsed = duration;
    if (!visible || document.hidden) return;
    if (reduce.matches || elapsed === duration) {
      if (dirty) tick(performance.now());
    } else frame = requestAnimationFrame(tick);
  }

  function refresh() {
    dirty = true;
    sync();
  }

  picture.addEventListener("pointermove", (event) => {
    if (!pointer.matches || reduce.matches || !visible || document.hidden || event.pointerType !== "mouse") return;
    const rect = picture.getBoundingClientRect();
    px = 100 * (event.clientX - rect.left) / rect.width;
    py = 100 * (event.clientY - rect.top) / rect.height;
    light = 1;
    if (frame === null) frame = requestAnimationFrame(tick);
  }, { passive: true });
  document.addEventListener("visibilitychange", sync);
  pointer.addEventListener("change", sync);
  dark.addEventListener("change", refresh);
  reduce.addEventListener("change", refresh);
  new ResizeObserver(refresh).observe(root);
  new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    sync();
  }).observe(root);
}

observePage();
