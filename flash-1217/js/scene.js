/* 奉天殿 · 明代宫阙 — 场景营造：须弥座、丹陛、重檐庑殿、殿宇与庭院 */
(function (global) {
  'use strict';
  const MP = global.MP;
  const { Builder, geo } = MP;
  const { quad, box, cylinder, sphere, tube, beam } = geo;
  const { hexToLinear: hex } = MP.util;

  const WHITE = [1, 1, 1];
  const C = {
    white: WHITE,
    teal: hex('#2d7074'),
    tealDark: hex('#1f5055'),
    blue: hex('#2f5a92'),
    green: hex('#3c7f5c'),
    greenDark: hex('#2e6750'),
    gold: hex('#d4ae62'),
    red: hex('#a12c1e'),
    redDeep: hex('#6e160f'),
    dark: hex('#2c1a11'),
    lacquer: hex('#a93d2d'),
    wood: hex('#7a5636'),
    bronze: hex('#b9b09a'),
  };

  /* ============================================================
     总体尺度（单位：米，Y 向上，主殿坐北朝南，+Z 为正南）
     ============================================================ */
  const TIERS = [
    { y: 1, w: 60, d: 40 },
    { y: 2, w: 55, d: 35 },
    { y: 3, w: 50, d: 30 },
  ];
  const STAIR_RUN = 2.5;
  const FRONT_STAIR_W = 13.0;
  const BACK_STAIR_W = 9.0;
  const RAMP_W = 3.4;
  const HALL = {
    floorY: 3.35,
    colX: [-19.8, -15.6, -11.4, -7.2, -3.0, 3.0, 7.2, 11.4, 15.6, 19.8],
    colZ: [-10.5, -6.3, -2.1, 2.1, 6.3, 10.5],
    colLineX: 19.8,
    colLineZ: 10.5,
    colTop: 11.35,
    wallX: 17.8,
    wallZ: 7.0,
    wallTop: 11.35,
    lowerRoof: { eaveW: 49, eaveD: 29, eaveY: 12.92, topW: 36.4, topD: 18.4, topY: 16.2, cornerLift: 0.55 },
    upperBody: { halfW: 18.0, halfD: 9.0, y0: 15.75, y1: 19.15 },
    upperRoof: { eaveW: 43, eaveD: 23.5, eaveY: 20.2, topW: 17.5, topD: 0, topY: 26.0, cornerLift: 0.72 },
  };

  const tierEdge = TIERS.map((t) => t.d / 2 + 0.18); // 每层须弥座的前檐外沿
  const tierHalfW = TIERS.map((t) => t.w / 2);
  const tierHalfD = TIERS.map((t) => t.d / 2);
  const FACE_NORMALS = {
    front: [0, 0, 1],
    back: [0, 0, -1],
    right: [1, 0, 0],
    left: [-1, 0, 0],
  };

  /* ============================================================
     几何小工具
     ============================================================ */
  /* 在某一立面上放盒子：out 为该立面所在坐标，off 向外的偏移 */
  function faceBox(b, face, out, a, y, sizeA, height, depth, mat, color, off) {
    const o = off || 0;
    if (face === 'front') box(b, mat, a, y, out + o, sizeA, height, depth, color);
    else if (face === 'back') box(b, mat, a, y, out - o, sizeA, height, depth, color);
    else if (face === 'right') box(b, mat, out + o, y, a, depth, height, sizeA, color);
    else box(b, mat, out - o, y, a, depth, height, sizeA, color);
  }

  /* 立面贴图面板（UV 0..1，贴图顶部为 v=0） */
  function facePanel(b, face, mat, a0, a1, y0, y1, out) {
    const n = FACE_NORMALS[face];
    const uvs = [0, 1, 1, 1, 1, 0, 0, 0];
    if (face === 'front') quad(b, mat, [a0, y0, out], [a1, y0, out], [a1, y1, out], [a0, y1, out], WHITE, uvs, n);
    else if (face === 'back') quad(b, mat, [a1, y0, out], [a0, y0, out], [a0, y1, out], [a1, y1, out], WHITE, uvs, n);
    else if (face === 'right') quad(b, mat, [out, y0, a1], [out, y0, a0], [out, y1, a0], [out, y1, a1], WHITE, uvs, n);
    else quad(b, mat, [out, y0, a0], [out, y0, a1], [out, y1, a1], [out, y1, a0], WHITE, uvs, n);
  }

  function faceFrame(b, face, out, a0, a1, y0, y1, bar, depth, mat, color, off) {
    const o = off === undefined ? 0.06 : off;
    const len = a1 - a0, h = y1 - y0, mid = (a0 + a1) / 2, ymid = (y0 + y1) / 2;
    faceBox(b, face, out, mid, y1 + bar / 2, len + bar * 2, bar, depth, mat, color, o);
    faceBox(b, face, out, mid, y0 - bar / 2, len + bar * 2, bar, depth, mat, color, o);
    faceBox(b, face, out, a0 - bar / 2, ymid, bar, h, depth, mat, color, o);
    faceBox(b, face, out, a1 + bar / 2, ymid, bar, h, depth, mat, color, o);
  }

  /* 沿某方向在立面前贴水平带 */
  function faceBand(b, face, out, a0, a1, y, height, depth, mat, color, off) {
    faceBox(b, face, out, (a0 + a1) / 2, y, a1 - a0, height, depth, mat, color, off === undefined ? 0.05 : off);
  }

  /* ============================================================
     地面、庭院铺装与御道
     ============================================================ */
  function addGround(b) {
    quad(b, 'earth', [-600, -0.04, 600], [600, -0.04, 600], [600, -0.04, -600], [-600, -0.04, -600], WHITE,
      [-600, 600, 600, 600, 600, -600, -600, -600], [0, 1, 0]);
    // 庭院石板（略微高出原野）
    box(b, 'floor', 0, -0.15, 22, 113, 0.3, 96, WHITE);
    // 四周围墙内的石质散水
    // 御道：自丹陛至端门
    const z0 = 22.75, z1 = 63.35, zc = (z0 + z1) / 2, len = z1 - z0;
    box(b, 'floor', 0, 0.012, zc, 7.6, 0.1, len + 0.2, [0.93, 0.92, 0.89]);
    // 两侧路缘
    for (const sx of [-1, 1]) {
      box(b, 'marble', sx * 4.02, 0.035, zc, 0.42, 0.15, len + 0.15, [0.82, 0.82, 0.8]);
      box(b, 'marbleCarved', sx * 1.44, 0.062, zc, 0.28, 0.09, len, [0.86, 0.85, 0.82]);
    }
    // 御道中央石雕板，分段铺砌
    const slabs = 8;
    const slabLen = len / slabs;
    for (let i = 0; i < slabs; i++) {
      const zs = z0 + slabLen * (i + 0.5);
      box(b, 'marbleCarved', 0, 0.035, zs, 2.58, 0.11, slabLen - 0.14, [1.0, 0.99, 0.96]);
    }
  }

  /* ============================================================
     三层须弥座台基
     ============================================================ */
  function addTerraces(b) {
    for (let i = 0; i < TIERS.length; i++) {
      const t = TIERS[i];
      const y = t.y;
      // 主体（顶部被压檐石盖住）
      box(b, 'marble', 0, y - 0.56, 0, t.w, 0.88, t.d, [0.93, 0.92, 0.89]);
      // 底部束腰深色线脚
      box(b, 'marble', 0, y - 0.93, 0, t.w + 0.12, 0.14, t.d + 0.12, [0.7, 0.69, 0.66]);
      // 上压檐石，略出挑
      box(b, 'marble', 0, y - 0.055, 0, t.w + 0.36, 0.11, t.d + 0.36, [1.06, 1.05, 1.01]);
      // 台基立面的浅浮雕带
      const bandH = 0.24, bandY = y - 0.39;
      const hw = t.w / 2 + 0.01, hd = t.d / 2 + 0.01;
      // 四边浅带（只在前、后、左、右各加一条，避免拐角重叠）
      box(b, 'marbleCarved', 0, bandY, hd + 0.005, t.w - 1.2, bandH, 0.02, [0.84, 0.82, 0.78]);
      box(b, 'marbleCarved', 0, bandY, -hd - 0.005, t.w - 1.2, bandH, 0.02, [0.84, 0.82, 0.78]);
      box(b, 'marbleCarved', hw + 0.005, bandY, 0, 0.02, bandH, t.d - 1.2, [0.84, 0.82, 0.78]);
      box(b, 'marbleCarved', -hw - 0.005, bandY, 0, 0.02, bandH, t.d - 1.2, [0.84, 0.82, 0.78]);
    }
  }

  /* ============================================================
     望柱与栏板
     ============================================================ */
  function addPost(b, x, z, yBase, scale, finial) {
    const s = scale || 1;
    box(b, 'marble', x, yBase + 0.09 * s, z, 0.31 * s, 0.18 * s, 0.31 * s, [0.98, 0.97, 0.94]);
    box(b, 'marble', x, yBase + (0.18 + 0.47) * s, z, 0.24 * s, 0.94 * s, 0.24 * s, WHITE);
    box(b, 'marble', x, yBase + 1.17 * s, z, 0.36 * s, 0.1 * s, 0.36 * s, [1.03, 1.02, 0.98]);
    // 仰莲柱头
    cylinder(b, 'marble', [x, yBase + 1.22 * s, z], [x, yBase + 1.38 * s, z], 0.11 * s, 0.17 * s, 10, [1.02, 1.01, 0.97]);
    sphere(b, 'marble', x, yBase + 1.5 * s, z, 0.17 * s, 0.2 * s, 0.17 * s, 12, [1.04, 1.03, 0.99]);
    if (finial) {
      sphere(b, 'marble', x, yBase + 1.72 * s, z, 0.08 * s, 0.1 * s, 0.08 * s, 8, WHITE);
    }
  }

  function addBalustradeSegment(b, x0, z0, x1, z1, yTop, posts, scale) {
    const s = scale || 1;
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.8) return;
    const n = Math.max(1, Math.round(len / (2.35 * s)));
    const step = len / n;
    const yaw = Math.atan2(-dz, dx);
    for (let i = 0; i <= n; i++) {
      const px = x0 + dx * (i / n), pz = z0 + dz * (i / n);
      const key = (Math.round(px * 50) / 50) + ',' + (Math.round(pz * 50) / 50);
      if (!posts.has(key)) {
        posts.add(key);
        addPost(b, px, pz, yTop, s);
      }
    }
    for (let i = 0; i < n; i++) {
      const cx = x0 + dx * ((i + 0.5) / n), cz = z0 + dz * ((i + 0.5) / n);
      const span = step - 0.26 * s;
      // 地栿
      box(b, 'marble', cx, yTop + 0.17 * s, cz, span, 0.18 * s, 0.18 * s, [0.94, 0.93, 0.9], yaw);
      // 雕花栏板
      box(b, 'marbleCarved', cx, yTop + 0.6 * s, cz, span - 0.06 * s, 0.7 * s, 0.11 * s, [1.03, 1.01, 0.96], yaw);
      // 寻杖
      box(b, 'marble', cx, yTop + 1.0 * s, cz, span, 0.13 * s, 0.21 * s, [1.04, 1.03, 0.99], yaw);
    }
  }

  function addTerraceBalustrades(b) {
    const gapF = 14.4, gapB = 10.4;
    for (let i = 0; i < TIERS.length; i++) {
      const y = TIERS[i].y;
      const hw = tierHalfW[i] + 0.05, hd = tierHalfD[i] + 0.05;
      const posts = new Set();
      // 前檐（留出丹陛）
      addBalustradeSegment(b, -hw, hd, -gapF / 2, hd, y, posts);
      addBalustradeSegment(b, gapF / 2, hd, hw, hd, y, posts);
      // 东侧
      addBalustradeSegment(b, hw, hd, hw, -hd, y, posts);
      // 后檐（留出后阶）
      addBalustradeSegment(b, hw, -hd, gapB / 2, -hd, y, posts);
      addBalustradeSegment(b, -gapB / 2, -hd, -hw, -hd, y, posts);
      // 西侧
      addBalustradeSegment(b, -hw, -hd, -hw, hd, y, posts);
    }
  }

  /* ============================================================
     踏跺（前、后各三重）
     ============================================================ */
  function addStairFlight(b, yBase, yTop, zWall, zBottom, width, dir, withPosts) {
    const steps = 8;
    const run = Math.abs(zBottom - zWall);
    const dep = run / steps, h = (yTop - yBase) / steps;
    for (let i = 0; i < steps; i++) {
      const top = yBase + (i + 1) * h;
      const zc = zBottom - dir * (i + 0.5) * dep;
      // 踢面与基体（深一点）
      const bodyBottom = yBase - 0.06, bodyTop = top - 0.065;
      box(b, 'marble', 0, (bodyBottom + bodyTop) / 2, zc, width, bodyTop - bodyBottom, dep + 0.02, [0.8, 0.79, 0.76]);
      // 踏面
      box(b, 'marble', 0, top - 0.037, zc, width, 0.075, dep + 0.055, [1.06, 1.05, 1.0]);
      // 垂带压边
    }
    if (withPosts) {
      for (const sx of [-1, 1]) {
        const x = sx * (width / 2 + 0.38);
        // 斜栏板与寻杖
        beam(b, 'marbleCarved', [x, yBase + 0.72, zBottom], [x, yTop + 0.72, zWall], 0.12, 0.5, [1.0, 0.99, 0.95]);
        beam(b, 'marble', [x, yBase + 1.1, zBottom], [x, yTop + 1.1, zWall], 0.2, 0.2, [1.04, 1.03, 0.99]);
        beam(b, 'marble', [x, yBase + 0.2, zBottom], [x, yTop + 0.2, zWall], 0.2, 0.16, [0.95, 0.94, 0.91]);
        // 斜栏板下的垂带石
        beam(b, 'marble', [sx * (width / 2 + 0.62), yBase + 0.22, zBottom + dir * 0.08], [sx * (width / 2 + 0.62), yTop + 0.22, zWall], 0.5, 0.42, [0.9, 0.89, 0.86]);
        addPost(b, x, zBottom, yBase, 0.58);
        addPost(b, x, zWall, yTop, 0.58);
        // 中段小望柱
        addPost(b, x, (zBottom + zWall) / 2, (yBase + yTop) / 2, 0.5);
      }
    }
  }

  function addStaircase(b, front) {
    const dir = front ? 1 : -1;
    const width = front ? FRONT_STAIR_W : BACK_STAIR_W;
    for (let k = 1; k <= 3; k++) {
      const eTop = tierEdge[k - 1];
      const eBottomBase = k === 1 ? tierEdge[0] + STAIR_RUN : tierEdge[k - 2];
      const zWall = dir * eTop, zBottom = dir * eBottomBase;
      addStairFlight(b, k - 1, k, zWall, zBottom, width, dir, true);
    }
    if (front) {
      // 丹陛石（云龙浮雕斜板）三重
      for (let k = 1; k <= 3; k++) {
        const eTop = tierEdge[k - 1];
        const eBottomBase = k === 1 ? tierEdge[0] + STAIR_RUN : tierEdge[k - 2];
        const zWall = eTop, zBottom = eBottomBase;
        const yb = k - 1 + 0.16, yt = k + 0.16;
        const hw = RAMP_W / 2;
        quad(b, 'dragonRamp', [-hw, yb, zBottom + 0.02], [hw, yb, zBottom + 0.02], [hw, yt, zWall + 0.02], [-hw, yt, zWall + 0.02], WHITE,
          [0, 1, 1, 1, 1, 0, 0, 0]);
        for (const sx of [-1, 1]) {
          beam(b, 'marble', [sx * (hw + 0.09), yb + 0.02, zBottom + 0.02], [sx * (hw + 0.09), yt + 0.02, zWall + 0.02], 0.2, 0.3, [1.02, 1.01, 0.98]);
          box(b, 'marble', sx * (hw + 0.09), zWall + 0.0, yt + 0.15, 0.35, 0.35, 0.35, WHITE);
        }
      }
    }
  }

  /* ============================================================
     屋顶：曲面网格、筒瓦垄、正脊、垂脊、鸱吻、翼角
     ============================================================ */
  function roofPoint(o, side, u, v) {
    const prof = 1 - Math.pow(1 - v, 1.55);
    const drop = (o.topY - o.eaveY) * prof;
    const lift = (o.cornerLift || 0) * Math.pow(v, 3) * Math.pow(Math.abs(u), 6);
    const topHW = o.topW / 2, topHD = (o.topD || 0) / 2;
    const eaveHW = o.eaveW / 2, eaveHD = o.eaveD / 2;
    let x, z;
    if (side === 0) {
      x = u * (topHW + (eaveHW - topHW) * v);
      z = topHD + (eaveHD - topHD) * v;
    } else if (side === 1) {
      z = u * (topHD + (eaveHD - topHD) * v);
      x = topHW + (eaveHW - topHW) * v;
    } else if (side === 2) {
      x = u * (topHW + (eaveHW - topHW) * v);
      z = -(topHD + (eaveHD - topHD) * v);
    } else {
      z = u * (topHD + (eaveHD - topHD) * v);
      x = -(topHW + (eaveHW - topHW) * v);
    }
    return [x, o.topY - drop + lift, z];
  }
  function roofHipPoint(o, sx, sz, v) {
    const prof = 1 - Math.pow(1 - v, 1.55);
    const drop = (o.topY - o.eaveY) * prof;
    const lift = (o.cornerLift || 0) * Math.pow(v, 3);
    return [
      sx * (o.topW / 2 + (o.eaveW / 2 - o.topW / 2) * v),
      o.topY - drop + lift,
      sz * ((o.topD || 0) / 2 + (o.eaveD / 2 - (o.topD || 0) / 2) * v),
    ];
  }

  function addRoof(b, o) {
    const topHW = o.topW / 2, topHD = (o.topD || 0) / 2;
    const eaveHW = o.eaveW / 2, eaveHD = o.eaveD / 2;
    const thickness = o.thickness === undefined ? 0.22 : o.thickness;
    const nV = o.nV || 14;
    const rs = o.ridgeScale || 1;
    const spans = [o.eaveW, o.eaveD, o.eaveW, o.eaveD];
    const slopeFB = Math.hypot((o.eaveD - (o.topD || 0)) / 2, o.topY - o.eaveY) * 1.08;
    const slopeLR = Math.hypot((o.eaveW - o.topW) / 2, o.topY - o.eaveY) * 1.08;
    const color = o.color || WHITE;

    for (let side = 0; side < 4; side++) {
      const span = spans[side];
      const nU = Math.max(12, Math.min(o.maxU || 48, Math.round(span / 1.05)));
      const cols = nU + 1, count = cols * (nV + 1);
      const pos = new Array(count * 3), uv = new Array(count * 2);
      for (let j = 0; j <= nV; j++) {
        const v = j / nV;
        for (let i = 0; i <= nU; i++) {
          const u = -1 + (2 * i) / nU;
          const p = roofPoint(o, side, u, v);
          const k = j * cols + i;
          pos[k * 3] = p[0]; pos[k * 3 + 1] = p[1]; pos[k * 3 + 2] = p[2];
          uv[k * 2] = u * (side < 2 ? eaveHW : eaveHD);
          uv[k * 2 + 1] = v * (side < 2 ? slopeFB : slopeLR);
        }
      }
      const idx = [];
      for (let j = 0; j < nV; j++) {
        for (let i = 0; i < nU; i++) {
          const a = j * cols + i, b0 = (j + 1) * cols + i, c = b0 + 1, d = a + 1;
          if (side === 1 || side === 2) idx.push(a, d, c, a, c, b0);
          else idx.push(a, b0, c, a, c, d);
        }
      }
      // 面法线累加
      const nor = new Array(count * 3).fill(0);
      for (let t = 0; t < idx.length; t += 3) {
        const ia = idx[t] * 3, ib = idx[t + 1] * 3, ic = idx[t + 2] * 3;
        const ax = pos[ia], ay = pos[ia + 1], az = pos[ia + 2];
        const e1x = pos[ib] - ax, e1y = pos[ib + 1] - ay, e1z = pos[ib + 2] - az;
        const e2x = pos[ic] - ax, e2y = pos[ic + 1] - ay, e2z = pos[ic + 2] - az;
        const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
        for (const vi of [ia, ib, ic]) { nor[vi] += nx; nor[vi + 1] += ny; nor[vi + 2] += nz; }
      }
      for (let i = 0; i < count; i++) {
        const l = Math.hypot(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]) || 1;
        nor[i * 3] /= l; nor[i * 3 + 1] /= l; nor[i * 3 + 2] /= l;
      }
      const colsArr = [];
      for (let i = 0; i < count; i++) colsArr.push(color[0], color[1], color[2]);
      b.add(o.mat || 'roof', pos, nor, uv, colsArr, idx);
      // 屋檐底面
      const upos = new Array(pos.length);
      for (let i = 0; i < pos.length; i += 3) {
        upos[i] = pos[i]; upos[i + 1] = pos[i + 1] - thickness; upos[i + 2] = pos[i + 2];
      }
      const unor = nor.map((v, i) => (i % 3 === 1 ? -v : -v)); // 全部反向
      const uidx = [];
      for (let t = 0; t < idx.length; t += 3) uidx.push(idx[t], idx[t + 2], idx[t + 1]);
      b.add('roofUnder', upos, unor, uv, colsArr, uidx);
    }

    /* 筒瓦垄 */
    if (o.withRibs !== false) {
      const spacing = o.tileSpacing || 0.74;
      const ribR = (o.ribRadius || 0.078) * (o.ribScale || 1);
      const sides = (o.ribSides || 6);
      const segs = o.ribSeg || 8;
      const vStart = o.tileStart === undefined ? 0.028 : o.tileStart;
      for (let side = 0; side < 4; side++) {
        const span = side < 2 ? o.eaveW : o.eaveD;
        const nR = Math.max(6, Math.round(span / spacing));
        for (let r = 0; r < nR; r++) {
          const u = -1 + (2 * (r + 0.5)) / nR;
          const pts = [];
          for (let j = 0; j <= segs; j++) {
            const v = vStart + ((0.988 - vStart) * j) / segs;
            const p = roofPoint(o, side, u, v);
            p[1] += 0.052 * (o.ribScale || 1);
            pts.push(p);
          }
          tube(b, o.ribMat || 'roofRib', pts, ribR, sides, o.ribColor || WHITE, false);
        }
      }
    }

    /* 戗脊 / 垂脊 */
    const hipR = (o.hipRadius || 0.18) * rs;
    const curlScale = o.curlScale === undefined ? 1 : o.curlScale;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const pts = [], radii = [];
        const N = 10;
        for (let i = 0; i <= N; i++) {
          const v = 0.018 + (0.982 * i) / N;
          const p = roofHipPoint(o, sx, sz, v);
          p[1] += 0.055 * rs;
          pts.push(p);
          radii.push((hipR * 1.05) * (1 - 0.18 * (i / N)));
        }
        // 翼角起翘
        const corner = pts[pts.length - 1];
        const topC = roofHipPoint(o, sx, sz, 0);
        let dx = corner[0] - topC[0], dz = corner[2] - topC[2];
        const dl = Math.hypot(dx, dz) || 1;
        dx /= dl; dz /= dl;
        const curl = o.withCurl === false ? 0 : (o.curl || 1) * curlScale;
        const curlPts = [
          [0.26, 0.1], [0.52, 0.3], [0.78, 0.58], [0.98, 0.92], [1.08, 1.3],
        ];
        for (let i = 0; i < curlPts.length; i++) {
          const s = curlPts[i][0] * curl, dy = curlPts[i][1] * curl;
          pts.push([corner[0] + dx * s, corner[1] + dy, corner[2] + dz * s]);
          radii.push(lerpNum(hipR * 0.85, hipR * 0.24, (i + 1) / curlPts.length));
        }
        if (o.withHips !== false) tube(b, 'ridgeGold', pts, radii, 7, o.ridgeColor || WHITE, true);
        // 脊兽
        const beasts = o.beasts === undefined ? 0 : o.beasts;
        for (let k = 0; k < beasts; k++) {
          const v = 0.77 + k * 0.074;
          const p = roofHipPoint(o, sx, sz, v);
          addRoofBeast(b, p[0], p[1] + 0.14 * rs, p[2], rs * (o.beastScale || 1));
        }
        // 檐角风铃
        if (o.bells) {
          const c = roofHipPoint(o, sx, sz, 1.0);
          const bx = c[0] + dx * 0.55 * curl, bz = c[2] + dz * 0.55 * curl, by = c[1] + 0.15 * curl;
          cylinder(b, 'gold', [bx, by - 0.22, bz], [bx, by - 0.5, bz], 0.035, 0.09, 8, WHITE);
          sphere(b, 'gold', bx, by - 0.62, bz, 0.11, 0.13, 0.11, 10, WHITE);
        }
      }
    }

    /* 正脊与鸱吻 */
    if (topHD < 1e-4 && o.withRidge !== false) {
      const ridgeLen = o.eaveW > 0 ? o.topW : 0;
      const s = rs;
      box(b, 'ridgeGold', 0, o.topY + 0.15 * s, 0, ridgeLen + 0.9 * s, 0.38 * s, 0.46 * s, WHITE);
      box(b, 'ridgeGold', 0, o.topY + 0.36 * s, 0, ridgeLen + 0.62 * s, 0.13 * s, 0.6 * s, WHITE);
      // 脊上小瓦钉
      const nRidge = Math.max(2, Math.round(ridgeLen / 1.7));
      for (let i = 0; i < nRidge; i++) {
        const x = -ridgeLen / 2 + (i + 0.5) * (ridgeLen / nRidge);
        box(b, 'ridgeGold', x, o.topY + 0.46 * s, 0, 0.22 * s, 0.18 * s, 0.5 * s, WHITE);
      }
      if (o.chiwen) {
        const cs = (o.chiwenScale || 1) * s;
        addChiwen(b, 1, ridgeLen / 2 + 0.38 * s, o.topY + 0.34 * s, cs);
        addChiwen(b, -1, -(ridgeLen / 2 + 0.38 * s), o.topY + 0.34 * s, cs);
      } else {
        for (const sx of [-1, 1]) {
          const x0 = sx * (ridgeLen / 2 + 0.42 * s), y0 = o.topY + 0.46 * s;
          tube(b, 'ridgeGold', [
            [x0, y0, 0], [x0 + sx * 0.16 * s, y0 + 0.25 * s, 0], [x0 + sx * 0.24 * s, y0 + 0.6 * s, 0],
          ], [0.16 * s, 0.11 * s, 0.035 * s], 6, WHITE, true);
        }
      }
    }

    /* 檐口封檐板与金线 */
    if (o.withFascia !== false) {
      const fh = 0.29;
      const segs = 20;
      for (let side = 0; side < 4; side++) {
        const n = FACE_NORMALS[['front', 'right', 'back', 'left'][side]];
        for (let i = 0; i < segs; i++) {
          const u0 = -1 + (2 * i) / segs, u1 = -1 + (2 * (i + 1)) / segs;
          const t0 = roofPoint(o, side, u0, 1), t1 = roofPoint(o, side, u1, 1);
          quad(b, 'eaveFascia',
            [t0[0], t0[1] - fh, t0[2]], [t1[0], t1[1] - fh, t1[2]], [t1[0], t1[1], t1[2]], [t0[0], t0[1], t0[2]],
            WHITE, [0, 0, 1, 0, 1, 0.3, 0, 0.3], n);
        }
      }
    }
    if (o.withTrim !== false) {
      const trimR = 0.05 * Math.max(0.6, rs);
      for (let side = 0; side < 4; side++) {
        const n = FACE_NORMALS[['front', 'right', 'back', 'left'][side]];
        const pts = [];
        for (let i = 0; i <= 24; i++) {
          const u = -1 + (2 * i) / 24;
          const p = roofPoint(o, side, u, 1);
          pts.push([p[0] + n[0] * 0.025, p[1] - 0.09, p[2] + n[2] * 0.025]);
        }
        tube(b, 'gold', pts, trimR, 5, WHITE, true);
      }
    }

    /* 檐口勾头（瓦当） */
    if (o.withDiscs) {
      const spacing = o.tileSpacing || 0.74;
      for (let side = 0; side < 4; side++) {
        const span = side < 2 ? o.eaveW : o.eaveD;
        const nR = Math.max(6, Math.round(span / spacing));
        const n = FACE_NORMALS[['front', 'right', 'back', 'left'][side]];
        for (let r = 0; r < nR; r++) {
          const u = -1 + (2 * (r + 0.5)) / nR;
          const p = roofPoint(o, side, u, 1);
          const x = p[0] + n[0] * 0.02, y = p[1] - 0.075, z = p[2] + n[2] * 0.02;
          cylinder(b, 'gold', [x, y, z], [x + n[0] * 0.075, y, z + n[2] * 0.075], 0.085 * (o.discScale || 1), 0.085 * (o.discScale || 1), 8, WHITE);
        }
      }
    }

    /* 椽子 */
    if (o.withRafters) {
      const spacing = o.rafterSpacing || 0.56;
      for (let side = 0; side < 4; side++) {
        const span = side < 2 ? o.eaveW : o.eaveD;
        const n = Math.max(4, Math.floor(span / spacing));
        const nOut = FACE_NORMALS[['front', 'right', 'back', 'left'][side]];
        for (let i = 0; i < n; i++) {
          const u = -1 + (2 * (i + 0.5)) / n;
          const pe = roofPoint(o, side, u, 0.996);
          const pi = roofPoint(o, side, u, 0.9);
          const colr = (i % 2 === 0) ? C.green : C.blue;
          beam(b, 'painted',
            [pe[0] + nOut[0] * 0.07, pe[1] - 0.24, pe[2] + nOut[2] * 0.07],
            [pi[0], pi[1] - 0.22, pi[2]], 0.135, 0.16, colr);
        }
      }
    }
  }

  function lerpNum(a, b, t) { return a + (b - a) * t; }

  function addRoofBeast(b, x, y, z, s) {
    box(b, 'ridgeGold', x, y, z, 0.25 * s, 0.12 * s, 0.3 * s, WHITE);
    cylinder(b, 'ridgeGold', [x, y + 0.06 * s, z], [x, y + 0.33 * s, z + 0.02 * s], 0.085 * s, 0.055 * s, 8, WHITE);
    sphere(b, 'ridgeGold', x, y + 0.4 * s, z + 0.04 * s, 0.085 * s, 0.09 * s, 0.1 * s, 8, WHITE);
    // 小角
    cylinder(b, 'ridgeGold', [x, y + 0.46 * s, z + 0.02 * s], [x, y + 0.58 * s, z], 0.025 * s, 0.01 * s, 6, WHITE);
  }

  function addChiwen(b, sx, xEnd, yBase, s) {
    // 鸱吻：底座 + 挺立的身躯 + 向内卷起的鱼尾
    box(b, 'ridgeGold', xEnd, yBase + 0.12 * s, 0, 0.72 * s, 0.38 * s, 0.52 * s, WHITE);
    const prof = [
      [0.0, 0.06], [0.22, 0.2], [0.42, 0.58], [0.46, 1.0], [0.34, 1.4],
      [0.08, 1.7], [-0.34, 1.78], [-0.72, 1.62], [-0.9, 1.34], [-0.92, 1.04],
    ];
    const pts = prof.map((p) => [xEnd + sx * p[0] * s, yBase + p[1] * s, 0]);
    const radii = [0.27, 0.29, 0.27, 0.24, 0.21, 0.18, 0.15, 0.12, 0.09, 0.055].map((r) => r * s);
    tube(b, 'ridgeGold', pts, radii, 9, WHITE, true);
    // 头部团块与眼睛
    sphere(b, 'ridgeGold', xEnd + sx * 0.26 * s, yBase + 0.62 * s, 0, 0.34 * s, 0.4 * s, 0.28 * s, 12, WHITE);
    sphere(b, 'ridgeGold', xEnd + sx * 0.54 * s, yBase + 0.42 * s, 0, 0.26 * s, 0.22 * s, 0.24 * s, 10, WHITE);
    sphere(b, 'ink', xEnd + sx * 0.4 * s, yBase + 0.79 * s, 0.25 * s, 0.055 * s, 0.06 * s, 0.035 * s, 8, WHITE);
    // 背鳍
    for (let i = 2; i < 6; i++) {
      const p = prof[i];
      box(b, 'ridgeGold', xEnd + sx * (p[0] + 0.22) * s, yBase + (p[1] - 0.18) * s, 0, 0.24 * s, 0.2 * s, 0.28 * s, WHITE, 0.4 * sx);
    }
  }

  /* ============================================================
     斗拱
     ============================================================ */
  function makeBracketSample() {
    const s = new Builder();
    // 坐斗
    s.box('painted', 0, 0.08, 0, 0.4, 0.16, 0.4, C.green);
    // 下层华拱（沿面阔）
    s.box('painted', 0, 0.22, 0.16, 1.25, 0.14, 0.24, C.teal);
    s.box('painted', -0.5, 0.3, 0.16, 0.2, 0.12, 0.27, C.gold);
    s.box('painted', 0.5, 0.3, 0.16, 0.2, 0.12, 0.27, C.gold);
    // 挑出跳
    s.box('painted', 0, 0.34, 0.46, 0.22, 0.14, 1.02, C.blue);
    // 上层瓜子拱
    s.box('painted', 0, 0.45, 0.33, 1.55, 0.14, 0.22, C.green);
    s.box('painted', -0.68, 0.56, 0.33, 0.22, 0.12, 0.28, C.gold);
    s.box('painted', 0.68, 0.56, 0.33, 0.22, 0.12, 0.28, C.gold);
    // 上层挑出
    s.box('painted', 0, 0.57, 0.6, 0.24, 0.13, 0.68, C.teal);
    // 平板枋
    s.box('painted', 0, 0.68, 0.34, 1.72, 0.11, 0.95, C.blue);
    // 小斗点缀
    s.box('painted', -0.38, 0.33, 0.78, 0.2, 0.1, 0.2, C.green);
    s.box('painted', 0.38, 0.33, 0.78, 0.2, 0.1, 0.2, C.green);
    return s;
  }

  function addBracketBand(b, sample, yBase, positions) {
    for (const c of positions) {
      const m = MP.mat4.multiply(
        MP.mat4.translation(c.x, yBase, c.z),
        MP.mat4.rotationY(c.yaw)
      );
      b.merge(sample, m);
    }
  }

  function bracketPositions(halfW, halfD, spacing, skipCornersOnSides) {
    const list = [];
    const nx = Math.max(2, Math.round((halfW * 2) / spacing));
    for (let i = 0; i <= nx; i++) {
      const x = -halfW + (2 * halfW * i) / nx;
      list.push({ x, z: halfD, yaw: 0 });
      list.push({ x, z: -halfD, yaw: Math.PI });
    }
    const nz = Math.max(2, Math.round((halfD * 2) / spacing));
    const start = skipCornersOnSides ? 1 : 0;
    for (let i = start; i <= nz - start; i++) {
      const z = -halfD + (2 * halfD * i) / nz;
      list.push({ x: halfW, z, yaw: Math.PI / 2 });
      list.push({ x: -halfW, z, yaw: -Math.PI / 2 });
    }
    return list;
  }

  /* ============================================================
     奉天殿（重檐庑殿顶）
     ============================================================ */
  function addHallPlinth(b) {
    box(b, 'marble', 0, 3.075, 0, 42.0, 0.15, 23.0, [0.95, 0.94, 0.91]);
    box(b, 'marble', 0, 3.225, 0, 40.8, 0.2, 21.8, [1.04, 1.03, 0.99]);
    // 前檐阶条石
    box(b, 'marbleCarved', 0, 3.32, 10.95, 33.5, 0.06, 0.4, [0.84, 0.83, 0.8]);
  }

  function addHallColumns(b) {
    const FY = HALL.floorY;
    const list = [];
    for (const x of HALL.colX) { list.push([x, HALL.colLineZ]); list.push([x, -HALL.colLineZ]); }
    for (const z of HALL.colZ.slice(1, -1)) { list.push([HALL.colLineX, z]); list.push([-HALL.colLineX, z]); }
    let n = 0;
    for (const [x, z] of list) {
      const shade = 0.94 + 0.1 * MP.noise.hash2(Math.round(x * 3), Math.round(z * 3), 5);
      const colc = [C.lacquer[0] * shade, C.lacquer[1] * shade, C.lacquer[2] * shade];
      // 柱础：方形柱顶石 + 鼓形础
      box(b, 'marble', x, FY + 0.13, z, 1.45, 0.26, 1.45, [0.98, 0.97, 0.94]);
      cylinder(b, 'marble', [x, FY + 0.26, z], [x, FY + 0.64, z], 0.66, 0.58, 22, [1.02, 1.01, 0.97]);
      // 檐柱
      cylinder(b, 'lacquer', [x, FY + 0.52, z], [x, HALL.colTop, z], 0.5, 0.46, 24, colc);
      // 柱头箍
      cylinder(b, 'gold', [x, HALL.colTop - 0.22, z], [x, HALL.colTop - 0.12, z], 0.485, 0.485, 20, C.gold);
      n++;
    }
    // 内圈金柱（透过檐廊可见，加强进深）
    for (const z of [-3.2, 3.2]) {
      for (const x of [-15.6, -7.2, 7.2, 15.6]) {
        cylinder(b, 'lacquer', [x, FY, z], [x, HALL.colTop, z], 0.44, 0.42, 20, C.lacquer);
      }
    }
  }

  function addHallBeams(b) {
    const y = 11.64, topBeamY = 18.96;
    const colHW = 20.075, colHD = 10.5, bw = 0.56, bh = 0.56;
    // 柱头额枋（四边）
    box(b, 'painted', 0, y, colHD, 2 * colHW, bh, 0.52, C.blue);
    box(b, 'painted', 0, y, -colHD, 2 * colHW, bh, 0.52, C.blue);
    box(b, 'painted', colHW, y, 0, 0.52, bh, 2 * (colHD - 0.26), C.blue);
    box(b, 'painted', -colHW, y, 0, 0.52, bh, 2 * (colHD - 0.26), C.blue);
    // 额枋上下金线
    for (const sy of [y + bh / 2 + 0.02, y - bh / 2 - 0.02]) {
      box(b, 'gold', 0, sy, colHD + 0.265, 2 * colHW + 0.05, 0.05, 0.04, WHITE);
      box(b, 'gold', 0, sy, -colHD - 0.265, 2 * colHW + 0.05, 0.05, 0.04, WHITE);
      box(b, 'gold', colHW + 0.265, sy, 0, 0.04, 0.05, 2 * colHD - 0.5, WHITE);
      box(b, 'gold', -colHW - 0.265, sy, 0, 0.04, 0.05, 2 * colHD - 0.5, WHITE);
    }
    // 彩画枋心（蓝绿相间）与金团花
    const bayCentersX = [-17.7, -13.5, -9.3, -5.1, 0, 5.1, 9.3, 13.5, 17.7];
    for (const sx of [-1, 1]) {
      for (const xc of bayCentersX) {
        const wdt = Math.abs(xc) < 1 ? 4.4 : 3.2;
        box(b, 'painted', xc, y, sx * (colHD + 0.275), wdt, 0.34, 0.04, C.tealDark);
        cylinder(b, 'gold', [xc, y, sx * (colHD + 0.3)], [xc, y, sx * (colHD + 0.34)], 0.16, 0.16, 12, WHITE);
      }
    }
    const bayCentersZ = [-8.4, -4.2, 0, 4.2, 8.4];
    for (const sx of [-1, 1]) {
      for (const zc of bayCentersZ) {
        box(b, 'painted', sx * (colHW + 0.275), y, zc, 0.04, 0.34, 3.2, C.tealDark);
        cylinder(b, 'gold', [sx * (colHW + 0.3), y, zc], [sx * (colHW + 0.34), y, zc], 0.16, 0.16, 12, WHITE);
      }
    }
    // 上层檐下额枋
    box(b, 'painted', 0, topBeamY, 9.0, 36.9, 0.46, 0.58, C.greenDark);
    box(b, 'painted', 0, topBeamY, -9.0, 36.9, 0.46, 0.58, C.greenDark);
    box(b, 'painted', 18.0, topBeamY, 0, 0.58, 0.46, 17.6, C.greenDark);
    box(b, 'painted', -18.0, topBeamY, 0, 0.58, 0.46, 17.6, C.greenDark);
    for (const sy of [topBeamY + 0.25, topBeamY - 0.25]) {
      box(b, 'gold', 0, sy, 9.31, 36.95, 0.045, 0.035, WHITE);
      box(b, 'gold', 0, sy, -9.31, 36.95, 0.045, 0.035, WHITE);
      box(b, 'gold', 18.31, sy, 0, 0.035, 0.045, 17.7, WHITE);
      box(b, 'gold', -18.31, sy, 0, 0.035, 0.045, 17.7, WHITE);
    }
    // 上层额枋蓝绿枋心
    for (const sx of [-1, 1]) {
      for (const xc of bayCentersX) {
        const wdt = Math.abs(xc) < 1 ? 4.2 : 3.0;
        box(b, 'painted', xc, topBeamY, sx * (9.0 + 0.295), wdt, 0.3, 0.035, C.tealDark);
        cylinder(b, 'gold', [xc, topBeamY, sx * (9.0 + 0.31)], [xc, topBeamY, sx * (9.0 + 0.345)], 0.13, 0.13, 12, WHITE);
      }
    }
    for (const sx of [-1, 1]) {
      for (const zc of bayCentersZ) {
        box(b, 'painted', sx * (18.0 + 0.295), topBeamY, zc, 0.035, 0.3, 3.0, C.tealDark);
        cylinder(b, 'gold', [sx * (18.0 + 0.31), topBeamY, zc], [sx * (18.0 + 0.345), topBeamY, zc], 0.13, 0.13, 12, WHITE);
      }
    }
  }

  function addHallLowerFacade(b, face) {
    const front = face === 'front' || face === 'back';
    const out = face === 'front' ? 7.29 : face === 'back' ? -7.29 : face === 'right' ? 18.06 : -18.06;
    const edgeColor = C.red;
    if (front) {
      const edges = [-11.4, -7.2, -3.0, 3.0, 7.2, 11.4];
      // 隔扇门
      for (let i = 0; i < 5; i++) {
        facePanel(b, face, 'doorHall', edges[i] + 0.12, edges[i + 1] - 0.12, 3.62, 8.95, out);
      }
      for (const e of edges) {
        faceBox(b, face, out, e, (3.56 + 9.04) / 2, 0.28, 5.48, 0.18, 'lacquer', edgeColor, 0.08);
      }
      faceBox(b, face, out, 0, 9.07, 23.0, 0.2, 0.2, 'lacquer', edgeColor, 0.08);
      faceBox(b, face, out, 0, 3.52, 23.0, 0.2, 0.26, 'marble', WHITE, 0.07);
      // 门上横披窗
      for (let i = 0; i < 5; i++) {
        facePanel(b, face, 'window', edges[i] + 0.26, edges[i + 1] - 0.26, 9.22, 10.12, out);
      }
      // 外侧槛窗
      for (const sx of [-1, 1]) {
        for (const cx of [12.9, 16.5]) {
          const x = sx * cx;
          facePanel(b, face, 'window', x - 1.24, x + 1.24, 4.9, 7.35, out);
          faceFrame(b, face, out, x - 1.24, x + 1.24, 4.9, 7.35, 0.13, 0.16, 'lacquer', edgeColor, 0.08);
        }
        // 外侧三段横披
        const a0 = sx > 0 ? 11.65 : -17.75, a1 = sx > 0 ? 17.75 : -11.65;
        const gap = 0.22, n = 3, pw = (a1 - a0 - gap * (n - 1)) / n;
        for (let k = 0; k < n; k++) {
          const x0 = a0 + k * (pw + gap);
          facePanel(b, face, 'window', x0, x0 + pw, 9.22, 10.12, out);
        }
      }
    } else {
      // 山墙槛窗
      for (const zc of [-4.65, -1.55, 1.55, 4.65]) {
        facePanel(b, face, 'window', zc - 1.15, zc + 1.15, 4.9, 7.35, out);
        faceFrame(b, face, out, zc - 1.15, zc + 1.15, 4.9, 7.35, 0.13, 0.16, 'lacquer', edgeColor, 0.08);
      }
      // 横披三段
      const a0 = -6.25, a1 = 6.25, gap = 0.22, n = 3, pw = (a1 - a0 - gap * (n - 1)) / n;
      for (let k = 0; k < n; k++) {
        const z0 = a0 + k * (pw + gap);
        facePanel(b, face, 'window', z0, z0 + pw, 9.22, 10.12, out);
      }
    }
    // 走马板彩画带
    const bandA0 = front ? -17.6 : -6.8, bandA1 = front ? 17.6 : 6.8;
    faceBand(b, face, out, bandA0, bandA1, 10.75, 0.72, 0.1, 'painted', C.blue, 0.05);
    faceBox(b, face, out, (bandA0 + bandA1) / 2, 11.17, bandA1 - bandA0, 0.07, 0.14, 'gold', WHITE, 0.08);
    faceBox(b, face, out, (bandA0 + bandA1) / 2, 10.33, bandA1 - bandA0, 0.07, 0.14, 'gold', WHITE, 0.08);
    // 彩画带上的金团花
    const centers = front ? [-15.0, -9.4, -5.1, 0, 5.1, 9.4, 15.0] : [-5.2, 0, 5.2];
    for (const c of centers) {
      cylinder(b, 'gold', face === 'front' ? [c, 10.75, out + 0.11] : face === 'back' ? [c, 10.75, out - 0.11] : face === 'right' ? [out + 0.11, 10.75, c] : [out - 0.11, 10.75, c],
        face === 'front' ? [c, 10.75, out + 0.16] : face === 'back' ? [c, 10.75, out - 0.16] : face === 'right' ? [out + 0.16, 10.75, c] : [out - 0.16, 10.75, c],
        0.15, 0.15, 12, WHITE);
    }
  }

  function addHallUpperFacade(b, face) {
    const front = face === 'front' || face === 'back';
    const out = face === 'front' ? 9.27 : face === 'back' ? -9.27 : face === 'right' ? 18.27 : -18.27;
    const n = front ? 9 : 5;
    const start = front ? -16.3 : -7.3, end = front ? 16.3 : 7.3;
    const gap = 0.27;
    const pw = (end - start - gap * (n - 1)) / n;
    const y0 = 16.48, y1 = 18.72;
    for (let i = 0; i < n; i++) {
      const a0 = start + i * (pw + gap), a1 = a0 + pw;
      facePanel(b, face, 'window', a0, a1, y0, y1, out);
      // 下部彩画板
      const color = [C.green, C.blue, C.teal][i % 3];
      faceBox(b, face, out, (a0 + a1) / 2, 16.1, pw + 0.02, 0.42, 0.08, 'painted', color, 0.06);
      faceBox(b, face, out, (a0 + a1) / 2, 16.33, pw + 0.02, 0.055, 0.13, 'gold', WHITE, 0.075);
      faceBox(b, face, out, (a0 + a1) / 2, 15.88, pw + 0.02, 0.055, 0.13, 'gold', WHITE, 0.075);
    }
    // 窗间立框
    for (let i = 0; i <= n; i++) {
      const a = start + i * (pw + gap) - gap / 2;
      faceBox(b, face, out, a, (y0 + y1) / 2 + 0.02, 0.26, 2.42, 0.16, 'lacquer', C.red, 0.075);
    }
    // 上下横框
    faceBox(b, face, out, (start + end) / 2, y0 - 0.1, end - start + 0.4, 0.14, 0.2, 'lacquer', C.redDeep, 0.08);
    faceBox(b, face, out, (start + end) / 2, y1 + 0.1, end - start + 0.4, 0.14, 0.2, 'lacquer', C.redDeep, 0.08);
    // 上部金线
    faceBox(b, face, out, (start + end) / 2, y1 + 0.2, end - start + 0.46, 0.04, 0.15, 'gold', WHITE, 0.09);
    faceBox(b, face, out, (start + end) / 2, y0 - 0.2, end - start + 0.46, 0.04, 0.15, 'gold', WHITE, 0.09);
    // 两端小段红墙已有；上槛
    faceBox(b, face, out, (start + end) / 2, 19.02, end - start + 1.6, 0.16, 0.3, 'painted', C.greenDark, 0.04);
  }

  function addHallPlaque(b) {
    const cx = 0, cy = 17.5, z = 10.1;
    box(b, 'ink', cx, cy, z, 2.25, 4.45, 0.16, WHITE);
    // 金框
    const fw = 0.12, fd = 0.2;
    box(b, 'gold', cx, cy + 2.22, z + 0.02, 2.5, fw, fd, WHITE);
    box(b, 'gold', cx, cy - 2.22, z + 0.02, 2.5, fw, fd, WHITE);
    box(b, 'gold', cx - 1.19, cy, z + 0.02, fw, 4.56, fd, WHITE);
    box(b, 'gold', cx + 1.19, cy, z + 0.02, fw, 4.56, fd, WHITE);
    // 匾文（奉天殿）竖排
    quad(b, 'plaqueMain', [-0.98, cy - 1.96, z + 0.105], [0.98, cy - 1.96, z + 0.105], [0.98, cy + 1.96, z + 0.105], [-0.98, cy + 1.96, z + 0.105], WHITE,
      [0, 1, 1, 1, 1, 0, 0, 0], [0, 0, 1]);
    // 吊挂金链
    for (const sx of [-0.72, 0.72]) {
      tube(b, 'gold', [[sx, cy + 2.28, z], [sx, 19.9, z - 0.1], [sx, 20.02, z - 0.35]], 0.035, 5, WHITE, true);
    }
  }

  function addLantern(b, x, y, z, s) {
    const sc = s || 1;
    const rodTop = y + 0.95 * sc;
    cylinder(b, 'gold', [x, y + 0.5 * sc, z], [x, rodTop, z], 0.025 * sc, 0.025 * sc, 6, WHITE);
    // 灯盖
    cylinder(b, 'gold', [x, y + 0.42 * sc, z], [x, y + 0.55 * sc, z], 0.3 * sc, 0.22 * sc, 14, WHITE);
    // 灯身
    sphere(b, 'lantern', x, y, z, 0.43 * sc, 0.48 * sc, 0.43 * sc, 18, WHITE);
    // 上下金箍
    cylinder(b, 'gold', [x, y - 0.47 * sc, z], [x, y - 0.38 * sc, z], 0.19 * sc, 0.28 * sc, 14, WHITE);
    // 流苏
    cylinder(b, 'lantern', [x, y - 0.92 * sc, z], [x, y - 0.62 * sc, z], 0.035 * sc, 0.085 * sc, 8, [1.1, 1.05, 1]);
    sphere(b, 'gold', x, y - 0.58 * sc, z, 0.09 * sc, 0.09 * sc, 0.09 * sc, 8, WHITE);
  }

  function addHallLanterns(b) {
    const y = 10.62, z = 10.1;
    const xs = [-17.7, -13.5, -9.3, -5.1, 0, 5.1, 9.3, 13.5, 17.7];
    for (const x of xs) addLantern(b, x, y, z, 0.92);
    // 山面与后檐各悬四盏
    for (const zz of [-8.4, -4.2, 4.2, 8.4]) {
      addLantern(b, 19.45, y, zz, 0.85);
      addLantern(b, -19.45, y, zz, 0.85);
    }
    for (const x of [-15.0, -5.0, 5.0, 15.0]) addLantern(b, x, y, -10.1, 0.85);
  }

  function addMainHall(b) {
    const FY = HALL.floorY;
    addHallPlinth(b);
    addHallColumns(b);

    // 墙体（向上延伸至上层殿身/屋面之下，封住斗拱后的空腔，避免从檐下看穿到天空）
    const lowerWallTop = 16.2;
    box(b, 'redWall', 0, (FY + lowerWallTop) / 2, HALL.wallZ, 36.0, lowerWallTop - FY, 0.5, WHITE);
    box(b, 'redWall', 0, (FY + lowerWallTop) / 2, -HALL.wallZ, 36.0, lowerWallTop - FY, 0.5, WHITE);
    box(b, 'redWall', HALL.wallX, (FY + lowerWallTop) / 2, 0, 0.4, lowerWallTop - FY, 13.6, WHITE);
    box(b, 'redWall', -HALL.wallX, (FY + lowerWallTop) / 2, 0, 0.4, lowerWallTop - FY, 13.6, WHITE);

    for (const face of ['front', 'back', 'right', 'left']) addHallLowerFacade(b, face);

    // 上层殿身
    const UB = HALL.upperBody;
    const upperWallTop = 20.58; // 隐入上檐屋面之内，封住斗拱后的空腔
    const uy = (UB.y0 + upperWallTop) / 2, uh = upperWallTop - UB.y0;
    box(b, 'redWall', 0, uy, UB.halfD, UB.halfW * 2 + 0.4, uh, 0.45, WHITE);
    box(b, 'redWall', 0, uy, -UB.halfD, UB.halfW * 2 + 0.4, uh, 0.45, WHITE);
    box(b, 'redWall', UB.halfW, uy, 0, 0.45, uh, UB.halfD * 2 - 0.4, WHITE);
    box(b, 'redWall', -UB.halfW, uy, 0, 0.45, uh, UB.halfD * 2 - 0.4, WHITE);
    for (const face of ['front', 'back', 'right', 'left']) addHallUpperFacade(b, face);
    // 围脊（下层屋顶与上层殿身相接处）
    box(b, 'ridgeGold', 0, 16.26, 9.26, 36.6, 0.13, 0.1, WHITE);
    box(b, 'ridgeGold', 0, 16.26, -9.26, 36.6, 0.13, 0.1, WHITE);
    box(b, 'ridgeGold', 18.26, 16.26, 0, 0.1, 0.13, 18.2, WHITE);
    box(b, 'ridgeGold', -18.26, 16.26, 0, 0.1, 0.13, 18.2, WHITE);

    addHallBeams(b);

    // 斗拱：下檐柱头、上檐殿身
    const sample = makeBracketSample();
    const lowerPos = bracketPositions(HALL.colLineX, HALL.colLineZ, 1.98, true);
    addBracketBand(b, sample, 11.92, lowerPos);
    const upperPos = bracketPositions(18.0, 9.0, 1.85, true);
    addBracketBand(b, sample, 19.15, upperPos);

    // 额枋下连续垫板（补缝）
    box(b, 'painted', 0, 11.44, HALL.colLineZ, 40.0, 0.28, 0.34, C.tealDark);
    box(b, 'painted', 0, 11.44, -HALL.colLineZ, 40.0, 0.28, 0.34, C.tealDark);
    box(b, 'painted', HALL.colLineX, 11.44, 0, 0.34, 0.28, 20.5, C.tealDark);
    box(b, 'painted', -HALL.colLineX, 11.44, 0, 0.34, 0.28, 20.5, C.tealDark);
    box(b, 'painted', 0, 19.08, 9.0, 36.4, 0.16, 0.36, C.tealDark);
    box(b, 'painted', 0, 19.08, -9.0, 36.4, 0.16, 0.36, C.tealDark);
    box(b, 'painted', 18.0, 19.08, 0, 0.36, 0.16, 17.5, C.tealDark);
    box(b, 'painted', -18.0, 19.08, 0, 0.36, 0.16, 17.5, C.tealDark);

    // 下檐（重檐之前檐）
    addRoof(b, Object.assign({}, HALL.lowerRoof, {
      mat: 'roof', underMat: 'roofUnder', tileSpacing: 0.82, ribRadius: 0.088, ribScale: 1.0, ribSeg: 8,
      nV: 16, chiwen: false, withRidge: false, withRafters: true, withDiscs: true, beasts: 2,
      curl: 0.92, curlScale: 1.0, withTrim: true, withFascia: true, bells: true, ridgeScale: 1.0,
    }));
    // 上檐（正脊、鸱吻）
    addRoof(b, Object.assign({}, HALL.upperRoof, {
      mat: 'roof', underMat: 'roofUnder', tileSpacing: 0.82, ribRadius: 0.088, ribScale: 1.0, ribSeg: 8,
      nV: 16, chiwen: true, chiwenScale: 1.15, withRidge: true, withRafters: true, withDiscs: true,
      beasts: 3, curl: 1.0, curlScale: 1.04, withTrim: true, withFascia: true, bells: true, ridgeScale: 1.0,
    }));

    addHallPlaque(b);
    addHallLanterns(b);
  }

  /* ============================================================
     组装场景（后续扩展庭院、廊庑、端门与远山）
     ============================================================ */
  MP.buildScene = function () {
    const b = new Builder();
    addGround(b);
    addTerraces(b);
    addTerraceBalustrades(b);
    addStaircase(b, true);
    addStaircase(b, false);
    addMainHall(b);
    MP.sceneExtras(b);
    return b;
  };

  // 庭院、廊庑、端门、华表、铜鼎、松柏与远山在 scene-extras.js 中实现并覆盖此占位
  MP.sceneExtras = MP.sceneExtras || function () {};

  MP.sceneInfo = { TIERS, HALL, tierEdge, FACE_NORMALS, C, helpers: { addRoof, roofPoint, faceBox, facePanel, faceFrame, faceBand, addPost, addBracketSample: makeBracketSample, addBracketBand, bracketPositions, addChiwen, addLantern, addStairFlight, addBalustradeSegment, FACE_NORMALS } };
})(window);
