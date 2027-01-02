import { pose, timeAt } from './route.js';
const find = s => document.querySelector(s);
const root = document.documentElement,
  world = find('#world'),
  enter = find('#enter');
const exit = find('#leave'),
  pilot = find('#pilot'),
  hint = find('#hint'),
  stick = find('#stick');
const track = find('.route input'),
  stops = [...document.querySelectorAll('.stops button')];
const help = find('#help'),
  guide = find('#guide'),
  image = find('.portrait img');
const compact = matchMedia('(any-pointer: coarse)'),
  reduced = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ease = x => clamp(x) ** 2 * (3 - 2 * clamp(x));
const amount = (rate, dt) => 1 - Math.exp(-rate * dt);
const label = enter.querySelector('span:nth-child(2)');
const input = new Set();
let canvas = find('#space'),
  renderer,
  pending,
  useCPU = false,
  ticket = 0,
  last = 0,
  visible = false;
let flight = 0,
  phase = 0,
  seconds = 0,
  auto = true,
  eye = pose(0),
  roll = 0;
let grab = null,
  joy = null,
  strafe = 0,
  forward = 0,
  wheel = 0,
  yaw = 0,
  pitch = 0,
  vx = 0,
  vy = 0,
  vz = 0;
let endTime = -1000,
  hintLeft = 0,
  leaving = false,
  exitAge = 0,
  returning = false,
  pendingOpen = false;
let scale = 1,
  smoothFrame = 16,
  nextAdapt = 0,
  dirty = true,
  rect,
  resume = 0;
let aim = [0, 0],
  drift = [0, 0],
  scrub = false;
const density = compact.matches ? .38 : .84;

// Keep the dialog in the top layer. Request native fullscreen on the page,
// since a dialog itself cannot be a fullscreen element.
const expand = find('#expand');
const fullscreen = () => document.fullscreenElement || document.webkitFullscreenElement;
const request = root.requestFullscreen || root.webkitRequestFullscreen;
const restore = document.exitFullscreen || document.webkitExitFullscreen;
let ownScreen = false;

function syncScreen() {
  dirty = true;
  const full = fullscreen() === root;
  if (!full) ownScreen = false;
  expand.hidden = !(document.fullscreenEnabled || document.webkitFullscreenEnabled) || !request || !restore;
  expand.title = full ? 'Exit fullscreen' : 'Enter fullscreen';
  expand.setAttribute('aria-label', expand.title);
  expand.querySelector('path').setAttribute('d', full
    ? 'M3 9h6V3m12 6h-6V3M3 15h6v6m12-6h-6v6'
    : 'M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6');
}

async function restoreScreen() {
  if (!ownScreen || fullscreen() !== root) return;
  ownScreen = false;
  try {
    await restore.call(document);
  } catch {
    syncScreen();
  }
}

async function expandScreen() {
  if (expand.hidden || fullscreen()) return;
  ownScreen = true;
  try {
    await request.call(root, {
      navigationUI: 'hide'
    });
  } catch {
    // Embedded pages can disallow fullscreen. The scene still fills the viewport.
    ownScreen = false;
  }
}
expand.onclick = async () => {
  if (!fullscreen()) return expandScreen();
  try {
    await restore.call(document);
  } catch {
    syncScreen();
  }
};
for (const type of ['fullscreenchange', 'webkitfullscreenchange']) {
  document.addEventListener(type, () => {
    syncScreen();
    if (!visible && !pendingOpen) restoreScreen();
  });
}
syncScreen();

function workerModel(module, samples) {
  return new Promise(resolve => {
    let worker,
      timer,
      done = false;
    const finish = m => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      worker?.terminate();
      resolve(m || module.universe(samples, density));
    };
    try {
      worker = new Worker('./field.js', {
        type: 'module'
      });
      worker.onmessage = e => finish(e.data);
      worker.onerror = () => finish();
      timer = setTimeout(() => finish(), 6000);
      worker.postMessage({
        samples,
        density
      });
    } catch {
      finish();
    }
  });
}

function newCanvas() {
  // Cloning a canvas can copy a backing store. Switch context types on a fresh element.
  const next = document.createElement('canvas');
  next.id = canvas.id;
  next.setAttribute('aria-label', canvas.getAttribute('aria-label'));
  canvas.replaceWith(next);
  canvas = next;
  rect = null;
}

