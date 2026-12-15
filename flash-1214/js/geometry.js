/* 奉天殿 · 明代宫阙 — 低层几何构建器（盒子 / 圆柱 / 球 / 管 / 梁 / 曲面） */
(function (global) {
  'use strict';
  const MP = global.MP;
  const v3 = MP.v3;
  const { clamp } = MP.util;

  class Builder {
    constructor() {
      this.parts = new Map();
    }
    part(mat) {
      let p = this.parts.get(mat);
      if (!p) {
        p = { pos: [], nor: [], uv: [], col: [], idx: [] };
        this.parts.set(mat, p);
      }
      return p;
    }
    add(mat, pos, nor, uv, col, idx) {
      if (!idx || idx.length === 0) return;
      const p = this.part(mat);
      const base = p.pos.length / 3;
      for (let i = 0; i < pos.length; i++) p.pos.push(pos[i]);
      for (let i = 0; i < nor.length; i++) p.nor.push(nor[i]);
      for (let i = 0; i < uv.length; i++) p.uv.push(uv[i]);
      for (let i = 0; i < col.length; i++) p.col.push(col[i]);
      for (let i = 0; i < idx.length; i++) p.idx.push(idx[i] + base);
    }
    /* 将另一个 Builder 的全部几何按矩阵并入（仅平移 + 绕 Y 旋转，法线用 3x3 部分） */
    merge(other, matrix) {
      if (!matrix) {
        for (const [mat, src] of other.parts) {
          const dst = this.part(mat);
          const base = dst.pos.length / 3;
          for (let i = 0; i < src.pos.length; i++) dst.pos.push(src.pos[i]);
          for (let i = 0; i < src.nor.length; i++) dst.nor.push(src.nor[i]);
          for (let i = 0; i < src.uv.length; i++) dst.uv.push(src.uv[i]);
          for (let i = 0; i < src.col.length; i++) dst.col.push(src.col[i]);
          for (let i = 0; i < src.idx.length; i++) dst.idx.push(src.idx[i] + base);
        }
        return;
      }
      const m = matrix;
      for (const [mat, src] of other.parts) {
        const dst = this.part(mat);
        const base = dst.pos.length / 3;
        const n = src.pos.length / 3;
        for (let i = 0; i < n; i++) {
          const x = src.pos[i * 3], y = src.pos[i * 3 + 1], z = src.pos[i * 3 + 2];
          dst.pos.push(
            m[0] * x + m[4] * y + m[8] * z + m[12],
            m[1] * x + m[5] * y + m[9] * z + m[13],
            m[2] * x + m[6] * y + m[10] * z + m[14]
          );
          const nx = src.nor[i * 3], ny = src.nor[i * 3 + 1], nz = src.nor[i * 3 + 2];
          let tx = m[0] * nx + m[4] * ny + m[8] * nz;
          let ty = m[1] * nx + m[5] * ny + m[9] * nz;
          let tz = m[2] * nx + m[6] * ny + m[10] * nz;
          const l = Math.hypot(tx, ty, tz) || 1;
          dst.nor.push(tx / l, ty / l, tz / l);
        }
        for (let i = 0; i < src.uv.length; i++) dst.uv.push(src.uv[i]);
        for (let i = 0; i < src.col.length; i++) dst.col.push(src.col[i]);
        for (let i = 0; i < src.idx.length; i++) dst.idx.push(src.idx[i] + base);
      }
    }
  }

  /* ---------- 平面四边形 ---------- */
  function quad(b, mat, p0, p1, p2, p3, color, uvs, normalOverride) {
    const col = color || [1, 1, 1];
    const e1 = v3.sub(p1, p0), e2 = v3.sub(p3, p0);
    let n = v3.norm(v3.cross(e1, e2));
    if (normalOverride) n = v3.norm(normalOverride);
    const pos = [].concat(p0, p1, p2, p3);
    const nor = [].concat(n, n, n, n);
    const uv = uvs || [0, 0, 1, 0, 1, 1, 0, 1];
    b.add(mat, pos, nor, uv, [].concat(col, col, col, col), [0, 1, 2, 0, 2, 3]);
  }

  /* ---------- 盒子（可绕 Y 旋转） ---------- */
  const BOX_FACES = [
    { n: [0, 0, 1], v: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], dims: [1, 1] },
    { n: [0, 0, -1], v: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]], dims: [1, 1] },
    { n: [1, 0, 0], v: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]], dims: [1, 1] },
    { n: [-1, 0, 0], v: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]], dims: [1, 1] },
    { n: [0, 1, 0], v: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]], dims: [1, 1] },
    { n: [0, -1, 0], v: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], dims: [1, 1] },
  ];
  function box(b, mat, cx, cy, cz, sx, sy, sz, color, yaw) {
    const c = color || [1, 1, 1];
    const ca = Math.cos(yaw || 0), sa = Math.sin(yaw || 0);
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const pos = [], nor = [], uv = [], col = [];
    const idx = [];
    // 每个面的度量：宽 / 高（米）
    const dims = [[sx, sy], [sx, sy], [sz, sy], [sz, sy], [sx, sz], [sx, sz]];
    for (let f = 0; f < 6; f++) {
      const face = BOX_FACES[f];
      const off = pos.length / 3;
      const w = dims[f][0], h = dims[f][1];
      for (let k = 0; k < 4; k++) {
        const lv = face.v[k];
        const lx = lv[0] * hx, ly = lv[1] * hy, lz = lv[2] * hz;
        pos.push(cx + ca * lx + sa * lz, cy + ly, cz - sa * lx + ca * lz);
        const nx = face.n[0], ny = face.n[1], nz = face.n[2];
        nor.push(ca * nx + sa * nz, ny, -sa * nx + ca * nz);
        col.push(c[0], c[1], c[2]);
      }
      uv.push(0, 0, w, 0, w, h, 0, h);
      idx.push(off, off + 1, off + 2, off, off + 2, off + 3);
    }
    b.add(mat, pos, nor, uv, col, idx);
  }

  /* ---------- 圆柱 / 圆台 ---------- */
  function cylinder(b, mat, p0, p1, r0, r1, seg, color, cap) {
    const c = color || [1, 1, 1];
    const d = v3.sub(p1, p0);
    const len = v3.len(d);
    if (len < 1e-7) return;
    const dn = v3.mul(d, 1 / len);
    const ref = Math.abs(dn[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const u = v3.norm(v3.cross(ref, dn));
    const v = v3.cross(dn, u);
    const pos = [], nor = [], uv = [], col = [], idx = [];
    const rows = 2;
    for (let row = 0; row < rows; row++) {
      const center = row === 0 ? p0 : p1;
      const r = row === 0 ? r0 : r1;
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const rx = u[0] * ca + v[0] * sa, ry = u[1] * ca + v[1] * sa, rz = u[2] * ca + v[2] * sa;
        pos.push(center[0] + rx * r, center[1] + ry * r, center[2] + rz * r);
        let nx = rx * len + dn[0] * (r0 - r1);
        let ny = ry * len + dn[1] * (r0 - r1);
        let nz = rz * len + dn[2] * (r0 - r1);
        const l = Math.hypot(nx, ny, nz) || 1;
        nor.push(nx / l, ny / l, nz / l);
        uv.push((j / seg) * Math.PI * 2 * Math.max(r0, r1), row === 0 ? 0 : len);
        col.push(c[0], c[1], c[2]);
      }
    }
    const stride = seg + 1;
    for (let j = 0; j < seg; j++) {
      const b0 = j, b1 = j + 1, t0 = stride + j, t1 = stride + j + 1;
      idx.push(b0, b1, t1, b0, t1, t0);
    }
    if (cap !== false) {
      // 底盖（法线 -dn）
      let off = pos.length / 3;
      pos.push(p0[0], p0[1], p0[2]);
      nor.push(-dn[0], -dn[1], -dn[2]);
      uv.push(0, 0);
      col.push(c[0], c[1], c[2]);
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        const rx = u[0] * Math.cos(a) + v[0] * Math.sin(a);
        const ry = u[1] * Math.cos(a) + v[1] * Math.sin(a);
        const rz = u[2] * Math.cos(a) + v[2] * Math.sin(a);
        pos.push(p0[0] + rx * r0, p0[1] + ry * r0, p0[2] + rz * r0);
        nor.push(-dn[0], -dn[1], -dn[2]);
        uv.push(Math.cos(a) * r0, Math.sin(a) * r0);
        col.push(c[0], c[1], c[2]);
      }
      for (let j = 0; j < seg; j++) idx.push(off, off + 1 + j, off + 2 + j);
      // 顶盖（法线 +dn）
      off = pos.length / 3;
      pos.push(p1[0], p1[1], p1[2]);
      nor.push(dn[0], dn[1], dn[2]);
      uv.push(0, 0);
      col.push(c[0], c[1], c[2]);
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        const rx = u[0] * Math.cos(a) + v[0] * Math.sin(a);
        const ry = u[1] * Math.cos(a) + v[1] * Math.sin(a);
        const rz = u[2] * Math.cos(a) + v[2] * Math.sin(a);
        pos.push(p1[0] + rx * r1, p1[1] + ry * r1, p1[2] + rz * r1);
        nor.push(dn[0], dn[1], dn[2]);
        uv.push(Math.cos(a) * r1, Math.sin(a) * r1);
        col.push(c[0], c[1], c[2]);
      }
      for (let j = 0; j < seg; j++) idx.push(off, off + 2 + j, off + 1 + j);
    }
    b.add(mat, pos, nor, uv, col, idx);
  }

  /* ---------- 椭球 ---------- */
  function sphere(b, mat, cx, cy, cz, rx, ry, rz, seg, color) {
    const c = color || [1, 1, 1];
    const lon = Math.max(6, seg);
    const lat = Math.max(4, Math.round(seg / 2));
    const pos = [], nor = [], uv = [], col = [], idx = [];
    for (let i = 0; i <= lat; i++) {
      const v = i / lat;
      const phi = Math.PI / 2 - v * Math.PI;
      const cp = Math.cos(phi), sp = Math.sin(phi);
      for (let j = 0; j <= lon; j++) {
        const u = j / lon;
        const th = u * Math.PI * 2;
        const x = cp * Math.cos(th), y = sp, z = cp * Math.sin(th);
        pos.push(cx + x * rx, cy + y * ry, cz + z * rz);
        let nx = x / rx, ny = y / ry, nz = z / rz;
        const l = Math.hypot(nx, ny, nz) || 1;
        nor.push(nx / l, ny / l, nz / l);
        uv.push(u * Math.PI * 2 * Math.max(rx, rz), v * Math.PI * Math.max(ry, (rx + rz) / 2));
        col.push(c[0], c[1], c[2]);
      }
    }
    const stride = lon + 1;
    for (let i = 0; i < lat; i++) {
      for (let j = 0; j < lon; j++) {
        const A = i * stride + j, B = A + 1, C = A + stride, D = C + 1;
        idx.push(A, B, C, B, D, C);
      }
    }
    b.add(mat, pos, nor, uv, col, idx);
  }

  /* ---------- 沿折线的管（平行移动标架，避免扭曲） ---------- */
  function tube(b, mat, pts, radii, sides, color, cap) {
    const c = color || [1, 1, 1];
    const n = pts.length;
    if (n < 2) return;
    const rad = Array.isArray(radii) ? radii : pts.map(() => radii);
    const tangents = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], d = pts[Math.min(n - 1, i + 1)];
      let t = v3.norm(v3.sub(d, a));
      tangents.push(t);
    }
    let prevU = null;
    const frames = [];
    for (let i = 0; i < n; i++) {
      const t = tangents[i];
      let u;
      if (!prevU) {
        const ref = Math.abs(t[1]) < 0.92 ? [0, 1, 0] : [1, 0, 0];
        u = v3.norm(v3.cross(ref, t));
      } else {
        const proj = v3.sub(prevU, v3.mul(t, v3.dot(prevU, t)));
        u = v3.len(proj) < 1e-5 ? v3.norm(v3.cross([0, 1, 0], t)) : v3.norm(proj);
      }
      const v = v3.cross(t, u);
      frames.push({ t, u, v });
      prevU = u;
    }
    const pos = [], nor = [], uv = [], col = [], idx = [];
    let dist = 0;
    const dists = [0];
    for (let i = 1; i < n; i++) {
      dist += v3.len(v3.sub(pts[i], pts[i - 1]));
      dists.push(dist);
    }
    for (let i = 0; i < n; i++) {
      const f = frames[i], r = rad[i];
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const rx = f.u[0] * ca + f.v[0] * sa;
        const ry = f.u[1] * ca + f.v[1] * sa;
        const rz = f.u[2] * ca + f.v[2] * sa;
        pos.push(pts[i][0] + rx * r, pts[i][1] + ry * r, pts[i][2] + rz * r);
        nor.push(rx, ry, rz);
        uv.push((j / sides) * Math.PI * 2 * r, dists[i]);
        col.push(c[0], c[1], c[2]);
      }
    }
    const stride = sides + 1;
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < sides; j++) {
        const a = i * stride + j, b1 = a + 1, c1 = (i + 1) * stride + j, d = c1 + 1;
        idx.push(a, b1, d, a, d, c1);
      }
    }
    if (cap) {
      // 起点盖
      let off = pos.length / 3;
      const f0 = frames[0];
      pos.push(pts[0][0], pts[0][1], pts[0][2]);
      nor.push(-f0.t[0], -f0.t[1], -f0.t[2]);
      uv.push(0, 0);
      col.push(c[0], c[1], c[2]);
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        pos.push(
          pts[0][0] + (f0.u[0] * ca + f0.v[0] * sa) * rad[0],
          pts[0][1] + (f0.u[1] * ca + f0.v[1] * sa) * rad[0],
          pts[0][2] + (f0.u[2] * ca + f0.v[2] * sa) * rad[0]
        );
        nor.push(-f0.t[0], -f0.t[1], -f0.t[2]);
        uv.push(ca * rad[0], sa * rad[0]);
        col.push(c[0], c[1], c[2]);
      }
      for (let j = 0; j < sides; j++) idx.push(off, off + 1 + j, off + 2 + j);
      // 终点盖
      off = pos.length / 3;
      const f1 = frames[n - 1];
      pos.push(pts[n - 1][0], pts[n - 1][1], pts[n - 1][2]);
      nor.push(f1.t[0], f1.t[1], f1.t[2]);
      uv.push(0, 0);
      col.push(c[0], c[1], c[2]);
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        pos.push(
          pts[n - 1][0] + (f1.u[0] * ca + f1.v[0] * sa) * rad[n - 1],
          pts[n - 1][1] + (f1.u[1] * ca + f1.v[1] * sa) * rad[n - 1],
          pts[n - 1][2] + (f1.u[2] * ca + f1.v[2] * sa) * rad[n - 1]
        );
        nor.push(f1.t[0], f1.t[1], f1.t[2]);
        uv.push(ca * rad[n - 1], sa * rad[n - 1]);
        col.push(c[0], c[1], c[2]);
      }
      for (let j = 0; j < sides; j++) idx.push(off, off + 2 + j, off + 1 + j);
    }
    b.add(mat, pos, nor, uv, col, idx);
  }

  /* ---------- 方梁 / 斜栏板（p0→p1 为截面中心线） ---------- */
  function beam(b, mat, p0, p1, width, height, color) {
    const c = color || [1, 1, 1];
    const d = v3.sub(p1, p0);
    const len = v3.len(d);
    if (len < 1e-6) return;
    const dn = v3.mul(d, 1 / len);
    let side = v3.cross(dn, [0, 1, 0]);
    if (v3.len(side) < 1e-5) side = [1, 0, 0];
    side = v3.norm(side);
    const up = v3.cross(side, dn);
    const hw = width / 2, hh = height / 2;
    // 局部坐标：t 沿梁，s 沿侧向，u 沿“上”
    const faces = [
      { n: side, t: [0, len], s: [1, 1], u: [-1, 1] },
      { n: v3.mul(side, -1), t: [0, len], s: [-1, -1], u: [-1, 1] },
      { n: up, t: [0, len], s: [-1, 1], u: [1, 1] },
      { n: v3.mul(up, -1), t: [0, len], s: [-1, 1], u: [-1, -1] },
      { n: v3.mul(dn, -1), t: [0, 0], s: [-1, 1], u: [-1, 1] },
      { n: dn, t: [len, len], s: [-1, 1], u: [-1, 1] },
    ];
    const pos = [], nor = [], uv = [], col = [], idx = [];
    for (const f of faces) {
      const off = pos.length / 3;
      const corners = [
        [f.t[0], f.s[0], f.u[0]],
        [f.t[1], f.s[0], f.u[0]],
        [f.t[1], f.s[1], f.u[1]],
        [f.t[0], f.s[1], f.u[1]],
      ];
      const wDims = f.t[1] === f.t[0] ? width : len;
      const hDims = height;
      for (const [t, s, u] of corners) {
        pos.push(
          p0[0] + dn[0] * t + side[0] * s * hw + up[0] * u * hh,
          p0[1] + dn[1] * t + side[1] * s * hw + up[1] * u * hh,
          p0[2] + dn[2] * t + side[2] * s * hw + up[2] * u * hh
        );
        nor.push(f.n[0], f.n[1], f.n[2]);
        col.push(c[0], c[1], c[2]);
      }
      uv.push(0, 0, wDims, 0, wDims, hDims, 0, hDims);
      idx.push(off, off + 1, off + 2, off, off + 2, off + 3);
    }
    b.add(mat, pos, nor, uv, col, idx);
  }

  // 便捷方法：让 Builder 实例可以直接 b.box(...) / b.cylinder(...) 等
  Builder.prototype.box = function (mat, ...args) { box(this, mat, ...args); return this; };
  Builder.prototype.cylinder = function (mat, ...args) { cylinder(this, mat, ...args); return this; };
  Builder.prototype.sphere = function (mat, ...args) { sphere(this, mat, ...args); return this; };
  Builder.prototype.tube = function (mat, ...args) { tube(this, mat, ...args); return this; };
  Builder.prototype.beam = function (mat, ...args) { beam(this, mat, ...args); return this; };
  Builder.prototype.quad = function (mat, ...args) { quad(this, mat, ...args); return this; };

  MP.Builder = Builder;
  MP.geo = { quad, box, cylinder, sphere, tube, beam };
})(window);
