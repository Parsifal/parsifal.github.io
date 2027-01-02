// Watch the first half-second of the portrait, even if its image arrives late.
(() => {
  const opening = window.opening = { peak: 0, frames: [] };
  let start;
  requestAnimationFrame(function sample(now) {
    const canvas = document.querySelector(".portrait canvas");
    if (canvas && !canvas.hidden) {
      start ??= now;
      if (now - start >= 500) return;
      // One alpha value per opaque 8 × 12 glyph tile around the glasses.
      const pixels = canvas.getContext("2d").getImageData(344, 360, 152, 144).data;
      let lit = 0, sum = 0;
      for (let y = 0; y < 144; y += 12) {
        for (let x = 0; x < 152; x += 8) {
          const alpha = pixels[(y * 152 + x) * 4 + 3];
          if (alpha >= 51) lit++;
          sum += alpha;
        }
      }
      // Idle flicker can light many tiles over time, but only a few at once.
      opening.peak = Math.max(opening.peak, lit);
      if (lit >= 100) canvas.dataset.pulse = 'visible';
      const { frames } = opening;
      if (sum && sum !== frames[0] && frames.length < 2 && document.documentElement.classList.contains("decoding"))
        frames.push(sum);
    }
    requestAnimationFrame(sample);
  });
})();
