/* ==========================================================================
   effects.js — Physics Spring Engine, Multimodal Feedback & Visual Effects
   Zero dependencies · Pure ES2022 · GPU & Reduced-Motion safe
   ========================================================================== */
(function (global) {
  'use strict';

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const isReducedMotion = () => reducedMotionQuery.matches;

  /* ---------- 1. Apple Fluid Physics Helpers ---------- */
  function projectMomentum(velocityPxPerSec, decelerationRate = 0.998) {
    return (velocityPxPerSec / 1000) * decelerationRate / (1 - decelerationRate);
  }

  function rubberband(overshoot, dimension, constant = 0.55) {
    if (dimension <= 0) return 0;
    return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
  }

  class SpringValue {
    constructor(initial = 0, onUpdate = () => {}) {
      this.value = initial;
      this.target = initial;
      this.velocity = 0;
      this.onUpdate = onUpdate;
      this.rafId = null;
      this.lastTime = 0;
      this.config = { response: 0.35, damping: 1.0 };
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

      if (this.rafId !== null) return; // already running; retargets smoothly keeping velocity
      this.lastTime = performance.now();
      const step = (now) => {
        const rawDt = Math.min(0.064, Math.max(0.001, (now - this.lastTime) / 1000));
        this.lastTime = now;

        const { response, damping } = this.config;
        const omega = (2 * Math.PI) / Math.max(0.08, response);
        const k = omega * omega;
        const c = 2 * damping * omega;

        // Sub-step semi-implicit Euler for stability on 60/120Hz displays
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
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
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
      gain.gain.exponentialRampToValueAtTime(vol, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    function vibrate(pattern) {
      if (!enabled) return;
      try {
        if (navigator.vibrate) navigator.vibrate(pattern);
      } catch (_) {}
    }

    return {
      isEnabled: () => enabled,
      setEnabled(val) {
        enabled = !!val;
        try { localStorage.setItem('mkt500_sound', enabled ? '1' : '0'); } catch (_) {}
      },
      tap() {
        tone(520, 0.045, 0.035, 'triangle');
        vibrate(6);
      },
      correct(streak = 1) {
        const pitchBoost = Math.min(streak - 1, 6) * 28;
        tone(523.25 + pitchBoost, 0.13, 0.075, 'sine', 0);
        tone(659.25 + pitchBoost, 0.18, 0.065, 'sine', 0.065);
        vibrate([10, 24, 14]);
      },
      wrong() {
        tone(220, 0.14, 0.065, 'triangle', 0);
        tone(175, 0.2, 0.055, 'triangle', 0.08);
        vibrate([30, 35, 30]);
      },
      milestone() {
        tone(523.25, 0.14, 0.07, 'sine', 0);
        tone(659.25, 0.14, 0.07, 'sine', 0.06);
        tone(783.99, 0.22, 0.075, 'sine', 0.12);
        tone(1046.5, 0.34, 0.06, 'sine', 0.18);
        vibrate([12, 20, 12, 20, 28]);
      },
      celebrate() {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          tone(f, 0.32, 0.07, 'sine', i * 0.085);
        });
        vibrate([15, 25, 15, 25, 40]);
      }
    };
  })();

  /* ---------- 3. Liquid Metal Badge Canvas (Single Titanium Palette) ---------- */
  function initLiquidMetalBadge(canvas) {
    if (!canvas) return () => {};
    const ctx = canvas.getContext('2d');
    if (!ctx) return () => {};

    let rafId = null;
    let phase = 0;

    function getPalette() {
      const dark = document.documentElement.getAttribute('data-theme') !== 'light';
      return dark
        ? ['#27272a', '#71717a', '#f4f4f5', '#52525b', '#18181b']
        : ['#d4d4d8', '#ffffff', '#e4e4e7', '#a1a1aa', '#f4f4f5'];
    }

    function drawFrame(t) {
      const w = canvas.width;
      const h = canvas.height;
      const p = getPalette();
      const grad = ctx.createLinearGradient(
        Math.cos(t * 0.8) * w * 0.5 + w * 0.5,
        Math.sin(t * 0.6) * h * 0.3,
        w - (Math.cos(t * 0.8) * w * 0.5 + w * 0.5),
        h
      );
      const shift = (Math.sin(t * 1.1) + 1) * 0.15;
      grad.addColorStop(0, p[0]);
      grad.addColorStop(Math.max(0.15, 0.25 + shift), p[1]);
      grad.addColorStop(0.5 + Math.sin(t * 0.9) * 0.12, p[2]);
      grad.addColorStop(Math.min(0.88, 0.75 - shift * 0.5), p[3]);
      grad.addColorStop(1, p[4]);

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Subtle liquid specular band
      const bandX = ((t * 28) % (w + 48)) - 24;
      const spec = ctx.createLinearGradient(bandX - 18, 0, bandX + 18, h);
      spec.addColorStop(0, 'rgba(255,255,255,0)');
      spec.addColorStop(0.5, 'rgba(255,255,255,0.28)');
      spec.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = spec;
      ctx.fillRect(0, 0, w, h);
    }

    function loop() {
      if (document.hidden || isReducedMotion()) {
        drawFrame(phase);
        rafId = null;
        return;
      }
      phase += 0.022;
      drawFrame(phase);
      rafId = requestAnimationFrame(loop);
    }

    function start() {
      if (isReducedMotion()) { drawFrame(0.8); return; }
      if (rafId === null && !document.hidden) rafId = requestAnimationFrame(loop);
    }

    document.addEventListener('visibilitychange', start);
    start();

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', start);
    };
  }

  /* ---------- 4. Thinking Orb (Dot-Orb Grading Indicator) ---------- */
  const ThinkingOrb = (() => {
    let rafId = null;
    let angle = 0;

    function start(canvas) {
      if (!canvas) return;
      stop();
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = 48;
      canvas.width = size * dpr;
      canvas.height = size * dpr;
      canvas.style.width = `${size}px`;
      canvas.style.height = `${size}px`;
      ctx.scale(dpr, dpr);

      const dots = 12;
      const cx = size / 2;
      const cy = size / 2;

      function render() {
        ctx.clearRect(0, 0, size, size);
        const dark = document.documentElement.getAttribute('data-theme') !== 'light';
        for (let i = 0; i < dots; i++) {
          const theta = (i / dots) * Math.PI * 2 + angle;
          const wave = Math.sin(theta * 2 - angle * 3) * 0.5 + 0.5;
          const r = 13 + wave * 3.5;
          const x = cx + Math.cos(theta) * r;
          const y = cy + Math.sin(theta) * r;
          const dotR = 1.6 + wave * 1.9;
          ctx.beginPath();
          ctx.arc(x, y, dotR, 0, Math.PI * 2);
          ctx.fillStyle = dark
            ? `rgba(96, 165, 250, ${0.35 + wave * 0.65})`
            : `rgba(37, 99, 235, ${0.35 + wave * 0.65})`;
          ctx.fill();
        }
        angle += isReducedMotion() ? 0 : 0.065;
        if (!document.hidden && !isReducedMotion()) {
          rafId = requestAnimationFrame(render);
        } else {
          rafId = null;
        }
      }
      render();
    }

    function stop() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    return { start, stop };
  })();

  /* ---------- 5. Distortion Wave Ripple Transition ---------- */
  function playDistortionWave(originX, originY, onPeak) {
    const canvas = document.getElementById('distortion-canvas');
    if (!canvas || isReducedMotion()) {
      if (onPeak) onPeak();
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      if (onPeak) onPeak();
      return;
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

    canvas.classList.add('active');
    const start = performance.now();
    const duration = 560;
    let peakFired = false;

    function tick(now) {
      const p = Math.min(1, (now - start) / duration);
      // ease-out cubic
      const eased = 1 - Math.pow(1 - p, 3);
      const radius = eased * maxR;
      const alpha = Math.sin(p * Math.PI);

      ctx.clearRect(0, 0, w, h);

      // Multi-ring chromatic ripple wave
      const bands = [
        { offset: 0, width: 70, color: `rgba(59, 130, 246, ${0.26 * alpha})` },
        { offset: -22, width: 42, color: `rgba(124, 58, 237, ${0.2 * alpha})` },
        { offset: 20, width: 28, color: `rgba(16, 185, 129, ${0.14 * alpha})` }
      ];
      bands.forEach((b) => {
        const rr = Math.max(4, radius + b.offset);
        const g = ctx.createRadialGradient(ox, oy, Math.max(0, rr - b.width), ox, oy, rr + b.width * 0.6);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(0.55, b.color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(ox, oy, rr + b.width * 0.6, 0, Math.PI * 2);
        ctx.fill();
      });

      if (!peakFired && p >= 0.36) {
        peakFired = true;
        if (onPeak) onPeak();
      }

      if (p < 1) {
        requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, w, h);
        canvas.classList.remove('active');
      }
    }
    requestAnimationFrame(tick);
  }

  /* ---------- 6. Sonner-Style Stacked Interruptible Toast ---------- */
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
      setTimeout(() => entry.el.remove(), 320);
    }

    function show(message, type = 'info', duration = 2600) {
      const container = region();
      if (!container) return;

      while (active.length >= 3) {
        dismiss(active[0]);
      }

      const el = document.createElement('div');
      el.className = `toast-item toast-${type}`;
      el.setAttribute('role', 'status');
      el.innerHTML = `<span class="toast-dot" aria-hidden="true"></span><span></span>`;
      el.querySelector('span:last-child').textContent = message;
      container.appendChild(el);

      const entry = { el, timer: null, remaining: duration, startedAt: Date.now(), paused: false, removed: false };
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
        entry.remaining = Math.max(400, entry.remaining - (Date.now() - entry.startedAt));
      };
      const resume = () => {
        if (!entry.paused || entry.removed) return;
        entry.paused = false;
        schedule();
      };

      el.addEventListener('pointerenter', pause);
      el.addEventListener('pointerleave', resume);

      // Swipe to dismiss (1:1 tracking + velocity check)
      let startX = 0;
      let dragT = 0;
      let dragging = false;
      el.addEventListener('pointerdown', (e) => {
        dragging = true;
        startX = e.clientX;
        dragT = performance.now();
        el.setPointerCapture(e.pointerId);
        el.style.transition = 'none';
        pause();
      });
      el.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - startX;
        el.style.transform = `translate3d(${dx}px, 0, 0)`;
      });
      el.addEventListener('pointerup', (e) => {
        if (!dragging) return;
        dragging = false;
        const dx = e.clientX - startX;
        const dt = Math.max(16, performance.now() - dragT);
        const vel = Math.abs(dx) / dt; // px/ms
        el.style.transition = '';
        if (Math.abs(dx) > 90 || vel > 0.11) {
          el.style.transform = `translate3d(${dx > 0 ? 140 : -140}%, 0, 0)`;
          el.style.opacity = '0';
          entry.removed = true;
          clearTimeout(entry.timer);
          const idx = active.indexOf(entry);
          if (idx > -1) active.splice(idx, 1);
          setTimeout(() => el.remove(), 260);
        } else {
          el.style.transform = '';
          resume();
        }
      });

      requestAnimationFrame(() => {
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

    function hide() {
      clearTimeout(showTimer);
      currentEl = null;
      tip.classList.remove('visible');
    }

    function place(el) {
      const text = el.getAttribute('data-tooltip');
      if (!text) return;
      tip.textContent = text;
      const r = el.getBoundingClientRect();
      const top = r.bottom + 8;
      tip.style.left = '0px';
      tip.style.top = '0px';
      const tw = tip.offsetWidth || 64;
      const left = Math.min(window.innerWidth - tw - 10, Math.max(10, r.left + r.width / 2 - tw / 2));
      const anchorTop = top > window.innerHeight - 40;
      tip.style.transformOrigin = anchorTop ? 'bottom center' : 'top center';
      tip.style.left = `${left}px`;
      tip.style.top = `${anchorTop ? r.top - tip.offsetHeight - 8 : top}px`;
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
        }, 320);
      }
    });

    document.addEventListener('pointerout', (e) => {
      if (!currentEl) return;
      if (!e.relatedTarget || !currentEl.contains(e.relatedTarget)) {
        hide();
      }
    });
    window.addEventListener('scroll', hide, { passive: true });
    document.addEventListener('pointerdown', hide, { passive: true });
  }

  /* ---------- 8. Crisp 7-Axis Canvas Radar Chart ---------- */
  function drawRadarChart(canvas, items) {
    if (!canvas || !items || !items.length) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = 440;
    const cssH = 360;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    canvas.style.width = '100%';
    canvas.style.maxWidth = `${cssW}px`;
    canvas.style.height = 'auto';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = cssW / 2;
    const cy = cssH / 2 + 6;
    const maxR = 118;
    const n = items.length;
    const dark = document.documentElement.getAttribute('data-theme') !== 'light';

    const gridColor = dark ? 'rgba(255,255,255,0.1)' : 'rgba(9,9,11,0.1)';
    const labelColor = dark ? '#d4d4d8' : '#27272a';
    const subColor = dark ? '#71717a' : '#71717a';
    const fillCol = dark ? 'rgba(59,130,246,0.26)' : 'rgba(37,99,235,0.18)';
    const strokeCol = dark ? '#60a5fa' : '#2563eb';

    function render(progress) {
      ctx.clearRect(0, 0, cssW, cssH);

      // Concentric rings
      for (let level = 1; level <= 4; level++) {
        const rr = (maxR * level) / 4;
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const ang = -Math.PI / 2 + (i * Math.PI * 2) / n;
          const x = cx + Math.cos(ang) * rr;
          const y = cy + Math.sin(ang) * rr;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle = gridColor;
        ctx.lineWidth = level === 4 ? 1.2 : 1;
        ctx.stroke();
      }

      // Axis spokes + labels
      ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      for (let i = 0; i < n; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI * 2) / n;
        const x = cx + Math.cos(ang) * maxR;
        const y = cy + Math.sin(ang) * maxR;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(x, y);
        ctx.strokeStyle = gridColor;
        ctx.lineWidth = 1;
        ctx.stroke();

        const lx = cx + Math.cos(ang) * (maxR + 28);
        const ly = cy + Math.sin(ang) * (maxR + 24);
        ctx.textAlign = Math.cos(ang) > 0.25 ? 'left' : (Math.cos(ang) < -0.25 ? 'right' : 'center');
        ctx.textBaseline = 'middle';
        ctx.fillStyle = labelColor;
        ctx.fillText(items[i].label, lx, ly - 7);
        ctx.font = '600 11px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.fillStyle = subColor;
        ctx.fillText(`${items[i].pct}%`, lx, ly + 9);
        ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      }

      // Data polygon
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI * 2) / n;
        const ratio = Math.max(0.05, (items[i].pct / 100) * progress);
        const x = cx + Math.cos(ang) * maxR * ratio;
        const y = cy + Math.sin(ang) * maxR * ratio;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = fillCol;
      ctx.fill();
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Data vertices
      for (let i = 0; i < n; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI * 2) / n;
        const ratio = Math.max(0.05, (items[i].pct / 100) * progress);
        const x = cx + Math.cos(ang) * maxR * ratio;
        const y = cy + Math.sin(ang) * maxR * ratio;
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.fillStyle = strokeCol;
        ctx.fill();
        ctx.strokeStyle = dark ? '#121216' : '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }

    if (isReducedMotion()) {
      render(1);
      return;
    }

    const t0 = performance.now();
    const dur = 480;
    function step(now) {
      const p = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      render(eased);
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  global.QuizFX = {
    isReducedMotion,
    projectMomentum,
    rubberband,
    SpringValue,
    Feedback,
    initLiquidMetalBadge,
    ThinkingOrb,
    playDistortionWave,
    Toast,
    initTooltips,
    drawRadarChart
  };
})(window);