// Some WebKit configurations create a WebGL context but cannot present pixels.
// Check a single known color once, before allocating the particle buffers.
function checkSurface(gl) {
  gl.clearColor(.25, .5, .75, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  const probe = document.createElement('canvas');
  probe.width = probe.height = 1;
  const ctx = probe.getContext('2d');
  ctx.drawImage(gl.canvas, 0, 0, 1, 1, 0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  if (a < 240 || b < 150 || r > 100 || g < 90) throw Error('Unusable WebGL surface');
}

async function prepare() {
  const [space, light] = await Promise.all([import('./space.js'), import('./light.js')]);
  await image.decode().catch(() => {});
  const model = await workerModel(space, space.relief(image, density));
  const font = space.atlas();
  if (!useCPU) {
    try {
      const gl = canvas.getContext('webgl2', {
        alpha: false,
        depth: false,
        stencil: false,
        antialias: false
      });
      if (gl) {
        checkSurface(gl);
        const fresh = light.optics(gl, model, font);
        canvas.addEventListener('webglcontextlost', e => {
          e.preventDefault();
          useCPU = true;
          if (visible) closeFlight();
          pending = renderer = null;
          newCanvas();
        }, {
          once: true
        });
        return fresh;
      }
    } catch (e) {
      console.warn('Switching to Canvas', e);
      newCanvas();
    }
  }
  useCPU = true;
  const {
    software
  } = await import('./software.js');
  return software(canvas, model, font, compact.matches);
}

function warm() {
  if (!pending) pending = prepare().then(r => renderer = r).catch(e => {
    pending = null;
    throw e;
  });
  return pending;
}

function onResize() {
  const w = world.clientWidth,
    h = world.clientHeight;
  if (!w || !h) return;
  const budget = useCPU ? 850000 : compact.matches ? 1350000 : 2400000;
  const d = Math.min(devicePixelRatio, 2.1, Math.sqrt(budget / (w * h))) * scale;
  const W = Math.round(w * d),
    H = Math.round(h * d);
  if (canvas.width !== W || canvas.height !== H || !rect) {
    canvas.width = W;
    canvas.height = H;
    renderer.resize(W, H);
  }
  const r = image.getBoundingClientRect();
  rect = [(r.left + r.width * .5 - w * .5) * d, (h * .5 - r.top - r.height * .5) * d, r.width * d];
  dirty = false;
}

function setAuto(to, instant = false) {
  auto = to;
  if (to) {
    resume = instant ? 0 : 1;
    wheel = 0;
    vx = vy = vz = 0;
  } else {
    yaw = eye[3];
    pitch = eye[4];
    roll = eye[5];
    resume = 0;
  }
  world.classList.toggle('manual', !auto);
  pilot.setAttribute('aria-label', auto ? 'Pause autopilot' : 'Resume autopilot');
  pilot.title = pilot.getAttribute('aria-label');
  if (compact.matches) {
    hint.textContent = auto ? 'Drag to explore freely' : 'Move with the pad';
  } else {
    hint.textContent = auto
      ? 'Drag to look around  ·  Scroll or use WASD to fly'
      : 'Free flight  ·  Q / E altitude  ·  Shift boost  ·  Space to resume';
  }
  hintLeft = auto ? 5 : 4;
}

function free() {
  if (auto) {
    aim = [0, 0];
    drift = [0, 0];
    setAuto(false);
  }
}

function release() {
  grab = joy = null;
  strafe = forward = 0;
  input.clear();
  wheel = 0;
  scrub = false;
  stick.firstElementChild.style.transform = '';
}

function guideOpen(open) {
  guide.hidden = !open;
  help.setAttribute('aria-expanded', String(open));
  release();
  if (open) find('#dismiss').focus({
    preventScroll: true
  });
}

function announce() {
  document.dispatchEvent(new Event('flightchange'));
}

async function launch(full = false) {
  if (visible || pendingOpen || enter.hidden) return;
  pendingOpen = true;
  label.textContent = 'Entering…';
  enter.setAttribute('aria-busy', 'true');
  if (full) expandScreen();
  try {
    await warm();
    if (!pendingOpen) return;
    flight = 0;
    seconds = 0;
    eye = pose(0);
    phase = reduced.matches ? 1 : 0;
    leaving = false;
    returning = false;
    exitAge = 0;
    aim = [0, 0];
    drift = [0, 0];
    release();
    setAuto(!reduced.matches, true);
    visible = true;
    root.classList.add('flying');
    announce();
    world.style.setProperty('--hud', '0');
    canvas.style.opacity = '0';
    world.hidden = false;
    world.showModal();
    dirty = true;
    last = 0;
    nextAdapt = 2;
    smoothFrame = 16;
    ticket = requestAnimationFrame(step);
  } catch (e) {
    console.error(e);
    if (visible) closeFlight();
    label.textContent = 'Retry flight';
  } finally {
    if (!visible) restoreScreen();
    pendingOpen = false;
    enter.removeAttribute('aria-busy');
    if (label.textContent === 'Entering…') label.textContent = 'Beyond the code';
  }
}

function closeFlight() {
  cancelAnimationFrame(ticket);
  visible = false;
  release();
  guideOpen(false);
  root.classList.remove('flying');
  announce();
  if (world.open) world.close();
  world.hidden = true;
  restoreScreen();
  endTime = performance.now();
  last = 0;
  if (document.activeElement === document.body) enter.focus({
    preventScroll: true
  });
}

function leave() {
  if (!visible || leaving) return;
  if (reduced.matches || phase < 1) {
    closeFlight();
    return;
  }
  guideOpen(false);
  leaving = true;
  exitAge = 0;
}

function manual(dt) {
  const down = (a, b) => Number(input.has(a) || input.has(b));
  const fast = down('ShiftLeft', 'ShiftRight') ? 12 : 4.6;
  const alt = down('KeyE') - down('KeyQ');
  const side = (down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft') + strafe) * fast;
  const thrust = (down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown') + forward) * fast + wheel;
  const sn = Math.sin(yaw),
    cs = Math.cos(yaw),
    flat = thrust * Math.cos(pitch);
  const f = amount(9, dt);
  vx += (sn * flat + cs * side - vx) * f;
  vy += (Math.sin(pitch) * thrust + alt * fast - vy) * f;
  vz += (cs * flat - sn * side - vz) * f;
  eye[0] = clamp(eye[0] + vx * dt, -23, 23);
  eye[1] = clamp(eye[1] + vy * dt, -22, 22);
  eye[2] = clamp(eye[2] + vz * dt, -21, 78);
  eye[3] += (yaw - eye[3]) * amount(17, dt);
  eye[4] += (pitch - eye[4]) * amount(17, dt);
  roll += (-side * .012 - roll) * f;
  eye[5] = roll;
  flight = timeAt(eye[2]);
  wheel *= Math.exp(-6 * dt);
  if (eye[2] > 72 && vz > 1 || eye[2] < -17 && vz < -1) leave();
}

function path(dt) {
  flight = Math.min(38, flight + dt * (1 - resume));
  const target = pose(flight);
  drift = drift.map((v, i) => v + (aim[i] - v) * amount(3, dt));
  target[3] += drift[0] * .048;
  target[4] += drift[1] * .042;
  if (resume > 0) {
    const w = amount(4.3, dt);
    eye = eye.map((v, i) => {
      const d = target[i] - v;
      return v + w * (i === 3 ? Math.atan2(Math.sin(d), Math.cos(d)) : d);
    });
    resume = Math.max(0, resume - dt * .84);
  } else eye = target;
  if (flight >= 37.78) {
    returning = true;
    leave();
  }
}

function tick(now) {
  const elapsed = last ? now - last : 16,
    dt = clamp(elapsed / 1000, 0, .085);
  last = now;
  if (guide.hidden && !scrub) {
    if (!reduced.matches || auto) seconds += dt;
    hintLeft -= dt;
    if (leaving) exitAge += dt;
    else if (phase < 1) phase = Math.min(1, phase + dt / 2.75);
    else if (auto) path(dt);
    else manual(dt);
  }
  if (leaving && exitAge > (returning ? 1.92 : .72)) {
    closeFlight();
    return;
  }
  if (phase === 1 && guide.hidden && !leaving) {
    smoothFrame += .065 * (elapsed - smoothFrame);
    if (seconds > nextAdapt) {
      let next = scale;
      if (smoothFrame > 31) next = Math.max(.56, scale * .83);
      if (smoothFrame < 19) next = Math.min(1, scale * 1.08);
      if (next !== scale) {
        scale = next;
        dirty = true;
      }
      nextAdapt = seconds + 2.5;
    }
  }
  if (dirty) onResize();
  if (dirty) {
    ticket = requestAnimationFrame(step);
    return;
  }
  const w = canvas.width,
    h = canvas.height;
  const [x, y, z, a, b, roll] = eye;
  const boost = clamp((1 - Math.abs(phase - .68) * 5) * .8) + (auto ? .38 * clamp(1 - Math.abs(z) * .32) + .66 * clamp((z - 60) / 6) : clamp(Math.hypot(vx, vy, vz) * .038));
  const focal = Math.min(h * .86, w * .91) * (1 - boost * .11);
  const fade = 1 - ease(exitAge / (returning ? .29 : .72));
  const gate = returning ? .625 * (1 - ease(exitAge / 1.92)) : phase;
  canvas.style.opacity = returning ? ease(gate / .28) : ease(phase / .28) * fade;
  world.style.setProperty('--hud', ease((phase - .81) / .19) * fade);
  hint.style.opacity = ease(hintLeft);
  if (!scrub) track.value = flight;
  track.style.setProperty('--done', flight / 38 * 100 + '%');
  const active = flight < 10 ? 0 : flight < 26 ? 1 : 2;
  stops.forEach((s, i) => s.classList.toggle('active', i === active));
  renderer.frame({
    eye: [x, y, z, seconds],
    look: [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b)],
    view: [w, h, focal, roll],
    entry: [...rect, gate],
    boost
  });
  ticket = requestAnimationFrame(step);
}

function step(now) {
  if (!visible || document.hidden) return;
  try {
    tick(now);
  } catch (e) {
    console.error(e);
    closeFlight();
    if (!useCPU) {
      pending = renderer = null;
      useCPU = true;
      newCanvas();
      setTimeout(launch, 800);
    }
  }
}

function jump(t, exact) {
  phase = 1;
  flight = t;
  aim = [0, 0];
  release();
  setAuto(!reduced.matches || auto, exact);
  if (exact || !auto) {
    eye = pose(t);
    yaw = eye[3];
    pitch = eye[4];
    roll = eye[5];
    vx = vy = vz = 0;
  }
  hintLeft = 0;
}

function toggle() {
  if (phase < 1) phase = 1;
  release();
  setAuto(!auto);
}
stops.forEach(s => s.onclick = () => jump(+s.dataset.stop, false));
track.oninput = () => {
  const keep = scrub;
  jump(+track.value, true);
  scrub = keep;
};
track.onpointerdown = () => scrub = true;
pilot.onclick = toggle;
enter.onclick = () => launch(true);
enter.hidden = typeof world.showModal !== 'function';
exit.onclick = leave;
help.onclick = () => guideOpen(guide.hidden);
find('#dismiss').onclick = () => {
  guideOpen(false);
  help.focus();
};
world.oncancel = e => {
  e.preventDefault();
  if (!guide.hidden) guideOpen(false);
  else leave();
};
world.addEventListener('pointerdown', e => {
  if (leaving || phase < .8) return;
  if (!guide.hidden && e.target === canvas) {
    guideOpen(false);
    return;
  }
  if (e.target === canvas && !grab && e.button === 0) {
    phase = 1;
    free();
    grab = [e.pointerId, e.clientX, e.clientY];
    canvas.setPointerCapture(e.pointerId);
  } else if (e.target === stick && !joy) {
    free();
    joy = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    joystick(e);
  }
});

function joystick(e) {
  const r = stick.getBoundingClientRect(),
    dx = e.clientX - r.left - r.width / 2,
    dy = e.clientY - r.top - r.height / 2;
  const m = Math.max(r.width * .32, Math.hypot(dx, dy));
  strafe = dx / m;
  forward = -dy / m;
  stick.firstElementChild.style.transform = 'translate(' + strafe * 26 + 'px,' + -forward * 26 + 'px)';
}
world.addEventListener('pointermove', e => {
  if (joy === e.pointerId) {
    joystick(e);
    return;
  }
  if (grab && grab[0] === e.pointerId) {
    const factor = 3.1 / Math.min(innerWidth, innerHeight);
    yaw -= (e.clientX - grab[1]) * factor;
    pitch = clamp(pitch + (e.clientY - grab[2]) * factor, -1.51, 1.51);
    grab = [e.pointerId, e.clientX, e.clientY];
  } else if (auto && e.pointerType === 'mouse') aim = [2 * e.clientX / innerWidth - 1, 1 - 2 * e.clientY / innerHeight];
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  world.addEventListener(type, e => {
    if (e.pointerId === grab?.[0]) grab = null;
    if (e.pointerId === joy) {
      joy = null;
      strafe = forward = 0;
      stick.firstElementChild.style.transform = '';
    }
    if (e.target === track) scrub = false;
  });
}
const atEnd = () => scrollY + innerHeight >= root.scrollHeight - 3;
let startSwipe = null,
  total = 0,
  lastWheel = 0;
document.addEventListener('touchstart', e => {
  startSwipe = !visible && e.touches.length === 1 && atEnd() ? [e.touches[0].clientX, e.touches[0].clientY] : null;
}, {
  passive: true
});
document.addEventListener('touchend', e => {
  if (startSwipe && !visible && atEnd() && !reduced.matches) {
    const t = e.changedTouches[0],
      dy = startSwipe[1] - t.clientY;
    if (dy > 54 && dy > Math.abs(t.clientX - startSwipe[0]) * 1.4) launch();
  }
  startSwipe = null;
}, {
  passive: true
});
window.addEventListener('wheel', e => {
  if (enter.hidden || e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
  const dy = e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? 500 : 1);
  if (visible) {
    if (!guide.hidden) return;
    e.preventDefault();
    if (phase < 1 || leaving || auto && seconds < .48) return;
    free();
    wheel = clamp(wheel + dy * .094, -19, 19);
  } else if (dy > 0 && atEnd() && !reduced.matches) {
    if (performance.now() - lastWheel > 230) total = 0;
    total += dy;
    lastWheel = performance.now();
    if (total >= 27 && performance.now() - endTime > 700) {
      e.preventDefault();
      total = 0;
      launch();
    }
  }
}, {
  passive: false
});
window.addEventListener('keydown', e => {
  if (enter.hidden || e.ctrlKey || e.altKey || e.metaKey) return;
  if (!visible) {
    if (e.code === 'Escape' && pendingOpen) {
      pendingOpen = false;
      restoreScreen();
    }
    if (atEnd() && !reduced.matches && ['PageDown', 'ArrowDown'].includes(e.code) && !e.repeat) {
      e.preventDefault();
      launch();
    }
    return;
  }
  if (!guide.hidden || leaving) return;
  if (e.code === 'Space' && !e.repeat && e.target !== help && e.target !== expand) {
    e.preventDefault();
    toggle();
    return;
  }
  if (e.target === track && e.code.startsWith('Arrow')) return;
  if (['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'].includes(e.code)) {
    e.preventDefault();
    phase = 1;
    free();
    input.add(e.code);
  }
});
window.addEventListener('keyup', e => input.delete(e.code));
// Toolbar changes and rotation can resize the dialog independently of window.resize.
const invalidate = () => {
  dirty = true;
};
new ResizeObserver(invalidate).observe(world);
window.addEventListener('resize', invalidate);
window.visualViewport?.addEventListener('resize', invalidate);
window.addEventListener('blur', release);
document.addEventListener('visibilitychange', () => {
  if (!visible) return;
  release();
  cancelAnimationFrame(ticket);
  last = 0;
  if (!document.hidden) ticket = requestAnimationFrame(step);
});
reduced.addEventListener('change', () => {
  if (visible && reduced.matches) {
    phase = 1;
    free();
  }
});
enter.addEventListener('pointerenter', () => warm().catch(() => {}), {
  once: true
});
