const keys=[
  // time, x, y, depth, yaw, pitch, roll
  [0,0,0,-11.7,0,0,-.11],
  [4,.64,-.28,-9.6,-.063,.025,.055],
  [7,-.47,.17,-6.65,.078,-.01,.26],
  [10,.03,0,.32,0,.03,-.16],
  [13,.71,.21,6.3,-.08,.08,-.26],
  [16,1.14,1.06,13,.034,-.165,.13],
  [19,.31,-1.32,21,-.22,.01,.39],
  [22,-1.83,-.25,30,.145,.19,-.17],
  [25,.63,1.49,39,.13,-.15,-.4],
  [28,1.43,-.12,49,-.064,.02,-.11],
  [31,.22,.06,54.6,-.022,0,0],
  [34,-.71,.24,55.9,.056,-.021,0],
  [36,-1.52,1,59,-.08,.105,.12],
  [38,-2.08,1.87,66.1,-.04,0,.04]
];

export function pose(t) {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const a = keys[Math.max(i - 1, 0)],
    b = keys[i],
    c = keys[i + 1],
    d = keys[Math.min(i + 2, keys.length - 1)];
  const span = c[0] - b[0],
    x = Math.min(1, Math.max(0, (t - b[0]) / span));
  return b.slice(1).map((v, j) => {
    const n = j + 1,
      l = span * (c[n] - a[n]) / (c[0] - a[0]),
      r = span * (d[n] - b[n]) / (d[0] - b[0]);
    return v + (c[n] - v) * x * x * (3 - 2 * x) + x * (1 - x) * ((1 - x) * l - x * r);
  });
}

export function timeAt(z) {
  let lo = 0,
    hi = 38;
  for (let i = 0; i < 11; i++) {
    const m = (lo + hi) / 2;
    if (pose(m)[2] < z) lo = m;else hi = m;
  }
  return (lo + hi) * .5;
}
