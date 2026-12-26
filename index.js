const time = document.querySelector("time");
const zone = "Asia/Makassar";
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: zone, timeStyle: "medium" });
const calendar = new Intl.DateTimeFormat("en-GB", { timeZone: zone, dateStyle: "full" });

function tick() {
  const now = new Date();
  time.dateTime = now.toISOString();
  time.title = calendar.format(now);
  time.textContent = clock.format(now);
}

tick();
setInterval(tick, 1000);

// Keep the original ASCII as the source for every frame, including reverse scrolling.
const art = document.querySelector("pre");
const original = art.textContent;
const lines = original.split("\n");
const noise = lines.map(() => Math.random());
const symbols = ".:/01+=#";
const motion = matchMedia("(prefers-reduced-motion: no-preference)");
let pointer;
let frame;

function paint() {
  frame = 0;
  const { width, height, bottom, left, top } = art.getBoundingClientRect();
  if (bottom <= 0) return;
  const progress = Math.max(0, scrollY / (bottom + scrollY));
  const pointerX = pointer ? ((pointer.clientX - left) / width) * 132 : Infinity;
  const pointerY = pointer ? ((pointer.clientY - top) / height) * lines.length : Infinity;
  if (!pointer && !progress) {
    art.textContent = original;
    return;
  }

  // The moving edge converts the portrait to a stream of symbols, then whitespace.
  art.textContent = lines
    .map((line, y) => {
      const edge = progress * (150 + noise[y] * 90);
      const shift = Math.floor(edge * noise[y] ** 4 * 0.3);

      return (
        line.slice(shift).replace(/\S/g, (char, x) => {
          const hover = (x - pointerX) ** 2 + 3 * (y - pointerY) ** 2 < 80;
          if (!hover && x >= edge) return char;
          if (!hover && edge - x > Math.random() * 60) return " ";
          return symbols[Math.floor(Math.random() * symbols.length)];
        }) || " "
      );
    })
    .join("\n");
}

function schedule(event) {
  if (!motion.matches) return;
  pointer = event?.type === "pointermove" && event.pointerType === "mouse" ? event : null;
  if (!frame) frame = requestAnimationFrame(paint);
}

window.addEventListener("scroll", schedule);
window.addEventListener("resize", schedule);
art.addEventListener("pointermove", schedule);
art.addEventListener("pointerleave", schedule);
motion.addEventListener("change", () => {
  cancelAnimationFrame(frame);
  frame = 0;
  art.textContent = original;
  schedule();
});
schedule();
