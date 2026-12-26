const time = document.querySelector("time");
const zone = "Asia/Makassar";
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: zone, timeStyle: "short" });
const calendar = new Intl.DateTimeFormat("en-GB", { timeZone: zone, dateStyle: "full" });

let timer;

function tick() {
  clearTimeout(timer);
  if (document.hidden) return;

  const now = new Date();
  time.dateTime = now.toISOString();
  time.title = calendar.format(now);
  time.textContent = clock.format(now);
  time.hidden = false;
  timer = setTimeout(tick, 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()));
}

document.addEventListener("visibilitychange", tick);
tick();

// Keep the original ASCII as the source for every frame, including reverse scrolling.
const art = document.querySelector("pre");
const columns = Number(getComputedStyle(art).getPropertyValue("--columns"));
const original = art.textContent;
const lines = original.split("\n");
const noise = lines.map(() => Math.random());
const symbols = ".:/01+=#";
const radius = 9;
const motion = matchMedia("(prefers-reduced-motion: no-preference)");
let pointer;
let frame;
let animated = false;

function restorePortrait() {
  if (!animated) return;
  art.textContent = original;
  animated = false;
}

function paint() {
  frame = 0;
  const { width, height, bottom, left, top } = art.getBoundingClientRect();
  if (bottom <= 0) return;
  const progress = Math.max(0, scrollY / (bottom + scrollY));
  const column = pointer ? ((pointer.clientX - left) / width) * columns : -1;
  const row = pointer ? ((pointer.clientY - top) / height) * lines.length : -1;
  const inside = column >= 0 && column < columns && row >= 0 && row < lines.length;
  if (!inside && !progress) {
    restorePortrait();
    return;
  }

  // The moving edge converts the portrait to a stream of symbols, then whitespace.
  animated = true;
  art.textContent = lines
    .map((line, y) => {
      const vertical = 3 * (y - row) ** 2;
      const nearPointer = inside && vertical < radius ** 2;
      if (!progress && !nearPointer) return line;

      const edge = progress * (150 + noise[y] * 90);
      const shift = Math.floor(edge * noise[y] ** 4 * 0.3);
      const visible = line.slice(shift);
      const end = Math.ceil(nearPointer ? Math.max(edge, column + radius) : edge);
      const changed = visible.slice(0, end).replace(/\S/g, (char, x) => {
        const hover = nearPointer && (x - column) ** 2 + vertical < radius ** 2;
        if (!hover && x >= edge) return char;
        if (!hover && edge - x > Math.random() * 60) return " ";
        return symbols[Math.floor(Math.random() * symbols.length)];
      });
      return changed + visible.slice(end) || " ";
    })
    .join("\n");
}

function schedule() {
  if (motion.matches && !frame) frame = requestAnimationFrame(paint);
}

window.addEventListener("scroll", schedule);
window.addEventListener("resize", schedule);
art.addEventListener("pointermove", (event) => {
  if (event.pointerType !== "mouse" || !motion.matches) return;
  pointer = event;
  schedule();
});
art.addEventListener("pointerleave", () => {
  pointer = null;
  schedule();
});
motion.addEventListener("change", () => {
  cancelAnimationFrame(frame);
  frame = 0;
  pointer = null;
  restorePortrait();
  schedule();
});
schedule();
