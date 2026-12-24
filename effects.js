/* ==========================================================================
   effects.js v7 — Physics Spring Engine, CSPRNG Anti-Repeat Shuffle,
                   Multimodal Feedback, Cancellable Optical Wave,
                   Offscreen-Paused Metal Badge/Beams & Spatial Toasts
   Zero dependencies · Pure ES2022 · GPU & Reduced-Motion safe
   ========================================================================== */
(function (global) {
  'use strict';

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const isReducedMotion = () => reducedMotionQuery.matches;
  const onReducedMotionChange = (cb) => {
    if (reducedMotionQuery.addEventListener) reducedMotionQuery.addEventListener('change', cb);
    else if (reducedMotionQuery.addListener) reducedMotionQuery.addListener(cb);
  };

  /* ---------- 0. CSPRNG & Anti-Repeat Smart Shuffle ---------- */
  function randInt(maxExclusive) {
    if (maxExclusive <= 1) return 0;
    if (window.crypto && window.crypto.getRandomValues) {
      const buf = new Uint32Array(1);
      const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
      let val;
      do {
        window.crypto.getRandomValues(buf);
        val = buf[0];
      } while (val >= limit);
      return val % maxExclusive;
    }
    return Math.floor(Math.random() * maxExclusive);
  }

  function cryptoShuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = randInt(i + 1);
      const tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }

  function countPositionalMatches(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b)) return 0;
    const len = Math.min(a.length, b.length);
    let m = 0;
    for (let i = 0; i < len; i++) {
      if (a[i] === b[i]) m += 1;
    }
    return m;
  }

  function computeOverlapPct(prevOrder, nextOrder) {
    if (!Array.isArray(prevOrder) || !Array.isArray(nextOrder) || !nextOrder.length || prevOrder.length !== nextOrder.length) {
      return null;
    }
    const m = countPositionalMatches(prevOrder, nextOrder);
    return Number(((m / nextOrder.length) * 100).toFixed(1));
  }

  function smartShuffle(arr, prevOrder) {
    const n = arr.length;
    if (n <= 1) return arr.slice();
    const hasPrev = Array.isArray(prevOrder) && prevOrder.length === n;
    if (!hasPrev) return cryptoShuffle(arr);
    if (n === 2) {
      return (arr[0] === prevOrder[0] && arr[1] === prevOrder[1])
        ? [arr[1], arr[0]]
        : [prevOrder[1], prevOrder[0]];
    }
    let best = null;
    let bestMatches = n + 1;
    const maxTries = 16;
    const targetMaxMatches = Math.max(0, Math.floor(n * 0.25));
    for (let attempt = 0; attempt < maxTries; attempt++) {
      const cand = cryptoShuffle(arr);
      const sameHead = cand[0] === prevOrder[0];
      const matches = countPositionalMatches(cand, prevOrder);
      if (!sameHead && matches <= targetMaxMatches) return cand;
      if (!sameHead && matches < bestMatches) {
        best = cand;
        bestMatches = matches;
      } else if (best === null && matches < bestMatches) {
        best = cand;
        bestMatches = matches;
      }
    }
    if (!best) best = cryptoShuffle(arr);
    if (best[0] === prevOrder[0]) best = best.slice(1).concat(best[0]);
    return best;
  }

  /* ---------- 1. Fluid Physics Helpers (Apple WWDC + Sub-stepped Springs) ---------- */
  function projectMomentum(velocityPxPerSec, decelerationRate = 0.998) {
    return (velocityPxPerSec / 1000) * decelerationRate / (1 - decelerationRate);
  }

  function rubberband(overshoot, dimension, constant = 0.55) {
    if (dimension <= 0) return 0;
    return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
  }

  function follow(current, target, dt, seconds = 0.16, calm = false) {
    if (calm || isReducedMotion()) return target;
    const alpha = 1 - Math.exp(-Math.max(0.001, dt) / Math.max(0.02, seconds));
    const next = current + (target - current) * alpha;
    return Math.abs(next - target) < 1e-3 ? target : next;
  }

  /**
   * Sub-stepped physical spring integrator for Anatomy mechanisms.
   * state: { at, rate } mutated in place. Returns true when settled.
   */
  function springStep(state, target, dt, stiffness = 420, damping = 26, calm = false) {
    if (calm || isReducedMotion()) {
      state.at = target;
      state.rate = 0;
      return true;
    }
    const substeps = 4;
    const h = Math.min(dt, 1 / 30) / substeps;
    for (let i = 0; i < substeps; i++) {
      const accel = stiffness * (target - state.at) - damping * state.rate;
      state.rate += accel * h;
      state.at += state.rate * h;
    }
    if (Math.abs(target - state.at) < 5e-4 && Math.abs(state.rate) < 5e-4) {
      state.at = target;
      state.rate = 0;
      return true;
    }
    return false;
  }

  class SpringValue {
    constructor(initial = 0, onUpdate = () => {}) {
      this.value = initial;
      this.target = initial;
      this.velocity = 0;
      this.onUpdate = onUpdate;
      this.rafId = null;
      this.lastTime = 0;
      this.config = { response: 0.32, damping: 1.0 };
      this.onComplete = null;
    }

    set(v) {
      this.stop();
      this.value = v;
      this.target = v;
      this.velocity = 0;
      this.onUpdate(v);
    }

    stop() {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.onComplete = null;
    }

    to(target, opts = {}) {
      this.target = target;
      if (typeof opts.velocity === 'number' && Number.isFinite(opts.velocity)) {
        this.velocity = opts.velocity;
      }
      if (opts.response) this.config.response = opts.response;
      if (opts.damping !== undefined) this.config.damping = opts.damping;
      this.onComplete = typeof opts.onComplete === 'function' ? opts.onComplete : null;

      if (opts.instant || isReducedMotion()) {
        const done = this.onComplete;
        this.set(target);
        if (done) done();
        return;
      }

      if (this.rafId !== null) return;
      this.lastTime = performance.now();
      const step = (now) => {
        const rawDt = Math.min(0.064, Math.max(0.001, (now - this.lastTime) / 1000));
        this.lastTime = now;
        const { response, damping } = this.config;
        const omega = (2 * Math.PI) / Math.max(0.08, response);
        const k = omega * omega;
        const c = 2 * damping * omega;
        let remaining = rawDt;
        const subDt = 0.004;
        while (remaining > 0) {
          const dt = Math.min(remaining, subDt);
          const force = -k * (this.value - this.target) - c * this.velocity;
          this.velocity += force * dt;
          this.value += this.velocity * dt;
          remaining -= dt;
        }
        const settled = Math.abs(this.value - this.target) < 0.35 && Math.abs(this.velocity) < 3;
        if (settled) {
          const done = this.onComplete;
          this.value = this.target;
          this.velocity = 0;
          this.rafId = null;
          this.onComplete = null;
          this.onUpdate(this.value);
          if (done) done();
          return;
        }
        this.onUpdate(this.value);
        this.rafId = requestAnimationFrame(step);
      };
      this.rafId = requestAnimationFrame(step);
    }
  }

  /* ---------- 2. Multimodal Audio + Haptic Feedback ---------- */
  const Feedback = (() => {
    let ctx = null;
    let enabled = true;
    try {
      const saved = localStorage.getItem('mkt500_sound');
      if (saved === '0') enabled = false;
    } catch (_) {}

    function ensureCtx() {
      if (!enabled) return null;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!ctx) {
        try { ctx = new AC(); } catch (_) { return null; }
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }

    function tone(freq, dur, vol, type = 'sine', delay = 0) {
      const c = ensureCtx();
      if (!c) return;
      const now = c.currentTime + delay;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(vol, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    function vibrate(pattern) {
      if (!enabled) return;
      try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (_) {}
    }

    return {
      isEnabled: () => enabled,
      setEnabled(val) {
        enabled = !!val;
        try { localStorage.setItem('mkt500_sound', enabled ? '1' : '0'); } catch (_) {}
      },
      tap() { tone(540, 0.04, 0.028, 'triangle'); vibrate(5); },
      correct(streak = 1) {
        const pitchBoost = Math.min(streak - 1, 6) * 24;
        tone(523.25 + pitchBoost, 0.12, 0.06, 'sine', 0);
        tone(659.25 + pitchBoost, 0.16, 0.055, 'sine', 0.06);
        vibrate([8, 22, 12]);
      },
      wrong() {
        tone(220, 0.13, 0.055, 'triangle', 0);
        tone(174.61, 0.18, 0.048, 'triangle', 0.075);
        vibrate([26, 30, 26]);
      },
      milestone() {
        tone(523.25, 0.13, 0.06, 'sine', 0);
        tone(659.25, 0.13, 0.06, 'sine', 0.06);
        tone(783.99, 0.2, 0.065, 'sine', 0.12);
        tone(1046.5, 0.3, 0.05, 'sine', 0.18);
        vibrate([10, 18, 10, 18, 24]);
      },
      celebrate() {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.28, 0.06, 'sine', i * 0.08));
        vibrate([14, 22, 14, 22, 34]);
      }
    };
  })();

  /* ---------- 3. Offscreen-Paused Liquid Metal Badge (~15fps) ---------- */
  function initLiquidMetalBadge(canvas) {
    if (!canvas) return () => {};
    const ctx = canvas.getContext('2d');
    if (!ctx) return () => {};
    let rafId = null;
    let phase = 0.6;
    let lastDraw = 0;
    let inView = true;

    function getPalette() {
      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      return dark
        ? ['#22252b', '#4d525c', '#e8e7e2', '#525761', '#1a1c21']
        : ['#d5d2ca', '#f6f5f1', '#ffffff', '#c8c4bb', '#e6e3dc'];
    }

    function drawFrame(t) {
      const w = canvas.width;
      const h = canvas.height;
      const p = getPalette();
      const grad = ctx.createLinearGradient(
        Math.cos(t * 0.65) * w * 0.45 + w * 0.5,
        0,
        w - (Math.cos(t * 0.65) * w * 0.45 + w * 0.5),
        h
      );
      const shift = Math.sin(t * 0.9) * 0.12;
      grad.addColorStop(0, p[0]);
      grad.addColorStop(0.28 + shift, p[1]);
      grad.addColorStop(0.5 + shift * 0.5, p[2]);
      grad.addColorStop(0.76 - shift * 0.4, p[3]);
      grad.addColorStop(1, p[4]);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    function loop(now) {
      if (document.hidden || !inView || isReducedMotion()) {
        drawFrame(phase);
        rafId = null;
        return;
      }
      if (now - lastDraw >= 66) {
        lastDraw = now;
        phase += 0.045;
        drawFrame(phase);
      }
      rafId = requestAnimationFrame(loop);
    }

    function sync() {
      drawFrame(phase);
      if (isReducedMotion() || document.hidden || !inView) {
        if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
        return;
      }
      if (rafId === null) rafId = requestAnimationFrame(loop);
    }

    let io = null;
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver((entries) => {
        const last = entries[entries.length - 1];
        inView = !last || last.isIntersecting;
        sync();
      }, { rootMargin: '64px' });
      io.observe(canvas);
    }

    document.addEventListener('visibilitychange', sync);
    onReducedMotionChange(sync);
    sync();

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (io) io.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }

  /* ---------- 4. Offscreen-Paused Border Beams ---------- */
  function initBorderBeams() {
    const beams = Array.from(document.querySelectorAll('.beam-cta, .beam-card'));
    if (!beams.length) return () => {};
    const visMap = new Map(beams.map((b) => [b, true]));

    function applyState(el) {
      const paused = document.hidden || isReducedMotion() || !visMap.get(el);
      el.setAttribute('data-paused', paused ? 'true' : 'false');
    }

    let io = null;
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          visMap.set(entry.target, entry.isIntersecting);
          applyState(entry.target);
        });
      }, { rootMargin: '256px' });
      beams.forEach((el) => io.observe(el));
    }

    const syncAll = () => beams.forEach(applyState);
    document.addEventListener('visibilitychange', syncAll);
    onReducedMotionChange(syncAll);
    syncAll();

    return () => {
      if (io) io.disconnect();
      document.removeEventListener('visibilitychange', syncAll);
    };
  }

  /* ---------- 5. Cancellable Single-Hue Optical Wave Transition ---------- */
  let activeWaveRaf = null;
  let activeWaveToken = 0;

  function cancelDistortionWave() {
    activeWaveToken += 1;
    if (activeWaveRaf !== null) {
      cancelAnimationFrame(activeWaveRaf);
      activeWaveRaf = null;
    }
    const canvas = document.getElementById('distortion-canvas');
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.classList.remove('active');
    }
  }

  function playDistortionWave(originX, originY, onPeak) {
    cancelDistortionWave();
    const myToken = activeWaveToken;
    const canvas = document.getElementById('distortion-canvas');
    if (!canvas || isReducedMotion()) {
      if (onPeak) onPeak();
      return cancelDistortionWave;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      if (onPeak) onPeak();
      return cancelDistortionWave;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const ox = Number.isFinite(originX) ? originX : w / 2;
    const oy = Number.isFinite(originY) ? originY : h / 2;
    const maxR = Math.hypot(Math.max(ox, w - ox), Math.max(oy, h - oy)) + 40;
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';

    canvas.classList.add('active');
    const start = performance.now();
    const duration = 460;
    let peakFired = false;

    function tick(now) {
      if (myToken !== activeWaveToken) return;
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const radius = eased * maxR;
      const alpha = Math.sin(p * Math.PI);

      ctx.clearRect(0, 0, w, h);
      const ringW = 64;
      const g = ctx.createRadialGradient(ox, oy, Math.max(0, radius - ringW), ox, oy, radius + ringW * 0.5);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.55, dark ? `rgba(94, 139, 255, ${0.2 * alpha})` : `rgba(31, 77, 224, ${0.14 * alpha})`);
      g.addColorStop(0.88, dark ? `rgba(242, 241, 237, ${0.12 * alpha})` : `rgba(22, 22, 20, ${0.07 * alpha})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ox, oy, radius + ringW * 0.5, 0, Math.PI * 2);
      ctx.fill();

      if (!peakFired && p >= 0.34) {
        peakFired = true;
        if (onPeak) onPeak();
      }
      if (p < 1) {
        activeWaveRaf = requestAnimationFrame(tick);
      } else {
        activeWaveRaf = null;
        ctx.clearRect(0, 0, w, h);
        canvas.classList.remove('active');
      }
    }
    activeWaveRaf = requestAnimationFrame(tick);
    return cancelDistortionWave;
  }

  /* ---------- 6. Sonner-Style Stacked Interruptible Toast (Same-Axis Swipe-Down + Side-Swipe) ---------- */
  const Toast = (() => {
    const region = () => document.getElementById('toast-region');
    const active = [];

    function dismiss(entry) {
      if (entry.removed) return;
      entry.removed = true;
      clearTimeout(entry.timer);
      entry.el.classList.remove('mounted');
      entry.el.classList.add('leaving');
      const idx = active.indexOf(entry);
      if (idx > -1) active.splice(idx, 1);
      setTimeout(() => entry.el.remove(), 340);
    }

    function show(message, type = 'info', duration = 2600, opts = {}) {
      const container = region();
      if (!container) return;
      while (active.length >= 3) dismiss(active[0]);

      const el = document.createElement('div');
      el.className = `toast-item toast-${type}`;
      el.setAttribute('role', 'status');

      const dot = document.createElement('span');
      dot.className = 'toast-dot';
      dot.setAttribute('aria-hidden', 'true');
      el.appendChild(dot);

      const textEl = document.createElement('span');
      textEl.className = 'toast-text';
      textEl.textContent = message;
      el.appendChild(textEl);

      const entry = { el, timer: null, remaining: duration, startedAt: Date.now(), paused: false, removed: false };

      if (opts && opts.action && typeof opts.action.onClick === 'function') {
        const actBtn = document.createElement('button');
        actBtn.type = 'button';
        actBtn.className = 'toast-undo-btn';
        actBtn.textContent = opts.action.label || '撤销';
        actBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (entry.removed) return;
          opts.action.onClick();
          dismiss(entry);
        });
        el.appendChild(actBtn);
      }

      container.appendChild(el);
      active.push(entry);

      const schedule = () => {
        if (entry.removed || entry.paused) return;
        clearTimeout(entry.timer);
        entry.startedAt = Date.now();
        entry.timer = setTimeout(() => dismiss(entry), entry.remaining);
      };
      const pause = () => {
        if (entry.paused || entry.removed) return;
        entry.paused = true;
        clearTimeout(entry.timer);
        entry.remaining = Math.max(450, entry.remaining - (Date.now() - entry.startedAt));
      };
      const resume = () => {
        if (!entry.paused || entry.removed) return;
        entry.paused = false;
        schedule();
      };

      el.addEventListener('pointerenter', pause);
      el.addEventListener('pointerleave', resume);

      let activeId = null;
      let startX = 0, startY = 0;
      let dragAxis = null;
      let dragT = 0;

      el.addEventListener('pointerdown', (e) => {
        if (entry.removed || e.target.closest('button') || activeId !== null) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        activeId = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;
        dragAxis = null;
        dragT = performance.now();
        try { el.setPointerCapture(e.pointerId); } catch (_) {}
        el.style.transition = 'none';
        pause();
      });

      el.addEventListener('pointermove', (e) => {
        if (e.pointerId !== activeId || entry.removed) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (!dragAxis && Math.hypot(dx, dy) >= 6) {
          dragAxis = Math.abs(dy) >= Math.abs(dx) ? 'y' : 'x';
        }
        const isTopMobile = window.innerWidth < 1024;
        if (dragAxis === 'y') {
          // Spatial consistency: mobile top toast dismisses UP (dy<0), desktop bottom toast dismisses DOWN (dy>0)
          const against = isTopMobile ? (dy > 0) : (dy < 0);
          const mappedY = against ? rubberband(dy, el.offsetHeight || 56, 0.32) : dy;
          el.style.transform = `translate3d(0, ${mappedY.toFixed(1)}px, 0)`;
        } else if (dragAxis === 'x') {
          el.style.transform = `translate3d(${dx.toFixed(1)}px, 0, 0)`;
        }
      });

      function endToastDrag(e) {
        if (e.pointerId !== activeId) return;
        activeId = null;
        if (entry.removed) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        const dt = Math.max(16, performance.now() - dragT);
        el.style.transition = '';

        const isTopMobile = window.innerWidth < 1024;
        const dismissAmt = isTopMobile ? -dy : dy;
        const dismissY = dragAxis === 'y' && (dismissAmt > 34 || (dismissAmt > 12 && dismissAmt / dt > 0.11));
        const dismissX = dragAxis === 'x' && (Math.abs(dx) > 84 || (Math.abs(dx) > 20 && Math.abs(dx) / dt > 0.11));

        if (dismissY || dismissX) {
          entry.removed = true;
          clearTimeout(entry.timer);
          const idx = active.indexOf(entry);
          if (idx > -1) active.splice(idx, 1);
          el.style.transform = dismissY
            ? `translate3d(0, ${isTopMobile ? -140 : 140}%, 0)`
            : `translate3d(${dx > 0 ? 140 : -140}%, 0, 0)`;
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          setTimeout(() => el.remove(), 280);
        } else {
          el.style.transform = '';
          resume();
        }
      }
      el.addEventListener('pointerup', endToastDrag);
      el.addEventListener('pointercancel', endToastDrag);

      requestAnimationFrame(() => {
        if (entry.removed) return;
        el.classList.add('mounted');
        schedule();
      });
    }

    document.addEventListener('visibilitychange', () => {
      active.forEach((entry) => {
        if (document.hidden) {
          clearTimeout(entry.timer);
          entry.remaining = Math.max(500, entry.remaining - (Date.now() - entry.startedAt));
        } else if (!entry.paused && !entry.removed) {
          entry.startedAt = Date.now();
          entry.timer = setTimeout(() => dismiss(entry), entry.remaining);
        }
      });
    });

    return { show };
  })();

  /* ---------- 7. Origin-Aware Instant-Subsequent Tooltips ---------- */
  function initTooltips() {
    const tip = document.getElementById('tooltip-float');
    if (!tip) return;
    const fineHover = window.matchMedia('(hover: hover) and (pointer: fine)');
    let showTimer = null;
    let warmUntil = 0;
    let currentEl = null;

    function hide() { clearTimeout(showTimer); currentEl = null; tip.classList.remove('visible'); }

    function place(el) {
      const text = el.getAttribute('data-tooltip');
      if (!text) return;
      tip.textContent = text;
      const r = el.getBoundingClientRect();
      tip.style.left = '0px';
      tip.style.top = '0px';
      const tw = tip.offsetWidth || 64;
      const th = tip.offsetHeight || 28;
      const top = r.bottom + 8;
      const left = Math.min(window.innerWidth - tw - 10, Math.max(10, r.left + r.width / 2 - tw / 2));
      const anchorTop = top + th > window.innerHeight - 16;
      tip.style.transformOrigin = anchorTop ? 'bottom center' : 'top center';
      tip.style.left = `${left}px`;
      tip.style.top = `${anchorTop ? r.top - th - 8 : top}px`;
    }

    document.addEventListener('pointerover', (e) => {
      if (!fineHover.matches) return;
      const el = e.target.closest('[data-tooltip]');
      if (!el || el === currentEl) return;
      clearTimeout(showTimer);
      currentEl = el;
      const warm = Date.now() < warmUntil;
      tip.setAttribute('data-instant', warm ? 'true' : 'false');
      if (warm) {
        place(el);
        tip.classList.add('visible');
        warmUntil = Date.now() + 900;
      } else {
        showTimer = setTimeout(() => {
          if (currentEl === el) {
            place(el);
            tip.classList.add('visible');
            warmUntil = Date.now() + 900;
          }
        }, 300);
      }
    });

    document.addEventListener('pointerout', (e) => {
      if (!currentEl) return;
      if (!e.relatedTarget || !currentEl.contains(e.relatedTarget)) hide();
    });
    window.addEventListener('scroll', hide, { passive: true });
    document.addEventListener('pointerdown', hide, { passive: true });
  }

  /* ---------- 8. Crisp 7-Axis Radar Chart (static immediate draw, NaN-safe) ---------- */
  function drawRadarChart(canvas, items) {
    if (!canvas || !items || !items.length) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = 440;
    const cssH = 340;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = cssW / 2;
    const cy = cssH / 2 + 4;
    const maxR = 112;
    const n = items.length;
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const gridColor = dark ? 'rgba(242,241,237,0.1)' : 'rgba(22,22,20,0.095)';
    const labelColor = dark ? '#e5e4df' : '#262522';
    const subColor = dark ? '#8a8981' : '#7c7870';
    const fillCol = dark ? 'rgba(94,139,255,0.22)' : 'rgba(31,77,224,0.13)';
    const strokeCol = dark ? '#86a7ff' : '#1f4de0';
    const vertexEdge = dark ? '#17191e' : '#ffffff';

    ctx.clearRect(0, 0, cssW, cssH);

    for (let level = 1; level <= 4; level++) {
      const rr = (maxR * level) / 4;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI * 2) / n;
        const x = cx + Math.cos(ang) * rr;
        const y = cy + Math.sin(ang) * rr;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = level === 4 ? 1.25 : 1;
      ctx.stroke();
    }

    ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
    for (let i = 0; i < n; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI * 2) / n;
      const pct = Number.isFinite(items[i].pct) ? Math.max(0, Math.min(100, items[i].pct)) : 0;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang) * maxR, cy + Math.sin(ang) * maxR);
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1;
      ctx.stroke();

      const lx = cx + Math.cos(ang) * (maxR + 26);
      const ly = cy + Math.sin(ang) * (maxR + 22);
      ctx.textAlign = Math.cos(ang) > 0.25 ? 'left' : (Math.cos(ang) < -0.25 ? 'right' : 'center');
      ctx.textBaseline = 'middle';
      ctx.fillStyle = labelColor;
      ctx.fillText(String(items[i].label || ''), lx, ly - 7);
      ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = subColor;
      ctx.fillText(`${pct}%`, lx, ly + 9);
      ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
    }

    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI * 2) / n;
      const pct = Number.isFinite(items[i].pct) ? Math.max(0, Math.min(100, items[i].pct)) : 0;
      const ratio = Math.max(0.04, pct / 100);
      const x = cx + Math.cos(ang) * maxR * ratio;
      const y = cy + Math.sin(ang) * maxR * ratio;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = fillCol;
    ctx.fill();
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 2;
    ctx.stroke();

    for (let i = 0; i < n; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI * 2) / n;
      const pct = Number.isFinite(items[i].pct) ? Math.max(0, Math.min(100, items[i].pct)) : 0;
      const ratio = Math.max(0.04, pct / 100);
      ctx.beginPath();
      ctx.arc(cx + Math.cos(ang) * maxR * ratio, cy + Math.sin(ang) * maxR * ratio, 3.8, 0, Math.PI * 2);
      ctx.fillStyle = strokeCol;
      ctx.fill();
      ctx.strokeStyle = vertexEdge;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }


  /* ---------- 9. Interruptible Physics Spring Bottom Sheet ---------- */
  class SpringSheet {
    constructor({ sheet, backdrop, handleZone, scrollEl, onOpenChange = () => {} }) {
      this.sheet = sheet;
      this.backdrop = backdrop;
      this.handleZone = handleZone;
      this.scrollEl = scrollEl;
      this.onOpenChange = onOpenChange;
      this.openState = false;
      this.closedY = 600;
      this.spring = new SpringValue(600, (y) => this._apply(y));
      this._bindDrag();
    }

    isOpen() { return this.openState; }

    _measure() {
      const h = this.sheet ? this.sheet.offsetHeight : 0;
      this.closedY = Math.max(240, h || Math.round(window.innerHeight * 0.72));
      return this.closedY;
    }

    _apply(y) {
      if (!this.sheet || !this.backdrop) return;
      const h = this.closedY || 420;
      const clamped = Math.min(h + 24, y);
      this.sheet.style.transform = `translate3d(0, ${clamped.toFixed(1)}px, 0)`;
      const prog = Math.max(0, Math.min(1, 1 - clamped / h));
      this.backdrop.style.opacity = prog.toFixed(3);
    }

    open() {
      if (!this.sheet || !this.backdrop) return;
      const wasOpen = this.openState;
      this.openState = true;
      this.sheet.classList.add('open');
      this.backdrop.classList.add('open');
      const h = this._measure();
      if (!wasOpen && this.spring.rafId === null) {
        this.spring.set(h);
      }
      this.spring.to(0, { response: 0.34, damping: 0.96, instant: isReducedMotion() });
      if (!wasOpen) this.onOpenChange(true);
    }

    close(velocityPxPerSec = 0) {
      if (!this.sheet || !this.backdrop) return;
      if (!this.openState && this.spring.rafId === null) return;
      const wasOpen = this.openState;
      this.openState = false;
      // Immediately release clicks behind backdrop while animating out (interrupt-ui Hard Rule!)
      this.backdrop.classList.remove('open');
      const h = this._measure();
      this.spring.to(h, {
        velocity: Math.max(0, velocityPxPerSec),
        response: 0.3,
        damping: 1.0,
        instant: isReducedMotion(),
        onComplete: () => {
          if (!this.openState) {
            this.sheet.classList.remove('open');
          }
        }
      });
      if (wasOpen) this.onOpenChange(false);
    }

    _bindDrag() {
      if (!this.sheet || !this.handleZone) return;
      let activeId = null, dragging = false, fromScroll = false;
      let startY = 0, startX = 0, startOffset = 0, history = [];

      const begin = (e, viaScroll) => {
        // Allow grabbing mid-open OR mid-close (interruptibility!)
        if ((!this.openState && this.spring.rafId === null) || activeId !== null) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        activeId = e.pointerId;
        fromScroll = viaScroll;
        dragging = !viaScroll;
        startY = e.clientY;
        startX = e.clientX;
        history = [{ y: e.clientY, t: performance.now() }];
        if (dragging) {
          this.spring.stop();
          this._measure();
          startOffset = this.spring.value;
          if (!this.openState) {
            this.openState = true;
            this.sheet.classList.add('open');
            this.backdrop.classList.add('open');
            this.onOpenChange(true);
          }
          try { this.handleZone.setPointerCapture(e.pointerId); } catch (_) {}
        }
      };

      const move = (e) => {
        if (e.pointerId !== activeId) return;
        const dy = e.clientY - startY;
        const dx = e.clientX - startX;
        if (!dragging) {
          if (Math.abs(dy) < 8) return;
          if (fromScroll && this.scrollEl && this.scrollEl.scrollTop <= 0 && dy > 0 && Math.abs(dy) > Math.abs(dx) * 1.15) {
            dragging = true;
            startY = e.clientY;
            this.spring.stop();
            this._measure();
            startOffset = this.spring.value;
            try { this.scrollEl.setPointerCapture(e.pointerId); } catch (_) {}
          } else {
            activeId = null;
            return;
          }
        }
        const h = this.closedY || 420;
        const rawY = startOffset + (e.clientY - startY);
        const mapped = rawY < 0 ? rubberband(rawY, h, 0.34) : rawY;
        this.spring.value = mapped;
        this._apply(mapped);
        history.push({ y: e.clientY, t: performance.now() });
        if (history.length > 6) history.shift();
      };

      const end = (e) => {
        if (e.pointerId !== activeId) return;
        const wasDragging = dragging;
        activeId = null;
        dragging = false;
        if (!wasDragging) return;
        const h = this.closedY || 420;
        let vy = 0;
        if (history.length >= 2) {
          const a = history[0], b = history[history.length - 1];
          vy = (b.y - a.y) / (Math.max(1, b.t - a.t) / 1000);
        }
        const projected = this.spring.value + projectMomentum(vy, 0.994);
        if (this.spring.value > h * 0.3 || projected > h * 0.48 || vy > 460) {
          this.close(vy);
        } else {
          this.spring.to(0, { velocity: vy, response: 0.32, damping: 0.9 });
        }
      };

      this.handleZone.addEventListener('pointerdown', (e) => {
        if (!e.target.closest('button')) begin(e, false);
      });
      this.handleZone.addEventListener('pointermove', move);
      this.handleZone.addEventListener('pointerup', end);
      this.handleZone.addEventListener('pointercancel', end);

      if (this.scrollEl) {
        this.scrollEl.addEventListener('pointerdown', (e) => {
          if (this.scrollEl.scrollTop <= 0) begin(e, true);
        }, { passive: true });
        this.scrollEl.addEventListener('pointermove', move);
        this.scrollEl.addEventListener('pointerup', end);
        this.scrollEl.addEventListener('pointercancel', end);
      }
    }
  }

  global.QuizFX = {
    isReducedMotion,
    onReducedMotionChange,
    cryptoShuffle,
    smartShuffle,
    computeOverlapPct,
    projectMomentum,
    rubberband,
    follow,
    springStep,
    SpringValue,
    SpringSheet,
    Feedback,
    initLiquidMetalBadge,
    initBorderBeams,
    playDistortionWave,
    cancelDistortionWave,
    Toast,
    initTooltips,
    drawRadarChart
  };
})(window);
