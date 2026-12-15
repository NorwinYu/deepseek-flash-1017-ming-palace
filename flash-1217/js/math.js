/* 奉天殿 · 明代宫阙 — 数学、颜色与噪声工具（无任何外部依赖） */
(function (global) {
  'use strict';
  const MP = (global.MP = global.MP || {});

  /* ---------- 标量工具 ---------- */
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  /* ---------- sRGB → 线性 ---------- */
  function srgbToLinear(c) {
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  function hexToLinear(hex) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    return [
      srgbToLinear(((n >> 16) & 255) / 255),
      srgbToLinear(((n >> 8) & 255) / 255),
      srgbToLinear((n & 255) / 255),
    ];
  }
  function mixColor(a, b, t) {
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  }
  function scaleColor(a, s) {
    return [a[0] * s, a[1] * s, a[2] * s];
  }

  /* ---------- 向量 ---------- */
  const v3 = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    norm: (a) => {
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      return [a[0] / l, a[1] / l, a[2] / l];
    },
    lerp: (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)],
  };

  /* ---------- 4x4 矩阵（列主序，与 WebGL 一致） ---------- */
  const mat4 = {
    identity() {
      return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    },
    multiply(a, b) {
      const o = new Float32Array(16);
      const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
      const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
      const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
      const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
      for (let c = 0; c < 4; c++) {
        const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
        o[c * 4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
        o[c * 4 + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
        o[c * 4 + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
        o[c * 4 + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
      }
      return o;
    },
    translation(x, y, z) {
      return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
    },
    rotationY(a) {
      const c = Math.cos(a), s = Math.sin(a);
      return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
    },
    perspective(fovy, aspect, near, far) {
      const f = 1 / Math.tan(fovy / 2);
      const nf = 1 / (near - far);
      const o = new Float32Array(16);
      o[0] = f / aspect;
      o[5] = f;
      o[10] = (far + near) * nf;
      o[11] = -1;
      o[14] = 2 * far * near * nf;
      return o;
    },
    ortho(l, r, b, t, n, f) {
      const lr = 1 / (l - r), bt = 1 / (b - t), nf = 1 / (n - f);
      const o = new Float32Array(16);
      o[0] = -2 * lr;
      o[5] = -2 * bt;
      o[10] = 2 * nf;
      o[12] = (l + r) * lr;
      o[13] = (b + t) * bt;
      o[14] = (f + n) * nf;
      o[15] = 1;
      return o;
    },
    lookAt(eye, center, up) {
      const z = v3.norm(v3.sub(eye, center));
      let x = v3.cross(up, z);
      if (v3.len(x) < 1e-6) x = v3.cross([1, 0, 0], z);
      x = v3.norm(x);
      const y = v3.cross(z, x);
      return new Float32Array([
        x[0], y[0], z[0], 0,
        x[1], y[1], z[1], 0,
        x[2], y[2], z[2], 0,
        -v3.dot(x, eye), -v3.dot(y, eye), -v3.dot(z, eye), 1,
      ]);
    },
    transformPoint(m, p) {
      const x = p[0], y = p[1], z = p[2];
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      return [
        (m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
        (m[1] * x + m[5] * y + m[9] * z + m[13]) / w,
        (m[2] * x + m[6] * y + m[10] * z + m[14]) / w,
      ];
    },
    transformDir(m, d) {
      const x = d[0], y = d[1], z = d[2];
      return [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z];
    },
  };

  /* ---------- 可复现随机数 ---------- */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- 值噪声 ---------- */
  function hash2(x, y, seed) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  const modp = (a, p) => ((a % p) + p) % p;
  /* 周期值噪声：无缝贴图的核心。px,py 必须是正整数 */
  function pnoise(x, y, px, py, seed) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const x0 = modp(xi, px), x1 = modp(xi + 1, px);
    const y0 = modp(yi, py), y1 = modp(yi + 1, py);
    const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed);
    const c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }
  /* 在 [0,1) 里无缝平铺的分形噪声；period 为基频格子数 */
  function fbm(u, v, period, octaves, seed, lacunarity, gain) {
    const lac = lacunarity || 2;
    const g = gain === undefined ? 0.5 : gain;
    let amp = 0.5, sum = 0, norm = 0, f = 1;
    for (let i = 0; i < octaves; i++) {
      const p = Math.max(1, Math.round(period * f));
      sum += amp * pnoise(u * p, v * p, p, p, seed + i * 131);
      norm += amp;
      f *= lac;
      amp *= g;
    }
    return sum / norm;
  }

  MP.util = { clamp, lerp, smoothstep, srgbToLinear, hexToLinear, mixColor, scaleColor };
  MP.v3 = v3;
  MP.mat4 = mat4;
  MP.rng = mulberry32;
  MP.noise = { hash2, pnoise, fbm };
})(window);
