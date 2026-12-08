// Camera-only motion tracking (used where the browser has no AR tracking, e.g. iPhone Safari).
// Compares each camera frame with the previous one:
//  • the whole picture sliding left/right  → you turned (how many degrees)
//  • the picture growing / shrinking        → you moved forward / backward
// No gyroscope, no compass.

function grayFrame(ctx, video, W, H) {
  ctx.drawImage(video, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  const g = new Float32Array(W * H);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = d[j] * 0.3 + d[j + 1] * 0.59 + d[j + 2] * 0.11;
  return g;
}
function half(g, W, H) {
  const w = W >> 1, h = H >> 1, o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = 2 * y * W + 2 * x;
    o[y * w + x] = (g[i] + g[i + 1] + g[i + W] + g[i + W + 1]) / 4;
  }
  return o;
}
// cost of "content moved by (dx,dy)" inside a box
function cost(a, b, W, H, x0, y0, w, h, dx, dy, st) {
  let s = 0, n = 0;
  for (let y = y0; y < y0 + h; y += st) {
    const yy = y + dy;
    if (yy < 0 || yy >= H) continue;
    for (let x = x0; x < x0 + w; x += st) {
      const xx = x + dx;
      if (xx < 0 || xx >= W) continue;
      s += Math.abs(a[y * W + x] - b[yy * W + xx]);
      n++;
    }
  }
  return n > (w * h) / (st * st) / 3 ? s / n : Infinity;
}
function match(a, b, W, H, x0, y0, w, h, cx, cy, r, st) {
  let best = Infinity, bx = cx, by = cy;
  const C = {};
  for (let dy = cy - r; dy <= cy + r; dy++) for (let dx = cx - r; dx <= cx + r; dx++) {
    const c = cost(a, b, W, H, x0, y0, w, h, dx, dy, st);
    C[dx + "," + dy] = c;
    if (c < best) { best = c; bx = dx; by = dy; }
  }
  // sub-pixel refinement (parabola through the neighbours)
  const sub = (m, c0, p) => { const d = m - 2 * c0 + p; return isFinite(d) && d > 0 ? (0.5 * (m - p)) / d : 0; };
  const fx = sub(C[bx - 1 + "," + by], best, C[bx + 1 + "," + by]);
  const fy = sub(C[bx + "," + (by - 1)], best, C[bx + "," + (by + 1)]);
  return { dx: bx + Math.max(-0.5, Math.min(0.5, fx)), dy: by + Math.max(-0.5, Math.min(0.5, fy)), c: best };
}

function contrast(g, W, x0, y0, w, h) {
  let s = 0, s2 = 0, n = 0;
  for (let y = y0; y < y0 + h; y += 2) for (let x = x0; x < x0 + w; x += 2) { const v = g[y * W + x]; s += v; s2 += v * v; n++; }
  const m = s / n;
  return Math.sqrt(Math.max(0, s2 / n - m * m));
}

// prev/cur: grey frames W×H, dt seconds apart → { turn (radians, + = left), grow (1/s, + = forward) }
export function estimate(prev, cur, W, H, dt) {
  // 1) overall slide, coarse, at half size
  const hw = W >> 1, hh = H >> 1;
  const g = match(half(prev, W, H), half(cur, W, H), hw, hh, Math.round(hw * 0.15), Math.round(hh * 0.15), Math.round(hw * 0.7), Math.round(hh * 0.7), 0, 0, 12, 2);
  const gx = Math.round(g.dx * 2), gy = Math.round(g.dy * 2);
  // 2) four boxes at full size: left, right, top, bottom
  const bw = Math.round(W * 0.24), bh = Math.round(H * 0.2);
  const box = (x0, y0) => {
    x0 = Math.round(x0); y0 = Math.round(y0);
    return { ...match(prev, cur, W, H, x0, y0, bw, bh, gx, gy, 6, 1), k: contrast(prev, W, x0, y0, bw, bh) };
  };
  const L = box(W * 0.1, H * 0.5 - bh / 2), R = box(W * 0.9 - bw, H * 0.5 - bh / 2);
  const T = box(W * 0.5 - bw / 2, H * 0.1), B = box(W * 0.5 - bw / 2, H * 0.9 - bh);
  const sepX = W * 0.8 - bw, sepY = H * 0.8 - bh;
  const ok = (b) => b.k > 4 && isFinite(b.c);           // enough detail to track
  const hfov = (W < H ? 48 : 63) * (Math.PI / 180);
  let slide = ok(L) && ok(R) ? (L.dx + R.dx) / 2 : ok(L) ? L.dx : ok(R) ? R.dx : 0;
  const turn = slide * (hfov / W);                      // picture slides left = you turned right
  let gr = 0, parts = 0;
  if (ok(L) && ok(R)) { gr += (R.dx - L.dx) / sepX; parts++; }
  if (ok(T) && ok(B)) { gr += (B.dy - T.dy) / sepY; parts++; }
  const grow = parts && Math.abs(gx) < 18 ? gr / parts / dt : 0;
  return { turn, grow, dt };
}

export function startFlow(video, onMotion) {
  const cv = document.createElement("canvas");
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  let W = 0, H = 0, prev = null, prevT = 0, stop = false, timer = 0;

  function tick() {
    if (stop) return;
    timer = setTimeout(tick, 66);
    if (!video.videoWidth || video.readyState < 2) return;
    if (!W) {
      const k = 160 / Math.max(video.videoWidth, video.videoHeight);
      W = cv.width = Math.round(video.videoWidth * k) & ~1;
      H = cv.height = Math.round(video.videoHeight * k) & ~1;
    }
    const cur = grayFrame(ctx, video, W, H), t = performance.now();
    if (prev) onMotion(estimate(prev, cur, W, H, (t - prevT) / 1000));
    prev = cur; prevT = t;
  }
  tick();
  return () => { stop = true; clearTimeout(timer); };
}
