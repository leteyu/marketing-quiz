/* ==========================================================================
   anatomy.js v7 — Crafted Isometric SVG Mechanical Explainers for Marketing
   Follows Anatomy craft rules:
     - Solid 4-tone shaded prisms + corner bevels + sideSeam wrapping corners
     - Painter's order sorted back-to-front by depthOf()
     - Base plate on 4 feet + corner screws + grooves + ruler strip + engraved label plate
     - Single `lit` focal accent per figure; dual-layer soft shadow (zero SVG blur filter)
     - Single-source-of-truth readout (phase word & number from same animated instant)
     - IntersectionObserver + view-active gating + idle tour + keyboard/a11y + reduced-motion
   ========================================================================== */
(function (global) {
  'use strict';

  const r1 = (n) => Math.round(n * 10) / 10;
  const DEG = Math.PI / 180;
  const FX = () => global.QuizFX;
  const fmtInt = (n) => new Intl.NumberFormat('zh-CN').format(Math.round(n));

  /* ---------- Core Isometric Projection Kit ---------- */
  function makeCamera(azimuthDeg = 42, elevationDeg = 30) {
    const a = azimuthDeg * DEG;
    const e = elevationDeg * DEG;
    return { ca: Math.cos(a), sa: Math.sin(a), ce: Math.cos(e), se: Math.sin(e) };
  }

  function projRaw([x, y, z], cam) {
    const sx = -x * cam.sa + y * cam.ca;
    const sy = (x * cam.ca + y * cam.sa) * cam.se - z * cam.ce;
    return [sx, sy];
  }

  function depthOf([x, y, z], P) {
    const c = P.cam;
    return (x * c.ca + y * c.sa) * c.ce + z * c.se;
  }

  function iso(pt, P) {
    const [sx, sy] = projRaw(pt, P.cam);
    return [r1(P.ox + sx * P.s), r1(P.oy + sy * P.s)];
  }

  function fitProjection(points, width, height, { pad = 26, azimuth = 42, elevation = 30 } = {}) {
    const cam = makeCamera(azimuth, elevation);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of points) {
      const [sx, sy] = projRaw(p, cam);
      if (sx < minX) minX = sx;
      if (sx > maxX) maxX = sx;
      if (sy < minY) minY = sy;
      if (sy > maxY) maxY = sy;
    }
    const spanX = Math.max(1e-3, maxX - minX);
    const spanY = Math.max(1e-3, maxY - minY);
    const s = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
    const ox = width / 2 - ((minX + maxX) / 2) * s;
    const oy = height / 2 - ((minY + maxY) / 2) * s;
    return { ox, oy, s, cam };
  }

  function polyPath(pts, closed = true) {
    if (!pts.length) return '';
    let d = `M${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) d += `L${pts[i][0]} ${pts[i][1]}`;
    return closed ? d + 'Z' : d;
  }

  function ringOf(plan, steps = 5) {
    const { x, y, w, d, r } = plan;
    const rad = Math.max(0, Math.min(r || 0, w / 2, d / 2));
    const pts = [];
    const corners = [
      [x + w - rad, y + rad, -Math.PI / 2, 0],
      [x + w - rad, y + d - rad, 0, Math.PI / 2],
      [x + rad, y + d - rad, Math.PI / 2, Math.PI],
      [x + rad, y + rad, Math.PI, Math.PI * 1.5]
    ];
    for (const [cx, cy, a0, a1] of corners) {
      if (rad <= 0.01) { pts.push([cx, cy]); continue; }
      for (let i = 0; i <= steps; i++) {
        const a = a0 + ((a1 - a0) * i) / steps;
        pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
      }
    }
    return pts;
  }

  function circleRing(cx, cy, r, steps = 28) {
    const pts = [];
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    return pts;
  }

  function insetPlan(plan, by) {
    return {
      x: plan.x + by,
      y: plan.y + by,
      w: Math.max(0.5, plan.w - by * 2),
      d: Math.max(0.5, plan.d - by * 2),
      r: Math.max(0, (plan.r || 0) - by)
    };
  }

  function cornersOf(plan, inset = 0) {
    return [
      [plan.x + inset, plan.y + inset],
      [plan.x + plan.w - inset, plan.y + inset],
      [plan.x + plan.w - inset, plan.y + plan.d - inset],
      [plan.x + inset, plan.y + plan.d - inset]
    ];
  }

  function boxCorners(plan, z0, z1) {
    const out = [];
    for (const [x, y] of cornersOf(plan, 0)) out.push([x, y, z0], [x, y, z1]);
    return out;
  }

  function convexHull(pts) {
    const s = pts.slice().sort((a, b) => a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]);
    if (s.length <= 2) return s;
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [];
    for (const p of s) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
      lower.push(p);
    }
    const upper = [];
    for (let i = s.length - 1; i >= 0; i--) {
      const p = s[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
      upper.push(p);
    }
    upper.pop();
    lower.pop();
    return lower.concat(upper);
  }

  function lightScore(nx, ny) {
    const lx = -0.35, ly = 0.85;
    const mag = Math.hypot(lx, ly);
    return (nx * lx + ny * ly) / mag;
  }

  function ensureCW(ring) {
    let area = 0;
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const p0 = ring[i], p1 = ring[(i + 1) % n];
      area += p0[0] * p1[1] - p1[0] * p0[1];
    }
    return area > 0 ? ring : ring.slice().reverse();
  }

  /* Side seam wrapping visible front corners edge-to-edge (craft.md §3) */
  function sideSeamSvg(plan, z, P, steps = 4, tone = 'faint') {
    const pts = ensureCW(ringOf(plan, steps));
    const n = pts.length;
    const viewX = P.cam.ca, viewY = P.cam.sa;
    const segs = [];
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) continue;
      const nx = dy / len, ny = -dx / len;
      if (nx * viewX + ny * viewY > -0.01) {
        segs.push(polyPath([iso([a[0], a[1], z], P), iso([b[0], b[1], z], P)], false));
      }
    }
    return segs.length ? `<path class="iso-line-${tone}" d="${segs.join('')}"/>` : '';
  }

  function sideArcSvg(cx, cy, r, z, P, steps = 24, tone = 'faint') {
    const pts = ensureCW(circleRing(cx, cy, r, steps));
    const n = pts.length;
    const viewX = P.cam.ca, viewY = P.cam.sa;
    const segs = [];
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) continue;
      const nx = dy / len, ny = -dx / len;
      if (nx * viewX + ny * viewY > -0.01) {
        segs.push(polyPath([iso([a[0], a[1], z], P), iso([b[0], b[1], z], P)], false));
      }
    }
    return segs.length ? `<path class="iso-line-${tone}" d="${segs.join('')}"/>` : '';
  }

  function extrudeSolid(ring, z0, h, P, opts = {}) {
    const lit = !!opts.lit;
    const bevel = opts.bevel || 0;
    const z1 = z0 + h;
    const pts = ensureCW(ring);
    const n = pts.length;
    const viewX = P.cam.ca, viewY = P.cam.sa;

    const buckets = [[], [], [], []];
    const visIndices = [];

    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) continue;
      const nx = dy / len, ny = -dx / len;
      if (nx * viewX + ny * viewY > -0.01) {
        visIndices.push(i);
        const s = lightScore(nx, ny);
        const bIdx = Math.max(0, Math.min(3, Math.floor(((s + 1) / 2) * 3.99)));
        buckets[bIdx].push(polyPath([
          iso([a[0], a[1], z0], P),
          iso([b[0], b[1], z0], P),
          iso([b[0], b[1], z1], P),
          iso([a[0], a[1], z1], P)
        ], true));
      }
    }

    const topPts = pts.map(([x, y]) => iso([x, y, z1], P));
    const botPts = pts.map(([x, y]) => iso([x, y, z0], P));
    const topD = polyPath(topPts, true);
    const outlineD = polyPath(convexHull(topPts.concat(botPts)), true);

    const creaseSegs = [];
    for (const i of visIndices) {
      const a = pts[i], b = pts[(i + 1) % n];
      creaseSegs.push(polyPath([iso([a[0], a[1], z1], P), iso([b[0], b[1], z1], P)], false));
    }

    let bevelD = '';
    if (bevel > 0 && h >= 1.5) {
      const cx = pts.reduce((acc, p) => acc + p[0], 0) / n;
      const cy = pts.reduce((acc, p) => acc + p[1], 0) / n;
      const inset = pts.map(([x, y]) => {
        const vx = cx - x, vy = cy - y;
        const ml = Math.hypot(vx, vy) || 1;
        return [x + (vx / ml) * bevel, y + (vy / ml) * bevel];
      });
      const bSegs = [];
      for (const i of visIndices) {
        const a = inset[i], b = inset[(i + 1) % n];
        bSegs.push(polyPath([iso([a[0], a[1], z1], P), iso([b[0], b[1], z1], P)], false));
      }
      bevelD = bSegs.join('');
    }

    const fillCls = lit ? 'iso-lit-fill' : 'iso-fill';
    const topCls = lit ? 'iso-lit-top' : 'iso-top';
    const edgeCls = lit ? 'iso-lit-edge' : 'iso-edge';
    const inner = opts.inner || '';

    let out = `<g>`;
    out += `<path class="${fillCls}" d="${outlineD}"/>`;
    if (!lit) {
      for (let b = 0; b < 4; b++) {
        if (buckets[b].length) out += `<path class="iso-shade-${b}" d="${buckets[b].join('')}"/>`;
      }
    }
    out += `<path class="${topCls}" d="${topD}"/>`;
    if (creaseSegs.length && !opts.noCrease) {
      out += `<path class="${lit ? 'iso-line-mid' : 'iso-line-faint'}" d="${creaseSegs.join('')}"/>`;
    }
    if (bevelD) out += `<path class="iso-line-lo" d="${bevelD}"/>`;
    if (inner) out += inner;
    out += `<path class="${edgeCls}" d="${outlineD}"/>`;
    out += `</g>`;
    return out;
  }

  function slabSvg(plan, z0, h, P, opts = {}) {
    return extrudeSolid(ringOf(plan, opts.steps || 4), z0, h, P, opts);
  }
  function cylSvg(cx, cy, r, z0, h, P, opts = {}) {
    return extrudeSolid(circleRing(cx, cy, r, opts.steps || 28), z0, h, P, opts);
  }
  function haloSvg(plan, z, P) {
    const outer = ringOf(insetPlan(plan, -6), 4).map(([x, y]) => iso([x, y, z], P));
    const inner = ringOf(insetPlan(plan, -1.5), 4).map(([x, y]) => iso([x, y, z], P));
    return `<path class="iso-halo-outer" d="${polyPath(outer, true)}"/><path class="iso-halo-inner" d="${polyPath(inner, true)}"/>`;
  }
  function lineTopSvg(a, b, z, P, tone = 'lo', free = false) {
    return `<path class="iso-line-${tone}"${free ? ' data-free="true"' : ''} d="${polyPath([iso([a[0], a[1], z], P), iso([b[0], b[1], z], P)], false)}"/>`;
  }
  function planLineSvg(plan, z, P, tone = 'faint', steps = 4) {
    const pts = ringOf(plan, steps).map(([x, y]) => iso([x, y, z], P));
    return `<path class="iso-line-${tone}" d="${polyPath(pts, true)}"/>`;
  }
  function ringFaceSvg(cx, cy, r, z, P, tone = 'lo', steps = 20) {
    const pts = circleRing(cx, cy, r, steps).map(([x, y]) => iso([x, y, z], P));
    return `<path class="iso-line-${tone}" d="${polyPath(pts, true)}"/>`;
  }
  function dotSvg(pt, P, r = 1.2, cls = 'iso-dot-mid') {
    const [sx, sy] = iso(pt, P);
    return `<circle class="${cls}" cx="${sx}" cy="${sy}" r="${r}"/>`;
  }
  function knurlSvg(cx, cy, r, z0, z1, count, P) {
    const viewX = P.cam.ca, viewY = P.cam.sa;
    const segs = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const nx = Math.cos(a), ny = Math.sin(a);
      if (nx * viewX + ny * viewY > 0.08) {
        const px = cx + nx * r, py = cy + ny * r;
        segs.push(polyPath([iso([px, py, z0], P), iso([px, py, z1], P)], false));
      }
    }
    return segs.length ? `<path class="iso-line-lo" d="${segs.join('')}"/>` : '';
  }
  function topTicksSvg(from, to, step, every, edgeY, z, lens, P) {
    const minor = [], major = [];
    let idx = 0;
    for (let x = from; x <= to + 0.01; x += step) {
      const isMaj = idx % every === 0;
      const len = isMaj ? lens[1] : lens[0];
      const d = polyPath([iso([x, edgeY, z], P), iso([x, edgeY + len, z], P)], false);
      (isMaj ? major : minor).push(d);
      idx++;
    }
    return `<path class="iso-line-lo" d="${minor.join('')}"/><path class="iso-line-mid" d="${major.join('')}"/>`;
  }
  function radialTicksSvg(cx, cy, r, count, every, z, lens, P) {
    const minor = [], major = [];
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (i / count) * Math.PI * 2;
      const isMaj = i % every === 0;
      const r0 = r - (isMaj ? lens[1] : lens[0]);
      const p0 = iso([cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, z], P);
      const p1 = iso([cx + Math.cos(a) * r, cy + Math.sin(a) * r, z], P);
      (isMaj ? major : minor).push(polyPath([p0, p1], false));
    }
    return `<path class="iso-line-lo" d="${minor.join('')}"/><path class="iso-line-mid" d="${major.join('')}"/>`;
  }

  /* Shared instrument base plate: 4 feet + slab + sideSeam + bevel + groove + corner screws + ruler strip + label plate */
  function drawBasePlate(plan, P, { ruler = true, label = true, rulerTicks = null } = {}) {
    const out = [];
    out.push(haloSvg(plan, -16, P));
    const feet = cornersOf(plan, 18).sort((a, b) => depthOf([a[0], a[1], 0], P) - depthOf([b[0], b[1], 0], P));
    for (const [fx, fy] of feet) {
      out.push(cylSvg(fx, fy, 6.5, -16, 2, P, { steps: 18 }));
      out.push(cylSvg(fx, fy, 4.8, -14, 4, P, { steps: 18 }));
    }
    out.push(slabSvg(plan, -10, 10, P, {
      bevel: 1.4,
      steps: 6,
      inner: sideSeamSvg(plan, -5, P, 6, 'faint')
    }));
    out.push(planLineSvg(insetPlan(plan, 4.5), 0, P, 'faint', 5));
    for (const [sx, sy] of cornersOf(plan, 9.5)) {
      out.push(ringFaceSvg(sx, sy, 2.2, 0, P, 'lo', 14));
      out.push(dotSvg([sx, sy, 0], P, 1.0, 'iso-dot-mid'));
    }
    if (ruler) {
      const strip = { x: plan.x + 22, y: plan.y + plan.d - 14, w: plan.w - 78, d: 6.5, r: 1 };
      out.push(slabSvg(strip, 0, 0.9, P, { steps: 2, noCrease: true }));
      if (typeof rulerTicks === 'function') {
        out.push(rulerTicks(strip));
      } else {
        out.push(topTicksSvg(strip.x + 5, strip.x + strip.w - 5, 6, 5, strip.y + 0.1, 0.9, [2, 4.2], P));
      }
    }
    if (label) {
      const lp = { x: plan.x + plan.w - 48, y: plan.y + plan.d - 16, w: 34, d: 10, r: 1.2 };
      out.push(slabSvg(lp, 0, 0.9, P, { steps: 2, noCrease: true }));
      out.push(planLineSvg(insetPlan(lp, 1.4), 0.9, P, 'faint', 2));
      // Rule lines standing for engraved text explicitly flagged data-free
      out.push(lineTopSvg([lp.x + 5, lp.y + 3.2], [lp.x + 25, lp.y + 3.2], 0.9, P, 'lo', true));
      out.push(lineTopSvg([lp.x + 5, lp.y + 5.6], [lp.x + 19, lp.y + 5.6], 0.9, P, 'lo', true));
      out.push(lineTopSvg([lp.x + 5, lp.y + 8.0], [lp.x + 22, lp.y + 8.0], 0.9, P, 'lo', true));
      out.push(dotSvg([lp.x + 2.6, lp.y + 5, 0.9], P, 0.7, 'iso-dot-mid'));
      out.push(dotSvg([lp.x + 31.4, lp.y + 5, 0.9], P, 0.7, 'iso-dot-mid'));
    }
    return out.join('');
  }

  /* Quiet polite announcer (debounced 700ms so sliders don't spam screen readers) */
  let announceTimer = null;
  function announce(msg) {
    const el = document.getElementById('lab-live-region');
    if (!el || !msg) return;
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => {
      el.textContent = msg;
    }, 700);
  }

  /* Shared Lab visibility coordinator (pauses loops & tours offscreen or on other views) */
  let labActive = false;
  const controllers = [];

  function registerController(ctrl) {
    controllers.push(ctrl);
    if ('IntersectionObserver' in window && ctrl.stageEl) {
      const io = new IntersectionObserver((entries) => {
        const latest = entries[entries.length - 1];
        ctrl.setVisible(!!latest && latest.isIntersecting);
      }, { rootMargin: '120px 0px' });
      io.observe(ctrl.stageEl);
    } else {
      ctrl.setVisible(true);
    }
  }

  function setActive(active) {
    labActive = !!active;
    controllers.forEach((c) => c.syncRun());
  }

  /* ==========================================================================
     FIG 1: 分销渠道接触效率仪 (Channel Efficiency & Contact-Reduction Rig)
     Maps 1-to-1 to Q230 & Q332 (3×3 = 9 direct vs 3+3 = 6 mediated)
     Hub turret physically slides along the center track & lifts when engaged!
     ========================================================================== */
  function createChannelFigure(stageEl, readoutEl) {
    if (!stageEl) return null;
    const W = 600, H = 320;
    const PLATE = { x: -120, y: -62, w: 240, d: 124, r: 7 };
    const P = fitProjection(boxCorners(PLATE, -16, 48), W, H, { pad: 24, azimuth: 42, elevation: 31 });

    let state = { m: 3, n: 3, mode: 'mediated' };
    let animHub = 1; // 1 = engaged center, 0 = parked rear
    let rafId = null, lastT = 0, visible = false, touring = false, tourClock = 0, idleTimer = null, resumeTimer = null;

    function nodePositions(count, xPos) {
      const span = 72;
      const ys = [];
      for (let i = 0; i < count; i++) {
        ys.push([xPos, count === 1 ? 0 : -span / 2 + (span * i) / (count - 1) - 5]);
      }
      return ys;
    }

    function describeState() {
      const { m, n, mode } = state;
      const dCnt = m * n, mCnt = m + n;
      return mode === 'mediated'
        ? `经 1 个中间商模式，${m} 个生产者与 ${n} 个顾客共需 ${mCnt} 次联系，较直连节省 ${dCnt - mCnt} 次`
        : `直接渠道模式，${m} 个生产者与 ${n} 个顾客共需 ${dCnt} 次联系`;
    }

    function draw() {
      const { m, n } = state;
      const engaged = animHub >= 0.55;
      const prods = nodePositions(m, -82);
      const cons = nodePositions(n, 82);
      const hubY = -39 + animHub * 34; // glides from rear (-39) into center (-5)
      const hubH = 16 + animHub * 20;  // rises from 16 to 36

      const items = [];
      const pushItem = (depthPt, svg) => items.push({ k: depthOf(depthPt, P), svg });

      // Side rails + end stop caps + screw dots
      const lRail = { x: -89, y: -50, w: 14, d: 90, r: 2 };
      const rRail = { x: 75, y: -50, w: 14, d: 90, r: 2 };
      const cRail = { x: -6, y: -49, w: 12, d: 88, r: 1.5 };
      pushItem([-82, -5, 1], slabSvg(lRail, 0, 3.2, P, { bevel: 0.4, inner: sideSeamSvg(lRail, 1.6, P, 3) }) + dotSvg([-82, -47, 3.2], P, 0.9) + dotSvg([-82, 37, 3.2], P, 0.9));
      pushItem([82, -5, 1], slabSvg(rRail, 0, 3.2, P, { bevel: 0.4, inner: sideSeamSvg(rRail, 1.6, P, 3) }) + dotSvg([82, -47, 3.2], P, 0.9) + dotSvg([82, 37, 3.2], P, 0.9));
      pushItem([0, -5, 0.5], slabSvg(cRail, 0, 2.2, P, { steps: 2, inner: sideSeamSvg(cRail, 1.1, P, 2) }));

      // Terminal posts with collar rings & solder dots
      for (const [px, py] of prods) {
        pushItem([px, py, 14], cylSvg(px, py, 6.2, 3.2, 4, P, { steps: 18 }) + cylSvg(px, py, 4.4, 7.2, 16, P, { steps: 18, inner: sideArcSvg(px, py, 4.4, 15, P, 18) }) + ringFaceSvg(px, py, 2.4, 23.2, P, 'lo', 14) + dotSvg([px, py, 23.2], P, 1.4, 'iso-dot-hi'));
      }
      for (const [cx, cy] of cons) {
        pushItem([cx, cy, 14], cylSvg(cx, cy, 6.2, 3.2, 4, P, { steps: 18 }) + cylSvg(cx, cy, 4.4, 7.2, 16, P, { steps: 18, inner: sideArcSvg(cx, cy, 4.4, 15, P, 18) }) + ringFaceSvg(cx, cy, 2.4, 23.2, P, 'lo', 14) + dotSvg([cx, cy, 23.2], P, 1.4, 'iso-dot-hi'));
      }

      // Sliding Intermediary Hub Turret (the one `lit` focal accent when engaged)
      const turretBase = { x: -11, y: hubY - 11, w: 22, d: 22, r: 3.5 };
      const turretSvg =
        slabSvg(turretBase, 2.2, 6, P, { bevel: 0.5, inner: sideSeamSvg(turretBase, 5.2, P, 3) }) +
        cylSvg(0, hubY, 8.2, 8.2, hubH - 8.2, P, { lit: engaged, steps: 26, bevel: 0.4, inner: engaged ? '' : sideArcSvg(0, hubY, 8.2, 12, P, 22) }) +
        (engaged ? knurlSvg(0, hubY, 8.2, 14, 20, 20, P) : '') +
        ringFaceSvg(0, hubY, 4.2, hubH, P, engaged ? 'hi' : 'lo', 16) +
        dotSvg([0, hubY, hubH], P, 2.0, engaged ? 'iso-dot-hi' : 'iso-dot-mid');
      pushItem([0, hubY, hubH / 2 + 2], turretSvg);

      // Wires (rendered cleanly above posts with terminal dots)
      const wireLayer = [];
      if (engaged) {
        const hubTop = iso([0, hubY, hubH], P);
        for (const [px, py] of prods) {
          const p0 = iso([px, py, 23.2], P);
          const mid = iso([px / 2, (py + hubY) / 2, 39], P);
          wireLayer.push(`<path class="iso-wire-active iso-wire-flow" d="M${p0[0]} ${p0[1]}Q${mid[0]} ${mid[1]} ${hubTop[0]} ${hubTop[1]}"/>`);
          wireLayer.push(`<circle class="iso-dot-accent" cx="${p0[0]}" cy="${p0[1]}" r="2.2"/>`);
        }
        for (const [cx, cy] of cons) {
          const p0 = iso([cx, cy, 23.2], P);
          const mid = iso([cx / 2, (cy + hubY) / 2, 39], P);
          wireLayer.push(`<path class="iso-wire-active iso-wire-flow" d="M${hubTop[0]} ${hubTop[1]}Q${mid[0]} ${mid[1]} ${p0[0]} ${p0[1]}"/>`);
          wireLayer.push(`<circle class="iso-dot-accent" cx="${p0[0]}" cy="${p0[1]}" r="2.2"/>`);
        }
      } else {
        for (const [px, py] of prods) {
          const p0 = iso([px, py, 23.2], P);
          for (const [cx, cy] of cons) {
            const p1 = iso([cx, cy, 23.2], P);
            const lift = 31 + ((py + cy) * 0.08);
            const mid = iso([0, (py + cy) / 2, lift], P);
            wireLayer.push(`<path class="iso-wire-muted" d="M${p0[0]} ${p0[1]}Q${mid[0]} ${mid[1]} ${p1[0]} ${p1[1]}"/>`);
          }
          wireLayer.push(`<circle class="iso-dot-hi" cx="${p0[0]}" cy="${p0[1]}" r="2"/>`);
        }
        for (const [cx, cy] of cons) {
          const p1 = iso([cx, cy, 23.2], P);
          wireLayer.push(`<circle class="iso-dot-hi" cx="${p1[0]}" cy="${p1[1]}" r="2"/>`);
        }
      }

      items.sort((a, b) => a.k - b.k);
      stageEl.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="分销渠道接触效率等距机械仪">${drawBasePlate(PLATE, P) + items.map((x) => x.svg).join('') + wireLayer.join('')}</svg>`;

      // Readout strictly derived from the animated instant `engaged`
      const directCnt = m * n;
      const medCnt = m + n;
      const savedPct = Math.round(((directCnt - medCnt) / directCnt) * 1000) / 10;
      if (readoutEl) {
        readoutEl.textContent = engaged
          ? `中间商 ${medCnt} 次 · 省 ${directCnt - medCnt} 次 (${savedPct}%)`
          : `直连 ${directCnt} 次 · 中间商仅 ${medCnt} 次`;
      }
    }

    function pauseTour() {
      touring = false;
      clearTimeout(idleTimer);
      clearTimeout(resumeTimer);
      resumeTimer = setTimeout(() => {
        if (labActive && visible && !FX().isReducedMotion()) {
          touring = true;
          syncRun();
        }
      }, 3600);
    }

    function tick(now) {
      const dt = lastT ? Math.min((now - lastT) / 1000, 1 / 30) : 1 / 60;
      lastT = now;
      const calm = FX().isReducedMotion();
      if (touring && !calm) {
        tourClock += dt;
        const desired = Math.floor(tourClock / 3.4) % 2 === 0 ? 'mediated' : 'direct';
        if (state.mode !== desired) {
          state.mode = desired;
          document.querySelectorAll('[data-ch-mode]').forEach((b) => b.classList.toggle('active', b.dataset.chMode === desired));
        }
      }
      const targetHub = state.mode === 'mediated' ? 1 : 0;
      animHub = FX().follow(animHub, targetHub, dt, 0.18, calm);
      draw();
      const settled = !touring && animHub === targetHub;
      rafId = (labActive && visible && !document.hidden && !settled) ? requestAnimationFrame(tick) : null;
    }

    function syncRun() {
      if (!labActive || !visible || document.hidden) {
        if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
        clearTimeout(idleTimer);
        return;
      }
      draw();
      if (!FX().isReducedMotion() && !touring && !resumeTimer && !idleTimer) {
        idleTimer = setTimeout(() => {
          idleTimer = null;
          if (labActive && visible && !FX().isReducedMotion()) { touring = true; syncRun(); }
        }, 1400);
      }
      const targetHub = state.mode === 'mediated' ? 1 : 0;
      if (rafId === null && (touring || animHub !== targetHub)) {
        lastT = 0;
        rafId = requestAnimationFrame(tick);
      }
    }

    // Direct pointer/keyboard interaction on stage
    stageEl.addEventListener('click', () => {
      pauseTour();
      const next = state.mode === 'mediated' ? 'direct' : 'mediated';
      state.mode = next;
      document.querySelectorAll('[data-ch-mode]').forEach((b) => b.classList.toggle('active', b.dataset.chMode === next));
      announce(describeState());
      syncRun();
    });
    stageEl.addEventListener('pointerenter', () => { touring = false; clearTimeout(idleTimer); });
    stageEl.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault(); stageEl.click();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault(); pauseTour();
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        if (e.shiftKey) {
          state.n = Math.max(2, Math.min(5, state.n + delta));
          const el = document.getElementById('rng-ch-n');
          if (el) el.value = String(state.n);
          const lbl = document.getElementById('val-ch-n');
          if (lbl) lbl.textContent = String(state.n);
        } else {
          state.m = Math.max(2, Math.min(5, state.m + delta));
          const el = document.getElementById('rng-ch-m');
          if (el) el.value = String(state.m);
          const lbl = document.getElementById('val-ch-m');
          if (lbl) lbl.textContent = String(state.m);
        }
        announce(describeState());
        draw();
      }
    });

    const ctrl = {
      stageEl,
      setVisible(v) { visible = v; syncRun(); },
      syncRun,
      update(next, fromUser = true) {
        if (fromUser) pauseTour();
        state = { ...state, ...next };
        if (fromUser) announce(describeState());
        draw();
        if (rafId === null && labActive && visible && !document.hidden) {
          lastT = 0;
          rafId = requestAnimationFrame(tick);
        }
      }
    };
    registerController(ctrl);
    draw();
    return ctrl;
  }

  /* ==========================================================================
     FIG 2: 盈亏平衡与单位固定成本台 (Break-Even & Cost-Volume Instrument)
     Maps 1-to-1 to Q242, Q396, Q199, Q33, Q140, Q88
     ========================================================================== */
  function createBreakevenFigure(stageEl, readoutEl) {
    if (!stageEl) return null;
    const W = 600, H = 320;
    const PLATE = { x: -125, y: -62, w: 250, d: 124, r: 7 };
    const P = fitProjection(boxCorners(PLATE, -16, 48), W, H, { pad: 24, azimuth: 48, elevation: 30 });

    const qMin = 40, qMax = 500;
    const railX0 = -98, railX1 = 44;
    let target = { f: 10000, p: 100, v: 50, q: 200 };
    let anim = { f: 10000, p: 100, v: 50, q: 200 };
    let rafId = null, lastT = 0, visible = false;

    function syncAria() {
      const margin = Math.max(5, target.p - target.v);
      const qStar = Math.round(target.f / margin);
      const uf = (target.f / Math.max(1, target.q)).toFixed(1);
      stageEl.setAttribute('aria-valuenow', String(target.q));
      stageEl.setAttribute('aria-valuetext', `产量 ${target.q} 件，保本点 ${qStar} 件，单位固定成本 ${uf} 元`);
    }

    function draw() {
      const { f, p, v, q } = anim;
      const margin = Math.max(5, p - v);
      const qStar = f / margin;
      const unitFixed = f / Math.max(1, q);
      const profit = Math.round((p - v) * q - f);
      const overRange = qStar > qMax;

      const frac = Math.max(0, Math.min(1, (q - qMin) / (qMax - qMin)));
      const starFrac = Math.max(0, Math.min(1, (qStar - qMin) / (qMax - qMin)));
      const carX = railX0 + (railX1 - railX0) * frac;
      const starX = railX0 + (railX1 - railX0) * starFrac;

      const items = [];
      const push = (pt, svg) => items.push({ k: depthOf(pt, P), svg });

      // Rear Fixed-Cost Height Pedestal (proportional to F)
      const fHeight = 14 + ((f - 4000) / 16000) * 26;
      const fPlan = { x: -94, y: -44, w: 72, d: 18, r: 2.5 };
      push([-56, -34, fHeight / 2], slabSvg(fPlan, 0, fHeight, P, { bevel: 0.6, inner: sideSeamSvg(fPlan, fHeight * 0.5, P, 3) }));

      // Twin rails + end stops with corner screw dots
      push([-27, -14, 2], slabSvg({ x: railX0 - 4, y: -16, w: railX1 - railX0 + 8, d: 4.5, r: 1 }, 0, 3.2, P, { steps: 2 }));
      push([-27, 16, 2], slabSvg({ x: railX0 - 4, y: 13.5, w: railX1 - railX0 + 8, d: 4.5, r: 1 }, 0, 3.2, P, { steps: 2 }));
      push([railX0 - 6, 1, 4], slabSvg({ x: railX0 - 10, y: -18, w: 6, d: 38, r: 1.5 }, 0, 10, P, { bevel: 0.4 }) + dotSvg([railX0 - 7, -10, 10], P, 0.8) + dotSvg([railX0 - 7, 12, 10], P, 0.8));
      push([railX1 + 6, 1, 4], slabSvg({ x: railX1 + 4, y: -18, w: 6, d: 38, r: 1.5 }, 0, 10, P, { bevel: 0.4 }) + dotSvg([railX1 + 7, -10, 10], P, 0.8) + dotSvg([railX1 + 7, 12, 10], P, 0.8));

      // Break-even marker gate (glides smoothly to Q*)
      push([starX, -14, 15], slabSvg({ x: starX - 1.6, y: -16, w: 3.2, d: 3.2, r: 0.6 }, 3.2, 26, P, { steps: 2 }));
      push([starX, -14, 30], cylSvg(starX, -14, 3.4, 29.2, 2.6, P, { steps: 14 }) + dotSvg([starX, -14, 31.8], P, 1.3, 'iso-dot-hi'));

      // Detailed carriage (corner bushings + screws + front knurled handle knob)
      const carPlan = { x: carX - 14, y: -17, w: 28, d: 36, r: 3 };
      const carSvg =
        slabSvg(carPlan, 3.2, 9, P, { lit: true, bevel: 0.5 }) +
        slabSvg({ x: carX - 8, y: -10, w: 16, d: 22, r: 2 }, 12.2, 5.5, P, { bevel: 0.3 }) +
        cylSvg(carX, 19, 3.2, 5.5, 4.5, P, { steps: 14 }) +
        knurlSvg(carX, 19, 3.2, 5.5, 10, 12, P) +
        dotSvg([carX - 9, -12, 12.2], P, 0.9, 'iso-dot-hi') +
        dotSvg([carX + 9, -12, 12.2], P, 0.9, 'iso-dot-hi') +
        dotSvg([carX - 9, 13, 12.2], P, 0.9, 'iso-dot-hi') +
        dotSvg([carX + 9, 13, 12.2], P, 0.9, 'iso-dot-hi');
      push([carX, 1, 9], carSvg);

      // Right-side Unit Fixed Cost Dial Gauge (F/Q needle)
      const gx = 84, gy = -4, gR = 24, gz = 0, gh = 13;
      const needleRatio = Math.max(0, Math.min(1, unitFixed / 250));
      const ang = -Math.PI * 0.8 + needleRatio * (Math.PI * 1.6);
      const nTail = iso([gx - Math.cos(ang) * 5, gy - Math.sin(ang) * 5, gz + gh + 0.3], P);
      const nTip = iso([gx + Math.cos(ang) * (gR - 4.5), gy + Math.sin(ang) * (gR - 4.5), gz + gh + 0.3], P);
      const dialSvg =
        cylSvg(gx, gy, gR, gz, gh, P, { steps: 36, bevel: 0.6, inner: sideArcSvg(gx, gy, gR, gz + gh - 3.6, P, 32) }) +
        knurlSvg(gx, gy, gR, gz + gh - 3.6, gz + gh, 44, P) +
        ringFaceSvg(gx, gy, gR - 2.4, gz + gh, P, 'lo', 36) +
        radialTicksSvg(gx, gy, gR - 3.2, 24, 4, gz + gh, [1.6, 3.3], P) +
        `<path class="iso-wire-active" data-free="true" d="M${nTail[0]} ${nTail[1]}L${nTip[0]} ${nTip[1]}"/>` +
        ringFaceSvg(gx, gy, 2.2, gz + gh, P, 'hi', 14) +
        dotSvg([gx, gy, gz + gh + 0.4], P, 1.4, 'iso-dot-hi');
      push([gx, gy, gh / 2], dialSvg);

      // Signal wire linking rail end to dial gauge
      const w0 = iso([railX1 + 10, 1, 5], P);
      const w1 = iso([gx - gR + 1, gy, 5], P);
      const wireSvg = `<path class="iso-wire-muted" d="M${w0[0]} ${w0[1]}L${w1[0]} ${w1[1]}"/><circle class="iso-dot-mid" cx="${w0[0]}" cy="${w0[1]}" r="1.8"/><circle class="iso-dot-mid" cx="${w1[0]}" cy="${w1[1]}" r="1.8"/>`;

      const plateSvg = drawBasePlate(PLATE, P, {
        rulerTicks: (strip) => topTicksSvg(railX0, railX1, (railX1 - railX0) / 16, 4, strip.y + 0.1, 0.9, [2, 4.2], P)
      });

      items.sort((a, b) => a.k - b.k);
      stageEl.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="盈亏平衡与单位固定成本测算台">${plateSvg + wireSvg + items.map((x) => x.svg).join('')}</svg>`;

      if (readoutEl) {
        const qStarText = overRange ? `${Math.round(qStar)}(超量程)` : String(Math.round(qStar));
        const st = Math.abs(profit) < Math.max(1, target.p * 0.1) ? '保本点' : (profit > 0 ? `盈利 +${fmtInt(profit)}` : `亏损 ${fmtInt(profit)}`);
        readoutEl.textContent = `Q*=${qStarText} · F/Q=${unitFixed.toFixed(1)} · ${st}`;
      }
    }

    function step(now) {
      const dt = lastT ? Math.min((now - lastT) / 1000, 1 / 30) : 1 / 60;
      lastT = now;
      const calm = FX().isReducedMotion();
      anim.f = FX().follow(anim.f, target.f, dt, 0.14, calm);
      anim.p = FX().follow(anim.p, target.p, dt, 0.14, calm);
      anim.v = FX().follow(anim.v, target.v, dt, 0.14, calm);
      anim.q = FX().follow(anim.q, target.q, dt, 0.12, calm);
      draw();
      const done = anim.f === target.f && anim.p === target.p && anim.v === target.v && anim.q === target.q;
      rafId = (labActive && visible && !document.hidden && !done) ? requestAnimationFrame(step) : null;
    }

    function syncRun() {
      if (!labActive || !visible || document.hidden) {
        if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
        return;
      }
      draw();
      const done = anim.f === target.f && anim.p === target.p && anim.v === target.v && anim.q === target.q;
      if (!done && rafId === null) { lastT = 0; rafId = requestAnimationFrame(step); }
    }

    // Direct 1:1 horizontal finger/pointer drag on Fig 2 isometric stage (vertical scroll stays native)
    (() => {
      let ptrId = null, sx = 0, sy = 0, locked = false, aborted = false, startQ = 200;
      stageEl.addEventListener('pointerdown', (e) => {
        if (ptrId !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
        ptrId = e.pointerId; sx = e.clientX; sy = e.clientY; locked = false; aborted = false; startQ = target.q;
      });
      stageEl.addEventListener('pointermove', (e) => {
        if (e.pointerId !== ptrId || aborted) return;
        const dx = e.clientX - sx, dy = e.clientY - sy;
        if (!locked) {
          if (Math.hypot(dx, dy) < 8) return;
          if (Math.abs(dy) > Math.abs(dx) * 1.15) { aborted = true; return; }
          locked = true;
          try { stageEl.setPointerCapture(e.pointerId); } catch (_) {}
        }
        const span = Math.max(160, stageEl.clientWidth * 0.65);
        const nextQ = Math.round((startQ + (dx / span) * (qMax - qMin)) / 10) * 10;
        const clamped = Math.max(qMin, Math.min(qMax, nextQ));
        if (clamped !== target.q) {
          target.q = clamped;
          const rng = document.getElementById('rng-be-q');
          const lbl = document.getElementById('val-be-q');
          if (rng) rng.value = String(clamped);
          if (lbl) lbl.textContent = String(clamped);
          syncAria();
          syncRun();
        }
      });
      const done = (e) => {
        if (e.pointerId !== ptrId) return;
        if (locked) announce(`产量 ${target.q} 件，单位固定成本 ${(target.f / target.q).toFixed(1)} 元`);
        ptrId = null; locked = false;
      };
      stageEl.addEventListener('pointerup', done);
      stageEl.addEventListener('pointercancel', done);
    })();

    // Keyboard stepping for Q directly on focused stage
    stageEl.addEventListener('keydown', (e) => {
      let delta = 0;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') delta = e.shiftKey ? 50 : 10;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') delta = e.shiftKey ? -50 : -10;
      else if (e.key === 'Home') { e.preventDefault(); target.q = qMin; }
      else if (e.key === 'End') { e.preventDefault(); target.q = qMax; }
      else return;
      e.preventDefault();
      if (delta !== 0) target.q = Math.max(qMin, Math.min(qMax, target.q + delta));
      const rng = document.getElementById('rng-be-q');
      const lbl = document.getElementById('val-be-q');
      if (rng) rng.value = String(target.q);
      if (lbl) lbl.textContent = String(target.q);
      syncAria();
      announce(`产量 ${target.q} 件，单位固定成本 ${(target.f / target.q).toFixed(1)} 元`);
      syncRun();
    });

    const ctrl = {
      stageEl,
      setVisible(v) { visible = v; syncRun(); },
      syncRun,
      update(next) {
        target = { ...target, ...next };
        if (target.p <= target.v + 5) target.p = target.v + 5;
        syncAria();
        const qStar = Math.round(target.f / Math.max(5, target.p - target.v));
        announce(`保本点 ${qStar} 件，产量 ${target.q} 件`);
        if (FX().isReducedMotion()) { anim = { ...target }; draw(); return; }
        if (rafId === null && labActive && visible && !document.hidden) { lastT = 0; rafId = requestAnimationFrame(step); }
      }
    };
    registerController(ctrl);
    draw();
    syncAria();
    return ctrl;
  }

  /* ==========================================================================
     FIG 3: 产品生命周期 (PLC) 仿形曲线仪 (Profile Gauge & Spring Probe)
     Maps 1-to-1 to Q6, Q62, Q105, Q218, Q253, Q358, Q150, Q211, Q194, Q260
     Real sub-stepped spring (k=420, c=26) drives probe height on the S-curve!
     ========================================================================== */
  const PLC_STAGES = [
    { name: '导入期', range: [0, 22], ad: '信息性广告（建立初步需求）', goal: '快速掠取 / 渗透试探', refs: 'Q62 · Q260' },
    { name: '成长期', range: [22, 54], ad: '说服性广告（建立品牌偏好）', goal: '扩大市场占有率', refs: 'Q105 · Q218' },
    { name: '成熟期', range: [54, 80], ad: '提醒性广告（促进习惯需求）', goal: '巩固忠诚 / 延长周期', refs: 'Q194 · Q253 · Q358' },
    { name: '衰退期', range: [80, 100], ad: '提醒性或缩减投放', goal: '维持 / 重新定位 / 放弃', refs: 'Q150 · Q211' }
  ];

  function plcHeight(t) {
    const rise = 1 / (1 + Math.exp(-(t - 0.36) * 8.5));
    const decay = Math.max(0, t - 0.72);
    return Math.max(0.06, rise * (1 - decay * decay * 3.1));
  }

  function plcSlope(t) {
    const eps = 0.01;
    return (plcHeight(Math.min(1, t + eps)) - plcHeight(Math.max(0, t - eps))) / (2 * eps);
  }

  function plcStageOf(pct) {
    return PLC_STAGES.find((s) => pct >= s.range[0] && pct < s.range[1]) || PLC_STAGES[3];
  }

  function createPlcFigure(stageEl, readoutEl, stripEl) {
    if (!stageEl) return null;
    const W = 600, H = 320;
    const PLATE = { x: -125, y: -58, w: 250, d: 116, r: 7 };
    const P = fitProjection(boxCorners(PLATE, -16, 62), W, H, { pad: 24, azimuth: 42, elevation: 29 });

    let targetPct = 38;
    let animPct = 38;
    const maxH = 38;
    const probeSpring = { at: 4.3 + plcHeight(0.38) * maxH, rate: 0 };
    let rafId = null, lastT = 0, visible = false, touring = false, tourClock = 0, idleTimer = null, resumeTimer = null;
    let lastStageName = '';

    function syncAria() {
      const st = plcStageOf(targetPct);
      stageEl.setAttribute('aria-valuenow', String(Math.round(targetPct)));
      stageEl.setAttribute('aria-valuetext', `${st.name}，进度百分之 ${Math.round(targetPct)}，${st.ad}`);
    }

    function coilVerticalSvg(x, y, z0, z1, r, turns) {
      const steps = turns * 10;
      let back = '', front = '';
      let prevB = null, prevF = null;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const ang = u * turns * Math.PI * 2;
        const sp = iso([x + Math.cos(ang) * r, y + Math.sin(ang) * r, z0 + (z1 - z0) * u], P);
        const isFront = (Math.cos(ang) * P.cam.ca + Math.sin(ang) * P.cam.sa) >= 0;
        if (isFront) {
          front += (prevF ? `L${sp[0]} ${sp[1]}` : `M${sp[0]} ${sp[1]}`);
          prevF = sp; prevB = null;
        } else {
          back += (prevB ? `L${sp[0]} ${sp[1]}` : `M${sp[0]} ${sp[1]}`);
          prevB = sp; prevF = null;
        }
      }
      return { back: `<path class="iso-line-lo" d="${back}"/>`, front: `<path class="iso-line-mid" d="${front}"/>` };
    }

    function draw() {
      const t = Math.max(0.04, Math.min(0.96, animPct / 100));
      const x0 = -96, x1 = 56;
      const camY0 = -18, camY1 = -2;

      const slices = 26;
      const camBack = [];
      for (let i = 0; i < slices; i++) {
        const u0 = i / slices, u1 = (i + 1) / slices;
        const h = 4 + plcHeight((u0 + u1) / 2) * maxH;
        const sx = x0 + (x1 - x0) * u0;
        const sw = (x1 - x0) / slices + 0.35;
        camBack.push(slabSvg({ x: sx, y: camY0, w: sw, d: camY1 - camY0, r: 0.4 }, 0, h, P, { steps: 1, noCrease: true }));
      }
      const tracePts = [];
      for (let i = 0; i <= 42; i++) {
        const u = i / 42;
        tracePts.push(iso([x0 + (x1 - x0) * u, (camY0 + camY1) / 2, 4.3 + plcHeight(u) * maxH], P));
      }

      const probeX = x0 + (x1 - x0) * t;
      const probeY = (camY0 + camY1) / 2;
      const surfZ = Math.max(4.3, probeSpring.at);
      const bridgeZ = 52;

      const leftPost = cylSvg(x0 - 8, probeY, 4.2, 0, bridgeZ, P, { steps: 16, inner: sideArcSvg(x0 - 8, probeY, 4.2, 6, P, 16) }) + cylSvg(x0 - 8, probeY, 6, 0, 3.5, P, { steps: 16 });
      const rightPost = cylSvg(x1 + 8, probeY, 4.2, 0, bridgeZ, P, { steps: 16, inner: sideArcSvg(x1 + 8, probeY, 4.2, 6, P, 16) }) + cylSvg(x1 + 8, probeY, 6, 0, 3.5, P, { steps: 16 });
      const bridgeBar = slabSvg({ x: x0 - 12, y: probeY - 5, w: (x1 - x0) + 24, d: 10, r: 1.8 }, bridgeZ, 5, P, { bevel: 0.4 });
      const guideCollar = cylSvg(probeX, probeY, 5.8, bridgeZ - 2.2, 2.2, P, { steps: 18 });

      const springObj = coilVerticalSvg(probeX, probeY, Math.min(bridgeZ - 8, surfZ + 5.5), bridgeZ - 2.2, 4.2, 5);
      const plunger =
        springObj.back +
        cylSvg(probeX, probeY, 2.2, surfZ + 4, Math.max(1, bridgeZ - surfZ - 4), P, { steps: 14 }) +
        cylSvg(probeX, probeY, 5.2, surfZ, 5, P, { lit: true, steps: 20, bevel: 0.3 }) +
        springObj.front +
        guideCollar +
        slabSvg({ x: probeX - 8, y: probeY - 7, w: 16, d: 14, r: 2 }, bridgeZ - 2, 9, P, { lit: true, bevel: 0.4 }) +
        cylSvg(probeX, probeY, 4, bridgeZ + 7, 3.6, P, { steps: 14 }) +
        knurlSvg(probeX, probeY, 4, bridgeZ + 7, bridgeZ + 10.6, 12, P);

      // Right-side Slope / Velocity Dial Gauge
      const gx = 92, gy = 6, gR = 21, gz = 0, gh = 12;
      const slope = plcSlope(t);
      const normSlope = Math.max(0, Math.min(1, (slope + 1.2) / 3.4));
      const ang = -Math.PI * 0.78 + normSlope * (Math.PI * 1.56);
      const nTail = iso([gx - Math.cos(ang) * 4, gy - Math.sin(ang) * 4, gz + gh + 0.3], P);
      const nTip = iso([gx + Math.cos(ang) * (gR - 4), gy + Math.sin(ang) * (gR - 4), gz + gh + 0.3], P);
      const dial =
        cylSvg(gx, gy, gR, gz, gh, P, { steps: 32, bevel: 0.5, inner: sideArcSvg(gx, gy, gR, gz + gh - 3, P, 28) }) +
        ringFaceSvg(gx, gy, gR - 2.2, gz + gh, P, 'lo', 32) +
        radialTicksSvg(gx, gy, gR - 3, 20, 4, gz + gh, [1.5, 3], P) +
        `<path class="iso-wire-active" data-free="true" d="M${nTail[0]} ${nTail[1]}L${nTip[0]} ${nTip[1]}"/>` +
        dotSvg([gx, gy, gz + gh + 0.4], P, 1.3, 'iso-dot-hi');

      // Stage delimiter ticks seated squarely on the front ruler strip
      const plateSvg = drawBasePlate(PLATE, P, {
        rulerTicks: (strip) => {
          const major = [0.22, 0.54, 0.80].map((u) => {
            const tx = x0 + (x1 - x0) * u;
            return polyPath([iso([tx, strip.y + 0.1, 0.9], P), iso([tx, strip.y + 5.6, 0.9], P)], false);
          });
          return topTicksSvg(x0, x1, (x1 - x0) / 16, 4, strip.y + 0.1, 0.9, [1.8, 3.2], P) +
            `<path class="iso-line-hi" d="${major.join('')}"/>`;
        }
      });

      const body =
        plateSvg + leftPost + camBack.join('') +
        `<path class="iso-wire-active" d="${polyPath(tracePts, false)}"/>` +
        rightPost + plunger + bridgeBar + dial;
      stageEl.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="产品生命周期 S 型曲线机械仿形仪">${body}</svg>`;

      // SINGLE SOURCE OF TRUTH: both stage word & slope derived from the SAME animated `animPct`!
      const st = plcStageOf(animPct);
      if (readoutEl) readoutEl.textContent = `${st.name} · 斜率 ${slope >= 0 ? '+' : ''}${slope.toFixed(2)}`;
      if (stripEl && st.name !== lastStageName) {
        lastStageName = st.name;
        stripEl.innerHTML = `
          <div class="plc-info-box"><div class="plc-info-k">当前阶段</div><div class="plc-info-v">${st.name}</div></div>
          <div class="plc-info-box"><div class="plc-info-k">广告策略重点</div><div class="plc-info-v">${st.ad}</div></div>
          <div class="plc-info-box"><div class="plc-info-k">经营策略 / 原题</div><div class="plc-info-v">${st.goal}（${st.refs}）</div></div>
        `;
      }
    }

    function pauseTour() {
      touring = false;
      clearTimeout(idleTimer);
      clearTimeout(resumeTimer);
      resumeTimer = setTimeout(() => {
        if (labActive && visible && !FX().isReducedMotion()) { touring = true; syncRun(); }
      }, 3600);
    }

    function step(now) {
      const dt = lastT ? Math.min((now - lastT) / 1000, 1 / 30) : 1 / 60;
      lastT = now;
      const calm = FX().isReducedMotion();
      if (touring && !calm) {
        tourClock += dt;
        const p = 50 + Math.sin(tourClock * 0.65) * 42;
        targetPct = Math.max(6, Math.min(94, p));
      }
      animPct = FX().follow(animPct, targetPct, dt, 0.16, calm);
      const targetZ = 4.3 + plcHeight(animPct / 100) * maxH;
      const springDone = FX().springStep(probeSpring, targetZ, dt, 420, 26, calm);
      draw();
      const settled = !touring && animPct === targetPct && springDone;
      rafId = (labActive && visible && !document.hidden && !settled) ? requestAnimationFrame(step) : null;
    }

    function syncRun() {
      if (!labActive || !visible || document.hidden) {
        if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
        clearTimeout(idleTimer);
        return;
      }
      draw();
      if (!FX().isReducedMotion() && !touring && !resumeTimer && !idleTimer) {
        idleTimer = setTimeout(() => {
          idleTimer = null;
          if (labActive && visible && !FX().isReducedMotion()) { touring = true; syncRun(); }
        }, 1400);
      }
      const targetZ = 4.3 + plcHeight(animPct / 100) * maxH;
      if (rafId === null && (touring || animPct !== targetPct || Math.abs(probeSpring.at - targetZ) > 0.01)) {
        lastT = 0;
        rafId = requestAnimationFrame(step);
      }
    }

    function applyUserPct(pct, syncControls = true) {
      pauseTour();
      targetPct = Math.max(4, Math.min(96, Number(pct) || 4));
      if (syncControls) {
        const rng = document.getElementById('rng-plc-pos');
        const val = document.getElementById('val-plc-pos');
        if (rng) rng.value = String(Math.round(targetPct));
        if (val) val.textContent = `${Math.round(targetPct)}%`;
      }
      const st = plcStageOf(targetPct);
      document.querySelectorAll('[data-plc-pos]').forEach((b) => {
        b.classList.toggle('active', plcStageOf(Number(b.dataset.plcPos)).name === st.name);
      });
      syncAria();
      announce(`${st.name}，进度 ${Math.round(targetPct)}%`);
      if (FX().isReducedMotion()) {
        animPct = targetPct;
        probeSpring.at = 4.3 + plcHeight(animPct / 100) * maxH;
        probeSpring.rate = 0;
        draw();
        return;
      }
      if (rafId === null && labActive && visible && !document.hidden) { lastT = 0; rafId = requestAnimationFrame(step); }
    }

    // Direct 1:1 horizontal finger/pointer drag on Fig 3 PLC isometric stage
    (() => {
      let ptrId = null, sx = 0, sy = 0, locked = false, aborted = false, startP = 38;
      stageEl.addEventListener('pointerdown', (e) => {
        if (ptrId !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
        ptrId = e.pointerId; sx = e.clientX; sy = e.clientY; locked = false; aborted = false; startP = touring ? animPct : targetPct;
      });
      stageEl.addEventListener('pointermove', (e) => {
        if (e.pointerId !== ptrId || aborted) return;
        const dx = e.clientX - sx, dy = e.clientY - sy;
        if (!locked) {
          if (Math.hypot(dx, dy) < 8) return;
          if (Math.abs(dy) > Math.abs(dx) * 1.15) { aborted = true; return; }
          locked = true;
          pauseTour();
          try { stageEl.setPointerCapture(e.pointerId); } catch (_) {}
        }
        const span = Math.max(160, stageEl.clientWidth * 0.65);
        const nextP = Math.round(Math.max(4, Math.min(96, startP + (dx / span) * 92)));
        if (nextP !== Math.round(targetPct)) applyUserPct(nextP, true);
      });
      const done = (e) => { if (e.pointerId === ptrId) { ptrId = null; locked = false; } };
      stageEl.addEventListener('pointerup', done);
      stageEl.addEventListener('pointercancel', done);
    })();

    stageEl.addEventListener('pointerenter', () => { touring = false; clearTimeout(idleTimer); });
    stageEl.addEventListener('keydown', (e) => {
      // Step from currently visible `animPct` when interrupting the tour (anatomy/references/motion.md!)
      const base = touring ? animPct : targetPct;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); applyUserPct(base + (e.shiftKey ? 10 : 2)); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); applyUserPct(base - (e.shiftKey ? 10 : 2)); }
      else if (e.key === 'Home') { e.preventDefault(); applyUserPct(4); }
      else if (e.key === 'End') { e.preventDefault(); applyUserPct(96); }
    });

    const ctrl = {
      stageEl,
      setVisible(v) { visible = v; syncRun(); },
      syncRun,
      update: applyUserPct
    };
    registerController(ctrl);
    draw();
    syncAria();
    return ctrl;
  }

  let mounted = false;
  let chFig = null, beFig = null, plcFig = null;

  function mountAll() {
    if (mounted) return;
    mounted = true;
    chFig = createChannelFigure(document.getElementById('iso-channel-stage'), document.getElementById('readout-channel'));
    beFig = createBreakevenFigure(document.getElementById('iso-be-stage'), document.getElementById('readout-be'));
    plcFig = createPlcFigure(
      document.getElementById('iso-plc-stage'),
      document.getElementById('readout-plc'),
      document.getElementById('plc-strategy-strip')
    );

    const chM = document.getElementById('rng-ch-m');
    const chN = document.getElementById('rng-ch-n');
    const valM = document.getElementById('val-ch-m');
    const valN = document.getElementById('val-ch-n');
    document.querySelectorAll('[data-ch-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-ch-mode]').forEach((b) => b.classList.toggle('active', b === btn));
        chFig && chFig.update({ mode: btn.dataset.chMode }, true);
      });
    });
    if (chM) chM.addEventListener('input', () => { valM.textContent = chM.value; chFig && chFig.update({ m: Number(chM.value) }, true); });
    if (chN) chN.addEventListener('input', () => { valN.textContent = chN.value; chFig && chFig.update({ n: Number(chN.value) }, true); });

    const beF = document.getElementById('rng-be-f');
    const beP = document.getElementById('rng-be-p');
    const beV = document.getElementById('rng-be-v');
    const beQ = document.getElementById('rng-be-q');
    const syncBe = () => {
      const f = Number(beF.value), v = Number(beV.value), q = Number(beQ.value);
      let p = Number(beP.value);
      if (p <= v + 5) { p = v + 5; beP.value = String(p); }
      document.getElementById('val-be-f').textContent = fmtInt(f);
      document.getElementById('val-be-p').textContent = String(p);
      document.getElementById('val-be-v').textContent = String(v);
      document.getElementById('val-be-q').textContent = String(q);
      beFig && beFig.update({ f, p, v, q });
    };
    [beF, beP, beV, beQ].forEach((el) => el && el.addEventListener('input', syncBe));

    const plcRng = document.getElementById('rng-plc-pos');
    document.querySelectorAll('[data-plc-pos]').forEach((btn) => {
      btn.addEventListener('click', () => plcFig && plcFig.update(Number(btn.dataset.plcPos), true));
    });
    if (plcRng) {
      plcRng.addEventListener('input', () => {
        const val = document.getElementById('val-plc-pos');
        if (val) val.textContent = `${plcRng.value}%`;
        plcFig && plcFig.update(Number(plcRng.value), false);
      });
    }

    document.addEventListener('visibilitychange', () => controllers.forEach((c) => c.syncRun()));
    FX().onReducedMotionChange(() => controllers.forEach((c) => c.syncRun()));
  }

  global.AnatomyLab = { mountAll, setActive };
})(window);
