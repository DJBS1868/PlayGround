/* HYPER PUCK — local 2-player neon air hockey */
(() => {
  'use strict';

  const WIN_SCORE = 7;
  const TAU = Math.PI * 2;
  const FONT = '"Helvetica Neue", "Segoe UI", system-ui, -apple-system, Arial, sans-serif';
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);

  const P1 = { hex: '#3df3ff', rgb: '61,243,255', soft: 'rgba(61,243,255,0.16)' };
  const P2 = { hex: '#ff3fcf', rgb: '255,63,207', soft: 'rgba(255,63,207,0.16)' };
  const TEAM = [P1, P2];

  const canvas = document.getElementById('board');
  const ctx = canvas.getContext('2d');
  const app = document.getElementById('app');
  const scoreEls = [document.getElementById('score1'), document.getElementById('score2')];
  const cardEls = [document.getElementById('card1'), document.getElementById('card2')];
  const pauseBtn = document.getElementById('pauseBtn');
  const startScreen = document.getElementById('startScreen');
  const pauseScreen = document.getElementById('pauseScreen');
  const overScreen = document.getElementById('overScreen');
  const muteBtn = document.getElementById('muteBtn');
  const muteState = document.getElementById('muteState');
  const confetti = document.getElementById('confetti');

  /* ------------------------------------------------------------------ */
  /* Audio                                                              */
  /* ------------------------------------------------------------------ */

  const Sound = {
    ctx: null,
    master: null,
    noiseBuf: null,
    muted: false,
    _last: {},

    load() {
      try { this.muted = localStorage.getItem('hyperpuck.muted') === '1'; } catch (e) {}
    },

    ensure() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return;
      }
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ac = new AC();
        const master = ac.createGain();
        master.gain.value = this.muted ? 0 : 0.3;
        const comp = ac.createDynamicsCompressor();
        comp.threshold.value = -20;
        comp.knee.value = 18;
        comp.ratio.value = 5;
        comp.attack.value = 0.003;
        comp.release.value = 0.22;
        master.connect(comp);
        comp.connect(ac.destination);
        this.ctx = ac;
        this.master = master;
        const len = Math.floor(ac.sampleRate * 0.7);
        const buf = ac.createBuffer(1, len, ac.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        this.noiseBuf = buf;
      } catch (e) { /* audio is optional */ }
    },

    setMuted(m) {
      this.muted = !!m;
      try { localStorage.setItem('hyperpuck.muted', this.muted ? '1' : '0'); } catch (e) {}
      if (this.master && this.ctx) {
        this.master.gain.cancelScheduledValues(this.ctx.currentTime);
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.3, this.ctx.currentTime, 0.02);
      }
      if (!this.muted) this.ui();
    },

    throttle(key, ms) {
      const t = performance.now();
      if (this._last[key] && t - this._last[key] < ms) return false;
      this._last[key] = t;
      return true;
    },

    blip(opts) {
      if (!this.ctx || this.muted) return;
      const { freq = 440, freq2 = 0, dur = 0.12, type = 'sine', vol = 0.15, pan = 0, delay = 0 } = opts || {};
      const ac = this.ctx;
      const t = ac.currentTime + delay;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freq), t);
      if (freq2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq2), t + dur);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      let out = gain;
      if (ac.createStereoPanner) {
        const p = ac.createStereoPanner();
        p.pan.value = clamp(pan, -1, 1);
        gain.connect(p);
        out = p;
      }
      out.connect(this.master);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    },

    noise(opts) {
      if (!this.ctx || this.muted || !this.noiseBuf) return;
      const { dur = 0.12, vol = 0.1, freq = 1400, q = 1, pan = 0, delay = 0, type = 'bandpass' } = opts || {};
      const ac = this.ctx;
      const t = ac.currentTime + delay;
      const src = ac.createBufferSource();
      src.buffer = this.noiseBuf;
      const filter = ac.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const gain = ac.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(filter);
      filter.connect(gain);
      let out = gain;
      if (ac.createStereoPanner) {
        const p = ac.createStereoPanner();
        p.pan.value = clamp(pan, -1, 1);
        gain.connect(p);
        out = p;
      }
      out.connect(this.master);
      src.start(t);
      src.stop(t + dur + 0.03);
    },

    panX(x) { return clamp(((x / Math.max(1, W)) - 0.5) * 1.35, -0.85, 0.85); },

    hit(speed) {
      if (!this.throttle('hit', 55)) return;
      const s = clamp(speed / 1300, 0, 1);
      const pan = this.panX(puck.x);
      this.blip({ freq: 230 + s * 190, freq2: 80 + s * 30, dur: 0.1 + s * 0.05, type: 'triangle', vol: 0.15 + s * 0.09, pan });
      this.noise({ dur: 0.05, vol: 0.06 + s * 0.04, freq: 1500 + s * 1800, q: 0.8, pan });
    },

    wall(speed) {
      if (!this.throttle('wall', 60)) return;
      const s = clamp(speed / 1200, 0, 1);
      this.blip({ freq: 120 + s * 40, freq2: 70, dur: 0.08, type: 'sine', vol: 0.07 + s * 0.06, pan: this.panX(puck.x) });
    },

    post() {
      if (!this.throttle('post', 80)) return;
      this.blip({ freq: 1650, dur: 0.16, type: 'sine', vol: 0.12, pan: this.panX(puck.x) });
      this.blip({ freq: 2450, dur: 0.1, type: 'sine', vol: 0.05, delay: 0.012 });
    },

    tick(n) {
      this.blip({ freq: 420 + n * 95, dur: 0.075, type: 'square', vol: 0.05 });
    },

    go() {
      this.blip({ freq: 660, freq2: 990, dur: 0.2, type: 'triangle', vol: 0.12 });
      this.blip({ freq: 1320, dur: 0.18, type: 'sine', vol: 0.06, delay: 0.05 });
    },

    goal() {
      const notes = [392, 523.25, 659.25, 783.99];
      notes.forEach((f, i) => this.blip({ freq: f, dur: 0.24, type: 'triangle', vol: 0.12, delay: i * 0.065 }));
      this.noise({ dur: 0.5, vol: 0.08, freq: 2600, q: 0.5, type: 'highpass' });
    },

    win() {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((f, i) => this.blip({ freq: f, dur: 0.42, type: 'triangle', vol: 0.11, delay: i * 0.13 }));
      this.blip({ freq: 261.6, dur: 1.1, type: 'sine', vol: 0.09, delay: 0.05 });
    },

    ui() {
      this.blip({ freq: 740, dur: 0.06, type: 'sine', vol: 0.05 });
    }
  };
  Sound.load();

  /* ------------------------------------------------------------------ */
  /* State                                                              */
  /* ------------------------------------------------------------------ */

  const game = {
    mode: 'attract',
    pausedFrom: null,
    scores: [0, 0],
    timer: 0,
    duration: 0,
    serveDir: 1,
    serveAngle: 0,
    pendingWin: -1,
    overShown: false,
    overShownAt: 0,
    lastCount: null,
    goalScorer: -1,
    time: 0
  };

  const match = { rally: 0, maxRally: 0, bestSpeed: 0 };

  let W = 0, H = 0, DPR = 1;
  let F = { left: 0, right: 0, top: 0, bottom: 0, cx: 0, cy: 0, w: 0, h: 0 };
  let puckR = 14, paddleR = 32, postR = 6, goalHalf = 70;
  let bgCanvas = document.createElement('canvas');
  let bgCtx = bgCanvas.getContext('2d');
  let bgInCss = false;
  const sprites = { paddles: [], puck: null, glows: {} };

  function makeGlowSprite(rgb, alpha) {
    const S = 128;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grad.addColorStop(0, `rgba(${rgb},${alpha})`);
    grad.addColorStop(0.38, `rgba(${rgb},${alpha * 0.45})`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);
    return c;
  }

  function buildSprites() {
    sprites.glows.cyan = makeGlowSprite(P1.rgb, 0.62);
    sprites.glows.magenta = makeGlowSprite(P2.rgb, 0.62);
    sprites.glows.white = makeGlowSprite('220,245,255', 0.72);

    sprites.paddles = paddles.map((p) => {
      const r = p.r;
      const pad = r * 1.05;
      const size = (r + pad) * 2;
      const c = document.createElement('canvas');
      c.width = c.height = Math.ceil(size * DPR);
      const g = c.getContext('2d');
      g.setTransform(DPR, 0, 0, DPR, 0, 0);
      const c0 = size / 2;
      const rgb = p.color.rgb;

      const halo = g.createRadialGradient(c0, c0, r * 0.5, c0, c0, r + pad);
      halo.addColorStop(0, `rgba(${rgb},0.28)`);
      halo.addColorStop(0.55, `rgba(${rgb},0.08)`);
      halo.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = halo;
      g.beginPath();
      g.arc(c0, c0, r + pad, 0, TAU);
      g.fill();

      const base = g.createRadialGradient(c0 - r * 0.32, c0 - r * 0.42, r * 0.08, c0, c0, r);
      base.addColorStop(0, 'rgba(255,255,255,0.26)');
      base.addColorStop(0.42, p.i === 1 ? 'rgba(104,20,84,0.94)' : 'rgba(12,78,94,0.94)');
      base.addColorStop(0.86, 'rgba(8,13,26,0.97)');
      base.addColorStop(1, 'rgba(4,7,14,1)');
      g.fillStyle = base;
      g.beginPath();
      g.arc(c0, c0, r, 0, TAU);
      g.fill();

      g.strokeStyle = `rgba(${rgb},0.95)`;
      g.lineWidth = 2.2;
      g.beginPath();
      g.arc(c0, c0, r - 1, 0, TAU);
      g.stroke();

      g.strokeStyle = `rgba(${rgb},0.26)`;
      g.lineWidth = 1;
      g.beginPath();
      g.arc(c0, c0, r * 0.7, 0, TAU);
      g.stroke();

      return { canvas: c, size };
    });

    const pr = puckR;
    const size = (pr + 4) * 2;
    const c = document.createElement('canvas');
    c.width = c.height = Math.ceil(size * DPR);
    const g = c.getContext('2d');
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    const c0 = size / 2;
    const body = g.createRadialGradient(c0 - pr * 0.35, c0 - pr * 0.4, pr * 0.1, c0, c0, pr);
    body.addColorStop(0, '#ffffff');
    body.addColorStop(0.55, '#f2fdff');
    body.addColorStop(1, '#9fdce9');
    g.fillStyle = body;
    g.beginPath();
    g.arc(c0, c0, pr, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.72)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.arc(c0, c0, pr * 0.8, 0, TAU);
    g.stroke();
    sprites.puck = { canvas: c, size };
  }


  const paddles = [
    { i: 0, x: 0, y: 0, px: 0, py: 0, tx: 0, ty: 0, vx: 0, vy: 0, r: 32, color: P1, snap: true, pointer: null, hit: 0, cool: 0 },
    { i: 1, x: 0, y: 0, px: 0, py: 0, tx: 0, ty: 0, vx: 0, vy: 0, r: 32, color: P2, snap: true, pointer: null, hit: 0, cool: 0 }
  ];

  const puck = {
    x: 0, y: 0, vx: 0, vy: 0, r: 14, visible: true,
    trail: [], trailTimer: 0, lastHitter: 0, spin: 0
  };

  const particles = [];
  const waves = [];
  const shake = { mag: 0, t: 0, dur: 0.4 };
  const flash = { life: 0, max: 0.55, color: '255,255,255' };

  const keys = new Set();
  const pointerSide = [null, null];

  /* ------------------------------------------------------------------ */
  /* Layout                                                             */
  /* ------------------------------------------------------------------ */

  function layout() {
    W = Math.max(1, window.innerWidth);
    H = Math.max(1, window.innerHeight);
    DPR = Math.min(window.devicePixelRatio || 1, 1.5);

    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    const baseMargin = Math.max(10, Math.min(26, W * 0.032));
    const cs = getComputedStyle(document.documentElement);
    const safeTop = parseFloat(cs.getPropertyValue('--safe-top')) || 0;
    const safeBottom = parseFloat(cs.getPropertyValue('--safe-bottom')) || 0;
    const safeLeft = parseFloat(cs.getPropertyValue('--safe-left')) || 0;
    const safeRight = parseFloat(cs.getPropertyValue('--safe-right')) || 0;
    const availW = Math.max(120, W - safeLeft - safeRight - baseMargin * 2);
    const boardW = Math.min(availW, 660);
    const boardH = Math.max(200, H - safeTop - safeBottom - baseMargin * 2);
    const left = safeLeft + baseMargin + (availW - boardW) / 2;
    const top = safeTop + baseMargin + (H - safeTop - safeBottom - baseMargin * 2 - boardH) / 2;
    F = {
      left,
      right: left + boardW,
      top,
      bottom: top + boardH,
      cx: left + boardW / 2,
      cy: top + boardH / 2,
      w: boardW,
      h: boardH
    };

    puckR = clamp(boardW * 0.041, 11, 22);
    paddleR = clamp(boardW * 0.087, 27, 50);
    postR = clamp(boardW * 0.017, 4.5, 9);
    goalHalf = boardW * 0.19;
    paddles[0].r = paddleR;
    paddles[1].r = paddleR;
    puck.r = puckR;

    document.documentElement.style.setProperty('--board-left', left + 'px');
    document.documentElement.style.setProperty('--board-right', (W - F.right) + 'px');
    document.documentElement.style.setProperty('--board-top', top + 'px');
    document.documentElement.style.setProperty('--board-bottom', (H - F.bottom) + 'px');
    document.documentElement.style.setProperty('--board-cy', F.cy + 'px');

    buildSprites();
    buildBackground();
    resetPositions();
    if (game.mode === 'attract') {
      paddles[0].x = paddles[0].px = paddles[0].tx = F.cx;
      paddles[0].y = paddles[0].py = paddles[0].ty = F.cy + F.h * 0.132;
      paddles[1].x = paddles[1].px = paddles[1].tx = F.cx;
      paddles[1].y = paddles[1].py = paddles[1].ty = F.cy - F.h * 0.132;
    }
  }

  function homeY(i) {
    return i === 0 ? F.bottom - F.h * 0.14 : F.top + F.h * 0.14;
  }

  function clampPaddle(i, x, y) {
    const r = paddleR + 3;
    const minX = F.left + r;
    const maxX = F.right - r;
    let minY, maxY;
    if (i === 0) {
      minY = F.cy + paddleR;
      maxY = F.bottom - r;
    } else {
      minY = F.top + r;
      maxY = F.cy - paddleR;
    }
    return { x: clamp(x, minX, maxX), y: clamp(y, minY, maxY) };
  }

  function resetPositions() {
    paddles.forEach((p, i) => {
      const c = clampPaddle(i, F.cx, homeY(i));
      p.x = p.px = p.tx = c.x;
      p.y = p.py = p.ty = c.y;
      p.vx = p.vy = 0;
      p.snap = true;
      p.pointer = null;
      p.hit = 0;
    });
    pointerSide[0] = pointerSide[1] = null;
    puck.x = F.cx;
    puck.y = F.cy;
    puck.vx = puck.vy = 0;
    puck.r = puckR;
    puck.visible = true;
    puck.trail.length = 0;
    puck.trailTimer = 0;
    puck.lastHitter = 0;
  }

  /* ------------------------------------------------------------------ */
  /* Static background                                                  */
  /* ------------------------------------------------------------------ */

  function roundRectPath(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function buildBackground() {
    bgCanvas.width = Math.max(1, Math.round(W * DPR));
    bgCanvas.height = Math.max(1, Math.round(H * DPR));
    bgCtx = bgCanvas.getContext('2d');
    const b = bgCtx;
    b.setTransform(DPR, 0, 0, DPR, 0, 0);

    // outer backdrop
    const base = b.createLinearGradient(0, 0, 0, H);
    base.addColorStop(0, '#060914');
    base.addColorStop(0.5, '#03050c');
    base.addColorStop(1, '#060914');
    b.fillStyle = base;
    b.fillRect(0, 0, W, H);

    // ambient team glow outside the board
    b.save();
    b.globalCompositeOperation = 'lighter';
    let glow = b.createRadialGradient(W / 2, H * 1.04, 0, W / 2, H * 1.04, Math.max(W, H) * 0.55);
    glow.addColorStop(0, 'rgba(61,243,255,0.13)');
    glow.addColorStop(1, 'rgba(61,243,255,0)');
    b.fillStyle = glow;
    b.fillRect(0, 0, W, H);
    glow = b.createRadialGradient(W / 2, -H * 0.04, 0, W / 2, -H * 0.04, Math.max(W, H) * 0.55);
    glow.addColorStop(0, 'rgba(255,63,207,0.13)');
    glow.addColorStop(1, 'rgba(255,63,207,0)');
    b.fillStyle = glow;
    b.fillRect(0, 0, W, H);
    b.restore();

    // star specks outside the field
    b.save();
    for (let i = 0; i < 120; i++) {
      const x = Math.random() * W;
      const y = Math.random() * H;
      if (x > F.left - 12 && x < F.right + 12 && y > F.top - 12 && y < F.bottom + 12) continue;
      const a = Math.random() * 0.22 + 0.04;
      b.fillStyle = `rgba(150,190,255,${a})`;
      b.fillRect(x, y, Math.random() < 0.2 ? 2 : 1, Math.random() < 0.2 ? 2 : 1);
    }
    b.restore();

    // wide-screen gutter decoration
    const gutter = W / 2 - F.w / 2;
    if (gutter > 150) {
      b.save();
      b.textAlign = 'center';
      b.fillStyle = 'rgba(110,180,255,0.2)';
      b.font = `800 ${Math.min(13, Math.max(9, gutter * 0.033))}px ${FONT}`;
      b.translate(F.left / 2, H * 0.62);
      b.rotate(-Math.PI / 2);
      b.fillText('P L A Y E R   O N E', 0, 0);
      b.fillStyle = 'rgba(110,180,255,0.4)';
      b.fillRect(-44, 12, 88, 1);
      b.restore();

      b.save();
      b.textAlign = 'center';
      b.fillStyle = 'rgba(255,100,215,0.2)';
      b.font = `800 ${Math.min(13, Math.max(9, gutter * 0.033))}px ${FONT}`;
      b.translate(W - F.left / 2, H * 0.38);
      b.rotate(Math.PI / 2);
      b.fillText('P L A Y E R   T W O', 0, 0);
      b.fillStyle = 'rgba(255,100,215,0.4)';
      b.fillRect(-44, 12, 88, 1);
      b.restore();

      b.save();
      b.strokeStyle = 'rgba(130,170,230,0.1)';
      b.lineWidth = 1;
      const step = 52;
      for (let y = H * 0.1; y < H * 0.9; y += step) {
        b.beginPath();
        b.moveTo(F.left - 26, y);
        b.lineTo(F.left - 12, y);
        b.moveTo(F.right + 12, y);
        b.lineTo(F.right + 26, y);
        b.stroke();
      }
      b.restore();
    }

    // ---- arena interior ----
    b.save();
    roundRectPath(b, F.left, F.top, F.w, F.h, 16);
    b.clip();

    const inner = b.createLinearGradient(0, F.top, 0, F.bottom);
    inner.addColorStop(0, '#0b0a1c');
    inner.addColorStop(0.5, '#060912');
    inner.addColorStop(1, '#07101b');
    b.fillStyle = inner;
    b.fillRect(F.left, F.top, F.w, F.h);

    b.globalCompositeOperation = 'lighter';
    let end = b.createRadialGradient(F.cx, F.top, 0, F.cx, F.top, F.w * 1.15);
    end.addColorStop(0, 'rgba(255,63,207,0.19)');
    end.addColorStop(0.5, 'rgba(255,63,207,0.05)');
    end.addColorStop(1, 'rgba(255,63,207,0)');
    b.fillStyle = end;
    b.fillRect(F.left, F.top, F.w, F.h * 0.55);

    end = b.createRadialGradient(F.cx, F.bottom, 0, F.cx, F.bottom, F.w * 1.15);
    end.addColorStop(0, 'rgba(61,243,255,0.19)');
    end.addColorStop(0.5, 'rgba(61,243,255,0.05)');
    end.addColorStop(1, 'rgba(61,243,255,0)');
    b.fillStyle = end;
    b.fillRect(F.left, F.h * 0.45 + F.top, F.w, F.h * 0.55);

    end = b.createRadialGradient(F.cx, F.cy, 0, F.cx, F.cy, F.w * 0.7);
    end.addColorStop(0, 'rgba(160,210,255,0.06)');
    end.addColorStop(1, 'rgba(160,210,255,0)');
    b.fillStyle = end;
    b.fillRect(F.left, F.top, F.w, F.h);
    b.globalCompositeOperation = 'source-over';

    // technical grid
    const grid = 34;
    b.strokeStyle = 'rgba(130,175,240,0.045)';
    b.lineWidth = 1;
    b.beginPath();
    for (let x = F.left + grid; x < F.right; x += grid) {
      b.moveTo(Math.round(x) + 0.5, F.top);
      b.lineTo(Math.round(x) + 0.5, F.bottom);
    }
    for (let y = F.top + grid; y < F.bottom; y += grid) {
      b.moveTo(F.left, Math.round(y) + 0.5);
      b.lineTo(F.right, Math.round(y) + 0.5);
    }
    b.stroke();

    // center line
    b.strokeStyle = 'rgba(200,225,255,0.13)';
    b.lineWidth = 1;
    b.setLineDash([5, 12]);
    b.beginPath();
    b.moveTo(F.left + 10, F.cy);
    b.lineTo(F.right - 10, F.cy);
    b.stroke();
    b.setLineDash([]);

    // face-off circle
    b.strokeStyle = 'rgba(190,220,255,0.09)';
    b.beginPath();
    b.arc(F.cx, F.cy, Math.min(F.w * 0.23, 110), 0, TAU);
    b.stroke();
    b.fillStyle = 'rgba(190,220,255,0.12)';
    b.beginPath();
    b.arc(F.cx, F.cy, 2.2, 0, TAU);
    b.fill();

    // corner ticks
    b.strokeStyle = 'rgba(160,205,255,0.16)';
    b.lineWidth = 1.5;
    const tick = Math.min(20, F.w * 0.05);
    const pad = 14;
    const corners = [
      [F.left + pad, F.top + pad, 1, 1],
      [F.right - pad, F.top + pad, -1, 1],
      [F.left + pad, F.bottom - pad, 1, -1],
      [F.right - pad, F.bottom - pad, -1, -1]
    ];
    for (const [x, y, sx, sy] of corners) {
      b.beginPath();
      b.moveTo(x + sx * tick, y);
      b.lineTo(x, y);
      b.lineTo(x, y + sy * tick);
      b.stroke();
    }

    // scanline shimmer
    b.globalAlpha = 0.5;
    b.fillStyle = 'rgba(4,8,16,0.12)';
    for (let y = F.top; y < F.bottom; y += 4) b.fillRect(F.left, y, F.w, 1);
    b.globalAlpha = 1;

    b.restore();

    try {
      app.style.backgroundImage = `url(${bgCanvas.toDataURL('image/png')})`;
      app.style.backgroundSize = '100% 100%';
      app.style.backgroundPosition = 'center';
      app.style.backgroundRepeat = 'no-repeat';
      bgInCss = true;
    } catch (e) {
      bgInCss = false;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Effects                                                            */
  /* ------------------------------------------------------------------ */

  function addShake(mag, dur) {
    shake.mag = Math.max(shake.mag, mag);
    shake.t = Math.max(shake.t, dur || 0.3);
    shake.dur = dur || 0.3;
  }

  function spawnBurst(x, y, rgb, count, speed, size) {
    if (particles.length > 420) return;
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU);
      const v = rand(speed * 0.25, speed);
      particles.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: rand(0.3, 0.8),
        max: 0.8,
        size: rand(size * 0.45, size * 1.5),
        rgb
      });
    }
  }

  function spawnSparks(x, y, rgb, count, angle, spread, speed) {
    if (particles.length > 420) return;
    for (let i = 0; i < count; i++) {
      const a = angle + rand(-spread / 2, spread / 2);
      const v = rand(speed * 0.35, speed);
      particles.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: rand(0.16, 0.42),
        max: 0.42,
        size: rand(1, 2.6),
        rgb
      });
    }
  }

  function addWave(x, y, max, rgb, dur) {
    waves.push({ x, y, r: 4, max, life: dur || 0.55, dur: dur || 0.55, rgb });
  }

  function vibrate(pattern) {
    if (game.mode === 'attract' || document.hidden) return;
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) {}
  }

  function updateEffects(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const drag = Math.exp(-3.4 * dt);
      p.vx *= drag;
      p.vy *= drag;
    }

    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i];
      w.life -= dt;
      if (w.life <= 0) { waves.splice(i, 1); continue; }
      w.r += (w.max - w.r) * Math.min(1, dt * 9);
    }

    for (let i = puck.trail.length - 1; i >= 0; i--) {
      const t = puck.trail[i];
      t.life -= dt * 2.6;
      if (t.life <= 0) puck.trail.splice(i, 1);
    }

    if (shake.t > 0) shake.t = Math.max(0, shake.t - dt);
    if (shake.t === 0) shake.mag = 0;
    if (flash.life > 0) flash.life = Math.max(0, flash.life - dt);
  }

  /* ------------------------------------------------------------------ */
  /* Paddles + input targets                                            */
  /* ------------------------------------------------------------------ */

  function updatePaddles(dt) {
    const t = game.time;
    for (let i = 0; i < 2; i++) {
      const p = paddles[i];
      if (p.cool > 0) p.cool = Math.max(0, p.cool - dt);
      p.hit = Math.max(0, p.hit - dt * 4.5);

      if (game.mode === 'attract') {
        const band = F.h * 0.24;
        let minY, maxY, demoHome;
        if (i === 0) {
          minY = F.cy + paddleR * 0.7;
          maxY = F.cy + band;
          demoHome = F.cy + band * 0.55;
        } else {
          minY = F.cy - band;
          maxY = F.cy - paddleR * 0.7;
          demoHome = F.cy - band * 0.55;
        }
        const onSide = i === 0 ? puck.y > F.cy - F.h * 0.06 : puck.y < F.cy + F.h * 0.06;
        let tx = puck.x + Math.sin(t * 1.2 + i * 2.4) * paddleR * 1.9;
        let ty = demoHome;
        if (onSide) ty = lerp(demoHome, clamp(puck.y, minY, maxY), 0.55);
        if (Math.abs(puck.y - p.y) < F.h * 0.24) tx = lerp(tx, puck.x, 0.55);
        const c = clampPaddle(i, tx, ty);
        p.tx = lerp(p.tx, c.x, Math.min(1, dt * 13));
        p.ty = lerp(p.ty, c.y, Math.min(1, dt * 11));
      } else if (p.pointer === null) {
        let kx = 0, ky = 0;
        if (i === 0) {
          if (keys.has('KeyA')) kx -= 1;
          if (keys.has('KeyD')) kx += 1;
          if (keys.has('KeyW')) ky -= 1;
          if (keys.has('KeyS')) ky += 1;
        } else {
          if (keys.has('ArrowLeft')) kx -= 1;
          if (keys.has('ArrowRight')) kx += 1;
          if (keys.has('ArrowUp')) ky -= 1;
          if (keys.has('ArrowDown')) ky += 1;
        }
        if (kx || ky) {
          const len = Math.hypot(kx, ky) || 1;
          const c = clampPaddle(i, p.tx + (kx / len) * 900 * dt, p.ty + (ky / len) * 900 * dt);
          p.tx = c.x;
          p.ty = c.y;
        }
      }

      p.px = p.x;
      p.py = p.y;
      if (p.snap) {
        p.vx = 0;
        p.vy = 0;
        p.snap = false;
      } else {
        let vx = (p.tx - p.x) / dt;
        let vy = (p.ty - p.y) / dt;
        const sp = Math.hypot(vx, vy);
        if (sp > 4200) {
          vx *= 4200 / sp;
          vy *= 4200 / sp;
        }
        p.vx = vx;
        p.vy = vy;
      }
      p.x = p.tx;
      p.y = p.ty;
    }
  }

  function setPointerTarget(i, x, y, snap) {
    const c = clampPaddle(i, x, y);
    const p = paddles[i];
    p.tx = c.x;
    p.ty = c.y;
    if (snap) {
      p.px = c.x;
      p.py = c.y;
      p.x = c.x;
      p.y = c.y;
      p.vx = 0;
      p.vy = 0;
      p.snap = false;
      addWave(c.x, c.y, paddleR * 2.1, TEAM[i].rgb, 0.4);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Physics                                                            */
  /* ------------------------------------------------------------------ */

  function stepPuck(h, demo) {
    const r = puck.r;
    puck.x += puck.vx * h;
    puck.y += puck.vy * h;

    // side rails
    if (puck.x - r < F.left) {
      puck.x = F.left + r;
      if (puck.vx < 0) {
        wallFx(F.left, puck.y, Math.abs(puck.vx), 0);
        puck.vx = Math.abs(puck.vx) * 0.97;
      }
    } else if (puck.x + r > F.right) {
      puck.x = F.right - r;
      if (puck.vx > 0) {
        wallFx(F.right, puck.y, Math.abs(puck.vx), Math.PI);
        puck.vx = -Math.abs(puck.vx) * 0.97;
      }
    }

    const mouthW = goalHalf - postR * 0.3;
    const inMouth = Math.abs(puck.x - F.cx) < mouthW;

    if (!inMouth) {
      if (puck.y - r < F.top) {
        puck.y = F.top + r;
        if (puck.vy < 0) {
          wallFx(puck.x, F.top, Math.abs(puck.vy), Math.PI / 2);
          puck.vy = Math.abs(puck.vy) * 0.97;
        }
      } else if (puck.y + r > F.bottom) {
        puck.y = F.bottom - r;
        if (puck.vy > 0) {
          wallFx(puck.x, F.bottom, Math.abs(puck.vy), -Math.PI / 2);
          puck.vy = -Math.abs(puck.vy) * 0.97;
        }
      }
    }

    // goal posts
    const posts = [
      [F.cx - goalHalf, F.top],
      [F.cx + goalHalf, F.top],
      [F.cx - goalHalf, F.bottom],
      [F.cx + goalHalf, F.bottom]
    ];
    for (let i = 0; i < 4; i++) {
      const px = posts[i][0], py = posts[i][1];
      let dx = puck.x - px;
      let dy = puck.y - py;
      const min = r + postR;
      const d2 = dx * dx + dy * dy;
      if (d2 < min * min) {
        let d = Math.sqrt(d2);
        if (d < 0.0001) { dx = 0; dy = 1; d = 0.0001; }
        const nx = dx / d, ny = dy / d;
        puck.x = px + nx * (min + 0.2);
        puck.y = py + ny * (min + 0.2);
        const vn = puck.vx * nx + puck.vy * ny;
        if (vn < 0) {
          puck.vx -= 1.9 * vn * nx;
          puck.vy -= 1.9 * vn * ny;
          Sound.post();
          spawnSparks(px + nx * min, py + ny * min, '255,255,255', 7, Math.atan2(ny, nx), 1.8, 380);
          addWave(px + nx * min, py + ny * min, 34, '255,255,255', 0.34);
          addShake(2.4, 0.18);
        }
      }
    }

    collidePaddle(paddles[0]);
    collidePaddle(paddles[1]);

    // re-check rails after a paddle push
    if (puck.x - r < F.left) { puck.x = F.left + r; puck.vx = Math.abs(puck.vx) * 0.9; }
    else if (puck.x + r > F.right) { puck.x = F.right - r; puck.vx = -Math.abs(puck.vx) * 0.9; }
    if (!inMouth) {
      if (puck.y - r < F.top) { puck.y = F.top + r; puck.vy = Math.abs(puck.vy) * 0.9; }
      else if (puck.y + r > F.bottom) { puck.y = F.bottom - r; puck.vy = -Math.abs(puck.vy) * 0.9; }
    }

    // goal?
    if (puck.y < F.top && Math.abs(puck.x - F.cx) < mouthW) {
      goalAt('top', demo);
      return true;
    }
    if (puck.y > F.bottom && Math.abs(puck.x - F.cx) < mouthW) {
      goalAt('bottom', demo);
      return true;
    }
    return false;
  }

  function collidePaddle(p) {
    const rSum = p.r + puck.r;
    const ax = p.px, ay = p.py;
    const bx = p.x, by = p.y;
    const abx = bx - ax, aby = by - ay;
    const ab2 = abx * abx + aby * aby;
    let t = 0;
    if (ab2 > 0.000001) {
      t = clamp(((puck.x - ax) * abx + (puck.y - ay) * aby) / ab2, 0, 1);
    }
    const qx = ax + abx * t;
    const qy = ay + aby * t;
    let dxq = puck.x - qx;
    let dyq = puck.y - qy;
    if (dxq * dxq + dyq * dyq >= rSum * rSum) return;

    let dx = puck.x - p.x;
    let dy = puck.y - p.y;
    let d = Math.hypot(dx, dy);
    if (d < 0.0001) {
      dx = puck.x >= p.x ? 1 : -1;
      dy = 0;
      d = 0.0001;
    }
    const nx = dx / d;
    const ny = dy / d;
    puck.x = p.x + nx * (rSum + 0.25);
    puck.y = p.y + ny * (rSum + 0.25);

    const rvx = puck.vx - p.vx;
    const rvy = puck.vy - p.vy;
    const vn = rvx * nx + rvy * ny;
    if (vn >= 0) return;

    const e = 0.92;
    puck.vx -= (1 + e) * vn * nx;
    puck.vy -= (1 + e) * vn * ny;

    const pn = Math.max(0, p.vx * nx + p.vy * ny);
    puck.vx += nx * pn * 0.42;
    puck.vy += ny * pn * 0.42;

    const tx = -ny, ty = nx;
    const vt = rvx * tx + rvy * ty;
    puck.vx -= tx * vt * 0.07;
    puck.vy -= ty * vt * 0.07;

    let sp = Math.hypot(puck.vx, puck.vy);
    const push = Math.hypot(p.vx, p.vy);
    const minOut = Math.min(760, 350 + push * 0.22);
    if (sp < minOut) {
      const k = minOut / Math.max(0.001, sp);
      puck.vx *= k;
      puck.vy *= k;
    } else {
      puck.vx *= 1.018;
      puck.vy *= 1.018;
    }
    sp = Math.hypot(puck.vx, puck.vy);
    if (sp > 1450) {
      puck.vx *= 1450 / sp;
      puck.vy *= 1450 / sp;
      sp = 1450;
    }

    p.hit = 1;
    puck.lastHitter = p.i;
    if (p.cool <= 0) {
      p.cool = 0.09;
      match.rally++;
      if (match.rally > match.maxRally) match.maxRally = match.rally;
      Sound.hit(sp);
      vibrate(8);
    }
    const angle = Math.atan2(ny, nx);
    spawnSparks(puck.x - nx * puck.r, puck.y - ny * puck.r, TEAM[p.i].rgb, 8, angle, 2.2, 420);
    addWave(puck.x, puck.y, 40, TEAM[p.i].rgb, 0.32);
    addShake(1.4 + sp / 1200, 0.16);
  }

  function wallFx(x, y, speed, normalAngle) {
    if (speed < 140) return;
    if (!Sound.throttle('wallfx', 45)) return;
    const rgb = speed > 700 ? '255,255,255' : '150,210,255';
    spawnSparks(x, y, rgb, speed > 500 ? 7 : 4, normalAngle, 1.9, 280 + speed * 0.25);
    addShake(Math.min(3, speed / 500), 0.12);
  }

  function updatePhysics(dt, demo) {
    const speed = Math.hypot(puck.vx, puck.vy);
    const steps = clamp(Math.ceil((speed * dt) / Math.max(4, puck.r * 0.65)), 1, 12);
    const h = dt / steps;
    for (let s = 0; s < steps; s++) {
      if (!demo && game.mode !== 'play') break;
      if (stepPuck(h, demo)) break;
    }
    if (!demo && puck.visible) {
      const sp = Math.hypot(puck.vx, puck.vy);
      if (sp > match.bestSpeed) match.bestSpeed = sp;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Flow                                                               */
  /* ------------------------------------------------------------------ */

  function updateHud(scorer) {
    scoreEls[0].textContent = game.scores[0];
    scoreEls[1].textContent = game.scores[1];
    if (scorer >= 0) {
      const el = scoreEls[scorer];
      el.classList.remove('bump');
      void el.offsetWidth;
      el.classList.add('bump');
      if (typeof cardEls[scorer].animate === 'function') {
        cardEls[scorer].animate(
          [{ transform: scorer === 1 ? 'rotate(180deg) scale(1)' : 'scale(1)' },
           { transform: scorer === 1 ? 'rotate(180deg) scale(1.1)' : 'scale(1.1)' },
           { transform: scorer === 1 ? 'rotate(180deg) scale(1)' : 'scale(1)' }],
          { duration: 320, easing: 'ease-out' }
        );
      }
    }
  }

  function startMatch() {
    Sound.ensure();
    Sound.ui();
    game.scores = [0, 0];
    game.pendingWin = -1;
    game.goalScorer = -1;
    game.overShown = false;
    game.lastCount = null;
    match.rally = 0;
    match.maxRally = 0;
    match.bestSpeed = 0;
    resetPositions();
    updateHud(-1);
    startScreen.classList.add('hidden');
    overScreen.classList.add('hidden');
    pauseScreen.classList.add('hidden');
    document.body.classList.add('live');
    beginCountdown(2.1, Math.random() < 0.5 ? -1 : 1);
  }

  function beginCountdown(duration, serveDir) {
    game.mode = 'countdown';
    game.timer = 0;
    game.duration = duration;
    game.serveDir = serveDir;
    game.serveAngle = rand(-0.36, 0.36);
    game.lastCount = null;
    puck.x = F.cx;
    puck.y = F.cy;
    puck.vx = 0;
    puck.vy = 0;
    puck.visible = true;
    puck.trail.length = 0;
    puck.r = puckR;
  }

  function finishCountdown() {
    game.mode = 'play';
    const speed = 370;
    puck.vx = Math.sin(game.serveAngle) * speed;
    puck.vy = Math.cos(game.serveAngle) * speed * game.serveDir;
    puck.visible = true;
    addWave(F.cx, F.cy, Math.min(F.w, F.h) * 0.3, '190,235,255', 0.5);
    spawnBurst(F.cx, F.cy, '190,235,255', 16, 260, 2);
    Sound.go();
  }

  function goalAt(side, demo) {
    const top = side === 'top';
    const scorer = top ? 0 : 1;
    if (demo) {
      demoReset();
      return;
    }
    if (game.mode !== 'play') return;

    puck.visible = false;
    puck.vx = 0;
    puck.vy = 0;
    game.mode = 'goal';
    game.timer = 0;
    game.goalScorer = scorer;
    game.scores[scorer]++;
    match.rally = 0;
    updateHud(scorer);

    const rgb = TEAM[scorer].rgb;
    const gx = clamp(puck.x, F.cx - goalHalf + postR, F.cx + goalHalf - postR);
    const gy = top ? F.top : F.bottom;
    spawnBurst(gx, gy, rgb, 64, 900, 3.2);
    spawnBurst(gx, gy, '255,255,255', 22, 620, 2.2);
    addWave(gx, gy, Math.min(F.w, F.h) * 0.55, rgb, 0.6);
    addWave(gx, gy, Math.min(F.w, F.h) * 0.32, '255,255,255', 0.4);
    addShake(8, 0.5);
    flash.life = 0.55;
    flash.max = 0.55;
    flash.color = rgb;
    Sound.goal();
    vibrate([30, 24, 80]);

    if (game.scores[scorer] >= WIN_SCORE) {
      game.pendingWin = scorer;
    } else {
      game.pendingWin = -1;
    }
  }

  function demoReset() {
    puck.x = F.cx;
    puck.y = F.cy;
    const a = rand(-0.6, 0.6);
    const speed = 340;
    puck.vx = Math.sin(a) * speed;
    puck.vy = (Math.random() < 0.5 ? -1 : 1) * Math.cos(a) * speed;
    puck.trail.length = 0;
    spawnBurst(F.cx, F.cy, '180,220,255', 12, 220, 2);
  }

  function showGameOver() {
    const winner = game.pendingWin;
    if (winner < 0) return;
    game.overShown = true;
    game.overShownAt = performance.now();
    const team = TEAM[winner];
    overScreen.style.setProperty('--win', team.hex);
    overScreen.style.setProperty('--win-soft', team.soft);
    const title = `PLAYER ${winner + 1} WINS`;
    document.getElementById('win1').textContent = title;
    document.getElementById('win2').textContent = title;
    const final = `<span class="final-win">${game.scores[winner]}</span> <em>–</em> <span class="final-lose">${game.scores[1 - winner]}</span>`;
    document.getElementById('final1').innerHTML = final;
    document.getElementById('final2').innerHTML = final;
    const stats = `LONGEST RALLY ${match.maxRally} · TOP SPEED ${Math.round(match.bestSpeed / 6)}`;
    document.getElementById('stats1').textContent = stats;
    document.getElementById('stats2').textContent = stats;

    confetti.innerHTML = '';
    const colors = [team.hex, '#ffffff', TEAM[1 - winner].hex];
    for (let i = 0; i < 44; i++) {
      const s = document.createElement('span');
      const left = Math.random() * 100;
      const dur = rand(2, 3.6);
      const delay = rand(0, 1.1);
      const size = rand(5, 10);
      s.style.left = left + '%';
      s.style.width = size + 'px';
      s.style.height = size * rand(1.2, 2.2) + 'px';
      s.style.background = colors[i % colors.length];
      s.style.setProperty('--drift', rand(-90, 90) + 'px');
      s.style.animationDuration = dur + 's';
      s.style.animationDelay = delay + 's';
      s.style.opacity = '0';
      confetti.appendChild(s);
    }

    document.body.classList.remove('live');
    overScreen.classList.remove('hidden');
    Sound.win();
  }

  function update(dt) {
    game.time += dt;
    updateEffects(dt);
    if (game.mode === 'paused') return;

    if (game.mode === 'attract') {
      updatePaddles(dt);
      updatePhysics(dt, true);
      return;
    }

    if (game.mode === 'gameover') {
      game.timer += dt;
      if (!game.overShown && game.timer > 0.5) showGameOver();
      return;
    }

    updatePaddles(dt);

    if (game.mode === 'countdown') {
      game.timer += dt;
      const step = game.duration / 3;
      const n = clamp(3 - Math.floor(game.timer / step), 1, 3);
      if (n !== game.lastCount) {
        game.lastCount = n;
        Sound.tick(n);
      }
      if (game.timer >= game.duration) finishCountdown();
    } else if (game.mode === 'play') {
      updatePhysics(dt, false);
      puck.trailTimer += dt;
      if (puck.trailTimer > 0.012 && puck.visible) {
        puck.trailTimer = 0;
        puck.trail.push({ x: puck.x, y: puck.y, life: 1, rgb: TEAM[puck.lastHitter].rgb });
        if (puck.trail.length > 24) puck.trail.shift();
      }
    } else if (game.mode === 'goal') {
      game.timer += dt;
      if (game.timer > 0.95) {
        if (game.pendingWin >= 0) {
          game.mode = 'gameover';
          game.timer = 0;
        } else {
          beginCountdown(1.8, game.goalScorer === 0 ? -1 : 1);
        }
      }
    }

    if (game.mode === 'play' && puck.visible) {
      const sp = Math.hypot(puck.vx, puck.vy);
      if (sp > match.bestSpeed) match.bestSpeed = sp;
    }
  }

  function pauseGame() {
    if (!['countdown', 'play', 'goal'].includes(game.mode)) return;
    game.pausedFrom = game.mode;
    game.mode = 'paused';
    pauseScreen.classList.remove('hidden');
    document.body.classList.remove('live');
    Sound.ui();
  }

  function resumeGame() {
    if (game.mode !== 'paused') return;
    Sound.ensure();
    game.mode = game.pausedFrom || 'play';
    game.pausedFrom = null;
    pauseScreen.classList.add('hidden');
    document.body.classList.add('live');
    lastTime = performance.now();
    Sound.ui();
  }

  /* ------------------------------------------------------------------ */
  /* Render                                                             */
  /* ------------------------------------------------------------------ */

  function drawArena(t) {
    // outer frame
    ctx.save();
    roundRectPath(ctx, F.left, F.top, F.w, F.h, 16);
    ctx.strokeStyle = 'rgba(120,175,255,0.07)';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(180,213,255,0.24)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    roundRectPath(ctx, F.left + 4, F.top + 4, F.w - 8, F.h - 8, 12);
    ctx.strokeStyle = 'rgba(140,185,255,0.06)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    drawGoal(true, t);
    drawGoal(false, t);
  }

  function drawGoal(top, t) {
    const y = top ? F.top : F.bottom;
    const dir = top ? 1 : -1;
    const team = top ? P2 : P1;
    const rgb = team.rgb;
    const x0 = F.cx - goalHalf;
    const x1 = F.cx + goalHalf;

    ctx.save();
    // inward energy wash (two flat bands, cheap)
    ctx.fillStyle = `rgba(${rgb},0.16)`;
    ctx.fillRect(x0, y, goalHalf * 2, dir * 20);
    ctx.fillStyle = `rgba(${rgb},0.06)`;
    ctx.fillRect(x0, y + dir * 20, goalHalf * 2, dir * 26);

    // net hatching
    ctx.strokeStyle = `rgba(${rgb},0.12)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < 8; i++) {
      const x = x0 + ((x1 - x0) * i) / 8;
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + dir * 22);
    }
    ctx.stroke();

    // glowing gate, layered strokes instead of a blur
    ctx.lineCap = 'round';
    ctx.strokeStyle = `rgba(${rgb},0.14)`;
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
    ctx.strokeStyle = `rgba(${rgb},0.55)`;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,0.9)`;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // sliding energy pulse
    const pulse = F.cx + Math.sin(t * 2.2 + (top ? 0 : 1.9)) * goalHalf * 0.74;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.arc(pulse, y, 2.4, 0, TAU);
    ctx.fill();
    ctx.restore();

    // posts
    for (let s = -1; s <= 1; s += 2) {
      const px = F.cx + s * goalHalf;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.85;
      const glow = sprites.glows.white;
      const gs = postR * 7;
      ctx.drawImage(glow, px - gs / 2, y - gs / 2, gs, gs);
      ctx.globalAlpha = 1;
      ctx.restore();
      ctx.fillStyle = '#f4ffff';
      ctx.beginPath();
      ctx.arc(px, y, postR, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = `rgba(${rgb},0.85)`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, y, postR + 2, 0, TAU);
      ctx.stroke();
    }
  }

  function drawWaves() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const w of waves) {
      const a = clamp(w.life / w.dur, 0, 1);
      ctx.strokeStyle = `rgba(${w.rgb},${a * 0.55})`;
      ctx.lineWidth = Math.max(0.6, a * 2.6);
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPuck(t) {
    const r = puck.r;
    const rgb = TEAM[puck.lastHitter].rgb;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const tr of puck.trail) {
      ctx.fillStyle = `rgba(${tr.rgb},${tr.life * 0.13})`;
      ctx.beginPath();
      ctx.arc(tr.x, tr.y, r * (0.5 + tr.life * 0.6), 0, TAU);
      ctx.fill();
    }
    const glow = puck.lastHitter === 1 ? sprites.glows.magenta : sprites.glows.cyan;
    const gs = r * 7;
    ctx.drawImage(glow, puck.x - gs / 2, puck.y - gs / 2, gs, gs);
    ctx.restore();

    const spr = sprites.puck;
    if (spr) ctx.drawImage(spr.canvas, puck.x - spr.size / 2, puck.y - spr.size / 2, spr.size, spr.size);

    const spin = t * 5 + puck.x * 0.02 + puck.y * 0.014;
    ctx.fillStyle = `rgba(${rgb},0.95)`;
    ctx.beginPath();
    ctx.arc(puck.x + Math.cos(spin) * r * 0.52, puck.y + Math.sin(spin) * r * 0.52, r * 0.15, 0, TAU);
    ctx.fill();
  }

  function drawPaddles(t) {
    for (const p of paddles) {
      const rgb = p.color.rgb;
      const speed = Math.hypot(p.vx, p.vy);
      const spr = sprites.paddles[p.i];

      ctx.save();
      // motion streaks
      if (speed > 160) {
        const a = clamp(speed / 2600, 0, 0.5);
        const ang = Math.atan2(-p.vy, -p.vx);
        ctx.strokeStyle = `rgba(${rgb},${a * 0.5})`;
        ctx.lineWidth = 2;
        for (let k = -1; k <= 1; k++) {
          const off = k * p.r * 0.5;
          ctx.beginPath();
          ctx.moveTo(p.x + Math.cos(ang + Math.PI / 2) * off, p.y + Math.sin(ang + Math.PI / 2) * off);
          ctx.lineTo(p.x + Math.cos(ang + Math.PI / 2) * off + Math.cos(ang) * p.r * 0.9, p.y + Math.sin(ang + Math.PI / 2) * off + Math.sin(ang) * p.r * 0.9);
          ctx.stroke();
        }
      }

      if (spr) ctx.drawImage(spr.canvas, p.x - spr.size / 2, p.y - spr.size / 2, spr.size, spr.size);

      if (p.hit > 0) {
        ctx.strokeStyle = `rgba(${rgb},${p.hit * 0.6})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r + (1 - p.hit) * 14, 0, TAU);
        ctx.stroke();
      }

      // forward chevron
      const s = p.r * 0.34;
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = Math.max(2, p.r * 0.075);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      if (p.i === 0) {
        ctx.moveTo(p.x - s, p.y + s * 0.55);
        ctx.lineTo(p.x, p.y - s * 0.62);
        ctx.lineTo(p.x + s, p.y + s * 0.55);
      } else {
        ctx.moveTo(p.x - s, p.y - s * 0.55);
        ctx.lineTo(p.x, p.y + s * 0.62);
        ctx.lineTo(p.x + s, p.y - s * 0.55);
      }
      ctx.stroke();

      // tiny player dots
      ctx.fillStyle = `rgba(${rgb},0.9)`;
      for (let k = 0; k < 2; k++) {
        const a = t * 0.6 + k * Math.PI + p.i * 1.2;
        ctx.beginPath();
        ctx.arc(p.x + Math.cos(a) * (p.r - 5), p.y + Math.sin(a) * (p.r - 5), 1.5, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawParticles() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of particles) {
      const a = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = `rgba(${p.rgb},${a * 0.9})`;
      if (p.size > 1.5) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.35 + a * 0.65), 0, TAU);
        ctx.fill();
      } else {
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
    }
    ctx.restore();
  }

  function drawFlash() {
    if (flash.life <= 0) return;
    const a = (flash.life / flash.max) * 0.24;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(${flash.color},${a})`;
    ctx.fillRect(F.left, F.top, F.w, F.h);
    ctx.restore();
  }

  function drawTextCopy(text, x, y, size, color, rotated) {
    ctx.save();
    ctx.translate(x, y);
    if (rotated) ctx.rotate(Math.PI);
    ctx.font = `900 ${size}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.1;
    ctx.lineWidth = size * 0.26;
    ctx.strokeText(text, 0, 0);
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = size * 0.12;
    ctx.strokeText(text, 0, 0);
    ctx.globalAlpha = 1;
    ctx.lineWidth = Math.max(2, size * 0.035);
    ctx.strokeStyle = 'rgba(3,6,14,0.62)';
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  function drawAnnouncements(t) {
    if (game.mode === 'countdown') {
      const step = game.duration / 3;
      const n = clamp(3 - Math.floor(game.timer / step), 1, 3);
      const local = (game.timer % step) / step;
      const size = clamp(F.w * 0.27, 56, 150);
      const scale = 1.18 - local * 0.16;
      const alpha = clamp(1.05 - local * 0.45, 0, 1);
      const yB = F.cy + F.h * 0.245;
      const yT = F.cy - F.h * 0.245;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(F.cx, yB);
      ctx.scale(scale, scale);
      drawTextCopy(String(n), 0, 0, size, '#f4fdff', false);
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(F.cx, yT);
      ctx.scale(scale, scale);
      drawTextCopy(String(n), 0, 0, size, '#f4fdff', true);
      ctx.restore();

      // progress ring around center puck
      const prog = clamp(game.timer / game.duration, 0, 1);
      ctx.save();
      ctx.strokeStyle = 'rgba(180,230,255,0.18)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(F.cx, F.cy, puck.r * 2.6 + 8, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(210,245,255,0.85)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(F.cx, F.cy, puck.r * 2.6 + 8, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - prog));
      ctx.stroke();
      ctx.restore();
    } else if (game.mode === 'goal' && game.timer < 0.72) {
      const a = clamp(1 - Math.max(0, game.timer - 0.45) / 0.27, 0, 1);
      const pop = 1 + Math.max(0, 0.18 - game.timer) * 1.4;
      const size = clamp(F.w * 0.235, 48, 128);
      const rgb = TEAM[game.goalScorer].rgb;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(F.cx, F.cy + F.h * 0.21);
      ctx.scale(pop, pop);
      drawTextCopy('GOAL!', 0, 0, size, `rgba(${rgb},1)`, false);
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(F.cx, F.cy - F.h * 0.21);
      ctx.scale(pop, pop);
      drawTextCopy('GOAL!', 0, 0, size, `rgba(${rgb},1)`, true);
      ctx.restore();
    }
  }

  function render(t) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!bgInCss) ctx.drawImage(bgCanvas, 0, 0, W, H);

    let ox = 0, oy = 0;
    if (shake.t > 0) {
      const k = shake.t / shake.dur;
      const m = shake.mag * k * k;
      ox = rand(-m, m);
      oy = rand(-m, m);
    }
    ctx.save();
    ctx.translate(ox, oy);

    drawArena(t);
    drawWaves();
    if (puck.visible) drawPuck(t);
    drawPaddles(t);
    drawParticles();
    drawFlash();
    drawAnnouncements(t);

    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* Input                                                              */
  /* ------------------------------------------------------------------ */

  function sideOfPointer(id) {
    if (pointerSide[0] === id) return 0;
    if (pointerSide[1] === id) return 1;
    return -1;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!['play', 'countdown', 'goal'].includes(game.mode)) return;
    if (sideOfPointer(e.pointerId) >= 0) return;
    e.preventDefault();
    Sound.ensure();
    const side = e.clientY < F.cy ? 1 : 0;
    if (pointerSide[side] !== null) return;
    pointerSide[side] = e.pointerId;
    paddles[side].pointer = e.pointerId;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    setPointerTarget(side, e.clientX, e.clientY, true);
  });

  canvas.addEventListener('pointermove', (e) => {
    const side = sideOfPointer(e.pointerId);
    if (side < 0) return;
    e.preventDefault();
    setPointerTarget(side, e.clientX, e.clientY, false);
  });

  function releasePointer(e) {
    const side = sideOfPointer(e.pointerId);
    if (side < 0) return;
    pointerSide[side] = null;
    paddles[side].pointer = null;
    try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
  }

  canvas.addEventListener('pointerup', releasePointer);
  canvas.addEventListener('pointercancel', releasePointer);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    Sound.ensure();
    if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') {
      if (game.mode === 'paused') resumeGame();
      else if (['countdown', 'play', 'goal'].includes(game.mode)) pauseGame();
      else if (game.mode === 'attract') startMatch();
      else if (game.mode === 'gameover' && game.overShown) startMatch();
      return;
    }
    if (e.code === 'KeyM') {
      Sound.setMuted(!Sound.muted);
      muteState.textContent = Sound.muted ? 'OFF' : 'ON';
      return;
    }
    keys.add(e.code);
  });

  window.addEventListener('keyup', (e) => keys.delete(e.code));

  startScreen.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (game.mode === 'attract') startMatch();
  });

  overScreen.addEventListener('pointerdown', (e) => {
    if (!game.overShown) return;
    if (performance.now() - game.overShownAt < 650) return;
    e.preventDefault();
    startMatch();
  });

  pauseScreen.addEventListener('pointerdown', (e) => {
    if (e.target.closest('#muteBtn')) return;
    e.preventDefault();
    resumeGame();
  });

  pauseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (game.mode === 'paused') resumeGame();
    else pauseGame();
  });

  muteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    Sound.ensure();
    Sound.setMuted(!Sound.muted);
    muteState.textContent = Sound.muted ? 'OFF' : 'ON';
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseGame();
  });
  window.addEventListener('blur', () => pauseGame());

  let resizeTimer = 0;
  function handleResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const wasLive = ['countdown', 'play', 'goal'].includes(game.mode);
      layout();
      if (wasLive) pauseGame();
      else if (game.mode === 'attract') demoReset();
    }, 120);
  }
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', handleResize);

  /* ------------------------------------------------------------------ */
  /* Boot                                                               */
  /* ------------------------------------------------------------------ */

  muteState.textContent = Sound.muted ? 'OFF' : 'ON';
  layout();
  demoReset();

  // Small debug surface used by the automated browser checks.
  window.__hp = {
    game, puck, paddles, goalAt, startMatch, beginCountdown, layout,
    get bounds() { return F; },
    get pointers() { return pointerSide.slice(); }
  };

  let lastTime = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    update(dt);
    render(now / 1000);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
