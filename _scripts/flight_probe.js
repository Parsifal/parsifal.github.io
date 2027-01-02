// Measure the drawing surface itself. A full-size dialog can still have padded content.
() => {
  const dialog = document.querySelector("#world");
  const canvas = document.querySelector("#space");
  if (!dialog.open || Number(getComputedStyle(canvas).opacity) < 1) return null;
  const viewport = window.visualViewport;
  const width = viewport?.width ?? innerWidth;
  const height = viewport?.height ?? innerHeight;
  const rects = [dialog, canvas].map(node => node.getBoundingClientRect());
  const fits = rects.every(r =>
    Math.max(Math.abs(r.left), Math.abs(r.top), Math.abs(r.right - width), Math.abs(r.bottom - height)) < 1
  );
  const aspect = Math.abs(canvas.width * height - canvas.height * width) <= width + height;
  const controls = [...dialog.querySelectorAll("button:not([hidden]), input")].every(el => {
    if (!el.getClientRects().length) return true;
    const r = el.getBoundingClientRect();
    return r.left >= 0 && r.top >= 0 && r.right <= width + 1 && r.bottom <= height + 1;
  });
  return {width, height, boxes: rects.map(r => [r.left, r.top, r.right, r.bottom]),
    pixels: [canvas.width, canvas.height], fits, aspect, controls};
}
