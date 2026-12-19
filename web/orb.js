(() => {
  'use strict';

  const canvas = document.querySelector('canvas#orb');
  const ctx = canvas?.getContext('2d');
  if (!ctx) return;

  const { sin, cos, PI } = Math;
  const TAU = 2 * PI, radius = 101;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const modes = {
    idle:     { speed: 1,   color: '#57dfff' },
    waiting:  { speed: 1.3, color: '#ffbf68' },
    active:   { speed: 1.5, color: '#59ffce' },
    thinking: { speed: 2.2, color: '#93aaff' },
    speaking: { speed: 1.9, color: '#7dffb2' }
  };

  // Fixed distribution: focus, resizing and mode changes never reshuffle the globe.
  let seed = 1910;
  const random = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
  const points = [], nodes = [], threads = [];
  function particle(lat, lon, r, size) {
    const ring = cos(lat) * r;
    return { x: ring * sin(lon), y: r * sin(lat), z: ring * cos(lon), size,
      u: 0, v: 0, depth: 0 };
  }

  // Ripple the parallels in 3D, leaving a few brighter folds in the current.
  for (let row = -24; row <= 24; row++) {
    const lat = row * PI / 50;
    const n = Math.ceil(150 * cos(lat));
    for (let i = 0; i < n; i++) {
      const lon = TAU * (i + 0.5 * (row & 1)) / n;
      const wave = 0.19 * sin(3 * lon + 3.6 * lat) + 0.055 * sin(5 * lon - 4 * lat);
      const size = 0.73 + random() * 0.48 + 0.18 * cos(0.7 * row + lon);
      points.push(particle(lat + wave * cos(lat), lon, 0.985 + 0.013 * random(), size));
    }
  }
  for (let i = 0; i < 650; i++) {
    points.push(particle(Math.asin(random() * 2 - 1), TAU * random(),
      0.45 + random() * 0.64, 0.45 + random() * 0.9));
  }
  // Link nearby beacons only once in object space, not across the projected disc.
  for (let i = 0; i < 126; i++) {
    const b = particle(Math.asin(random() * 2 - 1), TAU * random(),
      0.88 + random() * 0.15, 0.5 + random() ** 3 * 1.55);
    for (const a of nodes) {
      if (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) < 0.39) threads.push([a, b]);
    }
    nodes.push(b);
  }

  function arc(r, start, end, color, width) {
    ctx.beginPath();
    ctx.arc(0, 0, r, start, end);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function glow(x, y, r, color) {
    const light = ctx.createRadialGradient(x, y, 0, x, y, r);
    light.addColorStop(0, color);
    light.addColorStop(0.3, color + '55');
    light.addColorStop(1, color + '00');
    ctx.fillStyle = light;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }

  function dial(t, color) {
    arc(117, 0, TAU, '#56ddff42', 0.65);
    arc(139, 0, TAU, '#76cbfa45', 0.65);
    for (let k = 0; k < 3; k++) {
      const inner = [131, 127, 109][k], outer = k === 2 ? 149 : 134;
      ctx.beginPath();
      for (let i = 0; i < 180; i++) {
        if ((i % 45 === 0 ? 2 : i % 5 === 0 ? 1 : 0) !== k) continue;
        const a = i * TAU / 180;
        ctx.moveTo(inner * cos(a), inner * sin(a));
        ctx.lineTo(outer * cos(a), outer * sin(a));
      }
      ctx.strokeStyle = ['#6aceff6e', '#a0e6ffb0', '#a0e6ffac'][k];
      ctx.lineWidth = k === 0 ? 0.75 : 1;
      ctx.stroke();
    }
    for (let i = 0; i < 4; i++) {
      const a = i * PI / 2;
      arc(139, a - 0.09, a + 0.09, '#a0ecff', 1.5);
      arc(143, a + 0.54, a + 1.03, '#60ccff58', 1.2);
      const sweep = a - t * 0.12;
      arc(122, sweep, sweep + 0.42, color + '98', 1.3);
      arc(122, sweep + 0.46, sweep + 0.49, color, 1.3);
    }
  }

  // Bring points and links into the light gradually as they turn past the limb.
  const lit = z => Math.min(1, Math.max(0, 0.5 + 4 * z));

  function sphere(t, color) {
    ctx.save();
    ctx.translate(0, 1.75 * sin(t * 1.18));
    const pulse = 1 + 0.06 * level;
    ctx.scale(pulse, pulse);
    const shell = ctx.createRadialGradient(0, 0, 0, 0, 0, 128);
    shell.addColorStop(0, '#09518362');
    shell.addColorStop(0.53, '#06265189');
    shell.addColorStop(0.73, '#087ecd70');
    shell.addColorStop(0.78, '#25c8ff70');
    shell.addColorStop(0.81, '#1a89bf3d');
    shell.addColorStop(1, '#137bce00');
    ctx.fillStyle = shell;
    ctx.fillRect(-128, -128, 256, 256);

    const turn = t * 0.23 + 0.7, tilt = 0.32 + 0.22 * sin(t * 0.39);
    const ca = cos(turn), sa = sin(turn), cb = cos(tilt), sb = sin(tilt);
    function project(p) {
      const z = p.z * ca - p.x * sa;
      p.u = radius * (p.x * ca + p.z * sa);
      p.v = radius * (p.y * cb - z * sb);
      p.depth = p.y * sb + z * cb;
    }
    ctx.rotate(-0.34);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = '#61dcff';
    for (const p of points) {
      project(p);
      const s = p.size * (1.15 + 0.23 * p.depth);
      ctx.globalAlpha = Math.min(1, (0.16 + lit(p.depth) * (0.63 - 0.25 * p.depth)) * (1 + 0.4 * level));
      ctx.fillRect(p.u - s / 2, p.v - s / 2, s, s);
    }
    for (const b of nodes) project(b);
    ctx.lineWidth = 0.62;
    ctx.strokeStyle = '#67d6ff';
    for (const [a, b] of threads) {
      ctx.globalAlpha = 0.09 + 0.27 * lit((a.depth + b.depth) / 2);
      ctx.beginPath();
      ctx.moveTo(a.u, a.v);
      ctx.lineTo(b.u, b.v);
      ctx.stroke();
    }
    for (const b of nodes) {
      ctx.globalAlpha = 0.28 + 0.66 * lit(b.depth);
      if (b.size > 1.15) glow(b.u, b.v, b.size * 6, color);
      ctx.beginPath();
      ctx.arc(b.u, b.v, b.size, 0, TAU);
      ctx.fillStyle = '#bdf8ff';
      ctx.fill();
    }
    ctx.restore();
  }

  function orbit(t, i) {
    const a = [0.36, 2.75, 4.8][i] + t * 0.28 + 0.24 * sin(0.56 * t + 2 * i);
    const r = 111 + i * 4, x = r * cos(a), y = r * sin(a);
    arc(r, a - 0.28, a + 0.28, '#ffca7770', 0.8);
    glow(x, y, 10, '#ffab3c');
    ctx.beginPath();
    ctx.arc(x, y, 2.2, 0, TAU);
    ctx.fillStyle = '#ffe6a8';
    ctx.fill();
  }

  let t = 0, previous = 0, frame = 0, visible = true, level = 0;
  function draw(now) {
    frame = 0;
    const mode = modes[canvas.dataset.mode] || modes.idle;
    // Voice level (0–1) from data-level: speeds the globe up and swells the particles while speaking.
    level = Math.min(1, Math.max(0, parseFloat(canvas.dataset.level) || 0));
    if (previous) t += Math.min(0.08, (now - previous) / 1000) * mode.speed * (1 + 0.9 * level);
    previous = now;
    const { width, height } = canvas;
    const scale = Math.min(width, height) / 300;
    ctx.resetTransform();
    ctx.clearRect(0, 0, width, height);
    ctx.setTransform(scale, 0, 0, scale, width / 2, height / 2);
    dial(t, mode.color);
    sphere(t, mode.color);
    for (let i = 0; i < 3; i++) orbit(t, i);
    if (visible && !motion.matches && !document.hidden && document.hasFocus()) {
      frame = requestAnimationFrame(tick);
    }
  }
  function tick(now) {
    if (now - previous >= 32) draw(now);
    else frame = requestAnimationFrame(tick);
  }
  function refresh() {
    cancelAnimationFrame(frame);
    previous = 0;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    draw(performance.now());
  }

  new ResizeObserver(refresh).observe(canvas);
  new MutationObserver(refresh).observe(canvas, { attributes: true, attributeFilter: ['data-mode'] });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  }).observe(canvas);
  motion.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', refresh);
  for (const event of ['focus', 'blur', 'resize']) window.addEventListener(event, refresh);
  refresh();
})();
