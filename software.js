// Keep the route and flight controls on browsers without a WebGL2 context.
// Render a sparser subset with the same coordinates and glyph atlas.

export function software(canvas, model, font, touch) {
  let ctx;
  const {
    sin,
    cos,
    max,
    min,
    round,
    hypot
  } = Math;
  const data = model.data,
    keep = [],
    bits = touch ? 19000 : 31000;
  const stride = Math.ceil(data.length / 9 / bits);
  const palette = ['#48c8ff', '#8aa7ff', '#bb8cff', '#ff74cb', '#f5f2ff'];
  const dots = document.createElement('canvas');
  dots.width = 320;
  dots.height = 64;
  const d = dots.getContext('2d', { willReadFrequently: true });
  palette.forEach((c, i) => {
    const x = i * 64 + 32;
    const g = d.createRadialGradient(x, 32, 0, x, 32, 32);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(.17, c);
    g.addColorStop(.44, c + '55');
    g.addColorStop(1, c + '00');
    d.fillStyle = g;
    d.fillRect(x - 32, 0, 64, 64);
  });
  for (let i = 0; i < data.length; i += 9 * stride) {
    const [r, g, b] = data.subarray(i + 4, i + 7);
    const c = g > r * 1.4 ? 0 : r < .42 * b ? 1 : r < .83 * b ? 2 : 3;
    keep.push([i, c, min(.95, (r + g + b) * 1.85)]);
  }
  let sky;
  return {
    resize(w, h) {
      // As with the portrait layer, size the canvas before requesting a context on WebKit.
      ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw Error('Canvas 2D unavailable');
      sky = ctx.createRadialGradient(w * .5, h * .47, 0, w * .5, h * .47, hypot(w, h) * .65);
      sky.addColorStop(0, '#191739');
      sky.addColorStop(.5, '#080922');
      sky.addColorStop(1, '#01020c');
    },
    frame({
      eye,
      view,
      look,
      entry
    }) {
      const [w, h, f, tilt] = view,
        [sx, cx, sy, cy] = look,
        [ex, ey, ez, t] = eye,
        [lx, ly, L, p] = entry;
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      const ca = cos(tilt),
        sa = sin(tilt);
      for (const [i, c, power] of keep) {
        let x = data[i],
          y = data[i + 1],
          z = data[i + 2],
          s = data[i + 3],
          k = data[i + 7],
          family = data[i + 8];
        let u,
          v,
          sz,
          alpha = power;
        if (p < 1 && family === 3) {
          const q = min(1, p / .79),
            a = q * q * .7,
            m = L * Math.exp(q * q * q * 3.5);
          const X = x * .1 + .2,
            Y = y * .1 - .19;
          u = (lx - L * .2) * (1 - q) + m * (X * cos(a) - Y * sin(a));
          v = (ly + L * .19) * (1 - q) + m * (X * sin(a) + Y * cos(a));
          sz = s * m * .19;
          alpha *= min(1, (1 - p) * 4);
        } else {
          if (p < .44 || family === 3 && ez < 33) continue;
          if (family === 1 || family === 2 || family === 4) {
            const a = family === 1 ? t * .15 + .14 * sin(hypot(x, y) + t * .46) : family === 2 ? .31 * sin(t * .51 + z * .17) : .08 * t;
            const temp = cos(a) * x - sin(a) * y;
            y = sin(a) * x + cos(a) * y;
            x = temp;
          }
          if (family === 7) {
            x *= 34;
            y *= 34;
            z *= 34;
          } else {
            x -= ex;
            y -= ey;
            z -= ez;
          }
          const z1 = x * sx + z * cx,
            depth = z1 * cy + y * sy;
          if (depth < .28 || depth > 42) continue;
          const unit = f / depth * (p === 1 ? 1 : ((p - .44) / .56) ** 2);
          const X = x * cx - z * sx,
            Y = y * cy - z1 * sy;
          u = (X * ca - Y * sa) * unit;
          v = (X * sa + Y * ca) * unit;
          sz = unit * s * (k < 0 ? 2.3 : 1);
          alpha *= min(1, (42 - depth) * .065, depth * .54);
        }
        u += w * .5;
        v = h * .5 - v;
        if (u < -50 || u > w + 50 || v < -50 || v > h + 50) continue;
        ctx.globalAlpha = min(.95, max(0, alpha));
        if (k >= 0 && sz > 5) {
          sz = min(sz, 75);
          ctx.drawImage(font, k % 16 * 32, (k >> 4) * 64, 32, 64, u - sz * .27, v - sz * .5, sz * .54, sz);
        } else {
          sz = min(86, max(2, sz));
          if (sz < 3.4) {
            ctx.fillStyle = palette[c];
            ctx.fillRect(round(u), round(v), 1.35, 1.35);
          } else ctx.drawImage(dots, c * 64, 0, 64, 64, u - sz * .5, v - sz * .5, sz, sz);
        }
      }
    }
  };
}
